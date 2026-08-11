import type {
    PsdAnalysisQuery,
    PsdAnalysisResponse,
    PsdCementAnalysisRow,
    PsdImportCommitInput,
    PsdImportCommitResult,
    PsdImportDryRunInput,
    PsdImportDryRunResult,
    PsdImportExistingRecord,
    PsdParameterDefinition,
    PsdResultSizes,
    PsdValidationIssue,
} from '../../types/psdCementAnalysis';
import {
    assertPsdCommitMatchesDryRun,
    buildPsdImportDryRunFromNormalized,
    hydratePsdRowsWithQaContext,
    normalizePsdAnalysisQuery,
    PSD_QA_CONTEXT_PARAMETERS,
    selectPsdParameters,
    validatePsdImportCommitEnvelope,
    validatePsdImportDryRunInput,
} from '../domain/psdCementAnalysis';
import { supabase } from '../supabaseClient';

type DatabaseRow = Record<string, any>;
const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface VerifiedPsdUser {
    id: string;
    role: string;
    accessRules: Record<string, any>;
}

const relationOne = (value: unknown): DatabaseRow | null => {
    if (Array.isArray(value)) return (value[0] as DatabaseRow | undefined) ?? null;
    return value && typeof value === 'object' ? value as DatabaseRow : null;
};

const dateKey = (value: unknown): string =>
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

const isoTimestamp = (value: unknown): string =>
    value instanceof Date ? value.toISOString() : String(value);

const numberValue = (value: unknown): number => Number(value);
const nullableNumberValue = (value: unknown): number | null =>
    value === null || value === undefined ? null : Number(value);

export const psdAnalysisRowFromDatabase = (row: DatabaseRow): PsdCementAnalysisRow => {
    const cementSample = relationOne(row.cement_sample ?? row.sample_definitions);
    const subUnit = relationOne(cementSample?.sub_unit ?? cementSample?.sub_units);
    const unit = relationOne(subUnit?.unit ?? subUnit?.units);
    const plant = relationOne(unit?.plant ?? unit?.plants);
    return {
        id: row.id,
        cementSampleId: row.cement_sample_id,
        cementSampleName: cementSample?.name ?? row.cement_sample_name ?? '',
        plantId: plant?.id ?? row.plant_id ?? '',
        plantName: plant?.name ?? row.plant_name ?? '',
        sampleDate: dateKey(row.sample_date),
        sourceDay: numberValue(row.source_day),
        sourceSampleName: row.source_sample_name,
        normalizedSampleName: row.normalized_sample_name,
        sourceSheetName: row.source_sheet_name,
        sourceExcelRow: numberValue(row.source_excel_row),
        sourceWorkbookName: row.source_workbook_name,
        sourceFileSha256: row.source_file_sha256,
        recordHash: row.record_hash,
        sourceKt3d: nullableNumberValue(row.source_kt_3d),
        sourceKt7d: nullableNumberValue(row.source_kt_7d),
        sourceKt28d: nullableNumberValue(row.source_kt_28d),
        sourceResidue45UmPct: nullableNumberValue(row.source_residue_45_um_pct),
        sourceBlaine: nullableNumberValue(row.source_blaine),
        sourceBtl: nullableNumberValue(row.source_btl),
        sourceLoi: nullableNumberValue(row.source_loi),
        dx10Um: numberValue(row.dx_10_um),
        dx50Um: numberValue(row.dx_50_um),
        dx90Um: numberValue(row.dx_90_um),
        below3UmPct: numberValue(row.below_3_um_pct),
        below30UmPct: numberValue(row.below_30_um_pct),
        range3To30FormulaPct: numberValue(row.range_3_30_formula_pct),
        above45UmPct: numberValue(row.above_45_um_pct),
        span: numberValue(row.span),
        weightedResidualPct: numberValue(row.weighted_residual_pct),
        d43Um: numberValue(row.d_4_3_um),
        laserObscurationPct: numberValue(row.laser_obscuration_pct),
        asd3Um: numberValue(row.asd_3_um),
        gsd3: numberValue(row.gsd_3),
        resultInRange3To30Pct: numberValue(row.result_in_range_3_30_pct),
        span30To3: numberValue(row.span_30_3),
        specificSurfaceArea: numberValue(row.specific_surface_area),
        uniformity: numberValue(row.uniformity),
        d32Um: numberValue(row.d_3_2_um),
        resultSizes: (row.result_sizes ?? {}) as PsdResultSizes,
        validationIssues: (row.validation_issues ?? []) as PsdValidationIssue[],
        recordStatus: row.record_status,
        supersedesId: row.supersedes_id,
        supersededById: row.superseded_by_id,
        createdAt: isoTimestamp(row.created_at),
        updatedAt: isoTimestamp(row.updated_at),
        createdBy: row.created_by,
        updatedBy: row.updated_by,
        qaContext: {},
    };
};

