import type {
  PsdAnalysisQuery,
  PsdCementAnalysisRow,
  PsdParameterCode,
  PsdParameterDefinition,
  PsdParameterGroup,
  PsdResultSizes,
} from '../../../types/psdCementAnalysis';

export type PsdColumnPreset =
  | 'SUMMARY'
  | 'QUALITY_LINK'
  | 'FULL_DISTRIBUTION'
  | 'CUSTOM';

export type PsdReportStateKind =
  | 'PERMISSION_DENIED'
  | 'SESSION_EXPIRED'
  | 'CONFIG_MISSING'
  | 'ERROR';

export interface PsdExportRow {
  [column: string]: string | number | null;
}

export interface PsdFreshness {
  latestSampleDate: string | null;
  lagDays: number | null;
  state: 'CURRENT' | 'LAGGING' | 'EMPTY';
}

export interface PsdCumulativeDistributionPoint {
  sizeKey: string;
  sizeUm: number;
  distributionPercent: number;
  cumulativePercent: number;
}

export const PSD_PARAMETER_GROUP_ORDER: readonly PsdParameterGroup[] = Object.freeze([
  'CONTEXT',
  'CORE',
  'DERIVED',
  'DISTRIBUTION',
]);

export const PSD_PARAMETER_GROUP_LABELS: Record<PsdParameterGroup, string> = {
  CONTEXT: 'Konteks QA (lab_results)',
  CORE: 'PSD utama',
  DERIVED: 'PSD terhitung',
  DISTRIBUTION: 'Distribusi ukuran',
};

export const PSD_PRESET_LABELS: Record<PsdColumnPreset, string> = {
  SUMMARY: 'Ringkas',
  QUALITY_LINK: 'Quality Link',
  FULL_DISTRIBUTION: 'Full Distribution',
  CUSTOM: 'Custom',
};

export const PSD_SUMMARY_PARAMETER_CODES: readonly PsdParameterCode[] = Object.freeze([
  'PSD_DX10',
  'PSD_DX50',
  'PSD_DX90',
  'PSD_BELOW_3',
  'PSD_BELOW_30',
  'PSD_RANGE_3_30',
  'PSD_ABOVE_45',
  'PSD_SPAN',
  'PSD_SSA',
  'PSD_UNIFORMITY',
]);

const uniqueKnownCodes = (
  codes: readonly PsdParameterCode[],
  catalog: readonly PsdParameterDefinition[],
): PsdParameterCode[] => {
  const known = new Set(catalog.map(parameter => parameter.code));
  return [...new Set(codes)].filter(code => known.has(code));
};

export const resolvePsdPresetParameterCodes = (
  preset: PsdColumnPreset,
  catalog: readonly PsdParameterDefinition[],
  customCodes: readonly PsdParameterCode[] = [],
): PsdParameterCode[] => {
  if (preset === 'CUSTOM') return uniqueKnownCodes(customCodes, catalog);

  if (preset === 'SUMMARY') {
    return uniqueKnownCodes(PSD_SUMMARY_PARAMETER_CODES, catalog);
  }

  if (preset === 'QUALITY_LINK') {
    return uniqueKnownCodes([
      ...catalog
        .filter(parameter => parameter.group === 'CONTEXT')
        .map(parameter => parameter.code),
      ...PSD_SUMMARY_PARAMETER_CODES,
    ], catalog);
  }

  return catalog
    .filter(parameter => parameter.group !== 'CONTEXT')
    .map(parameter => parameter.code);
};

export const groupPsdParameters = (
  parameters: readonly PsdParameterDefinition[],
): Array<{ group: PsdParameterGroup; parameters: PsdParameterDefinition[] }> => {
  const byGroup = new Map<PsdParameterGroup, PsdParameterDefinition[]>();
  for (const group of PSD_PARAMETER_GROUP_ORDER) byGroup.set(group, []);
  parameters.forEach(parameter => byGroup.get(parameter.group)?.push(parameter));

  return PSD_PARAMETER_GROUP_ORDER
    .map(group => ({
      group,
      parameters: (byGroup.get(group) ?? []).sort(
        (left, right) => left.sourceColumnNumber - right.sourceColumnNumber,
      ),
    }))
    .filter(entry => entry.parameters.length > 0);
};

