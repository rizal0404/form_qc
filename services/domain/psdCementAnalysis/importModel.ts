import type { Plant, ProductionUnit, SubUnit } from '../../../types/organization';
import type { SampleDefinition } from '../../../types/sampling';
import type {
  PsdImportDryRunInput,
  PsdImportPeriod,
  PsdNormalizedImportRow,
  PsdResolvedSampleMapping,
  PsdResultSizes,
  PsdWorkbookParseResult,
} from '../../../types/psdCementAnalysis';
import { PSD_DISTRIBUTION_SIZES } from './parameterCatalog';
import {
  PSD_NULLABLE_TYPED_METRIC_FIELDS,
  PSD_TYPED_METRIC_FIELDS,
  validatePsdImportDryRunInput,
} from './providerContract';
import { PSD_WORKBOOK_SHEETS } from './workbookSchema';

export type PsdMappingResolutionReason =
  | 'PLANT_NOT_FOUND'
  | 'SAMPLE_NOT_FOUND'
  | 'AMBIGUOUS'
  | 'OUT_OF_SCOPE';

export interface PsdUnresolvedSampleMapping {
  sourceSheetName: string;
  plantName: string;
  cementSampleName: string;
  baselineRowCount: number;
  reason: PsdMappingResolutionReason;
  candidateCount: number;
}

export interface PsdSampleMappingResolution {
  mappings: PsdResolvedSampleMapping[];
  unresolved: PsdUnresolvedSampleMapping[];
  unregisteredSheets: string[];
}

export interface ResolvePsdSampleMappingsInput {
  plants: Plant[];
  units: ProductionUnit[];
  subUnits: SubUnit[];
  samples: SampleDefinition[];
  environment: string;
  resolvedAt?: string;
  canAccessPlant?: (plantId: string) => boolean;
}

const normalizedIdentity = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLocaleUpperCase('id-ID');

const isCementCategory = (value: unknown): boolean => {
  const category = normalizedIdentity(String(value ?? ''));
  return category === 'CEMENT' || category === 'SEMEN';
};

export const resolvePsdSampleMappings = ({
  plants,
  units,
  subUnits,
  samples,
  environment,
  resolvedAt = new Date().toISOString(),
  canAccessPlant = () => true,
}: ResolvePsdSampleMappingsInput): PsdSampleMappingResolution => {
  const plantById = new Map(plants.map(plant => [plant.id, plant]));
  const unitById = new Map(units.map(unit => [unit.id, unit]));
  const subUnitById = new Map(subUnits.map(subUnit => [subUnit.id, subUnit]));
  const mappings: PsdResolvedSampleMapping[] = [];
  const unresolved: PsdUnresolvedSampleMapping[] = [];
  const unregisteredSheets: string[] = [];

  PSD_WORKBOOK_SHEETS.forEach(definition => {
    if (!definition.mapping) {
      unregisteredSheets.push(definition.sourceSheetName);
      return;
    }

    const expectedPlant = normalizedIdentity(definition.mapping.plantName);
    const expectedSample = normalizedIdentity(definition.mapping.cementSampleName);
    const matchingPlants = plants.filter(plant => normalizedIdentity(plant.name) === expectedPlant);
    const candidates = samples.filter(sample => {
      if (
        normalizedIdentity(sample.name) !== expectedSample
        || sample.is_active !== true
        || !isCementCategory(sample.category)
      ) return false;
      const subUnit = subUnitById.get(sample.sub_unit_id);
      const unit = subUnit ? unitById.get(subUnit.unit_id) : undefined;
      const plant = unit ? plantById.get(unit.plant_id) : undefined;
      return Boolean(plant && normalizedIdentity(plant.name) === expectedPlant);
    });
    const accessibleCandidates = candidates.filter(sample => {
      const subUnit = subUnitById.get(sample.sub_unit_id);
      const unit = subUnit ? unitById.get(subUnit.unit_id) : undefined;
      return Boolean(unit && canAccessPlant(unit.plant_id));
    });

    if (matchingPlants.length !== 1 || accessibleCandidates.length !== 1) {
      let reason: PsdMappingResolutionReason = 'SAMPLE_NOT_FOUND';
      if (matchingPlants.length === 0) reason = 'PLANT_NOT_FOUND';
      else if (candidates.length === 1 && accessibleCandidates.length === 0) reason = 'OUT_OF_SCOPE';
      else if (matchingPlants.length > 1 || accessibleCandidates.length > 1) reason = 'AMBIGUOUS';
      unresolved.push({
        sourceSheetName: definition.sourceSheetName,
        plantName: definition.mapping.plantName,
        cementSampleName: definition.mapping.cementSampleName,
        baselineRowCount: definition.baselineRowCount,
        reason,
        candidateCount: accessibleCandidates.length,
      });
      return;
    }

    const sample = accessibleCandidates[0];
    const subUnit = subUnitById.get(sample.sub_unit_id)!;
    const unit = unitById.get(subUnit.unit_id)!;
    const plant = plantById.get(unit.plant_id)!;
    mappings.push({
      ...definition.mapping,
      cementSampleId: sample.id,
      category: String(sample.category),
      isActive: sample.is_active === true,
      hierarchyPath: [plant.name, unit.name, subUnit.name, sample.name],
      resolvedAt,
      environment,
    });
  });

  return { mappings, unresolved, unregisteredSheets };
};

