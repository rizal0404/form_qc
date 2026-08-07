export type EvaluationState =
    | 'AVAILABLE'
    | 'PENDING_NOT_MATURE'
    | 'OVERDUE_MISSING'
    | 'SOURCE_STALE'
    | 'INVALID'
    | 'NO_TARGET';

export type Severity = 'OK' | 'INFO' | 'WARN' | 'FAIL' | 'UNKNOWN';

export interface TimeSettings {
    timezone: string;
    day_changeover_time: string;
}

export interface CementEvaluationProfile {
    id: string;
    cementSampleId: string;
    cementSampleName: string;
    qaUnit: string;
    xrdSampleId: string | null;
    timezoneOverride: string | null;
    xrdLagMethod: 'NONE' | 'CANDIDATE_WINDOW' | 'WEIGHTED_WINDOW' | 'MASS_BALANCE';
    xrdLagConfig: {
        candidateDayOffsets?: number[];
        weights?: number[] | null;
        confidence?: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
    };
    isActive: boolean;
    effectiveFrom: string;
    effectiveTo: string | null;
}

export interface CementEvaluationMapping {
    id: string;
    profileId: string;
    sourceType: 'CEMENT_QC' | 'CEMENT_QA' | 'FEEDER' | 'XRD' | 'PSD';
    sourceRole: string;
    sourceSampleId: string | null;
    sourceField: 'values' | 'production_values' | 'lab_results' | 'psd_metrics' | 'result_sizes';
    sourceParameter: string;
    canonicalCode: string;
    displayName: string;
    unit: string | null;
    conversionFactor: number;
    aggregationMethod: 'MEAN' | 'LAST' | 'SUM' | 'MIN' | 'MAX';
    validMin: number | null;
    validMax: number | null;
    includeZero: boolean;
    isActive: boolean;
    effectiveFrom: string;
    effectiveTo: string | null;
}

export interface CementEvaluationTarget {
    id?: string;
    cementSampleId: string;
    canonicalCode: string;
    minValue: number | null;
    maxValue: number | null;
    nominalValue: number | null;
    warnMin: number | null;
    warnMax: number | null;
    unit: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    specificationRef: string;
    approvalStatus: 'DRAFT' | 'APPROVED' | 'RETIRED';
    approvedBy?: string | null;
    approvedAt?: string | null;
}

export interface AnalysisRecord {
    sample_definition_id: string;
    scheduled_time: string | Date;
    values?: Record<string, unknown> | null;
    production_values?: Record<string, unknown> | null;
    created_at?: string | Date | null;
}

export interface LabResult {
    date: string | Date;
    unit: string;
    parameter_uji: string;
    value: number | string | null;
    imported_at?: string | Date | null;
}

export interface PsdEvaluationRecord {
    id: string;
    cementSampleId: string;
    sampleDate: string;
    metrics: Record<string, number | null>;
    resultSizes: Record<string, number>;
    validationIssues: Array<{ severity?: string }>;
    sourceSampleName: string;
    sourceWorkbookName: string;
    updatedAt: string;
}

interface EvaluatedValue {
    value: number | null;
    unit: string | null;
    targetMin: number | null;
    targetMax: number | null;
    state: EvaluationState;
    severity: Severity;
    validCount?: number;
    totalCount?: number;
    excludedCount?: number;
    exclusionReasons?: Record<string, number>;
    dueDate?: string | null;
    sourceUpdatedAt?: string | null;
}

