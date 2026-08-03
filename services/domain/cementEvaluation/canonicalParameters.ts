import type {
  CanonicalParameterDefinition,
  CanonicalParameterInput,
} from '../../../types';

const normalizeAlias = (value: string): string =>
  value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[()]/g, '');

export const DEFAULT_CANONICAL_PARAMETER_MAP: CanonicalParameterDefinition[] = [
  { canonicalCode: 'KT3D', displayName: 'KT 3 Hari', sourceType: 'CEMENT_QA', aliases: ['KT3D'] },
  { canonicalCode: 'KT7D', displayName: 'KT 7 Hari', sourceType: 'CEMENT_QA', aliases: ['KT7D'] },
  { canonicalCode: 'KT28D', displayName: 'KT 28 Hari', sourceType: 'CEMENT_QA', aliases: ['KT28D'] },
  { canonicalCode: 'SET_AWAL', displayName: 'Setting Awal', sourceType: 'CEMENT_QA', aliases: ['SetAwal'] },
  { canonicalCode: 'SET_AKHIR', displayName: 'Setting Akhir', sourceType: 'CEMENT_QA', aliases: ['SetAkhir'] },
  { canonicalCode: 'NC', displayName: 'Normal Consistency', sourceType: 'CEMENT_QA', aliases: ['NC', 'NC ( % )', 'NC (%)'] },
  { canonicalCode: 'SO3', displayName: 'SO3', sourceType: 'CEMENT_QC', aliases: ['SO3'] },
  { canonicalCode: 'SO3', displayName: 'SO3', sourceType: 'CEMENT_QA', aliases: ['SO3'] },
  { canonicalCode: 'BLAINE', displayName: 'Blaine', sourceType: 'CEMENT_QC', aliases: ['Blaine'] },
  { canonicalCode: 'BLAINE', displayName: 'Blaine', sourceType: 'CEMENT_QA', aliases: ['Blaine'] },
  { canonicalCode: 'RES45', displayName: 'Residue 45', sourceType: 'CEMENT_QC', aliases: ['Res45'] },
  { canonicalCode: 'RES45', displayName: 'Residue 45', sourceType: 'CEMENT_QA', aliases: ['Res45'] },
  { canonicalCode: 'FCAO_CEMENT', displayName: 'FCaO Cement', sourceType: 'CEMENT_QC', aliases: ['FCaO'] },
  { canonicalCode: 'FCAO_CEMENT', displayName: 'FCaO Cement', sourceType: 'CEMENT_QA', aliases: ['FCaO'] },
  { canonicalCode: 'H2O_CEMENT', displayName: 'H2O Cement', sourceType: 'CEMENT_QC', aliases: ['H2O'] },
  { canonicalCode: 'BTL', displayName: 'BTL', sourceType: 'CEMENT_QC', aliases: ['BTL'] },
  { canonicalCode: 'BTL', displayName: 'BTL', sourceType: 'CEMENT_QA', aliases: ['BTL'] },
  { canonicalCode: 'LOI', displayName: 'LOI', sourceType: 'CEMENT_QC', aliases: ['LOI'] },
  { canonicalCode: 'LOI', displayName: 'LOI', sourceType: 'CEMENT_QA', aliases: ['LOI'] },
  { canonicalCode: 'IKEST', displayName: 'IK Estimasi', sourceType: 'CEMENT_QC', aliases: ['IKest'] },
  { canonicalCode: 'IKEST', displayName: 'IK Estimasi', sourceType: 'CEMENT_QA', aliases: ['IKest'] },
  { canonicalCode: 'CL_PCT', displayName: 'Clinker', sourceType: 'CEMENT_QC', aliases: ['persCL', 'CL'] },
  { canonicalCode: 'GY_PCT', displayName: 'Gypsum', sourceType: 'CEMENT_QC', aliases: ['persGY', 'GY'] },
  { canonicalCode: 'LS_PCT', displayName: 'Limestone', sourceType: 'CEMENT_QC', aliases: ['persLS', 'LS'] },
  { canonicalCode: 'TR_PCT', displayName: 'Trass', sourceType: 'CEMENT_QC', aliases: ['persTR', 'TR'] },
  { canonicalCode: 'LSTR_PCT', displayName: 'Limestone/Trass', sourceType: 'CEMENT_QC', aliases: ['persLSTR', 'LSTR'] },
  { canonicalCode: 'FA_PCT', displayName: 'Fly Ash', sourceType: 'CEMENT_QC', aliases: ['persFA', 'FA'] },
  { canonicalCode: 'CKD_PCT', displayName: 'CKD', sourceType: 'CEMENT_QC', aliases: ['CKD'] },
  { canonicalCode: 'CLINKER_C3S', displayName: 'C3S Clinker', sourceType: 'FEEDER', sourceRole: 'CLINKER', aliases: ['C3S'] },
  { canonicalCode: 'CLINKER_C2S', displayName: 'C2S Clinker', sourceType: 'FEEDER', sourceRole: 'CLINKER', aliases: ['C2S'] },
  { canonicalCode: 'CLINKER_C3A', displayName: 'C3A Clinker', sourceType: 'FEEDER', sourceRole: 'CLINKER', aliases: ['C3A'] },
  { canonicalCode: 'CLINKER_FCAO', displayName: 'FCaO Clinker', sourceType: 'FEEDER', sourceRole: 'CLINKER', aliases: ['FCaO'] },
  { canonicalCode: 'CLINKER_H2O', displayName: 'H2O Clinker', sourceType: 'FEEDER', sourceRole: 'CLINKER', aliases: ['H2O'] },
  { canonicalCode: 'GY_H2O', displayName: 'H2O Gypsum', sourceType: 'FEEDER', sourceRole: 'GYPSUM', aliases: ['H2O'] },
  { canonicalCode: 'LS_H2O', displayName: 'H2O Limestone', sourceType: 'FEEDER', sourceRole: 'LIMESTONE', aliases: ['H2O'] },
  { canonicalCode: 'TR_H2O', displayName: 'H2O Trass', sourceType: 'FEEDER', sourceRole: 'TRASS', aliases: ['H2O'] },
  { canonicalCode: 'FA_H2O', displayName: 'H2O Fly Ash', sourceType: 'FEEDER', sourceRole: 'FLY_ASH', aliases: ['H2O'] },
  { canonicalCode: 'ALITE_M1', displayName: 'Alite M1', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['Alite-M1'] },
  { canonicalCode: 'ALITE_M3', displayName: 'Alite M3', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['Alite-M3'] },
  { canonicalCode: 'C2S_BETA', displayName: 'C2S Beta', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['C2S-Beta'] },
  { canonicalCode: 'C2S_GAMMA', displayName: 'C2S Gamma', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['C2S-Gamma'] },
  { canonicalCode: 'C3A_CUBIC', displayName: 'C3A Cubic', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['C3A-Cubic'] },
  { canonicalCode: 'C3A_ORTHO', displayName: 'C3A Ortho', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['C3A-Ortho'] },
  { canonicalCode: 'XRD_FCAO', displayName: 'FCaO XRD', sourceType: 'XRD', sourceRole: 'CLINKER', aliases: ['FCaO'] },
];

export const findCanonicalParameter = (
  input: CanonicalParameterInput,
  definitions: CanonicalParameterDefinition[] = DEFAULT_CANONICAL_PARAMETER_MAP,
): CanonicalParameterDefinition | null => {
  const normalizedParameter = normalizeAlias(input.sourceParameter);

  return (
    definitions.find(
      (definition) =>
        definition.sourceType === input.sourceType &&
        (!definition.sourceRole || definition.sourceRole === input.sourceRole) &&
        definition.aliases.some(
          (alias) => normalizeAlias(alias) === normalizedParameter,
        ),
    ) ?? null
  );
};

export const canonicalizeParameter = (
  input: CanonicalParameterInput,
  definitions?: CanonicalParameterDefinition[],
): string | null =>
  findCanonicalParameter(input, definitions)?.canonicalCode ?? null;
