import type {
    CementEvaluationConfig,
    CementEvaluationConfigInput,
    CementEvaluationParameterMapping,
    CementEvaluationPsdRecord,
    CementEvaluationProfile,
    CementEvaluationQuery,
    CementEvaluationResponse,
    CementEvaluationTarget,
    CementEvaluationTargetInput,
} from '../../types';
import {
    buildEvaluationRows,
    validateCementEvaluationTarget,
    validateXrdLagConfig,
} from '../domain/cementEvaluation';
import { getProductionDateRangeUtc, shiftDateKey } from '../timeUtils';
import { supabase } from '../supabaseClient';
import { systemService } from './system';
import { PSD_PARAMETER_CATALOG } from '../domain/psdCementAnalysis';

const CALCULATION_VERSION = 'cement-evaluation-m5-psd-v1';

type DatabaseRow = Record<string, any>;

const requireSupabaseEvaluationReader = async (sampleId: string): Promise<void> => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
        throw new Error(
            'Sesi Supabase tidak aktif atau sudah kedaluwarsa. Silakan login ulang untuk memuat evaluasi.',
        );
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (
        authError ||
        !authData.user ||
        authData.user.id !== sessionData.session.user.id
    ) {
        throw new Error(
            'Identitas sesi Supabase tidak dapat diverifikasi. Silakan login ulang untuk memuat evaluasi.',
        );
    }

    const { data: profile, error: profileError } = await supabase
        .from('user_profiles')
        .select('role')
        .eq('id', authData.user.id)
        .maybeSingle();

    if (profileError) {
        throw new Error(`Profil user gagal diverifikasi: ${profileError.message}`);
    }
    if (!profile) {
        throw new Error(
            'Profil database untuk sesi aktif tidak ditemukan. Hubungi admin sebelum memuat evaluasi.',
        );
    }

    const { data: canAccess, error: accessError } = await supabase.rpc(
        'can_access_cement_evaluation_sample',
        { target_sample_id: sampleId },
    );
    if (accessError) {
        throw new Error(`Permission evaluasi gagal diverifikasi: ${accessError.message}`);
    }
    if (canAccess !== true) {
        throw new Error(
            `Akses RLS Evaluasi Mutu Semen ditolak untuk role ${profile.role}. ` +
            'Aktifkan permission analysis.cement_evaluation dan scope plant untuk user sesi ini.',
        );
    }
};

const requireSupabaseConfigManager = async (): Promise<string> => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
        throw new Error(
            'Sesi Supabase tidak aktif atau sudah kedaluwarsa. Silakan login ulang sebelum menyimpan target.',
        );
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (
        authError ||
        !authData.user ||
        authData.user.id !== sessionData.session.user.id
    ) {
        throw new Error(
            'Sesi Supabase tidak dapat diverifikasi. Silakan login ulang sebelum menyimpan target.',
        );
    }

    const { data: profile, error: profileError } = await supabase
        .from('user_profiles')
        .select('role')
        .eq('id', authData.user.id)
        .maybeSingle();

    if (profileError) {
        throw new Error(`Role user gagal diverifikasi: ${profileError.message}`);
    }
    if (!profile || !['admin', 'manager'].includes(profile.role)) {
        throw new Error(
            'Penyimpanan target hanya diizinkan untuk sesi Supabase dengan role admin atau manager.',
        );
    }

    return authData.user.id;
};

const nullableNumber = (value: unknown): number | null =>
    value === null || value === undefined ? null : Number(value);