const INDONESIAN_MONTHS: Record<string, number> = {
  JANUARI: 1,
  FEBRUARI: 2,
  MARET: 3,
  APRIL: 4,
  MEI: 5,
  JUNI: 6,
  JULI: 7,
  AGUSTUS: 8,
  SEPTEMBER: 9,
  OKTOBER: 10,
  NOVEMBER: 11,
  DESEMBER: 12,
};

export const inferPsdImportPeriod = (
  fileName: string,
  timezone = 'Asia/Makassar',
): PsdImportPeriod | null => {
  const normalized = normalizedIdentity(fileName);
  const namedMonth = Object.keys(INDONESIAN_MONTHS).find(month => normalized.includes(month));
  const yearMatch = normalized.match(/\b(20\d{2})\b/);
  if (namedMonth && yearMatch) {
    return { year: Number(yearMatch[1]), month: INDONESIAN_MONTHS[namedMonth], timezone };
  }
  const numeric = normalized.match(/\b(20\d{2})[-_. ](0?[1-9]|1[0-2])\b/);
  return numeric
    ? { year: Number(numeric[1]), month: Number(numeric[2]), timezone }
    : null;
};

export const buildPsdImportDryRunInput = (
  parsed: PsdWorkbookParseResult,
): PsdImportDryRunInput => {
  const blockingIssues = [
    ...parsed.workbookIssues,
    ...parsed.rows.flatMap(row => row.issues),
  ].filter(issue => issue.severity === 'ERROR');
  if (blockingIssues.length > 0) {
    throw new Error(
      `Workbook mempunyai ${blockingIssues.length} error blocking. Periksa review lokal sebelum dry-run remote.`,
    );
  }
  if (parsed.rows.length === 0) {
    throw new Error('Workbook tidak mempunyai measurement row yang dapat diimpor.');
  }

  const rows: PsdNormalizedImportRow[] = parsed.rows.map((row, index) => {
    if (!row.cementSampleId || !row.sampleDate || row.sourceDay === null || !row.recordHash) {
      throw new Error(`Row PSD ke-${index + 1} belum mempunyai mapping, tanggal, atau hash yang valid.`);
    }
    const nullableFields = new Set(PSD_NULLABLE_TYPED_METRIC_FIELDS);
    for (const field of PSD_TYPED_METRIC_FIELDS) {
      const value = row.metrics[field];
      if (value === null && nullableFields.has(field)) continue;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`Metric ${field} row PSD ke-${index + 1} belum lengkap.`);
      }
    }
    for (const size of PSD_DISTRIBUTION_SIZES) {
      const value = row.resultSizes[size];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`Distribusi ${size} µm row PSD ke-${index + 1} belum lengkap.`);
      }
    }

    return {
      ...(row.metrics as PsdNormalizedImportRow),
      cementSampleId: row.cementSampleId,
      sampleDate: row.sampleDate,
      sourceDay: row.sourceDay,
      sourceSampleName: row.sourceSampleName,
      normalizedSampleName: row.normalizedSampleName,
      sourceSheetName: row.sourceSheetName,
      sourceExcelRow: row.sourceExcelRow,
      recordHash: row.recordHash,
      resultSizes: row.resultSizes as PsdResultSizes,
      validationIssues: row.issues,
    };
  });

  return validatePsdImportDryRunInput({
    sourceWorkbookName: parsed.sourceWorkbookName,
    sourceFileSha256: parsed.sourceFileSha256,
    period: parsed.period,
    mappings: parsed.mappings,
    rows,
  });
};
