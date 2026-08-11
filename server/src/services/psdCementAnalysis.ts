import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, queryAll } from '../config/database';
import type { UserAuthorization } from '../middleware/auth';
import {
    SERVER_PSD_DISTRIBUTION_SIZES,
    selectServerPsdParameters,
    type ServerPsdParameterDefinition,
} from './psdParameterCatalog';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 366;
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const MAX_IMPORT_ROWS = 5_000;

const METRIC_FIELDS = [
    'sourceKt3d', 'sourceKt7d', 'sourceKt28d', 'sourceResidue45UmPct',
    'sourceBlaine', 'sourceBtl', 'sourceLoi', 'dx10Um', 'dx50Um',
    'dx90Um', 'below3UmPct', 'below30UmPct', 'range3To30FormulaPct',
    'above45UmPct', 'span', 'weightedResidualPct', 'd43Um',
    'laserObscurationPct', 'asd3Um', 'gsd3', 'resultInRange3To30Pct',
    'span30To3', 'specificSurfaceArea', 'uniformity', 'd32Um',
] as const;

const NULLABLE_METRIC_FIELDS = new Set<string>([
    'sourceKt3d', 'sourceKt7d', 'sourceKt28d', 'sourceResidue45UmPct',
    'sourceBlaine', 'sourceBtl', 'sourceLoi',
]);

type DatabaseRow = Record<string, any>;
type ValidationSeverity = 'WARNING' | 'ERROR';
type RecordStatus = 'ACTIVE' | 'SUPERSEDED';
type ReviewAction = 'INSERT' | 'SKIP_IDENTICAL' | 'REJECT' | 'CONFLICT';

export class PsdValidationError extends Error {}
export class PsdAuthorizationError extends Error {}
export class PsdConflictError extends Error {}

export interface PsdAuthorizationContext {
    userId: string;
    role: string;
    accessRules: Record<string, any>;
}

export interface ServerPsdAnalysisQuery {
    plantIds?: string[];
    cementSampleIds?: string[];
    startDate: string;
    endDate: string;
    sourceSampleName?: string;
    issueSeverity?: ValidationSeverity | 'ANY';
    parameterCodes?: string[];
    page?: number;
    pageSize?: number;
    sort?: 'SAMPLE_DATE_ASC' | 'SAMPLE_DATE_DESC';
}

interface NormalizedServerPsdAnalysisQuery extends ServerPsdAnalysisQuery {
    plantIds: string[];
    cementSampleIds: string[];
    parameterCodes: string[];
    page: number;
    pageSize: number;
    sort: 'SAMPLE_DATE_ASC' | 'SAMPLE_DATE_DESC';
}

interface ValidationIssue {
    code: string;
    severity: ValidationSeverity;
    message: string;
    sourceSheetName?: string;
    sourceExcelRow?: number;
    [key: string]: unknown;
}

interface NormalizedImportRow extends Record<string, any> {
    cementSampleId: string;
    sampleDate: string;
    sourceDay: number;
    sourceSampleName: string;
    normalizedSampleName: string | null;
    sourceSheetName: string;
    sourceExcelRow: number;
    recordHash: string;
    supersedesId?: string | null;
    resultSizes: Record<string, number>;
    validationIssues: ValidationIssue[];
}

interface ResolvedMapping extends Record<string, any> {
    sourceSheetName: string;
    plantName: string;
    cementSampleName: string;
    cementSampleId: string;
    category: string;
    isActive: boolean;
}

export interface ServerPsdImportDryRunInput {
    sourceWorkbookName: string;
    sourceFileSha256: string;
    period: { year: number; month: number; timezone: string };
    mappings: ResolvedMapping[];
    rows: NormalizedImportRow[];
}

export interface ServerPsdImportCommitInput {
    manifestId: string;
    manifestHash: string;
    sourceFileSha256: string;
    reviewedAt: string;
    payload: ServerPsdImportDryRunInput;
}

interface ExistingRecord {
    id: string;
    cementSampleId: string;
    sampleDate: string;
    sourceSampleName: string;
    sourceFileSha256: string;
    sourceSheetName: string;
    sourceExcelRow: number;
    recordHash: string;
    recordStatus: RecordStatus;
}

interface ReviewRow {
    sourceSheetName: string;
    sourceExcelRow: number;
    sourceSampleName: string;
    normalizedSampleName: string | null;
    sampleDate: string | null;
    cementSampleId: string | null;
    existingRecordId: string | null;
    action: ReviewAction;
    issues: ValidationIssue[];
}

export interface ServerPsdImportDryRunResult {
    manifestId: string;
    manifestHash: string;
    generatedAt: string;
    sourceWorkbookName: string;
    sourceFileSha256: string;
    period: ServerPsdImportDryRunInput['period'];
    status: 'READY_FOR_REVIEW' | 'BLOCKED';
    issues: ValidationIssue[];
    mappings: ResolvedMapping[];
    sheets: Array<Record<string, string | number>>;
    rows: ReviewRow[];
    totals: {
        sourceCount: number;
        insertCount: number;
        skipCount: number;
        warningCount: number;
        rejectedCount: number;
        conflictCount: number;
    };
}

export interface ServerPsdImportCommitResult {
    importBatchId: string;
    committedAt: string;
    insertedCount: number;
    skippedCount: number;
    supersededCount: number;
    wasNoOp: boolean;
}

interface QueryExecutor {
    query: (text: string, values?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
}

export const psdAuthorizationContext = (
    userId: string,
    authorization: UserAuthorization,
): PsdAuthorizationContext => ({
    userId,
    role: String(authorization.role).trim().toLowerCase(),
    accessRules: authorization.access_rules ?? {},
});

const isCalendarDate = (value: unknown): value is string => {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year
        && date.getUTCMonth() === month - 1
        && date.getUTCDate() === day;
};

const normalizeStringList = (value: unknown, fieldName: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
        throw new PsdValidationError(`${fieldName} harus berupa array string.`);
    }
    const normalized = [...new Set(value.map(item => item.trim()).filter(Boolean))];
    if (normalized.length > 100) {
        throw new PsdValidationError(`${fieldName} maksimum 100 item.`);
    }
    return normalized;
};