const psdRecordFromRow = (row: DatabaseRow): CementEvaluationPsdRecord => ({
    id: row.id,
    cementSampleId: row.cement_sample_id,
    sampleDate: row.sample_date,
    metrics: {
        sourceKt3d: nullableNumber(row.source_kt_3d),
        sourceKt7d: nullableNumber(row.source_kt_7d),
        sourceKt28d: nullableNumber(row.source_kt_28d),
        sourceResidue45UmPct: nullableNumber(row.source_residue_45_um_pct),
        sourceBlaine: nullableNumber(row.source_blaine),
        sourceBtl: nullableNumber(row.source_btl),
        sourceLoi: nullableNumber(row.source_loi),
        dx10Um: nullableNumber(row.dx_10_um),
        dx50Um: nullableNumber(row.dx_50_um),
        dx90Um: nullableNumber(row.dx_90_um),
        below3UmPct: nullableNumber(row.below_3_um_pct),
        below30UmPct: nullableNumber(row.below_30_um_pct),
        range3To30FormulaPct: nullableNumber(row.range_3_30_formula_pct),
        above45UmPct: nullableNumber(row.above_45_um_pct),
        span: nullableNumber(row.span),
        weightedResidualPct: nullableNumber(row.weighted_residual_pct),
        d43Um: nullableNumber(row.d_4_3_um),
        laserObscurationPct: nullableNumber(row.laser_obscuration_pct),
        asd3Um: nullableNumber(row.asd_3_um),
        gsd3: nullableNumber(row.gsd_3),
        resultInRange3To30Pct: nullableNumber(row.result_in_range_3_30_pct),
        span30To3: nullableNumber(row.span_30_3),
        specificSurfaceArea: nullableNumber(row.specific_surface_area),
        uniformity: nullableNumber(row.uniformity),
        d32Um: nullableNumber(row.d_3_2_um),
    },
    resultSizes: row.result_sizes ?? {},
    validationIssues: row.validation_issues ?? [],
    sourceSampleName: row.source_sample_name,
    sourceWorkbookName: row.source_workbook_name,
    updatedAt: row.updated_at,
});

const profileFromRow = (row: DatabaseRow): CementEvaluationProfile => ({
    id: row.id,
    cementSampleId: row.cement_sample_id,
    cementSampleName:
        row.cement_sample?.name ??
        row.sample_definitions?.name ??
        row.cement_sample_name ??
        '',
    qaUnit: row.qa_unit,
    xrdSampleId: row.xrd_sample_id,
    timezoneOverride: row.timezone_override,
    xrdLagMethod: row.xrd_lag_method,
    xrdLagConfig: row.xrd_lag_config ?? {},
    isActive: row.is_active,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
});

const parameterMapFromRow = (
    row: DatabaseRow,
): CementEvaluationParameterMapping => ({
    id: row.id,
    profileId: row.profile_id,
    sourceType: row.source_type,
    sourceRole: row.source_role,
    sourceSampleId: row.source_sample_id,
    sourceField: row.source_field,
    sourceParameter: row.source_parameter,
    canonicalCode: row.canonical_code,
    displayName: row.display_name,
    unit: row.unit,
    conversionFactor: Number(row.conversion_factor),
    aggregationMethod: row.aggregation_method,
    validMin: nullableNumber(row.valid_min),
    validMax: nullableNumber(row.valid_max),
    includeZero: row.include_zero,
    isActive: row.is_active,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
});

const targetFromRow = (row: DatabaseRow): CementEvaluationTarget => ({
    id: row.id,
    cementSampleId: row.cement_sample_id,
    canonicalCode: row.canonical_code,
    minValue: nullableNumber(row.min_value),
    maxValue: nullableNumber(row.max_value),
    nominalValue: nullableNumber(row.nominal_value),
    warnMin: nullableNumber(row.warn_min),
    warnMax: nullableNumber(row.warn_max),
    unit: row.unit,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    specificationRef: row.specification_ref,
    approvalStatus: row.approval_status,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
});

const profileToRow = (
    profile: CementEvaluationConfigInput['profile'],
): DatabaseRow => ({
    ...(profile.id ? { id: profile.id } : {}),
    cement_sample_id: profile.cementSampleId,
    qa_unit: profile.qaUnit,
    xrd_sample_id: profile.xrdSampleId,
    timezone_override: profile.timezoneOverride,
    xrd_lag_method: profile.xrdLagMethod,
    xrd_lag_config: profile.xrdLagConfig,
    is_active: profile.isActive,
    effective_from: profile.effectiveFrom,
    effective_to: profile.effectiveTo,
});

const parameterMapToRow = (
    profileId: string,
    mapping: CementEvaluationConfigInput['parameterMap'][number],
): DatabaseRow => ({
    ...(mapping.id ? { id: mapping.id } : {}),
    profile_id: profileId,
    source_type: mapping.sourceType,
    source_role: mapping.sourceRole,
    source_sample_id: mapping.sourceSampleId,
    source_field: mapping.sourceField,
    source_parameter: mapping.sourceParameter,
    canonical_code: mapping.canonicalCode,
    display_name: mapping.displayName,
    unit: mapping.unit,
    conversion_factor: mapping.conversionFactor,
    aggregation_method: mapping.aggregationMethod,
    valid_min: mapping.validMin,
    valid_max: mapping.validMax,
    include_zero: mapping.includeZero,
    is_active: mapping.isActive,
    effective_from: mapping.effectiveFrom,
    effective_to: mapping.effectiveTo,
});