const hydrateReportRowsWithQa = async (
    rows: PsdCementAnalysisRow[],
): Promise<PsdCementAnalysisRow[]> => {
    if (rows.length === 0) return rows;
    const units = [...new Set(rows.map(row => row.cementSampleName).filter(Boolean))];
    const dates = rows.map(row => row.sampleDate).sort();
    if (units.length === 0) return hydratePsdRowsWithQaContext(rows, []);

    const { data, error } = await supabase
        .from('lab_results')
        .select('date,unit,parameter_uji,value,imported_at')
        .in('unit', units)
        .in('parameter_uji', [...PSD_QA_CONTEXT_PARAMETERS])
        .gte('date', dates[0])
        .lte('date', dates[dates.length - 1]);
    if (error) {
        throw new Error(`Konteks QA lab_results gagal dimuat: ${error.message}`);
    }
    return hydratePsdRowsWithQaContext(rows, data ?? []);
};

const existingRecordFromDatabase = (row: DatabaseRow): PsdImportExistingRecord => ({
    id: row.id,
    cementSampleId: row.cement_sample_id,
    sampleDate: dateKey(row.sample_date),
    sourceSampleName: row.source_sample_name,
    sourceFileSha256: row.source_file_sha256,
    sourceSheetName: row.source_sheet_name,
    sourceExcelRow: Number(row.source_excel_row),
    recordHash: row.record_hash,
    recordStatus: row.record_status,
});

const featureEnabled = (rules: Record<string, any>): boolean => {
    const value = rules?.permissions?.analysis?.psd_analysis;
    return value === true || (typeof value === 'string' && value.toLowerCase() === 'true');
};

const requireVerifiedPsdUser = async (managerOnly = false): Promise<VerifiedPsdUser> => {
    if (!supabase) {
        throw new Error('Supabase provider tidak dikonfigurasi pada deployment ini.');
    }
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
        throw new Error('Sesi Supabase tidak aktif atau sudah kedaluwarsa. Silakan login ulang.');
    }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (
        authError
        || !authData.user
        || authData.user.id !== sessionData.session.user.id
    ) {
        throw new Error('Identitas sesi Supabase tidak dapat diverifikasi. Silakan login ulang.');
    }
    const { data: profile, error: profileError } = await supabase
        .from('user_profiles')
        .select('role, access_rules')
        .eq('id', authData.user.id)
        .maybeSingle();
    if (profileError) throw new Error(`Profil user gagal diverifikasi: ${profileError.message}`);
    if (!profile) throw new Error('Profil database untuk sesi aktif tidak ditemukan.');

    const role = String(profile.role ?? '').trim().toLowerCase();
    const accessRules = (profile.access_rules ?? {}) as Record<string, any>;
    if (managerOnly && !['admin', 'manager'].includes(role)) {
        throw new Error('Import PSD hanya diizinkan untuk role admin atau manager.');
    }
    if (role !== 'admin' && !featureEnabled(accessRules)) {
        throw new Error(
            'Akses PSD Analysis ditolak. Aktifkan permission analysis.psd_analysis untuk user ini.',
        );
    }
    return { id: authData.user.id, role, accessRules };
};