export const normalizeServerPsdAnalysisQuery = (
    query: ServerPsdAnalysisQuery,
): NormalizedServerPsdAnalysisQuery => {
    if (!isCalendarDate(query?.startDate) || !isCalendarDate(query?.endDate)) {
        throw new PsdValidationError('Tanggal PSD harus memakai format kalender YYYY-MM-DD.');
    }
    if (query.startDate > query.endDate) {
        throw new PsdValidationError('Tanggal mulai PSD tidak boleh setelah tanggal akhir.');
    }
    const rangeDays = (
        Date.parse(`${query.endDate}T00:00:00Z`)
        - Date.parse(`${query.startDate}T00:00:00Z`)
    ) / 86_400_000;
    if (rangeDays > MAX_RANGE_DAYS) {
        throw new PsdValidationError(`Rentang report PSD maksimum ${MAX_RANGE_DAYS} hari.`);
    }

    const plantIds = normalizeStringList(query.plantIds, 'plantIds');
    const cementSampleIds = normalizeStringList(query.cementSampleIds, 'cementSampleIds');
    if ([...plantIds, ...cementSampleIds].some(id => !UUID_PATTERN.test(id))) {
        throw new PsdValidationError('Filter plant/sample PSD memuat UUID tidak valid.');
    }
    const parameterCodes = normalizeStringList(query.parameterCodes, 'parameterCodes');
    selectServerPsdParameters(parameterCodes);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    if (!Number.isInteger(page) || page < 1) {
        throw new PsdValidationError('page PSD harus berupa integer minimal 1.');
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
        throw new PsdValidationError(`pageSize PSD harus 1-${MAX_PAGE_SIZE}.`);
    }
    if (
        query.issueSeverity !== undefined
        && !['ANY', 'WARNING', 'ERROR'].includes(query.issueSeverity)
    ) {
        throw new PsdValidationError('issueSeverity PSD tidak valid.');
    }
    if (
        query.sort !== undefined
        && !['SAMPLE_DATE_ASC', 'SAMPLE_DATE_DESC'].includes(query.sort)
    ) {
        throw new PsdValidationError('Urutan report PSD tidak valid.');
    }
    if (
        query.sourceSampleName !== undefined
        && (
            typeof query.sourceSampleName !== 'string'
            || query.sourceSampleName.trim().length > 200
        )
    ) {
        throw new PsdValidationError('Filter nama sampel PSD tidak valid.');
    }
    return {
        ...query,
        plantIds,
        cementSampleIds,
        parameterCodes,
        sourceSampleName: query.sourceSampleName?.trim() || undefined,
        page,
        pageSize,
        sort: query.sort ?? 'SAMPLE_DATE_DESC',
    };
};

const featureEnabled = (context: PsdAuthorizationContext): boolean => {
    if (context.role === 'admin') return true;
    const value = context.accessRules?.permissions?.analysis?.psd_analysis;
    return value === true || (typeof value === 'string' && value.toLowerCase() === 'true');
};

const requirePsdFeature = (
    context: PsdAuthorizationContext,
    managerOnly = false,
): void => {
    if (!featureEnabled(context)) {
        throw new PsdAuthorizationError(
            'Akses PSD Analysis ditolak. Aktifkan permission analysis.psd_analysis untuk user ini.',
        );
    }
    if (managerOnly && !['admin', 'manager'].includes(context.role)) {
        throw new PsdAuthorizationError(
            'Import PSD hanya diizinkan untuk role admin atau manager.',
        );
    }
};

const allowedPlantIds = (context: PsdAuthorizationContext): string[] | null => {
    if (context.role === 'admin') return null;
    const rules = context.accessRules;
    const configured = rules?.permissions?.scope?.plants
        ?? rules?.plants
        ?? rules?.allowed_plants;
    if (configured === undefined || configured === null) return null;
    if (!Array.isArray(configured)) {
        throw new PsdAuthorizationError('Scope plant PSD pada profil user tidak valid.');
    }
    const values = configured.filter((value): value is string => typeof value === 'string');
    if (values.includes('*')) return null;
    if (values.some(value => !UUID_PATTERN.test(value))) {
        throw new PsdAuthorizationError('Scope plant PSD pada profil user memuat UUID tidak valid.');
    }
    return [...new Set(values)];
};

export const hasPsdFeaturePermission = featureEnabled;
export const resolvePsdAllowedPlantIds = allowedPlantIds;

const dateKey = (value: unknown): string =>
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

const timestamp = (value: unknown): string =>
    value instanceof Date ? value.toISOString() : String(value);

const nullableNumber = (value: unknown): number | null =>
    value === null || value === undefined ? null : Number(value);

const PSD_QA_CONTEXT_PARAMETER_MAP = Object.freeze({
    PSD_FILE_KT3D: 'KT3D',
    PSD_FILE_KT7D: 'KT7D',
    PSD_FILE_KT28D: 'KT28D',
    PSD_FILE_RESIDUE_45: 'Res45',
    PSD_FILE_BLAINE: 'Blaine',
    PSD_FILE_BTL: 'BTL',
    PSD_FILE_LOI: 'LOI',
});

const normalizedQaToken = (value: unknown): string =>
    String(value ?? '').trim().toLocaleLowerCase('id-ID');

const qaBusinessKey = (date: unknown, unit: unknown, parameter: unknown): string =>
    `${dateKey(date)}\u0000${normalizedQaToken(unit)}\u0000${normalizedQaToken(parameter)}`;