export interface BuildEvaluationInput {
    profile: CementEvaluationProfile;
    parameterMap: CementEvaluationMapping[];
    targets: CementEvaluationTarget[];
    analysisRecords: AnalysisRecord[];
    labResults: LabResult[];
    psdRecords?: PsdEvaluationRecord[];
    timeSettings: TimeSettings;
    startDate: string;
    endDate: string;
    dataAsOf: string;
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatterCache = new Map<string, Intl.DateTimeFormat>();
const OUTCOME_MATURITY_DAYS: Record<string, number> = {
    KT3D: 3,
    KT7D: 7,
    KT28D: 28,
    SET_AWAL: 0,
    SET_AKHIR: 0,
};
const OUTCOME_CODES = new Set(Object.keys(OUTCOME_MATURITY_DAYS));

function parseDateKey(value: string): [number, number, number] {
    const match = DATE_KEY_PATTERN.exec(value);
    if (!match) throw new RangeError(`Invalid calendar date: ${value}`);
    const parts: [number, number, number] = [
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
    ];
    const check = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (
        check.getUTCFullYear() !== parts[0] ||
        check.getUTCMonth() !== parts[1] - 1 ||
        check.getUTCDate() !== parts[2]
    ) {
        throw new RangeError(`Invalid calendar date: ${value}`);
    }
    return parts;
}

function formatDateKey(year: number, month: number, day: number): string {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function shiftDateKey(dateKey: string, offset: number): string {
    const [year, month, day] = parseDateKey(dateKey);
    const shifted = new Date(Date.UTC(year, month - 1, day + offset));
    return formatDateKey(
        shifted.getUTCFullYear(),
        shifted.getUTCMonth() + 1,
        shifted.getUTCDate(),
    );
}

function parseChangeover(value: string): [number, number, number] {
    const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if (!match) throw new RangeError(`Invalid day changeover time: ${value}`);
    const parts: [number, number, number] = [
        Number(match[1]),
        Number(match[2]),
        Number(match[3] ?? 0),
    ];
    if (parts[0] > 23 || parts[1] > 59 || parts[2] > 59) {
        throw new RangeError(`Invalid day changeover time: ${value}`);
    }
    return parts;
}

function zonedParts(value: string | Date, timezone: string) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) throw new RangeError(`Invalid timestamp: ${String(value)}`);
    let formatter = formatterCache.get(timezone);
    if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-CA', {
            timeZone: timezone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hourCycle: 'h23',
        });
        formatterCache.set(timezone, formatter);
    }
    const parts = Object.fromEntries(
        formatter.formatToParts(date)
            .filter(part => part.type !== 'literal')
            .map(part => [part.type, Number(part.value)]),
    ) as Record<string, number>;
    return {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: parts.hour,
        minute: parts.minute,
        second: parts.second,
    };
}

export function getProductionDateKey(
    value: string | Date,
    timeSettings: TimeSettings,
): string {
    const parts = zonedParts(value, timeSettings.timezone);
    const changeover = parseChangeover(timeSettings.day_changeover_time);
    const localSeconds = parts.hour * 3600 + parts.minute * 60 + parts.second;
    const changeoverSeconds = changeover[0] * 3600 + changeover[1] * 60 + changeover[2];
    const localDate = formatDateKey(parts.year, parts.month, parts.day);
    return localSeconds < changeoverSeconds ? shiftDateKey(localDate, -1) : localDate;
}

function zonedDateTimeToUtc(
    dateKey: string,
    changeoverTime: string,
    timezone: string,
): Date {
    const [year, month, day] = parseDateKey(dateKey);
    const [hour, minute, second] = parseChangeover(changeoverTime);
    const desired = Date.UTC(year, month - 1, day, hour, minute, second);
    let candidate = desired;
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const actual = zonedParts(new Date(candidate), timezone);
        const actualCivil = Date.UTC(
            actual.year,
            actual.month - 1,
            actual.day,
            actual.hour,
            actual.minute,
            actual.second,
        );
        const correction = desired - actualCivil;
        if (correction === 0) return new Date(candidate);
        candidate += correction;
    }
    throw new RangeError(`Changeover ${dateKey} tidak valid di ${timezone}`);
}

export function getProductionDateRangeUtc(
    startDate: string,
    endDate: string,
    settings: TimeSettings,
): { start: Date; endExclusive: Date } {
    if (startDate > endDate) throw new RangeError('Tanggal mulai setelah tanggal akhir');
    return {
        start: zonedDateTimeToUtc(startDate, settings.day_changeover_time, settings.timezone),
        endExclusive: zonedDateTimeToUtc(
            shiftDateKey(endDate, 1),
            settings.day_changeover_time,
            settings.timezone,
        ),
    };
}

export function isValidXrdWeightVector(
    weights: number[] | null | undefined,
    candidateCount: number,
): weights is number[] {
    return Boolean(
        weights &&
        weights.length === candidateCount &&
        weights.every(weight => Number.isFinite(weight) && weight >= 0) &&
        Math.abs(weights.reduce((sum, weight) => sum + weight, 0) - 1) < 1e-9,
    );
}

export function validateXrdLagConfig(
    profile: Pick<CementEvaluationProfile, 'xrdLagMethod' | 'xrdLagConfig'>,
): { valid: boolean; confidence: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH'; issues: string[] } {
    if (profile.xrdLagMethod === 'NONE') {
        return { valid: true, confidence: 'NONE', issues: [] };
    }

    const offsets = profile.xrdLagConfig.candidateDayOffsets ?? [0, -1, -2];
    const issues: string[] = [];
    if (
        offsets.length === 0 ||
        offsets.some(offset => !Number.isInteger(offset)) ||
        new Set(offsets).size !== offsets.length
    ) {
        issues.push('XRD candidate offsets must be a non-empty list of unique integers.');
    }
    if (
        profile.xrdLagMethod === 'WEIGHTED_WINDOW' &&
        !isValidXrdWeightVector(profile.xrdLagConfig.weights, offsets.length)
    ) {
        issues.push(
            'Weighted XRD strategy requires one non-negative weight per candidate and a total weight of 1.',
        );
    }
    return {
        valid: issues.length === 0,
        confidence:
            issues.length > 0
                ? 'NONE'
                : profile.xrdLagConfig.confidence ??
                  (profile.xrdLagMethod === 'CANDIDATE_WINDOW' ? 'LOW' : 'MEDIUM'),
        issues,
    };
}