const assertSupabaseSampleAccess = async (
    sampleIds: readonly string[],
    managerOnly = false,
): Promise<void> => {
    const rpcName = managerOnly
        ? 'can_manage_psd_cement_sample'
        : 'can_access_psd_cement_sample';
    const results = await Promise.all(sampleIds.map(sampleId =>
        supabase.rpc(rpcName, { target_sample_id: sampleId }),
    ));
    const failure = results.find(result => result.error || result.data !== true);
    if (failure?.error) {
        throw new Error(`Permission/scope PSD gagal diverifikasi: ${failure.error.message}`);
    }
    if (failure) {
        throw new Error('Sample PSD berada di luar permission atau scope plant user.');
    }
};

const PSD_REPORT_SELECT = `
    *,
    cement_sample:sample_definitions!psd_cements_analysis_cement_sample_id_fkey!inner(
        name,
        sub_unit:sub_units!inner(
            unit:units!inner(
                plant:plants!inner(id,name),
                plant_id
            )
        )
    )
`;

const loadExistingRecords = async (
    input: PsdImportDryRunInput,
): Promise<PsdImportExistingRecord[]> => {
    const sampleIds = [...new Set(input.rows.map(row => row.cementSampleId))];
    const dates = input.rows.map(row => row.sampleDate).sort();
    const columns = [
        'id',
        'cement_sample_id',
        'sample_date',
        'source_sample_name',
        'source_file_sha256',
        'source_sheet_name',
        'source_excel_row',
        'record_hash',
        'record_status',
    ].join(',');
    const [businessResult, sourceResult] = await Promise.all([
        supabase
            .from('psd_cements_analysis')
            .select(columns)
            .eq('record_status', 'ACTIVE')
            .in('cement_sample_id', sampleIds)
            .gte('sample_date', dates[0])
            .lte('sample_date', dates[dates.length - 1]),
        supabase
            .from('psd_cements_analysis')
            .select(columns)
            .eq('record_status', 'ACTIVE')
            .eq('source_file_sha256', input.sourceFileSha256),
    ]);
    if (businessResult.error) throw businessResult.error;
    if (sourceResult.error) throw sourceResult.error;
    const rows = [...(businessResult.data ?? []), ...(sourceResult.data ?? [])]
        .map(existingRecordFromDatabase);
    return [...new Map(rows.map(row => [row.id, row])).values()];
};

const buildAuthorizedDryRun = async (
    rawInput: PsdImportDryRunInput,
): Promise<PsdImportDryRunResult> => {
    const input = validatePsdImportDryRunInput(rawInput);
    await requireVerifiedPsdUser(true);
    const sampleIds = [...new Set(input.rows.map(row => row.cementSampleId))];
    await assertSupabaseSampleAccess(sampleIds, true);
    return buildPsdImportDryRunFromNormalized(input, await loadExistingRecords(input));
};

const findVisibleImportBatch = async (
    sourceFileSha256: string,
): Promise<DatabaseRow | null> => {
    const { data, error } = await supabase
        .from('psd_cement_import_batches')
        .select('id, committed_at, inserted_count, skipped_count, superseded_count')
        .eq('source_file_sha256', sourceFileSha256)
        .maybeSingle();
    if (error) throw error;
    return data;
};

const formatSupabaseMutationError = (error: any): Error => {
    if (error?.code === '42501') {
        return new Error(`Supabase menolak import PSD (42501): ${error.message}`);
    }
    if (error?.code === 'PGRST202' || error?.code === '42883') {
        return new Error(
            'RPC commit_psd_cement_import belum tersedia. Terapkan migration PSD M2 pada environment yang diotorisasi.',
        );
    }
    return new Error([error?.message, error?.details, error?.hint].filter(Boolean).join(' '));
};

