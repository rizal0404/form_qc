import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plant, ProductionUnit, SubUnit } from '../../types/organization';
import type { SampleDefinition } from '../../types/sampling';
import {
  buildPsdImportDryRun,
  buildPsdImportDryRunInput,
  inferPsdImportPeriod,
  parsePsdWorkbook,
  PSD_BASELINE_APPROVED_CORRECTIONS,
  resolvePsdSampleMappings,
} from '../../services/domain/psdCementAnalysis';

const readJson = async <T>(fileName: string): Promise<T> =>
  JSON.parse(await readFile(fileName, 'utf8')) as T;

const main = async (): Promise<void> => {
  const workbookPath = process.argv[2];
  const metadataDirectory = resolve(process.argv[3] ?? 'scripts/export_data');
  if (!workbookPath) {
    throw new Error('Usage: npm run psd:reconcile -- <workbook.xlsx> [metadata-directory]');
  }

  const [plants, units, subUnits, samples, workbookBytes] = await Promise.all([
    readJson<Plant[]>(resolve(metadataDirectory, 'plants.json')),
    readJson<ProductionUnit[]>(resolve(metadataDirectory, 'units.json')),
    readJson<SubUnit[]>(resolve(metadataDirectory, 'sub_units.json')),
    readJson<SampleDefinition[]>(resolve(metadataDirectory, 'sample_definitions.json')),
    readFile(resolve(workbookPath)),
  ]);
  const sourceWorkbookName = resolve(workbookPath).split(/[\\/]/).at(-1)!;
  const period = inferPsdImportPeriod(sourceWorkbookName);
  if (!period) throw new Error('Periode tidak dapat diinfer dari nama workbook.');

  const resolution = resolvePsdSampleMappings({
    plants,
    units,
    subUnits,
    samples,
    environment: 'metadata-snapshot',
    resolvedAt: new Date().toISOString(),
  });
  const parsed = await parsePsdWorkbook(workbookBytes, {
    sourceWorkbookName,
    period,
    mappings: resolution.mappings,
    corrections: [...PSD_BASELINE_APPROVED_CORRECTIONS],
  });
  const review = await buildPsdImportDryRun(parsed);
  const sheetRows = Object.fromEntries(review.sheets.map(sheet => [
    sheet.sourceSheetName,
    sheet.totalCount,
  ]));
  const issueCounts = Object.fromEntries(
    [...parsed.rows.flatMap(row => row.issues).reduce((counts, candidate) => {
      counts.set(candidate.code, (counts.get(candidate.code) ?? 0) + 1);
      return counts;
    }, new Map<string, number>()).entries()].sort(([left], [right]) => left.localeCompare(right)),
  );
  const blockingRows = review.rows
    .filter(row => row.action === 'REJECT' || row.action === 'CONFLICT')
    .slice(0, 20);

  let normalizedRows = 0;
  if (review.status === 'READY_FOR_REVIEW') {
    normalizedRows = buildPsdImportDryRunInput(parsed).rows.length;
  }

  process.stdout.write(`${JSON.stringify({
    sourceWorkbookName,
    sourceFileSha256: parsed.sourceFileSha256,
    period,
    mapping: {
      resolvedCount: resolution.mappings.length,
      unresolved: resolution.unresolved,
      unregisteredSheets: resolution.unregisteredSheets,
    },
    parsed: {
      measurementRows: parsed.rows.length,
      normalizedRows,
      emptyRows: parsed.emptyRowCount,
      excludedSheets: parsed.excludedSheetNames,
      workbookIssueCount: parsed.workbookIssues.length,
      workbookIssues: parsed.workbookIssues.slice(0, 20),
      sheetRows,
      issueCounts,
      blockingRows,
    },
    review: {
      status: review.status,
      manifestId: review.manifestId,
      manifestHash: review.manifestHash,
      totals: review.totals,
    },
  }, null, 2)}\n`);

  if (review.status !== 'READY_FOR_REVIEW') process.exitCode = 1;
};

void main().catch(error => {
  process.stderr.write(`${(error as Error).stack ?? String(error)}\n`);
  process.exitCode = 1;
});
