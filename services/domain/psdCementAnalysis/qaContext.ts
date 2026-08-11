import type {
  PsdCementAnalysisRow,
  PsdQaContext,
  PsdQaContextCode,
  PsdQaContextParameter,
} from '../../../types/psdCementAnalysis';

export const PSD_QA_CONTEXT_PARAMETER_MAP = Object.freeze({
  PSD_FILE_KT3D: 'KT3D',
  PSD_FILE_KT7D: 'KT7D',
  PSD_FILE_KT28D: 'KT28D',
  PSD_FILE_RESIDUE_45: 'Res45',
  PSD_FILE_BLAINE: 'Blaine',
  PSD_FILE_BTL: 'BTL',
  PSD_FILE_LOI: 'LOI',
} satisfies Record<PsdQaContextCode, PsdQaContextParameter>);

export const PSD_QA_CONTEXT_PARAMETERS = Object.freeze(
  Object.values(PSD_QA_CONTEXT_PARAMETER_MAP),
);

export interface PsdQaLabResult {
  date: string | Date;
  unit: string;
  parameter_uji: string;
  value: unknown;
  imported_at?: string | Date | null;
}

const dateKey = (value: string | Date): string =>
  (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

const normalizedToken = (value: unknown): string =>
  String(value ?? '').trim().toLocaleLowerCase('id-ID');

const businessKey = (date: string | Date, unit: string, parameter: string): string =>
  `${dateKey(date)}\u0000${normalizedToken(unit)}\u0000${normalizedToken(parameter)}`;

const finiteNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const importedAt = (value: string | Date | null | undefined): string | null => {
  if (value === null || value === undefined || value === '') return null;
  return value instanceof Date ? value.toISOString() : String(value);
};

export const hydratePsdRowsWithQaContext = <T extends PsdCementAnalysisRow>(
  rows: readonly T[],
  labResults: readonly PsdQaLabResult[],
): T[] => {
  const latestByKey = new Map<string, PsdQaLabResult>();
  for (const result of labResults) {
    const key = businessKey(result.date, result.unit, result.parameter_uji);
    const current = latestByKey.get(key);
    if (!current || (importedAt(result.imported_at) ?? '') >= (importedAt(current.imported_at) ?? '')) {
      latestByKey.set(key, result);
    }
  }

  return rows.map(row => {
    const qaContext = Object.entries(PSD_QA_CONTEXT_PARAMETER_MAP).reduce<PsdQaContext>(
      (context, [code, sourceParameter]) => {
        const result = latestByKey.get(
          businessKey(row.sampleDate, row.cementSampleName, sourceParameter),
        );
        context[code as PsdQaContextCode] = {
          value: result ? finiteNullableNumber(result.value) : null,
          sourceParameter,
          importedAt: result ? importedAt(result.imported_at) : null,
        };
        return context;
      },
      {},
    );
    return { ...row, qaContext };
  });
};