const qaTimestamp = (value: unknown): string | null => {
    if (value === null || value === undefined || value === '') return null;
    return value instanceof Date ? value.toISOString() : String(value);
};

const finiteQaValue = (value: unknown): number | null => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

export const hydrateServerPsdRowsWithQaContext = (
    rows: DatabaseRow[],
    labResults: DatabaseRow[],
): DatabaseRow[] => {
    const latestByKey = new Map<string, DatabaseRow>();
    for (const result of labResults) {
        const key = qaBusinessKey(result.date, result.unit, result.parameter_uji);
        const current = latestByKey.get(key);
        if (!current || (qaTimestamp(result.imported_at) ?? '') >= (qaTimestamp(current.imported_at) ?? '')) {
            latestByKey.set(key, result);
        }
    }
    return rows.map(row => ({
        ...row,
        qaContext: Object.fromEntries(Object.entries(PSD_QA_CONTEXT_PARAMETER_MAP).map(
            ([code, sourceParameter]) => {
                const result = latestByKey.get(
                    qaBusinessKey(row.sampleDate, row.cementSampleName, sourceParameter),
                );
                return [code, {
                    value: result ? finiteQaValue(result.value) : null,
                    sourceParameter,
                    importedAt: result ? qaTimestamp(result.imported_at) : null,
                }];
            },
        )),
    }));
};

export const psdAnalysisRowFromRestDatabase = (row: DatabaseRow): Record<string, any> => ({
    id: row.id,
    cementSampleId: row.cement_sample_id,
    cementSampleName: row.cement_sample_name ?? '',
    plantId: row.plant_id ?? '',
    plantName: row.plant_name ?? '',
    sampleDate: dateKey(row.sample_date),
    sourceDay: Number(row.source_day),
    sourceSampleName: row.source_sample_name,
    normalizedSampleName: row.normalized_sample_name,
    sourceSheetName: row.source_sheet_name,
    sourceExcelRow: Number(row.source_excel_row),
    sourceWorkbookName: row.source_workbook_name,
    sourceFileSha256: row.source_file_sha256,
    recordHash: row.record_hash,
    sourceKt3d: nullableNumber(row.source_kt_3d),
    sourceKt7d: nullableNumber(row.source_kt_7d),
    sourceKt28d: nullableNumber(row.source_kt_28d),
    sourceResidue45UmPct: nullableNumber(row.source_residue_45_um_pct),
    sourceBlaine: nullableNumber(row.source_blaine),
    sourceBtl: nullableNumber(row.source_btl),
    sourceLoi: nullableNumber(row.source_loi),
    dx10Um: Number(row.dx_10_um),
    dx50Um: Number(row.dx_50_um),
    dx90Um: Number(row.dx_90_um),
    below3UmPct: Number(row.below_3_um_pct),
    below30UmPct: Number(row.below_30_um_pct),
    range3To30FormulaPct: Number(row.range_3_30_formula_pct),
    above45UmPct: Number(row.above_45_um_pct),
    span: Number(row.span),
    weightedResidualPct: Number(row.weighted_residual_pct),
    d43Um: Number(row.d_4_3_um),
    laserObscurationPct: Number(row.laser_obscuration_pct),
    asd3Um: Number(row.asd_3_um),
    gsd3: Number(row.gsd_3),
    resultInRange3To30Pct: Number(row.result_in_range_3_30_pct),
    span30To3: Number(row.span_30_3),
    specificSurfaceArea: Number(row.specific_surface_area),
    uniformity: Number(row.uniformity),
    d32Um: Number(row.d_3_2_um),
    resultSizes: row.result_sizes ?? {},
    validationIssues: row.validation_issues ?? [],
    recordStatus: row.record_status,
    supersedesId: row.supersedes_id,
    supersededById: row.superseded_by_id,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    qaContext: {},
});

const appendScopeSql = (
    clauses: string[],
    parameters: any[],
    context: PsdAuthorizationContext,
): void => {
    const allowed = allowedPlantIds(context);
    if (allowed === null) return;
    if (allowed.length === 0) {
        clauses.push('false');
        return;
    }
    parameters.push(allowed);
    clauses.push(`plant.id = ANY($${parameters.length}::uuid[])`);
};

const sampleHierarchyRows = async (
    executor: QueryExecutor,
    sampleIds: string[],
): Promise<DatabaseRow[]> => {
    const result = await executor.query(
        `SELECT sample.id, sample.name, sample.category, sample.is_active,
                plant.id AS plant_id, plant.name AS plant_name
         FROM sample_definitions sample
         JOIN sub_units sub_unit ON sub_unit.id = sample.sub_unit_id
         JOIN units unit_row ON unit_row.id = sub_unit.unit_id
         JOIN plants plant ON plant.id = unit_row.plant_id
         WHERE sample.id = ANY($1::uuid[])`,
        [sampleIds],
    );
    return result.rows;
};