const targetToRow = (
    target: CementEvaluationTargetInput,
    approval: { userId: string | null; timestamp: string },
): DatabaseRow => ({
    ...(target.id ? { id: target.id } : {}),
    cement_sample_id: target.cementSampleId,
    canonical_code: target.canonicalCode,
    min_value: target.minValue,
    max_value: target.maxValue,
    nominal_value: target.nominalValue,
    warn_min: target.warnMin,
    warn_max: target.warnMax,
    unit: target.unit.trim(),
    effective_from: target.effectiveFrom,
    effective_to: target.effectiveTo,
    specification_ref: target.specificationRef.trim(),
    approval_status: target.approvalStatus,
    approved_by:
        target.approvalStatus === 'APPROVED' ? approval.userId : null,
    approved_at:
        target.approvalStatus === 'APPROVED' ? approval.timestamp : null,
});

const assertConfigInput = (input: CementEvaluationConfigInput): void => {
    const { profile } = input;
    if (
        !profile.cementSampleId ||
        !profile.qaUnit.trim() ||
        (
            profile.xrdLagMethod === 'NONE'
                ? profile.xrdSampleId !== null
                : !profile.xrdSampleId
        ) ||
        !profile.effectiveFrom
    ) {
        throw new Error(
            'Sample semen, unit QA, tanggal efektif, dan sumber XRD yang konsisten dengan metode lag wajib diisi.',
        );
    }
    if (profile.effectiveTo && profile.effectiveTo < profile.effectiveFrom) {
        throw new Error('Tanggal akhir profil tidak boleh sebelum tanggal mulai.');
    }
    if (input.parameterMap.length === 0) {
        throw new Error('Konfigurasi evaluasi memerlukan sedikitnya satu parameter mapping.');
    }
    const lagValidation = validateXrdLagConfig(profile);
    if (!lagValidation.valid) {
        throw new Error(lagValidation.issues.join(' '));
    }
};

