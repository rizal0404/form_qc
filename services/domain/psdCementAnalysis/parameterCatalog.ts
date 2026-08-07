import type {
  PsdDistributionSize,
  PsdParameterCode,
  PsdParameterDefinition,
  PsdParameterGroup,
  PsdTypedMetricField,
  PsdUnitSource,
} from '../../../types/psdCementAnalysis';

export const PSD_DISTRIBUTION_SIZES = [
  '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8',
  '1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5', '7',
  '8', '10', '15', '20', '25', '30', '35', '45', '50', '55',
  '60', '75', '90', '100', '125', '150', '180', '200', '205',
  '210', '215', '220', '225', '250',
] as const satisfies readonly PsdDistributionSize[];

interface TypedParameterInput {
  code: PsdParameterCode;
  displayName: string;
  unit: string | null;
  unitSource: PsdUnitSource;
  group: Exclude<PsdParameterGroup, 'DISTRIBUTION'>;
  defaultVisible?: boolean;
  nullable?: boolean;
  sourceColumnNumber: number;
  field: PsdTypedMetricField;
}

const excelColumnLetter = (columnNumber: number): string => {
  if (!Number.isInteger(columnNumber) || columnNumber < 1) {
    throw new Error(`Invalid one-based Excel column number: ${columnNumber}`);
  }

  let remaining = columnNumber;
  let result = '';
  while (remaining > 0) {
    remaining -= 1;
    result = String.fromCharCode(65 + (remaining % 26)) + result;
    remaining = Math.floor(remaining / 26);
  }

  return result;
};

const typedParameter = (
  input: TypedParameterInput,
): PsdParameterDefinition => ({
  code: input.code,
  displayName: input.displayName,
  unit: input.unit,
  unitSource: input.unitSource,
  group: input.group,
  defaultVisible: input.defaultVisible ?? false,
  nullable: input.nullable ?? false,
  sourceColumnNumber: input.sourceColumnNumber,
  sourceColumnLetter: excelColumnLetter(input.sourceColumnNumber),
  storage: {
    kind: 'TYPED_COLUMN',
    field: input.field,
  },
});

const CONTROLLED_SPEC_PENDING = 'CONTROLLED_SPEC_PENDING' as const;
const WORKBOOK_HEADER = 'WORKBOOK_HEADER' as const;