function normalizeDate(value: string | Date): string {
    return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

function isEffective(
    item: { isActive: boolean; effectiveFrom: string; effectiveTo: string | null },
    date: string,
): boolean {
    return item.isActive &&
        item.effectiveFrom <= date &&
        (item.effectiveTo === null || item.effectiveTo >= date);
}

function iso(value: string | Date | null | undefined): string | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function maxIso(values: Array<string | null>): string | null {
    return values.filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
}

function emptyValue(unit: string | null, state: EvaluationState = 'SOURCE_STALE'): EvaluatedValue {
    return {
        value: null,
        unit,
        targetMin: null,
        targetMax: null,
        state,
        severity: state === 'PENDING_NOT_MATURE' ? 'INFO' : 'UNKNOWN',
        validCount: 0,
        totalCount: 0,
        excludedCount: 0,
        sourceUpdatedAt: null,
    };
}

function aggregateMapping(
    records: AnalysisRecord[],
    mapping: CementEvaluationMapping,
): EvaluatedValue {
    const exclusions: Record<string, number> = {};
    const values: number[] = [];
    const ordered = [...records].sort(
        (left, right) =>
            new Date(left.scheduled_time).getTime() -
            new Date(right.scheduled_time).getTime(),
    );
    for (const record of ordered) {
        const source = mapping.sourceField === 'production_values'
            ? record.production_values
            : record.values;
        const raw = source?.[mapping.sourceParameter];
        let reason: string | null = null;
        if (raw === null || raw === undefined) reason = 'NULLISH';
        else if (typeof raw !== 'number') reason = 'NOT_NUMERIC';
        else if (!Number.isFinite(raw)) reason = 'NON_FINITE';
        else if (raw === 0 && !mapping.includeZero) reason = 'ZERO_EXCLUDED';
        else if (mapping.validMin !== null && raw < mapping.validMin) reason = 'BELOW_MIN';
        else if (mapping.validMax !== null && raw > mapping.validMax) reason = 'ABOVE_MAX';
        if (reason) {
            exclusions[reason] = (exclusions[reason] ?? 0) + 1;
        } else {
            values.push(raw as number);
        }
    }

    const sourceUpdatedAt = maxIso(ordered.map(record => iso(record.created_at) ?? iso(record.scheduled_time)));
    if (values.length === 0) {
        return {
            ...emptyValue(mapping.unit, records.length > 0 ? 'INVALID' : 'SOURCE_STALE'),
            totalCount: records.length,
            excludedCount: records.length,
            exclusionReasons: exclusions,
            sourceUpdatedAt,
        };
    }

    let value: number;
    switch (mapping.aggregationMethod) {
        case 'LAST':
            value = values.at(-1)!;
            break;
        case 'SUM':
            value = values.reduce((sum, current) => sum + current, 0);
            break;
        case 'MIN':
            value = Math.min(...values);
            break;
        case 'MAX':
            value = Math.max(...values);
            break;
        default:
            value = values.reduce((sum, current) => sum + current, 0) / values.length;
    }
    return {
        value: value * mapping.conversionFactor,
        unit: mapping.unit,
        targetMin: null,
        targetMax: null,
        state: 'AVAILABLE',
        severity: 'UNKNOWN',
        validCount: values.length,
        totalCount: records.length,
        excludedCount: records.length - values.length,
        exclusionReasons: exclusions,
        sourceUpdatedAt,
    };
}

function aggregatePsdMapping(
    records: PsdEvaluationRecord[],
    mapping: CementEvaluationMapping,
): EvaluatedValue {
    const exclusions: Record<string, number> = {};
    const values: number[] = [];
    const ordered = [...records].sort((left, right) =>
        left.updatedAt.localeCompare(right.updatedAt),
    );
    for (const record of ordered) {
        const raw = mapping.sourceField === 'result_sizes'
            ? record.resultSizes[mapping.sourceParameter]
            : record.metrics[mapping.sourceParameter];
        let reason: string | null = null;
        if (raw === null || raw === undefined) reason = 'NULLISH';
        else if (typeof raw !== 'number') reason = 'NOT_NUMERIC';
        else if (!Number.isFinite(raw)) reason = 'NON_FINITE';
        else if (raw === 0 && !mapping.includeZero) reason = 'ZERO_EXCLUDED';
        else if (mapping.validMin !== null && raw < mapping.validMin) reason = 'BELOW_MIN';
        else if (mapping.validMax !== null && raw > mapping.validMax) reason = 'ABOVE_MAX';
        if (reason) exclusions[reason] = (exclusions[reason] ?? 0) + 1;
        else values.push(raw as number);
    }

    const sourceUpdatedAt = maxIso(ordered.map(record => record.updatedAt));
    if (values.length === 0) {
        return {
            ...emptyValue(mapping.unit, records.length > 0 ? 'INVALID' : 'SOURCE_STALE'),
            totalCount: records.length,
            excludedCount: records.length,
            exclusionReasons: exclusions,
            sourceUpdatedAt,
        };
    }

    let value: number;
    switch (mapping.aggregationMethod) {
        case 'LAST': value = values.at(-1)!; break;
        case 'SUM': value = values.reduce((sum, current) => sum + current, 0); break;
        case 'MIN': value = Math.min(...values); break;
        case 'MAX': value = Math.max(...values); break;
        default: value = values.reduce((sum, current) => sum + current, 0) / values.length;
    }
    return {
        value: value * mapping.conversionFactor,
        unit: mapping.unit,
        targetMin: null,
        targetMax: null,
        state: 'AVAILABLE',
        severity: 'UNKNOWN',
        validCount: values.length,
        totalCount: records.length,
        excludedCount: records.length - values.length,
        exclusionReasons: exclusions,
        sourceUpdatedAt,
    };
}

function findTarget(
    targets: CementEvaluationTarget[],
    code: string,
    date: string,
): CementEvaluationTarget | null {
    return targets.find(target =>
        target.canonicalCode === code &&
        target.approvalStatus === 'APPROVED' &&
        target.effectiveFrom <= date &&
        (target.effectiveTo === null || target.effectiveTo >= date),
    ) ?? null;
}

function evaluateTarget(
    value: EvaluatedValue,
    target: CementEvaluationTarget | null,
): EvaluatedValue {
    if (value.state !== 'AVAILABLE' || value.value === null) {
        return {
            ...value,
            targetMin: target?.minValue ?? null,
            targetMax: target?.maxValue ?? null,
            severity:
                value.state === 'PENDING_NOT_MATURE'
                    ? 'INFO'
                    : value.state === 'OVERDUE_MISSING'
                        ? 'WARN'
                        : 'UNKNOWN',
        };
    }
    if (!target) return { ...value, state: 'NO_TARGET', severity: 'UNKNOWN' };
    if (
        value.unit &&
        value.unit.trim().toLowerCase() !== target.unit.trim().toLowerCase()
    ) {
        return {
            ...value,
            state: 'INVALID',
            severity: 'UNKNOWN',
            targetMin: target.minValue,
            targetMax: target.maxValue,
        };
    }
    const fails =
        (target.minValue !== null && value.value < target.minValue) ||
        (target.maxValue !== null && value.value > target.maxValue);
    const warns = !fails && (
        (target.warnMin !== null && value.value < target.warnMin) ||
        (target.warnMax !== null && value.value > target.warnMax)
    );
    return {
        ...value,
        unit: target.unit,
        targetMin: target.minValue,
        targetMax: target.maxValue,
        severity: fails ? 'FAIL' : warns ? 'WARN' : 'OK',
    };
}

function enumerateDates(startDate: string, endDate: string): string[] {
    const dates: string[] = [];
    for (let date = startDate; date <= endDate; date = shiftDateKey(date, 1)) {
        dates.push(date);
    }
    return dates;
}

const INSIGHT_RULE_IDS = {
    targetFail: 'CEMENT_OUTCOME_TARGET_FAIL_V1',
    targetWarn: 'CEMENT_OUTCOME_TARGET_WARN_V1',
    outcomeOverdue: 'CEMENT_OUTCOME_OVERDUE_V1',
    noTarget: 'CEMENT_OUTCOME_NO_TARGET_V1',
    lowCoverage: 'CEMENT_DATA_COVERAGE_LOW_V1',
    staleSource: 'CEMENT_SOURCE_FRESHNESS_LOW_V1',
    xrdLowConfidence: 'CEMENT_XRD_LAG_LOW_CONFIDENCE_V1',
} as const;

function buildInsight(
    productionDate: string,
    outcomes: Record<string, EvaluatedValue>,
    dataQuality: {
        completenessPct: number;
        sourceStates: Record<string, string>;
    },
    xrd: {
        confidence: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH';
        method: string;
        candidateDates: string[];
    },
) {
    const evidence: Array<Record<string, any>> = [];
    const ruleIds: string[] = [];
    const messages: string[] = [];
    const severities: Severity[] = [];
    const severityRank: Record<Severity, number> = {
        UNKNOWN: 0,
        INFO: 1,
        OK: 2,
        WARN: 3,
        FAIL: 4,
    };
    const confidenceRank = { NONE: 0, LOW: 1, MEDIUM: 2, HIGH: 3 };
    let confidence: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' = 'HIGH';
    const lowerConfidence = (ceiling: typeof confidence) => {
        if (confidenceRank[confidence] > confidenceRank[ceiling]) confidence = ceiling;
    };
    const formatted = (value: number | null, unit: string | null) =>
        value === null
            ? 'tidak tersedia'
            : `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value)}${unit ? ` ${unit}` : ''}`;
    const addEvidence = (
        ruleId: string,
        code: string,
        value: EvaluatedValue,
    ) => {
        evidence.push({
            ruleId,
            canonicalCode: code,
            observedValue: value.value,
            referenceMin: value.targetMin,
            referenceMax: value.targetMax,
            sourceDate: productionDate,
            relation:
                value.value === null
                    ? 'MISSING'
                    : value.targetMin !== null && value.value < value.targetMin
                        ? 'BELOW'
                        : value.targetMax !== null && value.value > value.targetMax
                            ? 'ABOVE'
                            : 'WITHIN',
        });
    };

    for (const [code, value] of Object.entries(outcomes)) {
        if (value.severity === 'FAIL') {
            ruleIds.push(INSIGHT_RULE_IDS.targetFail);
            addEvidence(INSIGHT_RULE_IDS.targetFail, code, value);
            messages.push(`${code} di luar target (${formatted(value.value, value.unit)}).`);
            severities.push('FAIL');
        } else if (value.severity === 'WARN') {
            ruleIds.push(INSIGHT_RULE_IDS.targetWarn);
            addEvidence(INSIGHT_RULE_IDS.targetWarn, code, value);
            messages.push(`${code} mendekati batas target (${formatted(value.value, value.unit)}).`);
            severities.push('WARN');
        } else if (value.state === 'OVERDUE_MISSING') {
            ruleIds.push(INSIGHT_RULE_IDS.outcomeOverdue);
            addEvidence(INSIGHT_RULE_IDS.outcomeOverdue, code, value);
            messages.push(`${code} sudah jatuh tempo tetapi hasil belum tersedia.`);
            severities.push('WARN');
        } else if (value.state === 'NO_TARGET') {
            ruleIds.push(INSIGHT_RULE_IDS.noTarget);
            addEvidence(INSIGHT_RULE_IDS.noTarget, code, value);
            messages.push(`${code} tersedia tetapi target approved belum ada.`);
            severities.push('UNKNOWN');
            lowerConfidence('LOW');
        } else if (value.state === 'PENDING_NOT_MATURE') {
            messages.push(`${code} belum jatuh tempo sampai ${value.dueDate ?? 'tanggal due'}.`);
            severities.push('INFO');
        } else if (value.severity === 'OK') {
            severities.push('OK');
        }
    }

    if (dataQuality.completenessPct < 75) {
        ruleIds.push(INSIGHT_RULE_IDS.lowCoverage);
        evidence.push({
            ruleId: INSIGHT_RULE_IDS.lowCoverage,
            canonicalCode: 'DATA_COMPLETENESS',
            observedValue: dataQuality.completenessPct,
            referenceMin: 75,
            referenceMax: 100,
            sourceDate: productionDate,
            relation: 'BELOW',
        });
        messages.push(`Coverage sumber ${dataQuality.completenessPct}%; kandidat driver tidak diranking.`);
        lowerConfidence('LOW');
    }
    if (Object.values(dataQuality.sourceStates).some(state => state === 'SOURCE_STALE')) {
        ruleIds.push(INSIGHT_RULE_IDS.staleSource);
        messages.push('Sedikitnya satu sumber data stale.');
        lowerConfidence('LOW');
    }
    if (
        xrd.method !== 'NONE' &&
        (
            xrd.method === 'CANDIDATE_WINDOW' ||
            xrd.confidence === 'LOW' ||
            xrd.confidence === 'NONE'
        )
    ) {
        ruleIds.push(INSIGHT_RULE_IDS.xrdLowConfidence);
        messages.push(
            `XRD masih berupa kandidat ${xrd.candidateDates.join(', ')}; tidak diperlakukan sebagai clinker efektif tunggal.`,
        );
        lowerConfidence(xrd.confidence);
    }
    let severity = severities.reduce<Severity>(
        (strongest, current) =>
            severityRank[current] > severityRank[strongest] ? current : strongest,
        'UNKNOWN',
    );
    const outcomeValues = Object.values(outcomes);
    if (
        severity !== 'FAIL' &&
        severity !== 'WARN' &&
        outcomeValues.some(value =>
            ['NO_TARGET', 'INVALID', 'SOURCE_STALE'].includes(value.state),
        )
    ) {
        severity = 'UNKNOWN';
    } else if (
        severity === 'OK' &&
        outcomeValues.some(value => value.state === 'PENDING_NOT_MATURE')
    ) {
        severity = 'INFO';
    }
    if (messages.length === 0) {
        messages.push(
            severity === 'OK'
                ? 'Outcome dengan target approved berada dalam batas.'
                : 'Belum ada outcome matang yang dapat dievaluasi.',
        );
    }
    if (severity === 'FAIL' || severity === 'WARN') {
        messages.push(
            'Arah dan threshold kandidat driver belum disetujui process owner; tidak ada klaim sebab-akibat.',
        );
    }
    return {
        severity,
        confidence,
        summary: messages.join(' '),
        ruleIds: [...new Set(ruleIds)],
        evidence,
    };
}

export function buildEvaluationRows(input: BuildEvaluationInput): Array<Record<string, any>> {
    const settings: TimeSettings = {
        ...input.timeSettings,
        timezone: input.profile.timezoneOverride ?? input.timeSettings.timezone,
    };
    const mappings = input.parameterMap.filter(mapping => mapping.isActive);
    const psdRecordsByDate = new Map<string, PsdEvaluationRecord[]>();
    for (const record of input.psdRecords ?? []) {
        if (record.cementSampleId !== input.profile.cementSampleId) continue;
        const records = psdRecordsByDate.get(record.sampleDate) ?? [];
        records.push(record);
        psdRecordsByDate.set(record.sampleDate, records);
    }
    const recordsBySampleDate = new Map<string, AnalysisRecord[]>();
    for (const record of input.analysisRecords) {
        const date = getProductionDateKey(record.scheduled_time, settings);
        const key = `${record.sample_definition_id}|${date}`;
        const records = recordsBySampleDate.get(key) ?? [];
        records.push(record);
        recordsBySampleDate.set(key, records);
    }

    const qaUpdatedAt = maxIso(input.labResults.map(result => iso(result.imported_at)));
    const qaStale =
        !qaUpdatedAt ||
        new Date(input.dataAsOf).getTime() - new Date(qaUpdatedAt).getTime() > 48 * 3_600_000;
    const qaByDateCode = new Map<string, Map<string, { value: number | null; importedAt: string | null }>>();
    for (const result of [...input.labResults].sort((left, right) =>
        String(left.imported_at ?? '').localeCompare(String(right.imported_at ?? '')),
    )) {
        const date = normalizeDate(result.date);
        const mapping = mappings.find(candidate =>
            candidate.sourceType === 'CEMENT_QA' &&
            candidate.sourceParameter.trim().toLowerCase() === result.parameter_uji.trim().toLowerCase() &&
            isEffective(candidate, date),
        );
        if (!mapping) continue;
        const numeric = result.value === null ? null : Number(result.value);
        const dateValues = qaByDateCode.get(date) ?? new Map();
        dateValues.set(mapping.canonicalCode, {
            value: numeric !== null && Number.isFinite(numeric)
                ? numeric * mapping.conversionFactor
                : null,
            importedAt: iso(result.imported_at),
        });
        qaByDateCode.set(date, dateValues);
    }

    const mappedAnalysisValue = (mapping: CementEvaluationMapping, date: string): EvaluatedValue => {
        if (!mapping.sourceSampleId) return emptyValue(mapping.unit, 'INVALID');
        return aggregateMapping(
            recordsBySampleDate.get(`${mapping.sourceSampleId}|${date}`) ?? [],
            mapping,
        );
    };

    return enumerateDates(input.startDate, input.endDate).map(productionDate => {
        const outcomes: Record<string, EvaluatedValue> = {};
        const cementQc: Record<string, EvaluatedValue> = {};
        const cementQa: Record<string, EvaluatedValue> = {};
        const feeders: Record<string, EvaluatedValue> = {};
        const psd: Record<string, EvaluatedValue> = {};
        const qaValues = qaByDateCode.get(productionDate) ?? new Map();

        for (const mapping of mappings.filter(item => isEffective(item, productionDate))) {
            if (mapping.sourceType === 'CEMENT_QA') {
                const qa = qaValues.get(mapping.canonicalCode);
                let value = qa?.value ?? null;
                let state: EvaluationState = value !== null ? 'AVAILABLE' : qaStale ? 'SOURCE_STALE' : 'INVALID';
                let dueDate: string | null = null;
                if (OUTCOME_CODES.has(mapping.canonicalCode)) {
                    dueDate = shiftDateKey(
                        productionDate,
                        OUTCOME_MATURITY_DAYS[mapping.canonicalCode] ?? 0,
                    );
                    if (value === null) {
                        const asOfDate = getProductionDateKey(input.dataAsOf, settings);
                        state = asOfDate < dueDate
                            ? 'PENDING_NOT_MATURE'
                            : qaStale
                                ? 'SOURCE_STALE'
                                : 'OVERDUE_MISSING';
                    }
                }
                const evaluated: EvaluatedValue = {
                    value,
                    unit: mapping.unit,
                    targetMin: null,
                    targetMax: null,
                    state,
                    severity: state === 'PENDING_NOT_MATURE' ? 'INFO' : 'UNKNOWN',
                    validCount: value === null ? 0 : 1,
                    totalCount: qa ? 1 : 0,
                    excludedCount: qa && value === null ? 1 : 0,
                    dueDate,
                    sourceUpdatedAt: qa?.importedAt ?? qaUpdatedAt,
                };
                if (OUTCOME_CODES.has(mapping.canonicalCode)) {
                    outcomes[mapping.canonicalCode] = evaluateTarget(
                        evaluated,
                        findTarget(input.targets, mapping.canonicalCode, productionDate),
                    );
                } else {
                    cementQa[mapping.canonicalCode] = evaluated;
                }
            } else if (mapping.sourceType === 'CEMENT_QC') {
                cementQc[mapping.canonicalCode] = mappedAnalysisValue(mapping, productionDate);
            } else if (mapping.sourceType === 'FEEDER') {
                feeders[mapping.canonicalCode] = mappedAnalysisValue(mapping, productionDate);
            } else if (mapping.sourceType === 'PSD') {
                psd[mapping.canonicalCode] = aggregatePsdMapping(
                    psdRecordsByDate.get(productionDate) ?? [],
                    mapping,
                );
            }
        }

        const candidateOffsets = input.profile.xrdLagMethod === 'NONE'
            ? []
            : input.profile.xrdLagConfig.candidateDayOffsets ?? [0, -1, -2];
        const candidateDates = candidateOffsets.map(offset => shiftDateKey(productionDate, offset));
        const xrdMappings = mappings.filter(mapping =>
            mapping.sourceType === 'XRD' && isEffective(mapping, productionDate),
        );
        const candidates = candidateDates.map(date => ({
            date,
            values: Object.fromEntries(
                xrdMappings.map(mapping => [
                    mapping.canonicalCode,
                    mappedAnalysisValue(mapping, date),
                ]),
            ),
        }));
        const xrdValues: Record<string, EvaluatedValue> = {};
        const weights = input.profile.xrdLagConfig.weights ?? null;
        const lagValidation = validateXrdLagConfig(input.profile);
        if (
            input.profile.xrdLagMethod === 'WEIGHTED_WINDOW' &&
            isValidXrdWeightVector(weights, candidates.length)
        ) {
            for (const mapping of xrdMappings) {
                const values = candidates.map(candidate =>
                    candidate.values[mapping.canonicalCode]?.value ?? null,
                );
                if (values.every((value): value is number => value !== null)) {
                    xrdValues[mapping.canonicalCode] = {
                        ...emptyValue(mapping.unit),
                        value: values.reduce(
                            (sum, value, index) => sum + value * weights[index],
                            0,
                        ),
                        state: 'AVAILABLE',
                        severity: 'UNKNOWN',
                        validCount: values.length,
                        totalCount: values.length,
                        excludedCount: 0,
                    };
                }
            }
        }

        const qaQcDelta: Record<string, number | null> = {};
        for (const code of new Set([...Object.keys(cementQc), ...Object.keys(cementQa)])) {
            const qc = cementQc[code]?.value ?? null;
            const qa = cementQa[code]?.value ?? null;
            qaQcDelta[code] = qc !== null && qa !== null ? qc - qa : null;
        }

        const hasCementQc = Object.values(cementQc).some(value => value.value !== null);
        const hasCementQa = [...Object.values(outcomes), ...Object.values(cementQa)]
            .some(value => value.value !== null);
        const hasFeeder = Object.values(feeders).some(value => value.value !== null);
        const hasXrd = candidates.some(candidate =>
            Object.values(candidate.values).some(value => value.value !== null),
        );
        const psdApplicable = mappings.some(mapping =>
            mapping.sourceType === 'PSD' && isEffective(mapping, productionDate),
        );
        const hasPsd = Object.values(psd).some(value => value.value !== null);
        const dayPsdRecords = psdRecordsByDate.get(productionDate) ?? [];
        const availability = [
            hasCementQc,
            hasCementQa,
            hasFeeder,
            ...(input.profile.xrdLagMethod === 'NONE' ? [] : [hasXrd]),
        ];
        const warnings: string[] = [];
        if (!hasCementQc) warnings.push('Data Cement QC tidak tersedia.');
        if (!hasCementQa) warnings.push('Data Cement QA tidak tersedia.');
        if (!hasFeeder) warnings.push('Data feeder tidak lengkap.');
        if (input.profile.xrdLagMethod !== 'NONE' && !hasXrd) {
            warnings.push('Kandidat XRD tidak tersedia.');
        }
        if (psdApplicable && !hasPsd) {
            warnings.push('Data PSD opsional tidak tersedia; outcome tidak berubah.');
        }
        const psdIssueCount = dayPsdRecords.reduce(
            (count, record) => count + record.validationIssues.length,
            0,
        );
        if (psdIssueCount > 0) {
            warnings.push(`PSD memiliki ${psdIssueCount} validation warning dari source workbook.`);
        }
        warnings.push(...lagValidation.issues);

        const dataQuality = {
            completenessPct: Math.round(
                availability.filter(Boolean).length / availability.length * 100,
            ),
            sourceStates: {
                CEMENT_QC: hasCementQc ? 'COMPLETE' : 'SOURCE_STALE',
                CEMENT_QA: hasCementQa ? 'COMPLETE' : qaStale ? 'SOURCE_STALE' : 'PARTIAL',
                FEEDER: hasFeeder ? 'COMPLETE' : 'PARTIAL',
                XRD: input.profile.xrdLagMethod === 'NONE'
                    ? 'NOT_APPLICABLE'
                    : hasXrd ? 'AVAILABLE' : 'SOURCE_STALE',
                PSD: !psdApplicable
                    ? 'NOT_APPLICABLE'
                    : hasPsd
                        ? 'COMPLETE'
                        : dayPsdRecords.length > 0 ? 'PARTIAL' : 'SOURCE_STALE',
            },
            warnings,
        };
        const xrd = {
            values: xrdValues,
            method: input.profile.xrdLagMethod,
            candidateDates,
            weights,
            confidence: lagValidation.confidence,
            candidates,
        };

        return {
            key: `${productionDate}:${input.profile.cementSampleId}`,
            productionDate,
            cementSampleId: input.profile.cementSampleId,
            cementSampleName: input.profile.cementSampleName,
            outcomes,
            cementQc,
            cementQa,
            qaQcDelta,
            feeders,
            psd,
            psdProvenance: {
                recordCount: dayPsdRecords.length,
                recordIds: dayPsdRecords.map(record => record.id),
                sourceSampleNames: [...new Set(dayPsdRecords.map(record => record.sourceSampleName))],
                sourceWorkbookNames: [...new Set(dayPsdRecords.map(record => record.sourceWorkbookName))],
                sourceUpdatedAt: maxIso(dayPsdRecords.map(record => record.updatedAt)),
            },
            xrd,
            dataQuality,
            insight: buildInsight(productionDate, outcomes, dataQuality, xrd),
            dataAsOf: input.dataAsOf,
        };
    });
}

export function validateTarget(
    target: CementEvaluationTarget,
    parameterUnit: string | null | undefined,
    existingTargets: CementEvaluationTarget[],
): string[] {
    const errors: string[] = [];
    if (
        target.minValue === null &&
        target.maxValue === null &&
        target.nominalValue === null
    ) errors.push('Target memerlukan nilai minimum, maksimum, atau nominal.');
    if (
        target.minValue !== null &&
        target.maxValue !== null &&
        target.minValue > target.maxValue
    ) errors.push('Nilai maksimum target harus lebih besar atau sama dengan minimum.');
    if (
        target.warnMin !== null &&
        target.warnMax !== null &&
        target.warnMin > target.warnMax
    ) errors.push('Batas warning maksimum harus lebih besar atau sama dengan minimum.');
    try {
        parseDateKey(target.effectiveFrom);
        if (target.effectiveTo) parseDateKey(target.effectiveTo);
    } catch {
        errors.push('Tanggal efektif target tidak valid.');
    }
    if (target.effectiveTo && target.effectiveTo < target.effectiveFrom) {
        errors.push('Tanggal akhir target tidak boleh sebelum tanggal mulai.');
    }
    if (!target.unit.trim()) errors.push('Unit target wajib diisi.');
    if (
        parameterUnit &&
        parameterUnit.trim().toLowerCase() !== target.unit.trim().toLowerCase()
    ) errors.push(`Unit target ${target.unit} tidak sama dengan unit parameter ${parameterUnit}.`);
    if (!target.specificationRef.trim()) errors.push('Referensi spesifikasi resmi wajib diisi.');
    if (target.approvalStatus === 'APPROVED') {
        const overlap = existingTargets.some(existing =>
            existing !== target &&
            (target.id ? existing.id !== target.id : true) &&
            existing.approvalStatus === 'APPROVED' &&
            existing.cementSampleId === target.cementSampleId &&
            existing.canonicalCode === target.canonicalCode &&
            target.effectiveFrom <= (existing.effectiveTo ?? '9999-12-31') &&
            existing.effectiveFrom <= (target.effectiveTo ?? '9999-12-31'),
        );
        if (overlap) errors.push('Target approved untuk parameter dan periode yang sama bertumpang tindih.');
    }
    return errors;
}