export const getPsdParameterValue = (
  row: PsdCementAnalysisRow,
  parameter: PsdParameterDefinition,
): number | null => {
  if (parameter.group === 'CONTEXT') {
    return row.qaContext?.[parameter.code as keyof NonNullable<PsdCementAnalysisRow['qaContext']>]
      ?.value ?? null;
  }
  return parameter.storage.kind === 'TYPED_COLUMN'
    ? row[parameter.storage.field]
    : row.resultSizes[parameter.storage.sizeUm];
};

export const getPsdReportParameterDisplayName = (
  parameter: PsdParameterDefinition,
): string => parameter.group === 'CONTEXT'
  ? parameter.displayName.replace(/\s*\(File PSD\)$/, ' (QA)')
  : parameter.displayName;

export const buildPsdCumulativeDistribution = (
  resultSizes: Readonly<PsdResultSizes>,
): PsdCumulativeDistributionPoint[] => {
  const distribution = Object.entries(resultSizes)
    .map(([sizeKey, distributionPercent]) => ({
      sizeKey,
      sizeUm: Number(sizeKey),
      distributionPercent,
    }))
    .filter(point =>
      Number.isFinite(point.sizeUm)
      && point.sizeUm > 0
      && Number.isFinite(point.distributionPercent)
      && point.distributionPercent >= 0,
    )
    .sort((left, right) => left.sizeUm - right.sizeUm);
  const total = distribution.reduce(
    (sum, point) => sum + point.distributionPercent,
    0,
  );
  let cumulative = 0;

  return distribution.map((point, index) => {
    cumulative += point.distributionPercent;
    const cumulativePercent = total <= 0
      ? 0
      : index === distribution.length - 1
        ? 100
        : Math.min(100, (cumulative / total) * 100);
    return { ...point, cumulativePercent };
  });
};

const exportHeader = (parameter: PsdParameterDefinition): string =>
  `${getPsdReportParameterDisplayName(parameter)}${parameter.unit ? ` (${parameter.unit})` : ''}`;

export const buildPsdExportRows = (
  rows: readonly PsdCementAnalysisRow[],
  visibleParameters: readonly PsdParameterDefinition[],
): PsdExportRow[] => rows.map(row => {
  const output: PsdExportRow = {
    Tanggal: row.sampleDate,
    Plant: row.plantName,
    Produk: row.cementSampleName,
    'Sampel sumber': row.sourceSampleName,
    'Nama ternormalisasi': row.normalizedSampleName ?? '',
    Validasi: row.validationIssues.length === 0
      ? 'OK'
      : row.validationIssues.map(issue => `${issue.severity}:${issue.code}`).join('; '),
  };
  visibleParameters.forEach(parameter => {
    output[exportHeader(parameter)] = getPsdParameterValue(row, parameter);
  });
  return output;
});

export const classifyPsdReportError = (error: unknown): PsdReportStateKind => {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/sesi|login ulang|identitas sesi|session|token/i.test(message)) {
    return 'SESSION_EXPIRED';
  }
  if (/permission|scope|akses .*ditolak|di luar .*akses|42501/i.test(message)) {
    return 'PERMISSION_DENIED';
  }
  if (
    /belum tersedia|migration|relation .* does not exist|table .* does not exist|schema cache|PGRST20[24]|mapping/i.test(message)
  ) {
    return 'CONFIG_MISSING';
  }
  return 'ERROR';
};

const calendarDay = (value: string): number => Date.parse(`${value}T00:00:00Z`);

export const getPsdFreshness = (
  rows: readonly Pick<PsdCementAnalysisRow, 'sampleDate'>[],
  queryEndDate: PsdAnalysisQuery['endDate'],
): PsdFreshness => {
  const latestSampleDate = rows
    .map(row => row.sampleDate)
    .filter(Boolean)
    .sort()
    .at(-1) ?? null;
  if (!latestSampleDate) {
    return { latestSampleDate: null, lagDays: null, state: 'EMPTY' };
  }
  const lagDays = Math.max(
    0,
    Math.round((calendarDay(queryEndDate) - calendarDay(latestSampleDate)) / 86_400_000),
  );
  return {
    latestSampleDate,
    lagDays,
    state: lagDays === 0 ? 'CURRENT' : 'LAGGING',
  };
};
