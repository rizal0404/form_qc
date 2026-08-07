export interface ServerPsdParameterDefinition {
    code: string;
    displayName: string;
    unit: string | null;
    unitSource: 'WORKBOOK_HEADER' | 'CONTROLLED_SPEC_PENDING';
    group: 'CONTEXT' | 'CORE' | 'DISTRIBUTION' | 'DERIVED';
    defaultVisible: boolean;
    nullable: boolean;
    sourceColumnNumber: number;
    sourceColumnLetter: string;
    storage:
        | { kind: 'TYPED_COLUMN'; field: string }
        | { kind: 'RESULT_SIZE'; sizeUm: string };
}

export const SERVER_PSD_DISTRIBUTION_SIZES = [
    '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8',
    '1', '1.5', '2', '2.5', '3', '3.5', '4', '4.5', '5', '7',
    '8', '10', '15', '20', '25', '30', '35', '45', '50', '55',
    '60', '75', '90', '100', '125', '150', '180', '200', '205',
    '210', '215', '220', '225', '250',
] as const;

const excelColumnLetter = (columnNumber: number): string => {
    let remaining = columnNumber;
    let result = '';
    while (remaining > 0) {
        remaining -= 1;
        result = String.fromCharCode(65 + (remaining % 26)) + result;
        remaining = Math.floor(remaining / 26);
    }
    return result;
};

type TypedInput = Omit<ServerPsdParameterDefinition, 'sourceColumnLetter' | 'storage' | 'nullable'> & {
    field: string;
    nullable?: boolean;
};

const typed = (input: TypedInput): ServerPsdParameterDefinition => ({
    code: input.code,
    displayName: input.displayName,
    unit: input.unit,
    unitSource: input.unitSource,
    group: input.group,
    defaultVisible: input.defaultVisible,
    nullable: input.nullable ?? false,
    sourceColumnNumber: input.sourceColumnNumber,
    sourceColumnLetter: excelColumnLetter(input.sourceColumnNumber),
    storage: { kind: 'TYPED_COLUMN', field: input.field },
});

const pending = 'CONTROLLED_SPEC_PENDING' as const;
const workbook = 'WORKBOOK_HEADER' as const;

