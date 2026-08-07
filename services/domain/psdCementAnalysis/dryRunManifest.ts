import type {
  PsdImportDryRunResult,
  PsdImportExistingRecord,
  PsdImportReviewRow,
  PsdImportRowAction,
  PsdImportSheetSummary,
  PsdParsedWorkbookRow,
  PsdValidationIssue,
  PsdWorkbookParseResult,
} from '../../../types/psdCementAnalysis';
import { hashCanonicalRecord } from './hash';

const hasErrors = (issues: PsdValidationIssue[]): boolean =>
  issues.some(issue => issue.severity === 'ERROR');

const businessKey = (row: {
  cementSampleId: string;
  sampleDate: string;
  sourceSampleName: string;
}): string => [row.cementSampleId, row.sampleDate, row.sourceSampleName].join('\u0000');

const sourceRowKey = (row: {
  sourceFileSha256: string;
  sourceSheetName: string;
  sourceExcelRow: number;
}): string => [
  row.sourceFileSha256,
  row.sourceSheetName,
  row.sourceExcelRow,
].join('\u0000');

const conflictIssue = (row: PsdParsedWorkbookRow): PsdValidationIssue => ({
  code: 'EXISTING_RECORD_CONFLICT',
  severity: 'ERROR',
  message: 'Business key atau posisi file sudah ada dengan record hash berbeda; correction harus melalui supersede + insert.',
  sourceSheetName: row.sourceSheetName,
  sourceExcelRow: row.sourceExcelRow,
});

const determineAction = (
  row: PsdParsedWorkbookRow,
  sourceFileSha256: string,
  existingByBusinessKey: Map<string, PsdImportExistingRecord>,
  existingBySourceRow: Map<string, PsdImportExistingRecord>,
): {
  action: PsdImportRowAction;
  issues: PsdValidationIssue[];
  existingRecordId: string | null;
} => {
  const issues = [...row.issues];
  if (
    hasErrors(issues) ||
    !row.cementSampleId ||
    !row.sampleDate ||
    !row.recordHash
  ) {
    return { action: 'REJECT', issues, existingRecordId: null };
  }

  const existingBusinessRecord = existingByBusinessKey.get(businessKey({
    cementSampleId: row.cementSampleId,
    sampleDate: row.sampleDate,
    sourceSampleName: row.sourceSampleName,
  }));

  if (existingBusinessRecord) {
    if (existingBusinessRecord.recordHash === row.recordHash) {
      return {
        action: 'SKIP_IDENTICAL',
        issues,
        existingRecordId: existingBusinessRecord.id,
      };
    }
    issues.push(conflictIssue(row));
    return {
      action: 'CONFLICT',
      issues,
      existingRecordId: existingBusinessRecord.id,
    };
  }

  const existingSourceRecord = existingBySourceRow.get(sourceRowKey({
    sourceFileSha256,
    sourceSheetName: row.sourceSheetName,
    sourceExcelRow: row.sourceExcelRow,
  }));

  if (existingSourceRecord) {
    issues.push(conflictIssue(row));
    return {
      action: 'CONFLICT',
      issues,
      existingRecordId: existingSourceRecord.id,
    };
  }
  return { action: 'INSERT', issues, existingRecordId: null };
};

const summarizeSheets = (rows: PsdImportReviewRow[]): PsdImportSheetSummary[] => {
  const summaries = new Map<string, PsdImportSheetSummary>();
  rows.forEach(row => {
    const summary = summaries.get(row.sourceSheetName) ?? {
      sourceSheetName: row.sourceSheetName,
      totalCount: 0,
      insertCount: 0,
      skipCount: 0,
      warningCount: 0,
      rejectedCount: 0,
      conflictCount: 0,
    };
    summary.totalCount += 1;
    if (row.action === 'INSERT') summary.insertCount += 1;
    if (row.action === 'SKIP_IDENTICAL') summary.skipCount += 1;
    if (row.action === 'REJECT') summary.rejectedCount += 1;
    if (row.action === 'CONFLICT') summary.conflictCount += 1;
    if (row.issues.some(issue => issue.severity === 'WARNING')) summary.warningCount += 1;
    summaries.set(row.sourceSheetName, summary);
  });
  return [...summaries.values()].sort((left, right) =>
    left.sourceSheetName.localeCompare(right.sourceSheetName),
  );
};

export const buildPsdImportDryRun = async (
  parsed: PsdWorkbookParseResult,
  existingRecords: PsdImportExistingRecord[] = [],
): Promise<PsdImportDryRunResult> => {
  const activeExistingRecords = existingRecords.filter(record => record.recordStatus === 'ACTIVE');
  const existingByBusinessKey = new Map(activeExistingRecords.map(record => [
    businessKey(record),
    record,
  ]));
  const existingBySourceRow = new Map(activeExistingRecords.map(record => [
    sourceRowKey(record),
    record,
  ]));

  const rows: PsdImportReviewRow[] = parsed.rows.map(row => {
    const { action, issues, existingRecordId } = determineAction(
      row,
      parsed.sourceFileSha256,
      existingByBusinessKey,
      existingBySourceRow,
    );
    return {
      sourceSheetName: row.sourceSheetName,
      sourceExcelRow: row.sourceExcelRow,
      sourceSampleName: row.sourceSampleName,
      normalizedSampleName: row.normalizedSampleName,
      sampleDate: row.sampleDate,
      cementSampleId: row.cementSampleId,
      existingRecordId,
      action,
      issues,
    };
  });
  const sheets = summarizeSheets(rows);
  const totals = {
    sourceCount: rows.length,
    insertCount: rows.filter(row => row.action === 'INSERT').length,
    skipCount: rows.filter(row => row.action === 'SKIP_IDENTICAL').length,
    warningCount: rows.filter(row => row.issues.some(issue => issue.severity === 'WARNING')).length,
    rejectedCount: rows.filter(row => row.action === 'REJECT').length,
    conflictCount: rows.filter(row => row.action === 'CONFLICT').length,
  };
  const blocked =
    hasErrors(parsed.workbookIssues) ||
    totals.rejectedCount > 0 ||
    totals.conflictCount > 0;
  const generatedAt = new Date().toISOString();
  const manifestHash = await hashCanonicalRecord({
    sourceWorkbookName: parsed.sourceWorkbookName,
    sourceFileSha256: parsed.sourceFileSha256,
    period: parsed.period,
    mappings: parsed.mappings,
    rows,
    totals,
  });

  return {
    manifestId: `psd-${manifestHash.slice(0, 24)}`,
    manifestHash,
    generatedAt,
    sourceWorkbookName: parsed.sourceWorkbookName,
    sourceFileSha256: parsed.sourceFileSha256,
    period: parsed.period,
    status: blocked ? 'BLOCKED' : 'READY_FOR_REVIEW',
    issues: parsed.workbookIssues,
    mappings: parsed.mappings,
    sheets,
    rows,
    totals,
  };
};