const loadProfiles = async (
    sampleId: string,
    range?: { startDate: string; endDate: string },
): Promise<CementEvaluationProfile[]> => {
    let query = supabase
        .from('cement_evaluation_profiles')
        .select(`
            *,
            cement_sample:sample_definitions!cement_evaluation_profiles_cement_sample_id_fkey(name)
        `)
        .eq('cement_sample_id', sampleId)
        .eq('is_active', true)
        .order('effective_from', { ascending: false });

    if (range) {
        query = query
            .lte('effective_from', range.endDate)
            .or(`effective_to.is.null,effective_to.gte.${range.startDate}`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(profileFromRow);
};

const loadParameterMap = async (
    profileId: string,
): Promise<CementEvaluationParameterMapping[]> => {
    const { data, error } = await supabase
        .from('cement_evaluation_parameter_map')
        .select('*')
        .eq('profile_id', profileId)
        .order('source_type')
        .order('source_role')
        .order('canonical_code');
    if (error) throw error;
    return (data ?? []).map(parameterMapFromRow);
};

const getConfigForProfile = async (
    profile: CementEvaluationProfile,
): Promise<CementEvaluationConfig> => ({
    profile,
    parameterMap: await loadParameterMap(profile.id),
});

export const cementEvaluationService = {
    getConfig: async (sampleId: string): Promise<CementEvaluationConfig | null> => {
        const [profile] = await loadProfiles(sampleId);
        return profile ? getConfigForProfile(profile) : null;
    },

    saveConfig: async (
        sampleId: string,
        input: CementEvaluationConfigInput,
    ): Promise<CementEvaluationConfig> => {
        assertConfigInput(input);
        if (sampleId !== input.profile.cementSampleId) {
            throw new Error('Sample pada URL dan payload konfigurasi tidak sama.');
        }

        const profileMutation = profileToRow(input.profile);
        const profileQuery = input.profile.id
            ? supabase
                .from('cement_evaluation_profiles')
                .update(profileMutation)
                .eq('id', input.profile.id)
            : supabase.from('cement_evaluation_profiles').insert(profileMutation);
        const { data: profileRow, error: profileError } = await profileQuery
            .select(`
                *,
                cement_sample:sample_definitions!cement_evaluation_profiles_cement_sample_id_fkey(name)
            `)
            .single();
        if (profileError) throw profileError;

        const profile = profileFromRow(profileRow);
        const mapRows = input.parameterMap.map(mapping =>
            parameterMapToRow(profile.id, mapping),
        );
        const { data: savedMapRows, error: mapError } = await supabase
            .from('cement_evaluation_parameter_map')
            .upsert(mapRows)
            .select('id');
        if (mapError) throw mapError;

        const retainedIds = (savedMapRows ?? []).map(row => row.id);
        const { data: existingRows, error: existingError } = await supabase
            .from('cement_evaluation_parameter_map')
            .select('id')
            .eq('profile_id', profile.id)
            .eq('is_active', true);
        if (existingError) throw existingError;

        const retiredIds = (existingRows ?? [])
            .map(row => row.id)
            .filter(id => !retainedIds.includes(id));
        if (retiredIds.length > 0) {
            const { error: retireError } = await supabase
                .from('cement_evaluation_parameter_map')
                .update({ is_active: false })
                .in('id', retiredIds);
            if (retireError) throw retireError;
        }

        return getConfigForProfile(profile);
    },

    getTargets: async (sampleId: string): Promise<CementEvaluationTarget[]> => {
        const { data, error } = await supabase
            .from('cement_evaluation_targets')
            .select('*')
            .eq('cement_sample_id', sampleId)
            .order('canonical_code')
            .order('effective_from', { ascending: false });
        if (error) throw error;
        return (data ?? []).map(targetFromRow);
    },

    saveTargets: async (
        sampleId: string,
        targets: CementEvaluationTargetInput[],
    ): Promise<CementEvaluationTarget[]> => {
        if (targets.some(target => target.cementSampleId !== sampleId)) {
            throw new Error('Sample pada URL dan payload target tidak sama.');
        }

        const [config, existingTargets, authorizedUserId] = await Promise.all([
            cementEvaluationService.getConfig(sampleId),
            cementEvaluationService.getTargets(sampleId),
            requireSupabaseConfigManager(),
        ]);
        const allTargets = [...existingTargets, ...targets];
        for (const target of targets) {
            const parameterUnit = config?.parameterMap.find(
                mapping => mapping.canonicalCode === target.canonicalCode,
            )?.unit;
            const issues = validateCementEvaluationTarget(target, {
                parameterUnit,
                existingTargets: allTargets,
            });
            if (issues.length > 0) {
                throw new Error(issues.map(issue => issue.message).join(' '));
            }
        }

        const timestamp = new Date().toISOString();
        const rows = targets.map(target =>
            targetToRow(target, {
                userId: authorizedUserId,
                timestamp,
            }),
        );
        if (rows.length === 0) return cementEvaluationService.getTargets(sampleId);

        const { data, error } = await supabase.rpc(
            'save_cement_evaluation_targets',
            {
                p_sample_id: sampleId,
                p_targets: rows,
            },
        );
        if (error?.code === '42501') {
            throw new Error(
                `Supabase menolak RPC target (42501): ${error.message}`,
            );
        }
        if (error?.code === 'PGRST202' || error?.code === '42883') {
            throw new Error(
                'RPC save_cement_evaluation_targets belum tersedia pada project Supabase ini. Terapkan migration CEM-EVAL-210 terlebih dahulu.',
            );
        }
        if (error) {
            throw new Error(
                [error.message, error.details, error.hint].filter(Boolean).join(' '),
            );
        }
        return (data ?? []).map(targetFromRow);
    },

    getEvaluation: async (
        query: CementEvaluationQuery,
    ): Promise<CementEvaluationResponse> => {
        if (query.startDate > query.endDate) {
            throw new Error('Tanggal mulai tidak boleh setelah tanggal akhir.');
        }

        await requireSupabaseEvaluationReader(query.sampleId);

        const [profiles, targets, baseTimeSettings] = await Promise.all([
            loadProfiles(query.sampleId, query),
            cementEvaluationService.getTargets(query.sampleId),
            systemService.getTimeSettings(),
        ]);
        const dataAsOf = new Date().toISOString();

        if (profiles.length === 0) {
            throw new Error(
                `Akses RLS telah terverifikasi, tetapi profil evaluasi aktif untuk sample ${query.sampleId} ` +
                `pada ${query.startDate} s.d. ${query.endDate} tidak ditemukan. ` +
                'Periksa project Supabase, status profil, dan effective date.',
            );
        }

        const rowGroups = await Promise.all(
            profiles.map(async profile => {
                const parameterMap = await loadParameterMap(profile.id);
                const segmentStart =
                    profile.effectiveFrom > query.startDate
                        ? profile.effectiveFrom
                        : query.startDate;
                const segmentEnd =
                    profile.effectiveTo && profile.effectiveTo < query.endDate
                        ? profile.effectiveTo
                        : query.endDate;
                const timeSettings = {
                    ...baseTimeSettings,
                    timezone: profile.timezoneOverride ?? baseTimeSettings.timezone,
                };
                const candidateOffsets = profile.xrdLagConfig.candidateDayOffsets ?? [0, -1, -2];
                const earliestOffset = Math.min(0, ...candidateOffsets);
                const sourceStart = shiftDateKey(segmentStart, earliestOffset);
                const dateRange = getProductionDateRangeUtc(sourceStart, segmentEnd, timeSettings);
                const sourceSampleIds = [
                    ...new Set(
                        parameterMap
                            .filter(mapping => mapping.sourceType !== 'PSD')
                            .map(mapping => mapping.sourceSampleId)
                            .filter((id): id is string => Boolean(id)),
                    ),
                ];

                const hasPsdMappings = parameterMap.some(mapping => mapping.sourceType === 'PSD');
                const [analysisResult, labResult, psdResult] = await Promise.all([
                    sourceSampleIds.length === 0
                        ? Promise.resolve({ data: [], error: null })
                        : supabase
                            .from('analysis_records')
                            .select(
                                'sample_definition_id, scheduled_time, values, production_values, created_at',
                            )
                            .in('sample_definition_id', sourceSampleIds)
                            .gte('scheduled_time', dateRange.start.toISOString())
                            .lt('scheduled_time', dateRange.endExclusive.toISOString()),
                    supabase
                        .from('lab_results')
                        .select('date, unit, parameter_uji, value, imported_at')
                        .eq('unit', profile.qaUnit)
                        .gte('date', segmentStart)
                        .lte('date', segmentEnd),
                    hasPsdMappings
                        ? supabase
                            .from('psd_cements_analysis')
                            .select(`
                                id, cement_sample_id, sample_date, source_sample_name,
                                source_workbook_name, validation_issues, source_kt_3d,
                                source_kt_7d, source_kt_28d, source_residue_45_um_pct,
                                source_blaine, source_btl, source_loi, dx_10_um,
                                dx_50_um, dx_90_um, below_3_um_pct, below_30_um_pct,
                                range_3_30_formula_pct, above_45_um_pct, span,
                                weighted_residual_pct, d_4_3_um, laser_obscuration_pct,
                                asd_3_um, gsd_3, result_in_range_3_30_pct, span_30_3,
                                specific_surface_area, uniformity, d_3_2_um, result_sizes,
                                updated_at
                            `)
                            .eq('cement_sample_id', profile.cementSampleId)
                            .eq('record_status', 'ACTIVE')
                            .gte('sample_date', segmentStart)
                            .lte('sample_date', segmentEnd)
                        : Promise.resolve({ data: [], error: null }),
                ]);
                if (analysisResult.error) throw analysisResult.error;
                if (labResult.error) throw labResult.error;
                if (psdResult.error) throw psdResult.error;

                return buildEvaluationRows({
                    profile,
                    parameterMap,
                    targets,
                    analysisRecords: (analysisResult.data ?? []).map(record => ({
                        ...record,
                        updated_at: record.created_at,
                    })),
                    labResults: labResult.data ?? [],
                    psdRecords: (psdResult.data ?? []).map(psdRecordFromRow),
                    timeSettings,
                    startDate: segmentStart,
                    endDate: segmentEnd,
                    dataAsOf,
                });
            }),
        );

        const rows = rowGroups.flat().sort((left, right) =>
            left.productionDate.localeCompare(right.productionDate),
        );
        const psdCodes = new Set(rows.flatMap(row => Object.keys(row.psd)));
        const psdParameters = PSD_PARAMETER_CATALOG.filter(parameter =>
            psdCodes.has(parameter.code),
        );
        return { rows, psdParameters, dataAsOf, calculationVersion: CALCULATION_VERSION };
    },
};