const assertSamplesAccessible = async (
    executor: QueryExecutor,
    sampleIds: string[],
    context: PsdAuthorizationContext,
    mappings?: ResolvedMapping[],
    rows?: NormalizedImportRow[],
): Promise<void> => {
    if (sampleIds.length === 0) return;
    const samples = await sampleHierarchyRows(executor, sampleIds);
    const byId = new Map(samples.map(sample => [sample.id, sample]));
    const allowed = allowedPlantIds(context);
    const allowedSet = allowed === null ? null : new Set(allowed);
    for (const sampleId of sampleIds) {
        const sample = byId.get(sampleId);
        if (!sample) throw new PsdValidationError(`Sample PSD tidak ditemukan: ${sampleId}.`);
        if (
            !sample.is_active
            || !['cement', 'semen'].includes(String(sample.category).trim().toLowerCase())
        ) {
            throw new PsdValidationError('Sample PSD harus aktif dan berkategori cement/semen.');
        }
        if (allowedSet && !allowedSet.has(sample.plant_id)) {
            throw new PsdAuthorizationError('Sample PSD berada di luar scope plant user.');
        }
    }

    if (!mappings || !rows) return;
    for (const row of rows) {
        const sample = byId.get(row.cementSampleId)!;
        const matches = mappings.filter(mapping =>
            mapping.sourceSheetName === row.sourceSheetName
            && mapping.cementSampleId === row.cementSampleId
            && mapping.cementSampleName.trim().toLowerCase()
                === String(sample.name).trim().toLowerCase()
            && mapping.plantName.trim().toLowerCase()
                === String(sample.plant_name).trim().toLowerCase()
            && mapping.isActive === true
            && ['cement', 'semen'].includes(mapping.category.trim().toLowerCase()),
        );
        if (matches.length !== 1) {
            throw new PsdValidationError(
                `Row PSD sheet ${row.sourceSheetName} harus mempunyai tepat satu live natural-key mapping.`,
            );
        }
    }
};