const TYPED_PARAMETERS: PsdParameterDefinition[] = [
  typedParameter({ code: 'PSD_FILE_KT3D', displayName: 'KT 3 Hari (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 3, field: 'sourceKt3d', nullable: true }),
  typedParameter({ code: 'PSD_FILE_KT7D', displayName: 'KT 7 Hari (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 4, field: 'sourceKt7d', nullable: true }),
  typedParameter({ code: 'PSD_FILE_KT28D', displayName: 'KT 28 Hari (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 5, field: 'sourceKt28d', nullable: true }),
  typedParameter({ code: 'PSD_FILE_RESIDUE_45', displayName: 'Residu 45 µm (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 6, field: 'sourceResidue45UmPct', nullable: true }),
  typedParameter({ code: 'PSD_FILE_BLAINE', displayName: 'Blaine (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 7, field: 'sourceBlaine', nullable: true }),
  typedParameter({ code: 'PSD_FILE_BTL', displayName: 'BTL (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 8, field: 'sourceBtl', nullable: true }),
  typedParameter({ code: 'PSD_FILE_LOI', displayName: 'LOI (File PSD)', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CONTEXT', sourceColumnNumber: 9, field: 'sourceLoi', nullable: true }),
  typedParameter({ code: 'PSD_DX10', displayName: 'Dx10', unit: 'µm', unitSource: WORKBOOK_HEADER, group: 'CORE', defaultVisible: true, sourceColumnNumber: 10, field: 'dx10Um' }),
  typedParameter({ code: 'PSD_DX50', displayName: 'Dx50', unit: 'µm', unitSource: WORKBOOK_HEADER, group: 'CORE', defaultVisible: true, sourceColumnNumber: 11, field: 'dx50Um' }),
  typedParameter({ code: 'PSD_DX90', displayName: 'Dx90', unit: 'µm', unitSource: WORKBOOK_HEADER, group: 'CORE', defaultVisible: true, sourceColumnNumber: 12, field: 'dx90Um' }),
  typedParameter({ code: 'PSD_BELOW_3', displayName: 'Di bawah 3 µm', unit: '%', unitSource: WORKBOOK_HEADER, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 13, field: 'below3UmPct' }),
  typedParameter({ code: 'PSD_BELOW_30', displayName: 'Di bawah 30 µm', unit: '%', unitSource: WORKBOOK_HEADER, group: 'DERIVED', sourceColumnNumber: 14, field: 'below30UmPct' }),
  typedParameter({ code: 'PSD_RANGE_3_30', displayName: 'Rentang 3–30 µm', unit: '%', unitSource: WORKBOOK_HEADER, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 15, field: 'range3To30FormulaPct' }),
  typedParameter({ code: 'PSD_ABOVE_45', displayName: 'Di atas 45 µm', unit: '%', unitSource: WORKBOOK_HEADER, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 16, field: 'above45UmPct' }),
  typedParameter({ code: 'PSD_SPAN', displayName: 'Span', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 17, field: 'span' }),
  typedParameter({ code: 'PSD_WEIGHTED_RESIDUAL', displayName: 'Residu tertimbang', unit: '%', unitSource: WORKBOOK_HEADER, group: 'DERIVED', sourceColumnNumber: 18, field: 'weightedResidualPct' }),
  typedParameter({ code: 'PSD_D43', displayName: 'D[4,3]', unit: 'µm', unitSource: WORKBOOK_HEADER, group: 'CORE', sourceColumnNumber: 61, field: 'd43Um' }),
  typedParameter({ code: 'PSD_OBSCURATION', displayName: 'Laser obscuration', unit: '%', unitSource: WORKBOOK_HEADER, group: 'CORE', sourceColumnNumber: 62, field: 'laserObscurationPct' }),
  typedParameter({ code: 'PSD_ASD_3', displayName: 'ASD 3 µm', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CORE', sourceColumnNumber: 63, field: 'asd3Um' }),
  typedParameter({ code: 'PSD_GSD_3', displayName: 'GSD 3', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CORE', sourceColumnNumber: 64, field: 'gsd3' }),
  typedParameter({ code: 'PSD_RESULT_IN_RANGE_3_30', displayName: 'Hasil rentang 3–30 µm', unit: '%', unitSource: WORKBOOK_HEADER, group: 'DERIVED', sourceColumnNumber: 65, field: 'resultInRange3To30Pct' }),
  typedParameter({ code: 'PSD_SPAN_30_3', displayName: 'Span 30/3', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'DERIVED', sourceColumnNumber: 66, field: 'span30To3' }),
  typedParameter({ code: 'PSD_SSA', displayName: 'Specific surface area', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CORE', defaultVisible: true, sourceColumnNumber: 67, field: 'specificSurfaceArea' }),
  typedParameter({ code: 'PSD_UNIFORMITY', displayName: 'Uniformity', unit: null, unitSource: CONTROLLED_SPEC_PENDING, group: 'CORE', defaultVisible: true, sourceColumnNumber: 68, field: 'uniformity' }),
  typedParameter({ code: 'PSD_D32', displayName: 'D[3,2]', unit: 'µm', unitSource: WORKBOOK_HEADER, group: 'CORE', sourceColumnNumber: 69, field: 'd32Um' }),
];

const sizeCode = (size: PsdDistributionSize): PsdParameterCode =>
  `PSD_SIZE_${size.replace('.', '_')}` as PsdParameterCode;

const DISTRIBUTION_PARAMETERS: PsdParameterDefinition[] =
  PSD_DISTRIBUTION_SIZES.map((sizeUm, index) => {
    const sourceColumnNumber = 19 + index;
    return {
      code: sizeCode(sizeUm),
      displayName: `Distribusi ${sizeUm} µm`,
      unit: '%',
      unitSource: WORKBOOK_HEADER,
      group: 'DISTRIBUTION',
      defaultVisible: false,
      nullable: false,
      sourceColumnNumber,
      sourceColumnLetter: excelColumnLetter(sourceColumnNumber),
      storage: {
        kind: 'RESULT_SIZE',
        sizeUm,
      },
    };
  });

export const PSD_PARAMETER_CATALOG: readonly PsdParameterDefinition[] =
  Object.freeze(
    [...TYPED_PARAMETERS, ...DISTRIBUTION_PARAMETERS].sort(
      (left, right) => left.sourceColumnNumber - right.sourceColumnNumber,
    ),
  );

export const PSD_DEFAULT_PARAMETER_CODES: readonly PsdParameterCode[] =
  Object.freeze(
    PSD_PARAMETER_CATALOG
      .filter(parameter => parameter.defaultVisible)
      .map(parameter => parameter.code),
  );

const PARAMETER_BY_CODE = new Map(
  PSD_PARAMETER_CATALOG.map(parameter => [parameter.code, parameter]),
);

export const getPsdParameterDefinition = (
  code: PsdParameterCode | string,
): PsdParameterDefinition | null => PARAMETER_BY_CODE.get(code as PsdParameterCode) ?? null;

export const getPsdDistributionParameter = (
  sizeUm: PsdDistributionSize,
): PsdParameterDefinition => {
  const parameter = getPsdParameterDefinition(sizeCode(sizeUm));
  if (!parameter) {
    throw new Error(`PSD distribution parameter is not registered: ${sizeUm} µm`);
  }
  return parameter;
};