export const psdCementAnalysisService = {
    getReport: async (rawQuery: PsdAnalysisQuery): Promise<PsdAnalysisResponse> => {
        const query = normalizePsdAnalysisQuery(rawQuery);
        await requireVerifiedPsdUser();
        if (query.cementSampleIds.length > 0) {
            await assertSupabaseSampleAccess(query.cementSampleIds);
        }

        let reportQuery: any = supabase
            .from('psd_cements_analysis')
            .select(PSD_REPORT_SELECT, { count: 'exact' })
            .eq('record_status', 'ACTIVE')
            .gte('sample_date', query.startDate)
            .lte('sample_date', query.endDate);
        if (query.cementSampleIds.length > 0) {
            reportQuery = reportQuery.in('cement_sample_id', query.cementSampleIds);
        }
        if (query.plantIds.length > 0) {
            reportQuery = reportQuery.in(
                'cement_sample.sub_unit.unit.plant_id',
                query.plantIds,
            );
        }
        if (query.sourceSampleName) {
            reportQuery = reportQuery.ilike(
                'source_sample_name',
                `%${query.sourceSampleName.replace(/[\\%_]/g, '\\$&')}%`,
            );
        }
        if (query.issueSeverity && query.issueSeverity !== 'ANY') {
            reportQuery = reportQuery.contains('validation_issues', [
                { severity: query.issueSeverity },
            ]);
        }
        reportQuery = reportQuery
            .order('sample_date', { ascending: query.sort === 'SAMPLE_DATE_ASC' })
            .order('source_sheet_name')
            .order('source_excel_row')
            .range(
                (query.page - 1) * query.pageSize,
                query.page * query.pageSize - 1,
            );

        const { data, error, count } = await reportQuery;
        if (error) throw error;
        const rows = await hydrateReportRowsWithQa(
            (data ?? []).map(psdAnalysisRowFromDatabase),
        );
        return {
            rows,
            parameters: selectPsdParameters(query.parameterCodes),
            totalCount: count ?? 0,
            page: query.page,
            pageSize: query.pageSize,
            dataAsOf: new Date().toISOString(),
        };
    },

    getParameters: async (sampleId?: string): Promise<PsdParameterDefinition[]> => {
        await requireVerifiedPsdUser();
        if (sampleId) {
            if (!UUID_PATTERN.test(sampleId)) throw new Error('sampleId PSD tidak valid.');
            await assertSupabaseSampleAccess([sampleId]);
        }
        return selectPsdParameters();
    },

    dryRunImport: buildAuthorizedDryRun,

    commitImport: async (
        input: PsdImportCommitInput,
    ): Promise<PsdImportCommitResult> => {
        validatePsdImportCommitEnvelope(input);
        const payload = input.payload;
        await requireVerifiedPsdUser(true);
        const sampleIds = [...new Set(payload.rows.map(row => row.cementSampleId))];
        await assertSupabaseSampleAccess(sampleIds, true);
        const existingBatch = await findVisibleImportBatch(input.sourceFileSha256);
        if (existingBatch) {
            return {
                importBatchId: existingBatch.id,
                committedAt: existingBatch.committed_at,
                insertedCount: Number(existingBatch.inserted_count),
                skippedCount: Number(existingBatch.skipped_count),
                supersededCount: Number(existingBatch.superseded_count),
                wasNoOp: true,
            };
        }
        const dryRun = await buildPsdImportDryRunFromNormalized(
            payload,
            await loadExistingRecords(payload),
        );
        assertPsdCommitMatchesDryRun(input, dryRun);
        const { data, error } = await supabase.rpc('commit_psd_cement_import', {
            p_payload: input,
        });
        if (error) throw formatSupabaseMutationError(error);
        const result = data as DatabaseRow;
        return {
            importBatchId: result.importBatchId,
            committedAt: result.committedAt,
            insertedCount: Number(result.insertedCount),
            skippedCount: Number(result.skippedCount),
            supersededCount: Number(result.supersededCount),
            wasNoOp: Boolean(result.wasNoOp),
        };
    },
};