const typedParameters: ServerPsdParameterDefinition[] = [
    typed({ code: 'PSD_FILE_KT3D', displayName: 'KT 3 Hari (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 3, field: 'sourceKt3d', nullable: true }),
    typed({ code: 'PSD_FILE_KT7D', displayName: 'KT 7 Hari (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 4, field: 'sourceKt7d', nullable: true }),
    typed({ code: 'PSD_FILE_KT28D', displayName: 'KT 28 Hari (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 5, field: 'sourceKt28d', nullable: true }),
    typed({ code: 'PSD_FILE_RESIDUE_45', displayName: 'Residu 45 µm (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 6, field: 'sourceResidue45UmPct', nullable: true }),
    typed({ code: 'PSD_FILE_BLAINE', displayName: 'Blaine (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 7, field: 'sourceBlaine', nullable: true }),
    typed({ code: 'PSD_FILE_BTL', displayName: 'BTL (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 8, field: 'sourceBtl', nullable: true }),
    typed({ code: 'PSD_FILE_LOI', displayName: 'LOI (File PSD)', unit: null, unitSource: pending, group: 'CONTEXT', defaultVisible: false, sourceColumnNumber: 9, field: 'sourceLoi', nullable: true }),
    typed({ code: 'PSD_DX10', displayName: 'Dx10', unit: 'µm', unitSource: workbook, group: 'CORE', defaultVisible: true, sourceColumnNumber: 10, field: 'dx10Um' }),
    typed({ code: 'PSD_DX50', displayName: 'Dx50', unit: 'µm', unitSource: workbook, group: 'CORE', defaultVisible: true, sourceColumnNumber: 11, field: 'dx50Um' }),
    typed({ code: 'PSD_DX90', displayName: 'Dx90', unit: 'µm', unitSource: workbook, group: 'CORE', defaultVisible: true, sourceColumnNumber: 12, field: 'dx90Um' }),
    typed({ code: 'PSD_BELOW_3', displayName: 'Di bawah 3 µm', unit: '%', unitSource: workbook, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 13, field: 'below3UmPct' }),
    typed({ code: 'PSD_BELOW_30', displayName: 'Di bawah 30 µm', unit: '%', unitSource: workbook, group: 'DERIVED', defaultVisible: false, sourceColumnNumber: 14, field: 'below30UmPct' }),
    typed({ code: 'PSD_RANGE_3_30', displayName: 'Rentang 3–30 µm', unit: '%', unitSource: workbook, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 15, field: 'range3To30FormulaPct' }),
    typed({ code: 'PSD_ABOVE_45', displayName: 'Di atas 45 µm', unit: '%', unitSource: workbook, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 16, field: 'above45UmPct' }),
    typed({ code: 'PSD_SPAN', displayName: 'Span', unit: null, unitSource: pending, group: 'DERIVED', defaultVisible: true, sourceColumnNumber: 17, field: 'span' }),
    typed({ code: 'PSD_WEIGHTED_RESIDUAL', displayName: 'Residu tertimbang', unit: '%', unitSource: workbook, group: 'DERIVED', defaultVisible: false, sourceColumnNumber: 18, field: 'weightedResidualPct' }),
    typed({ code: 'PSD_D43', displayName: 'D[4,3]', unit: 'µm', unitSource: workbook, group: 'CORE', defaultVisible: false, sourceColumnNumber: 61, field: 'd43Um' }),
    typed({ code: 'PSD_OBSCURATION', displayName: 'Laser obscuration', unit: '%', unitSource: workbook, group: 'CORE', defaultVisible: false, sourceColumnNumber: 62, field: 'laserObscurationPct' }),
    typed({ code: 'PSD_ASD_3', displayName: 'ASD 3 µm', unit: null, unitSource: pending, group: 'CORE', defaultVisible: false, sourceColumnNumber: 63, field: 'asd3Um' }),
    typed({ code: 'PSD_GSD_3', displayName: 'GSD 3', unit: null, unitSource: pending, group: 'CORE', defaultVisible: false, sourceColumnNumber: 64, field: 'gsd3' }),
    typed({ code: 'PSD_RESULT_IN_RANGE_3_30', displayName: 'Hasil rentang 3–30 µm', unit: '%', unitSource: workbook, group: 'DERIVED', defaultVisible: false, sourceColumnNumber: 65, field: 'resultInRange3To30Pct' }),
    typed({ code: 'PSD_SPAN_30_3', displayName: 'Span 30/3', unit: null, unitSource: pending, group: 'DERIVED', defaultVisible: false, sourceColumnNumber: 66, field: 'span30To3' }),
    typed({ code: 'PSD_SSA', displayName: 'Specific surface area', unit: null, unitSource: pending, group: 'CORE', defaultVisible: true, sourceColumnNumber: 67, field: 'specificSurfaceArea' }),
    typed({ code: 'PSD_UNIFORMITY', displayName: 'Uniformity', unit: null, unitSource: pending, group: 'CORE', defaultVisible: true, sourceColumnNumber: 68, field: 'uniformity' }),
    typed({ code: 'PSD_D32', displayName: 'D[3,2]', unit: 'µm', unitSource: workbook, group: 'CORE', defaultVisible: false, sourceColumnNumber: 69, field: 'd32Um' }),
];

const distributionParameters: ServerPsdParameterDefinition[] =
    SERVER_PSD_DISTRIBUTION_SIZES.map((sizeUm, index) => {
        const sourceColumnNumber = 19 + index;
        return {
            code: `PSD_SIZE_${sizeUm.replace('.', '_')}`,
            displayName: `Distribusi ${sizeUm} µm`,
            unit: '%',
            unitSource: workbook,
            group: 'DISTRIBUTION',
            defaultVisible: false,
            nullable: false,
            sourceColumnNumber,
            sourceColumnLetter: excelColumnLetter(sourceColumnNumber),
            storage: { kind: 'RESULT_SIZE', sizeUm },
        };
    });

export const SERVER_PSD_PARAMETER_CATALOG: readonly ServerPsdParameterDefinition[] =
    Object.freeze(
        [...typedParameters, ...distributionParameters]
            .sort((left, right) => left.sourceColumnNumber - right.sourceColumnNumber),
    );

export const selectServerPsdParameters = (
    parameterCodes: readonly string[] = [],
): ServerPsdParameterDefinition[] => {
    if (parameterCodes.length === 0) return [...SERVER_PSD_PARAMETER_CATALOG];
    const requested = new Set(parameterCodes);
    const selected = SERVER_PSD_PARAMETER_CATALOG.filter(parameter =>
        requested.has(parameter.code),
    );
    if (selected.length !== requested.size) {
        const known = new Set(SERVER_PSD_PARAMETER_CATALOG.map(parameter => parameter.code));
        const unknown = [...requested].filter(code => !known.has(code));
        throw new Error(`Kode parameter PSD tidak dikenal: ${unknown.join(', ')}.`);
    }
    return selected;
};