export const getPsdCementAnalysisReport = async (
    rawQuery: ServerPsdAnalysisQuery,
    context: PsdAuthorizationContext,
): Promise<Record<string, any>> => {
    requirePsdFeature(context);
    const query = normalizeServerPsdAnalysisQuery(rawQuery);
    if (query.cementSampleIds.length > 0) {
        await assertSamplesAccessible(pool, query.cementSampleIds, context);
    }
    const clauses = [
        `psd.record_status = 'ACTIVE'`,
        `psd.sample_date >= $1::date`,
        `psd.sample_date <= $2::date`,
    ];
    const parameters: any[] = [query.startDate, query.endDate];
    appendScopeSql(clauses, parameters, context);
    if (query.plantIds.length > 0) {
        parameters.push(query.plantIds);
        clauses.push(`plant.id = ANY($${parameters.length}::uuid[])`);
    }
    if (query.cementSampleIds.length > 0) {
        parameters.push(query.cementSampleIds);
        clauses.push(`psd.cement_sample_id = ANY($${parameters.length}::uuid[])`);
    }
    if (query.sourceSampleName) {
        const escaped = query.sourceSampleName.replace(/[\\%_]/g, '\\$&');
        parameters.push(`%${escaped}%`);
        clauses.push(`psd.source_sample_name ILIKE $${parameters.length} ESCAPE '\\'`);
    }
    if (query.issueSeverity && query.issueSeverity !== 'ANY') {
        parameters.push(query.issueSeverity);
        clauses.push(`EXISTS (
            SELECT 1
            FROM jsonb_array_elements(psd.validation_issues) issue
            WHERE upper(issue ->> 'severity') = $${parameters.length}
        )`);
    }
    const fromSql = `
        FROM psd_cements_analysis psd
        JOIN sample_definitions sample ON sample.id = psd.cement_sample_id
        JOIN sub_units sub_unit ON sub_unit.id = sample.sub_unit_id
        JOIN units unit_row ON unit_row.id = sub_unit.unit_id
        JOIN plants plant ON plant.id = unit_row.plant_id
        WHERE ${clauses.join('\n AND ')}`;
    const countResult = await pool.query(`SELECT count(*)::integer AS total_count ${fromSql}`, parameters);
    const pageParameters = [...parameters, query.pageSize, (query.page - 1) * query.pageSize];
    const orderDirection = query.sort === 'SAMPLE_DATE_ASC' ? 'ASC' : 'DESC';
    const rowsResult = await pool.query(
        `SELECT psd.*, sample.name AS cement_sample_name,
                plant.id AS plant_id, plant.name AS plant_name
         ${fromSql}
         ORDER BY psd.sample_date ${orderDirection},
                  psd.source_sheet_name ASC,
                  psd.source_excel_row ASC
         LIMIT $${parameters.length + 1}
         OFFSET $${parameters.length + 2}`,
        pageParameters,
    );
    const reportRows = rowsResult.rows.map(psdAnalysisRowFromRestDatabase);
    const units = [...new Set(reportRows.map(row => row.cementSampleName).filter(Boolean))];
    const dates = reportRows.map(row => row.sampleDate).sort();
    let hydratedRows = hydrateServerPsdRowsWithQaContext(reportRows, []);
    if (units.length > 0 && dates.length > 0) {
        const qaResult = await pool.query(
            `SELECT date, unit, parameter_uji, value, imported_at
             FROM lab_results
             WHERE date >= $1::date
               AND date <= $2::date
               AND unit = ANY($3::text[])
               AND parameter_uji = ANY($4::text[])`,
            [
                dates[0],
                dates[dates.length - 1],
                units,
                Object.values(PSD_QA_CONTEXT_PARAMETER_MAP),
            ],
        );
        hydratedRows = hydrateServerPsdRowsWithQaContext(reportRows, qaResult.rows);
    }
    return {
        rows: hydratedRows,
        parameters: selectServerPsdParameters(query.parameterCodes),
        totalCount: Number(countResult.rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
        dataAsOf: new Date().toISOString(),
    };
};

export const getPsdParameterCatalog = async (
    sampleId: string | undefined,
    context: PsdAuthorizationContext,
): Promise<ServerPsdParameterDefinition[]> => {
    requirePsdFeature(context);
    if (sampleId) {
        if (!UUID_PATTERN.test(sampleId)) {
            throw new PsdValidationError('sample_id PSD tidak valid.');
        }
        await assertSamplesAccessible(pool, [sampleId], context);
    }
    return selectServerPsdParameters();
};

const validateImportInput = (
    input: ServerPsdImportDryRunInput,
): ServerPsdImportDryRunInput => {
    if (!input || typeof input !== 'object') {
        throw new PsdValidationError('Payload dry-run PSD harus berupa object.');
    }
    if (!input.sourceWorkbookName?.trim()) {
        throw new PsdValidationError('Nama workbook PSD wajib diisi.');
    }
    if (!SHA256_PATTERN.test(input.sourceFileSha256)) {
        throw new PsdValidationError('Hash file PSD harus berupa SHA-256 lowercase.');
    }
    if (
        !input.period
        || !Number.isInteger(input.period.year)
        || input.period.year < 2000
        || input.period.year > 2100
        || !Number.isInteger(input.period.month)
        || input.period.month < 1
        || input.period.month > 12
        || !input.period.timezone?.trim()
    ) {
        throw new PsdValidationError('Periode import PSD tidak valid.');
    }
    if (!Array.isArray(input.mappings)) {
        throw new PsdValidationError('Evidence mapping PSD harus berupa array.');
    }
    if (
        !Array.isArray(input.rows)
        || input.rows.length === 0
        || input.rows.length > MAX_IMPORT_ROWS
    ) {
        throw new PsdValidationError(`Payload PSD harus berisi 1-${MAX_IMPORT_ROWS} row.`);
    }
    input.rows.forEach((row, index) => {
        if (!row || typeof row !== 'object' || !UUID_PATTERN.test(row.cementSampleId)) {
            throw new PsdValidationError(`cementSampleId row PSD ke-${index + 1} tidak valid.`);
        }
        if (!isCalendarDate(row.sampleDate)) {
            throw new PsdValidationError(`sampleDate row PSD ke-${index + 1} tidak valid.`);
        }
        if (
            !Number.isInteger(row.sourceDay)
            || row.sourceDay < 1
            || row.sourceDay > 31
            || Number(row.sampleDate.slice(8, 10)) !== row.sourceDay
        ) {
            throw new PsdValidationError(`sourceDay row PSD ke-${index + 1} tidak sesuai sampleDate.`);
        }
        if (
            !row.sourceSampleName?.trim()
            || !row.sourceSheetName?.trim()
            || !SHA256_PATTERN.test(row.recordHash)
            || !Number.isInteger(row.sourceExcelRow)
            || row.sourceExcelRow < 2
            || row.sourceExcelRow > 32_767
        ) {
            throw new PsdValidationError(`Identity/provenance row PSD ke-${index + 1} tidak valid.`);
        }
        for (const field of METRIC_FIELDS) {
            const value = row[field];
            if (value === null && NULLABLE_METRIC_FIELDS.has(field)) continue;
            if (typeof value !== 'number' || !Number.isFinite(value)) {
                throw new PsdValidationError(
                    `${field} row PSD ke-${index + 1} harus finite number.`,
                );
            }
        }
        if (!Array.isArray(row.validationIssues)) {
            throw new PsdValidationError(
                `validationIssues row PSD ke-${index + 1} harus berupa array.`,
            );
        }
        if (!row.resultSizes || typeof row.resultSizes !== 'object' || Array.isArray(row.resultSizes)) {
            throw new PsdValidationError(
                `resultSizes row PSD ke-${index + 1} harus berupa object.`,
            );
        }
        const sizeEntries = Object.entries(row.resultSizes);
        const expectedSizes = new Set<string>(SERVER_PSD_DISTRIBUTION_SIZES);
        const distributionSum = sizeEntries.reduce((sum, [size, value]) => {
            if (
                !expectedSizes.has(size)
                || typeof value !== 'number'
                || !Number.isFinite(value)
                || value < 0
                || value > 100
            ) {
                throw new PsdValidationError(
                    `resultSizes row PSD ke-${index + 1} tidak valid.`,
                );
            }
            return sum + value;
        }, 0);
        if (
            sizeEntries.length !== SERVER_PSD_DISTRIBUTION_SIZES.length
            || distributionSum < 99.5
            || distributionSum > 100.5
        ) {
            throw new PsdValidationError(
                `resultSizes row PSD ke-${index + 1} tidak lengkap atau totalnya invalid.`,
            );
        }
    });
    return input;
};

const existingRecordFromRow = (row: DatabaseRow): ExistingRecord => ({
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

const loadExistingRecords = async (
    executor: QueryExecutor,
    input: ServerPsdImportDryRunInput,
    forUpdate = false,
): Promise<ExistingRecord[]> => {
    const sampleIds = [...new Set(input.rows.map(row => row.cementSampleId))];
    const dates = input.rows.map(row => row.sampleDate).sort();
    const result = await executor.query(
        `SELECT id, cement_sample_id, sample_date, source_sample_name,
                source_file_sha256, source_sheet_name, source_excel_row,
                record_hash, record_status
         FROM psd_cements_analysis
         WHERE record_status = 'ACTIVE'
           AND (
               (
                   cement_sample_id = ANY($1::uuid[])
                   AND sample_date >= $2::date
                   AND sample_date <= $3::date
               )
               OR source_file_sha256 = $4
           )
         ${forUpdate ? 'FOR UPDATE' : ''}`,
        [sampleIds, dates[0], dates[dates.length - 1], input.sourceFileSha256],
    );
    return result.rows.map(existingRecordFromRow);
};

const canonicalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value as Record<string, unknown>)
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([key, nested]) => [key, canonicalize(nested)]),
        );
    }
    return value;
};

const canonicalHash = (value: unknown): string => createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');

const issueForDuplicate = (
    row: NormalizedImportRow,
    code: 'BUSINESS_KEY_DUPLICATE' | 'SOURCE_ROW_DUPLICATE',
): ValidationIssue => ({
    code,
    severity: 'ERROR',
    message: code === 'BUSINESS_KEY_DUPLICATE'
        ? 'Payload dry-run memuat business key PSD yang berulang.'
        : 'Payload dry-run memuat posisi source row PSD yang berulang.',
    sourceSheetName: row.sourceSheetName,
    sourceExcelRow: row.sourceExcelRow,
});

