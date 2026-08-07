import { pool, queryAll, queryOne } from '../config/database';
import {
    AnalysisRecord,
    buildEvaluationRows,
    CementEvaluationMapping,
    CementEvaluationProfile,
    CementEvaluationTarget,
    getProductionDateRangeUtc,
    LabResult,
    PsdEvaluationRecord,
    shiftDateKey,
    TimeSettings,
    validateXrdLagConfig,
    validateTarget,
} from './cementEvaluationEngine';
import {
    SERVER_PSD_PARAMETER_CATALOG,
    type ServerPsdParameterDefinition,
} from './psdParameterCatalog';

const CALCULATION_VERSION = 'cement-evaluation-m5-psd-v1';

type DatabaseRow = Record<string, any>;

export interface CementEvaluationConfig {
    profile: CementEvaluationProfile;
    parameterMap: CementEvaluationMapping[];
}

export interface CementEvaluationConfigInput {
    profile: Omit<CementEvaluationProfile, 'cementSampleName'>;
    parameterMap: CementEvaluationMapping[];
}

function dateKey(value: string | Date | null): string | null {
    if (value === null) return null;
    return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function nullableNumber(value: unknown): number | null {
    return value === null || value === undefined ? null : Number(value);
}

function psdRecordFromRow(row: DatabaseRow): PsdEvaluationRecord {
    return {
        id: row.id,
        cementSampleId: row.cement_sample_id,
        sampleDate: dateKey(row.sample_date)!,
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
        updatedAt: row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : String(row.updated_at),
    };
}

function profileFromRow(row: DatabaseRow): CementEvaluationProfile {
    return {
        id: row.id,
        cementSampleId: row.cement_sample_id,
        cementSampleName: row.cement_sample_name ?? '',
        qaUnit: row.qa_unit,
        xrdSampleId: row.xrd_sample_id,
        timezoneOverride: row.timezone_override,
        xrdLagMethod: row.xrd_lag_method,
        xrdLagConfig: row.xrd_lag_config ?? {},
        isActive: row.is_active,
        effectiveFrom: dateKey(row.effective_from)!,
        effectiveTo: dateKey(row.effective_to),
    };
}

function mappingFromRow(row: DatabaseRow): CementEvaluationMapping {
    return {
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
        effectiveFrom: dateKey(row.effective_from)!,
        effectiveTo: dateKey(row.effective_to),
    };
}

function targetFromRow(row: DatabaseRow): CementEvaluationTarget {
    return {
        id: row.id,
        cementSampleId: row.cement_sample_id,
        canonicalCode: row.canonical_code,
        minValue: nullableNumber(row.min_value),
        maxValue: nullableNumber(row.max_value),
        nominalValue: nullableNumber(row.nominal_value),
        warnMin: nullableNumber(row.warn_min),
        warnMax: nullableNumber(row.warn_max),
        unit: row.unit,
        effectiveFrom: dateKey(row.effective_from)!,
        effectiveTo: dateKey(row.effective_to),
        specificationRef: row.specification_ref,
        approvalStatus: row.approval_status,
        approvedBy: row.approved_by,
        approvedAt: row.approved_at instanceof Date
            ? row.approved_at.toISOString()
            : row.approved_at,
    };
}

async function loadProfiles(
    sampleId: string,
    range?: { startDate: string; endDate: string },
): Promise<CementEvaluationProfile[]> {
    const parameters: any[] = [sampleId];
    let rangeSql = '';
    if (range) {
        parameters.push(range.endDate, range.startDate);
        rangeSql = `
          AND profile.effective_from <= $2::date
          AND (profile.effective_to IS NULL OR profile.effective_to >= $3::date)`;
    }
    const rows = await queryAll<DatabaseRow>(
        `SELECT profile.*, sample.name AS cement_sample_name
         FROM cement_evaluation_profiles profile
         JOIN sample_definitions sample ON sample.id = profile.cement_sample_id
         WHERE profile.cement_sample_id = $1
           AND profile.is_active = true
           ${rangeSql}
         ORDER BY profile.effective_from DESC`,
        parameters,
    );
    return rows.map(profileFromRow);
}

async function loadMappings(profileId: string): Promise<CementEvaluationMapping[]> {
    const rows = await queryAll<DatabaseRow>(
        `SELECT *
         FROM cement_evaluation_parameter_map
         WHERE profile_id = $1
         ORDER BY source_type, source_role, canonical_code`,
        [profileId],
    );
    return rows.map(mappingFromRow);
}

export async function getCementEvaluationConfig(
    sampleId: string,
): Promise<CementEvaluationConfig | null> {
    const [profile] = await loadProfiles(sampleId);
    if (!profile) return null;
    return { profile, parameterMap: await loadMappings(profile.id) };
}

function assertConfigInput(sampleId: string, input: CementEvaluationConfigInput): void {
    if (!input?.profile || !Array.isArray(input.parameterMap)) {
        throw new Error('Payload konfigurasi evaluasi tidak valid.');
    }
    if (input.profile.cementSampleId !== sampleId) {
        throw new Error('Sample pada URL dan payload konfigurasi tidak sama.');
    }
    if (
        !input.profile.qaUnit?.trim() ||
        (
            input.profile.xrdLagMethod === 'NONE'
                ? input.profile.xrdSampleId !== null
                : !input.profile.xrdSampleId
        ) ||
        !input.profile.effectiveFrom
    ) {
        throw new Error(
            'Unit QA, tanggal efektif, dan sumber XRD yang konsisten dengan metode lag wajib diisi.',
        );
    }
    if (
        input.profile.effectiveTo &&
        input.profile.effectiveTo < input.profile.effectiveFrom
    ) {
        throw new Error('Tanggal akhir profil tidak boleh sebelum tanggal mulai.');
    }
    if (input.parameterMap.length === 0) {
        throw new Error('Konfigurasi evaluasi memerlukan sedikitnya satu parameter mapping.');
    }
    const lagValidation = validateXrdLagConfig(input.profile);
    if (!lagValidation.valid) {
        throw new Error(lagValidation.issues.join(' '));
    }
}

export async function saveCementEvaluationConfig(
    sampleId: string,
    input: CementEvaluationConfigInput,
    actorUserId: string,
): Promise<CementEvaluationConfig> {
    assertConfigInput(sampleId, input);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const profileValues = [
            sampleId,
            input.profile.qaUnit.trim(),
            input.profile.xrdSampleId,
            input.profile.timezoneOverride,
            input.profile.xrdLagMethod,
            JSON.stringify(input.profile.xrdLagConfig ?? {}),
            input.profile.isActive,
            input.profile.effectiveFrom,
            input.profile.effectiveTo,
            actorUserId,
        ];
        let profileRow: DatabaseRow;
        if (input.profile.id) {
            const result = await client.query<DatabaseRow>(
                `UPDATE cement_evaluation_profiles
                 SET qa_unit = $2,
                     xrd_sample_id = $3,
                     timezone_override = $4,
                     xrd_lag_method = $5,
                     xrd_lag_config = $6::jsonb,
                     is_active = $7,
                     effective_from = $8::date,
                     effective_to = $9::date,
                     updated_by = $10,
                     updated_at = NOW()
                 WHERE id = $11 AND cement_sample_id = $1
                 RETURNING *`,
                [...profileValues, input.profile.id],
            );
            if (!result.rows[0]) throw new Error('Profil evaluasi tidak ditemukan.');
            profileRow = result.rows[0];
        } else {
            const result = await client.query<DatabaseRow>(
                `INSERT INTO cement_evaluation_profiles (
                    cement_sample_id, qa_unit, xrd_sample_id, timezone_override,
                    xrd_lag_method, xrd_lag_config, is_active, effective_from,
                    effective_to, created_by, updated_by
                 )
                 VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::date, $9::date, $10, $10)
                 RETURNING *`,
                profileValues,
            );
            profileRow = result.rows[0];
        }

        const retainedIds: string[] = [];
        for (const mapping of input.parameterMap) {
            const values = [
                profileRow.id,
                mapping.sourceType,
                mapping.sourceRole,
                mapping.sourceSampleId,
                mapping.sourceField,
                mapping.sourceParameter.trim(),
                mapping.canonicalCode.trim(),
                mapping.displayName.trim(),
                mapping.unit?.trim() || null,
                mapping.conversionFactor,
                mapping.aggregationMethod,
                mapping.validMin,
                mapping.validMax,
                mapping.includeZero,
                mapping.isActive,
                mapping.effectiveFrom,
                mapping.effectiveTo,
                actorUserId,
            ];
            const result = mapping.id
                ? await client.query<{ id: string }>(
                    `UPDATE cement_evaluation_parameter_map
                     SET source_type = $2, source_role = $3, source_sample_id = $4,
                         source_field = $5, source_parameter = $6, canonical_code = $7,
                         display_name = $8, unit = $9, conversion_factor = $10,
                         aggregation_method = $11, valid_min = $12, valid_max = $13,
                         include_zero = $14, is_active = $15, effective_from = $16::date,
                         effective_to = $17::date, updated_by = $18, updated_at = NOW()
                     WHERE id = $19 AND profile_id = $1
                     RETURNING id`,
                    [...values, mapping.id],
                )
                : await client.query<{ id: string }>(
                    `INSERT INTO cement_evaluation_parameter_map (
                        profile_id, source_type, source_role, source_sample_id,
                        source_field, source_parameter, canonical_code, display_name,
                        unit, conversion_factor, aggregation_method, valid_min, valid_max,
                        include_zero, is_active, effective_from, effective_to,
                        created_by, updated_by
                     )
                     VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
                        $14, $15, $16::date, $17::date, $18, $18
                     )
                     RETURNING id`,
                    values,
                );
            if (!result.rows[0]) throw new Error(`Parameter mapping ${mapping.id} tidak ditemukan.`);
            retainedIds.push(result.rows[0].id);
        }

        await client.query(
            `UPDATE cement_evaluation_parameter_map
             SET is_active = false, updated_by = $2, updated_at = NOW()
             WHERE profile_id = $1
               AND is_active = true
               AND NOT (id = ANY($3::uuid[]))`,
            [profileRow.id, actorUserId, retainedIds],
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    const saved = await getCementEvaluationConfig(sampleId);
    if (!saved) throw new Error('Konfigurasi evaluasi gagal dimuat setelah disimpan.');
    return saved;
}

export async function getCementEvaluationTargets(
    sampleId: string,
): Promise<CementEvaluationTarget[]> {
    const rows = await queryAll<DatabaseRow>(
        `SELECT *
         FROM cement_evaluation_targets
         WHERE cement_sample_id = $1
         ORDER BY canonical_code, effective_from DESC`,
        [sampleId],
    );
    return rows.map(targetFromRow);
}

export async function saveCementEvaluationTargets(
    sampleId: string,
    targets: CementEvaluationTarget[],
    actorUserId: string,
): Promise<CementEvaluationTarget[]> {
    if (!Array.isArray(targets)) throw new Error('Payload targets harus berupa array.');
    if (targets.some(target => target.cementSampleId !== sampleId)) {
        throw new Error('Sample pada URL dan payload target tidak sama.');
    }
    const [config, existing] = await Promise.all([
        getCementEvaluationConfig(sampleId),
        getCementEvaluationTargets(sampleId),
    ]);
    const allTargets = [...existing, ...targets];
    for (const target of targets) {
        const unit = config?.parameterMap.find(
            mapping => mapping.canonicalCode === target.canonicalCode,
        )?.unit;
        const errors = validateTarget(target, unit, allTargets);
        if (errors.length > 0) throw new Error(errors.join(' '));
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        for (const target of targets) {
            const approved = target.approvalStatus === 'APPROVED';
            const values = [
                sampleId,
                target.canonicalCode.trim(),
                target.minValue,
                target.maxValue,
                target.nominalValue,
                target.warnMin,
                target.warnMax,
                target.unit.trim(),
                target.effectiveFrom,
                target.effectiveTo,
                target.specificationRef.trim(),
                target.approvalStatus,
                approved ? actorUserId : null,
                approved ? new Date().toISOString() : null,
                actorUserId,
            ];
            if (target.id) {
                const result = await client.query(
                    `UPDATE cement_evaluation_targets
                     SET canonical_code = $2, min_value = $3, max_value = $4,
                         nominal_value = $5, warn_min = $6, warn_max = $7, unit = $8,
                         effective_from = $9::date, effective_to = $10::date,
                         specification_ref = $11, approval_status = $12,
                         approved_by = $13, approved_at = $14,
                         updated_by = $15, updated_at = NOW()
                     WHERE id = $16 AND cement_sample_id = $1
                     RETURNING id`,
                    [...values, target.id],
                );
                if (!result.rows[0]) throw new Error(`Target ${target.id} tidak ditemukan.`);
            } else {
                await client.query(
                    `INSERT INTO cement_evaluation_targets (
                        cement_sample_id, canonical_code, min_value, max_value,
                        nominal_value, warn_min, warn_max, unit, effective_from,
                        effective_to, specification_ref, approval_status,
                        approved_by, approved_at, created_by, updated_by
                     )
                     VALUES (
                        $1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::date,
                        $11, $12, $13, $14, $15, $15
                     )`,
                    values,
                );
            }
        }
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
    return getCementEvaluationTargets(sampleId);
}

async function getTimeSettings(): Promise<TimeSettings> {
    const rows = await queryAll<{ key: string; value: string }>(
        `SELECT key, value
         FROM app_settings
         WHERE key = ANY($1::text[])`,
        [['timezone', 'day_changeover_time']],
    );
    const settings = Object.fromEntries(rows.map(row => [row.key, row.value]));
    return {
        timezone: settings.timezone || 'UTC',
        day_changeover_time: settings.day_changeover_time || '00:00',
    };
}

export async function getCementEvaluation(
    sampleId: string,
    startDate: string,
    endDate: string,
): Promise<{ rows: Array<Record<string, any>>; psdParameters: ServerPsdParameterDefinition[]; dataAsOf: string; calculationVersion: string }> {
    const [profiles, targets, baseTimeSettings] = await Promise.all([
        loadProfiles(sampleId, { startDate, endDate }),
        getCementEvaluationTargets(sampleId),
        getTimeSettings(),
    ]);
    const dataAsOf = new Date().toISOString();
    const rowGroups = await Promise.all(profiles.map(async profile => {
        const mappings = await loadMappings(profile.id);
        const segmentStart = profile.effectiveFrom > startDate ? profile.effectiveFrom : startDate;
        const segmentEnd = profile.effectiveTo && profile.effectiveTo < endDate
            ? profile.effectiveTo
            : endDate;
        const settings = {
            ...baseTimeSettings,
            timezone: profile.timezoneOverride ?? baseTimeSettings.timezone,
        };
        const offsets = profile.xrdLagConfig.candidateDayOffsets ?? [0, -1, -2];
        const sourceStart = shiftDateKey(segmentStart, Math.min(0, ...offsets));
        const range = getProductionDateRangeUtc(sourceStart, segmentEnd, settings);
        const sourceSampleIds = [
            ...new Set(
                mappings
                    .filter(mapping => mapping.sourceType !== 'PSD')
                    .map(mapping => mapping.sourceSampleId)
                    .filter((id): id is string => Boolean(id)),
            ),
        ];
        const analysisRecords = sourceSampleIds.length === 0
            ? []
            : await queryAll<AnalysisRecord>(
                `SELECT sample_definition_id, scheduled_time, values,
                        production_values, created_at
                 FROM analysis_records
                 WHERE sample_definition_id = ANY($1::uuid[])
                   AND scheduled_time >= $2
                   AND scheduled_time < $3
                 ORDER BY scheduled_time`,
                [sourceSampleIds, range.start, range.endExclusive],
            );
        const labResults = await queryAll<LabResult>(
            `SELECT date, unit, parameter_uji, value, imported_at
             FROM lab_results
             WHERE unit = $1
               AND date >= $2::date
               AND date <= $3::date
             ORDER BY date, imported_at`,
            [profile.qaUnit, segmentStart, segmentEnd],
        );
        const psdRecords = mappings.some(mapping => mapping.sourceType === 'PSD')
            ? await queryAll<DatabaseRow>(
                `SELECT id, cement_sample_id, sample_date, source_sample_name,
                        source_workbook_name, validation_issues, source_kt_3d,
                        source_kt_7d, source_kt_28d, source_residue_45_um_pct,
                        source_blaine, source_btl, source_loi, dx_10_um,
                        dx_50_um, dx_90_um, below_3_um_pct, below_30_um_pct,
                        range_3_30_formula_pct, above_45_um_pct, span,
                        weighted_residual_pct, d_4_3_um, laser_obscuration_pct,
                        asd_3_um, gsd_3, result_in_range_3_30_pct, span_30_3,
                        specific_surface_area, uniformity, d_3_2_um,
                        result_sizes, updated_at
                 FROM psd_cements_analysis
                 WHERE cement_sample_id = $1
                   AND record_status = 'ACTIVE'
                   AND sample_date >= $2::date
                   AND sample_date <= $3::date
                 ORDER BY sample_date, updated_at`,
                [profile.cementSampleId, segmentStart, segmentEnd],
            )
            : [];
        return buildEvaluationRows({
            profile,
            parameterMap: mappings,
            targets,
            analysisRecords,
            labResults,
            psdRecords: psdRecords.map(psdRecordFromRow),
            timeSettings: settings,
            startDate: segmentStart,
            endDate: segmentEnd,
            dataAsOf,
        });
    }));
    const rows = rowGroups.flat().sort((left, right) =>
            String(left.productionDate).localeCompare(String(right.productionDate)),
        );
    const psdCodes = new Set(rows.flatMap(row => Object.keys(row.psd ?? {})));
    return {
        rows,
        psdParameters: SERVER_PSD_PARAMETER_CATALOG.filter(parameter =>
            psdCodes.has(parameter.code),
        ),
        dataAsOf,
        calculationVersion: CALCULATION_VERSION,
    };
}