export const buildServerPsdImportDryRun = (
    input: ServerPsdImportDryRunInput,
    existingRecords: ExistingRecord[] = [],
): ServerPsdImportDryRunResult => {
    validateImportInput(input);
    const active = existingRecords.filter(record => record.recordStatus === 'ACTIVE');
    const existingByBusiness = new Map(active.map(record => [[
        record.cementSampleId, record.sampleDate, record.sourceSampleName,
    ].join('\u0000'), record]));
    const existingBySource = new Map(active.map(record => [[
        record.sourceFileSha256, record.sourceSheetName, record.sourceExcelRow,
    ].join('\u0000'), record]));
    const businessCounts = new Map<string, number>();
    const sourceCounts = new Map<string, number>();
    input.rows.forEach(row => {
        const businessKey = [row.cementSampleId, row.sampleDate, row.sourceSampleName].join('\u0000');
        const sourceKey = [row.sourceSheetName, row.sourceExcelRow].join('\u0000');
        businessCounts.set(businessKey, (businessCounts.get(businessKey) ?? 0) + 1);
        sourceCounts.set(sourceKey, (sourceCounts.get(sourceKey) ?? 0) + 1);
    });

    const rows: ReviewRow[] = input.rows.map(row => {
        const businessKey = [row.cementSampleId, row.sampleDate, row.sourceSampleName].join('\u0000');
        const sourceKey = [row.sourceSheetName, row.sourceExcelRow].join('\u0000');
        const issues = [...row.validationIssues];
        if ((businessCounts.get(businessKey) ?? 0) > 1) {
            issues.push(issueForDuplicate(row, 'BUSINESS_KEY_DUPLICATE'));
        }
        if ((sourceCounts.get(sourceKey) ?? 0) > 1) {
            issues.push(issueForDuplicate(row, 'SOURCE_ROW_DUPLICATE'));
        }
        let action: ReviewAction = 'INSERT';
        let existingRecordId: string | null = null;
        if (issues.some(issue => issue.severity === 'ERROR')) {
            action = 'REJECT';
        } else {
            const businessRecord = existingByBusiness.get(businessKey);
            const sourceRecord = existingBySource.get([
                input.sourceFileSha256, row.sourceSheetName, row.sourceExcelRow,
            ].join('\u0000'));
            if (businessRecord?.recordHash === row.recordHash) {
                action = 'SKIP_IDENTICAL';
                existingRecordId = businessRecord.id;
            } else if (businessRecord || sourceRecord) {
                const record = businessRecord ?? sourceRecord!;
                existingRecordId = record.id;
                action = 'CONFLICT';
                issues.push({
                    code: 'EXISTING_RECORD_CONFLICT',
                    severity: 'ERROR',
                    message: 'Business key atau posisi file sudah ada dengan record hash berbeda; correction harus melalui supersede + insert.',
                    sourceSheetName: row.sourceSheetName,
                    sourceExcelRow: row.sourceExcelRow,
                });
            }
        }
        return {
            sourceSheetName: row.sourceSheetName,
            sourceExcelRow: row.sourceExcelRow,
            sourceSampleName: row.sourceSampleName,
            normalizedSampleName: row.normalizedSampleName,
            sampleDate: row.sampleDate,
            cementSampleId: row.cementSampleId,
            existingRecordId,
            action,
            issues,
        };
    });

    const summaries = new Map<string, Record<string, string | number>>();
    rows.forEach(row => {
        const summary = summaries.get(row.sourceSheetName) ?? {
            sourceSheetName: row.sourceSheetName,
            totalCount: 0,
            insertCount: 0,
            skipCount: 0,
            warningCount: 0,
            rejectedCount: 0,
            conflictCount: 0,
        };
        summary.totalCount = Number(summary.totalCount) + 1;
        if (row.action === 'INSERT') summary.insertCount = Number(summary.insertCount) + 1;
        if (row.action === 'SKIP_IDENTICAL') summary.skipCount = Number(summary.skipCount) + 1;
        if (row.action === 'REJECT') summary.rejectedCount = Number(summary.rejectedCount) + 1;
        if (row.action === 'CONFLICT') summary.conflictCount = Number(summary.conflictCount) + 1;
        if (row.issues.some(issue => issue.severity === 'WARNING')) {
            summary.warningCount = Number(summary.warningCount) + 1;
        }
        summaries.set(row.sourceSheetName, summary);
    });
    const sheets = [...summaries.values()].sort((left, right) =>
        String(left.sourceSheetName).localeCompare(String(right.sourceSheetName)),
    );
    const totals = {
        sourceCount: rows.length,
        insertCount: rows.filter(row => row.action === 'INSERT').length,
        skipCount: rows.filter(row => row.action === 'SKIP_IDENTICAL').length,
        warningCount: rows.filter(row => row.issues.some(issue => issue.severity === 'WARNING')).length,
        rejectedCount: rows.filter(row => row.action === 'REJECT').length,
        conflictCount: rows.filter(row => row.action === 'CONFLICT').length,
    };
    const manifestHash = canonicalHash({
        sourceWorkbookName: input.sourceWorkbookName,
        sourceFileSha256: input.sourceFileSha256,
        period: input.period,
        mappings: input.mappings,
        rows,
        totals,
    });
    return {
        manifestId: `psd-${manifestHash.slice(0, 24)}`,
        manifestHash,
        generatedAt: new Date().toISOString(),
        sourceWorkbookName: input.sourceWorkbookName,
        sourceFileSha256: input.sourceFileSha256,
        period: input.period,
        status: totals.rejectedCount > 0 || totals.conflictCount > 0
            ? 'BLOCKED'
            : 'READY_FOR_REVIEW',
        issues: [],
        mappings: input.mappings,
        sheets,
        rows,
        totals,
    };
};

const assertCommitMatchesDryRun = (
    input: ServerPsdImportCommitInput,
    dryRun: ServerPsdImportDryRunResult,
): void => {
    if (
        input.manifestId !== dryRun.manifestId
        || input.manifestHash !== dryRun.manifestHash
    ) {
        throw new PsdConflictError(
            'Manifest commit PSD tidak cocok dengan hasil dry-run terbaru.',
        );
    }
    if (
        input.sourceFileSha256 !== input.payload.sourceFileSha256
        || input.sourceFileSha256 !== dryRun.sourceFileSha256
    ) {
        throw new PsdValidationError('Hash file commit PSD tidak cocok dengan payload dry-run.');
    }
    if (!input.reviewedAt || !Number.isFinite(Date.parse(input.reviewedAt))) {
        throw new PsdValidationError('Waktu review manifest PSD tidak valid.');
    }
    if (dryRun.rows.some(row => row.action === 'REJECT')) {
        throw new PsdValidationError('Manifest PSD masih mempunyai row yang ditolak.');
    }
    const bySourceRow = new Map(input.payload.rows.map(row => [
        `${row.sourceSheetName}\u0000${row.sourceExcelRow}`,
        row,
    ]));
    for (const reviewRow of dryRun.rows) {
        if (reviewRow.action !== 'CONFLICT') continue;
        const payloadRow = bySourceRow.get(
            `${reviewRow.sourceSheetName}\u0000${reviewRow.sourceExcelRow}`,
        );
        if (
            !reviewRow.existingRecordId
            || payloadRow?.supersedesId !== reviewRow.existingRecordId
        ) {
            throw new PsdConflictError(
                'Conflict PSD harus disetujui eksplisit dengan supersedesId hasil dry-run terbaru.',
            );
        }
    }
};

const validateCommitEnvelope = (
    input: ServerPsdImportCommitInput,
): ServerPsdImportCommitInput => {
    if (!input || typeof input !== 'object') {
        throw new PsdValidationError('Payload commit PSD harus berupa object.');
    }
    validateImportInput(input.payload);
    if (!input.manifestId?.trim()) {
        throw new PsdValidationError('Manifest id PSD wajib diisi.');
    }
    if (!SHA256_PATTERN.test(input.manifestHash)) {
        throw new PsdValidationError('Manifest hash PSD harus berupa SHA-256 lowercase.');
    }
    if (
        !SHA256_PATTERN.test(input.sourceFileSha256)
        || input.sourceFileSha256 !== input.payload.sourceFileSha256
    ) {
        throw new PsdValidationError('Hash file commit PSD tidak cocok dengan payload dry-run.');
    }
    if (!input.reviewedAt || !Number.isFinite(Date.parse(input.reviewedAt))) {
        throw new PsdValidationError('Waktu review manifest PSD tidak valid.');
    }
    return input;
};

export const dryRunPsdCementImport = async (
    rawInput: ServerPsdImportDryRunInput,
    context: PsdAuthorizationContext,
): Promise<ServerPsdImportDryRunResult> => {
    requirePsdFeature(context, true);
    const input = validateImportInput(rawInput);
    const sampleIds = [...new Set(input.rows.map(row => row.cementSampleId))];
    await assertSamplesAccessible(pool, sampleIds, context, input.mappings, input.rows);
    return buildServerPsdImportDryRun(input, await loadExistingRecords(pool, input));
};

const noOpResult = (row: DatabaseRow): ServerPsdImportCommitResult => ({
    importBatchId: row.id,
    committedAt: timestamp(row.committed_at),
    insertedCount: Number(row.inserted_count),
    skippedCount: Number(row.skipped_count),
    supersededCount: Number(row.superseded_count),
    wasNoOp: true,
});

const findActiveConflictRows = async (
    client: PoolClient,
    input: ServerPsdImportDryRunInput,
    row: NormalizedImportRow,
): Promise<{ business: DatabaseRow | null; source: DatabaseRow | null }> => {
    const result = await client.query(
        `SELECT id, record_hash,
                cement_sample_id = $1::uuid
                    AND sample_date = $2::date
                    AND source_sample_name = $3 AS is_business,
                source_file_sha256 = $4
                    AND source_sheet_name = $5
                    AND source_excel_row = $6 AS is_source
         FROM psd_cements_analysis
         WHERE record_status = 'ACTIVE'
           AND (
               (cement_sample_id = $1::uuid AND sample_date = $2::date AND source_sample_name = $3)
               OR
               (source_file_sha256 = $4 AND source_sheet_name = $5 AND source_excel_row = $6)
           )
         FOR UPDATE`,
        [
            row.cementSampleId,
            row.sampleDate,
            row.sourceSampleName,
            input.sourceFileSha256,
            row.sourceSheetName,
            row.sourceExcelRow,
        ],
    );
    return {
        business: result.rows.find(existing => existing.is_business) ?? null,
        source: result.rows.find(existing => existing.is_source) ?? null,
    };
};

const insertAnalysisRow = async (
    client: PoolClient,
    input: ServerPsdImportDryRunInput,
    row: NormalizedImportRow,
    ids: { id: string; batchId: string; actorId: string; supersedesId: string | null },
): Promise<void> => {
    const columns = [
        'id', 'import_batch_id', 'cement_sample_id', 'sample_date', 'source_day',
        'source_sample_name', 'normalized_sample_name', 'source_sheet_name',
        'source_excel_row', 'source_workbook_name', 'source_file_sha256',
        'record_hash', 'validation_issues', 'source_kt_3d', 'source_kt_7d',
        'source_kt_28d', 'source_residue_45_um_pct', 'source_blaine',
        'source_btl', 'source_loi', 'dx_10_um', 'dx_50_um', 'dx_90_um',
        'below_3_um_pct', 'below_30_um_pct', 'range_3_30_formula_pct',
        'above_45_um_pct', 'span', 'weighted_residual_pct', 'd_4_3_um',
        'laser_obscuration_pct', 'asd_3_um', 'gsd_3',
        'result_in_range_3_30_pct', 'span_30_3', 'specific_surface_area',
        'uniformity', 'd_3_2_um', 'result_sizes', 'supersedes_id',
        'created_by', 'updated_by',
    ];
    const values = [
        ids.id, ids.batchId, row.cementSampleId, row.sampleDate, row.sourceDay,
        row.sourceSampleName, row.normalizedSampleName, row.sourceSheetName,
        row.sourceExcelRow, input.sourceWorkbookName, input.sourceFileSha256,
        row.recordHash, row.validationIssues, row.sourceKt3d, row.sourceKt7d,
        row.sourceKt28d, row.sourceResidue45UmPct, row.sourceBlaine,
        row.sourceBtl, row.sourceLoi, row.dx10Um, row.dx50Um, row.dx90Um,
        row.below3UmPct, row.below30UmPct, row.range3To30FormulaPct,
        row.above45UmPct, row.span, row.weightedResidualPct, row.d43Um,
        row.laserObscurationPct, row.asd3Um, row.gsd3,
        row.resultInRange3To30Pct, row.span30To3, row.specificSurfaceArea,
        row.uniformity, row.d32Um, row.resultSizes, ids.supersedesId,
        ids.actorId, ids.actorId,
    ];
    await client.query(
        `INSERT INTO psd_cements_analysis (${columns.join(', ')})
         VALUES (${values.map((_, index) => `$${index + 1}`).join(', ')})`,
        values,
    );
};

export const commitPsdCementImport = async (
    input: ServerPsdImportCommitInput,
    context: PsdAuthorizationContext,
): Promise<ServerPsdImportCommitResult> => {
    requirePsdFeature(context, true);
    validateCommitEnvelope(input);
    const sampleIds = [...new Set(input.payload.rows.map(row => row.cementSampleId))];
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.user_id', $1, true)`, [context.userId]);
        await assertSamplesAccessible(
            client,
            sampleIds,
            context,
            input.payload.mappings,
            input.payload.rows,
        );

        const existingBatch = await client.query(
            `SELECT id, committed_at, inserted_count, skipped_count, superseded_count
             FROM psd_cement_import_batches
             WHERE source_file_sha256 = $1
             FOR SHARE`,
            [input.sourceFileSha256],
        );
        if (existingBatch.rows[0]) {
            await client.query('COMMIT');
            return noOpResult(existingBatch.rows[0]);
        }

        const existingRecords = await loadExistingRecords(client, input.payload, true);
        const dryRun = buildServerPsdImportDryRun(input.payload, existingRecords);
        assertCommitMatchesDryRun(input, dryRun);

        const batchResult = await client.query(
            `INSERT INTO psd_cement_import_batches (
                external_manifest_id, manifest_hash, source_workbook_name,
                source_file_sha256, period_year, period_month, timezone,
                mapping_evidence, review_manifest, reviewed_by, reviewed_at,
                committed_by
             ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $10
             )
             RETURNING id, committed_at`,
            [
                input.manifestId,
                input.manifestHash,
                input.payload.sourceWorkbookName,
                input.sourceFileSha256,
                input.payload.period.year,
                input.payload.period.month,
                input.payload.period.timezone,
                input.payload.mappings,
                {
                    manifestId: input.manifestId,
                    manifestHash: input.manifestHash,
                    rowCount: input.payload.rows.length,
                },
                context.userId,
                input.reviewedAt,
            ],
        );
        const batchId = batchResult.rows[0].id as string;
        let insertedCount = 0;
        let skippedCount = 0;
        let supersededCount = 0;

        for (const row of input.payload.rows) {
            const existing = await findActiveConflictRows(client, input.payload, row);
            if (
                existing.business
                && existing.source
                && existing.business.id !== existing.source.id
            ) {
                throw new PsdConflictError(
                    'Business key dan file row mengarah ke dua active PSD record berbeda.',
                );
            }
            if (
                existing.business?.record_hash === row.recordHash
                && (!existing.source || existing.source.id === existing.business.id)
            ) {
                skippedCount += 1;
                continue;
            }

            const activeId = existing.business?.id ?? existing.source?.id ?? null;
            const newId = randomUUID();
            if (activeId) {
                if (row.supersedesId !== activeId) {
                    throw new PsdConflictError(
                        `Conflict PSD memerlukan supersedesId active record ${activeId}.`,
                    );
                }
                const update = await client.query(
                    `UPDATE psd_cements_analysis
                     SET record_status = 'SUPERSEDED',
                         superseded_by_id = $1,
                         updated_by = $2
                     WHERE id = $3 AND record_status = 'ACTIVE'`,
                    [newId, context.userId, activeId],
                );
                if (update.rowCount !== 1) {
                    throw new PsdConflictError('Target correction PSD tidak lagi active.');
                }
                supersededCount += 1;
            } else if (row.supersedesId) {
                throw new PsdConflictError('Target supersede PSD tidak ditemukan.');
            }
            await insertAnalysisRow(client, input.payload, row, {
                id: newId,
                batchId,
                actorId: context.userId,
                supersedesId: activeId,
            });
            insertedCount += 1;
        }

        await client.query(
            `UPDATE psd_cement_import_batches
             SET inserted_count = $1,
                 skipped_count = $2,
                 superseded_count = $3,
                 review_manifest = review_manifest || $4::jsonb
             WHERE id = $5`,
            [
                insertedCount,
                skippedCount,
                supersededCount,
                { insertedCount, skippedCount, supersededCount },
                batchId,
            ],
        );
        await client.query('COMMIT');
        return {
            importBatchId: batchId,
            committedAt: timestamp(batchResult.rows[0].committed_at),
            insertedCount,
            skippedCount,
            supersededCount,
            wasNoOp: false,
        };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};
