import { useQuery } from '@tanstack/react-query';
import {
    AlertCircle,
    CheckCircle2,
    ChevronRight,
    CircleDashed,
    Columns3,
    Database,
    Download,
    Filter,
    Info,
    RefreshCw,
    SlidersHorizontal,
    X,
    XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useQueryMetadata } from '../hooks';
import { api } from '../services/apiProvider';
import {
    buildCementEvaluationProductOptions,
    buildCementEvaluationExportMetadataRows,
    buildCementEvaluationExportValueRows,
} from '../services/domain/cementEvaluation';
import { usePermissions } from '../services/permissions';
import { useAuthStore } from '../stores/authStore';
import { useToast } from '../components/Toast';
import { CementTargetConfigDialog } from '../components/cementEvaluation/CementTargetConfigDialog';
import type {
    CementEvaluationRow,
    EvaluatedValue,
    EvaluationSeverity,
    EvaluationValueState,
} from '../types';

type GroupKey =
    | 'outcomes'
    | 'cementQc'
    | 'cementQa'
    | 'qaQcDelta'
    | 'feeders'
    | 'xrd'
    | 'psd'
    | 'dataQuality'
    | 'insight';

const OUTCOME_ORDER = ['KT3D', 'KT7D', 'KT28D', 'SET_AWAL', 'SET_AKHIR'];
const GROUP_LABELS: Record<GroupKey, string> = {
    outcomes: 'Goal / Outcome',
    cementQc: 'Semen QC',
    cementQa: 'Semen QA',
    qaQcDelta: 'Delta QA–QC',
    feeders: 'Feeder',
    xrd: 'XRD Candidate Window',
    psd: 'PSD',
    dataQuality: 'Data Quality',
    insight: 'Insight',
};
const DEFAULT_GROUPS: Record<GroupKey, boolean> = {
    outcomes: true,
    cementQc: true,
    cementQa: true,
    qaQcDelta: false,
    feeders: true,
    xrd: true,
    psd: true,
    dataQuality: true,
    insight: true,
};

const stateLabel: Record<EvaluationValueState, string> = {
    AVAILABLE: 'Tersedia',
    PENDING_NOT_MATURE: 'Belum jatuh tempo',
    OVERDUE_MISSING: 'Lewat jatuh tempo',
    SOURCE_STALE: 'Sumber stale',
    INVALID: 'Tidak valid',
    NO_TARGET: 'Target belum ada',
};

const valueStateStyle: Record<EvaluationValueState, string> = {
    AVAILABLE: 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
    PENDING_NOT_MATURE: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
    OVERDUE_MISSING: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    SOURCE_STALE: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    INVALID: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300',
    NO_TARGET: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300',
};

const severityStyle: Record<EvaluationSeverity, string> = {
    OK: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    INFO: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
    WARN: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
    FAIL: 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300',
    UNKNOWN: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const formatNumber = (value: number | null): string =>
    value === null
        ? '—'
        : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value);

const uniqueCodes = (
    rows: CementEvaluationRow[],
    selector: (row: CementEvaluationRow) => Record<string, unknown>,
    preferred: string[] = [],
): string[] => {
    const found = new Set(rows.flatMap(row => Object.keys(selector(row))));
    return [
        ...preferred.filter(code => found.delete(code)),
        ...[...found].sort(),
    ];
};

const severityIcon = (severity: EvaluationSeverity) => {
    if (severity === 'OK') return <CheckCircle2 size={13} aria-hidden />;
    if (severity === 'FAIL') return <XCircle size={13} aria-hidden />;
    if (severity === 'WARN') return <AlertCircle size={13} aria-hidden />;
    if (severity === 'INFO') return <Info size={13} aria-hidden />;
    return <CircleDashed size={13} aria-hidden />;
};

const ValueCell: React.FC<{ value?: EvaluatedValue }> = ({ value }) => {
    if (!value) return <span className="text-slate-300 dark:text-slate-700">—</span>;
    const title = [
        stateLabel[value.state],
        value.targetMin !== null || value.targetMax !== null
            ? `Target ${formatNumber(value.targetMin)}–${formatNumber(value.targetMax)}`
            : 'Target belum tersedia',
        `Valid ${value.validCount ?? 0}/${value.totalCount ?? 0}`,
        value.dueDate ? `Due ${value.dueDate}` : null,
    ].filter(Boolean).join(' • ');

    return (
        <div
            title={title}
            className={`min-w-[108px] rounded-lg border px-2 py-1.5 ${valueStateStyle[value.state]}`}
        >
            <div className="flex items-center justify-between gap-2">
                <span className="font-semibold tabular-nums">
                    {formatNumber(value.value)}
                    {value.value !== null && value.unit ? (
                        <span className="ml-1 text-[10px] font-normal opacity-70">{value.unit}</span>
                    ) : null}
                </span>
                {severityIcon(value.severity)}
            </div>
            <div className="mt-0.5 truncate text-[10px] font-medium">
                {value.severity === 'UNKNOWN' ? stateLabel[value.state] : value.severity}
            </div>
        </div>
    );
};

const OverallBadge: React.FC<{ row: CementEvaluationRow }> = ({ row }) => {
    const outcomeValues = Object.values(row.outcomes) as EvaluatedValue[];
    const severities = [
        ...outcomeValues.map(value => value.severity),
        row.insight.severity,
    ];
    const states = outcomeValues.map(value => value.state);
    const severity: EvaluationSeverity = severities.includes('FAIL')
        ? 'FAIL'
        : severities.includes('WARN')
            ? 'WARN'
            : states.some(state => ['NO_TARGET', 'INVALID', 'SOURCE_STALE'].includes(state))
                ? 'UNKNOWN'
                : states.includes('PENDING_NOT_MATURE')
                    ? 'INFO'
                    : severities.includes('OK')
                        ? 'OK'
                        : severities.includes('INFO')
                            ? 'INFO'
                            : 'UNKNOWN';
    const label = severity === 'OK' ? 'PASS' : severity;
    return (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${severityStyle[severity]}`}>
            {severityIcon(severity)}
            {label}
        </span>
    );
};

const DetailDrawer: React.FC<{
    row: CementEvaluationRow;
    contextRows: CementEvaluationRow[];
    onClose: () => void;
}> = ({ row, contextRows, onClose }) => {
    const groups: Array<[string, Record<string, EvaluatedValue>]> = [
        ['Goal / Outcome', row.outcomes],
        ['Semen QC', row.cementQc],
        ['Semen QA', row.cementQa],
        ['Feeder', row.feeders],
        ['PSD (supporting evidence)', row.psd],
    ];
    const sampleRows = contextRows
        .filter(candidate => candidate.cementSampleId === row.cementSampleId)
        .sort((left, right) => left.productionDate.localeCompare(right.productionDate));
    const selectedIndex = sampleRows.findIndex(candidate => candidate.productionDate === row.productionDate);
    const trendRows = selectedIndex >= 0
        ? sampleRows.slice(Math.max(0, selectedIndex - 7), selectedIndex + 8)
        : [row];

    return (
        <div className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-[1px]" onClick={onClose}>
            <aside
                role="dialog"
                aria-modal="true"
                aria-label={`Detail evaluasi ${row.productionDate}`}
                className="absolute inset-y-0 right-0 flex w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
                onClick={event => event.stopPropagation()}
            >
                <header className="flex items-start justify-between border-b border-slate-200 px-6 py-5 dark:border-slate-800">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600 dark:text-blue-400">
                            Evidence detail
                        </p>
                        <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                            {row.cementSampleName}
                        </h2>
                        <p className="mt-1 text-sm text-slate-500">
                            Production date {row.productionDate} • data as of {new Date(row.dataAsOf).toLocaleString('id-ID')}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-900"
                        aria-label="Tutup detail"
                    >
                        <X size={18} />
                    </button>
                </header>

                <div className="flex-1 space-y-6 overflow-y-auto p-6">
                    <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <p className="text-[11px] uppercase text-slate-400">Completeness</p>
                            <p className="mt-1 text-xl font-bold">{row.dataQuality.completenessPct}%</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <p className="text-[11px] uppercase text-slate-400">XRD method</p>
                            <p className="mt-1 text-sm font-bold">{row.xrd.method}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                            <p className="text-[11px] uppercase text-slate-400">Confidence</p>
                            <p className="mt-1 text-sm font-bold">Insight {row.insight.confidence ?? 'UNKNOWN'} • XRD {row.xrd.confidence}</p>
                        </div>
                    </section>

                    <section>
                        <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                            Mini trend
                        </h3>
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                            <div className="flex min-w-max gap-2 p-3">
                                {trendRows.map(trendRow => (
                                    <div
                                        key={trendRow.productionDate}
                                        className={`w-32 rounded-lg border p-2 ${
                                            trendRow.productionDate === row.productionDate
                                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30'
                                                : 'border-slate-200 dark:border-slate-800'
                                        }`}
                                    >
                                        <p className="mb-2 text-[10px] font-bold text-slate-500">
                                            {trendRow.productionDate}
                                        </p>
                                        <OverallBadge row={trendRow} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>

                    {groups.map(([label, values]) => (
                        <section key={label}>
                            <h3 className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">{label}</h3>
                            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                                {Object.entries(values).length === 0 ? (
                                    <p className="p-3 text-sm text-slate-400">Tidak ada parameter.</p>
                                ) : Object.entries(values).map(([code, value]) => (
                                    <div key={code} className="grid grid-cols-[130px_1fr] gap-3 border-b border-slate-100 p-3 last:border-b-0 dark:border-slate-900">
                                        <div>
                                            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{code}</p>
                                            <p className="mt-1 text-[10px] text-slate-400">{stateLabel[value.state]}</p>
                                        </div>
                                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                                            <span>Nilai: <b>{formatNumber(value.value)} {value.unit}</b></span>
                                            <span>Severity: <b>{value.severity}</b></span>
                                            <span>Target: <b>{formatNumber(value.targetMin)}–{formatNumber(value.targetMax)}</b></span>
                                            <span>Count: <b>{value.validCount ?? 0}/{value.totalCount ?? 0}</b></span>
                                            {value.dueDate ? <span>Due: <b>{value.dueDate}</b></span> : null}
                                            <span>Excluded: <b>{value.excludedCount ?? 0}</b></span>
                                            {value.exclusionReasons && Object.keys(value.exclusionReasons).length > 0 ? (
                                                <span className="col-span-2">
                                                    Alasan exclude: <b>{Object.entries(value.exclusionReasons).map(([reason, count]) => `${reason} (${count})`).join(', ')}</b>
                                                </span>
                                            ) : null}
                                            {value.sourceUpdatedAt ? (
                                                <span className="col-span-2 text-slate-500">
                                                    Source updated {new Date(value.sourceUpdatedAt).toLocaleString('id-ID')}
                                                </span>
                                            ) : null}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    ))}

                    <section>
                        <h3 className="mb-2 text-sm font-bold">Kandidat XRD (bukan nilai efektif)</h3>
                        <div className="space-y-2">
                            {(row.xrd.candidates ?? []).map((candidate, index) => (
                                <div key={candidate.date} className="rounded-xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
                                    <div className="flex items-center justify-between">
                                        <b className="text-xs">D{index === 0 ? '' : `-${index}`} • {candidate.date}</b>
                                        <span className="text-[10px] text-slate-400">
                                            {row.xrd.weights?.[index] !== undefined ? `weight ${row.xrd.weights[index]}` : 'candidate only'}
                                        </span>
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        {(Object.entries(candidate.values) as Array<[string, EvaluatedValue]>).map(([code, value]) => (
                                            <span key={code} className="rounded-md bg-slate-100 px-2 py-1 text-[11px] dark:bg-slate-900">
                                                {code}: <b>{formatNumber(value.value)}</b>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <h3 className="text-sm font-bold">PSD provenance</h3>
                        <div className="mt-2 grid gap-1 text-xs text-slate-600 dark:text-slate-300">
                            <span>Source rows: <b>{row.psdProvenance.recordCount}</b></span>
                            <span>Workbook: <b>{row.psdProvenance.sourceWorkbookNames.join(', ') || '—'}</b></span>
                            <span>Sample source: <b>{row.psdProvenance.sourceSampleNames.join(', ') || '—'}</b></span>
                            <span>Record IDs: <b className="break-all">{row.psdProvenance.recordIds.join(', ') || '—'}</b></span>
                            <span>Source updated: <b>{row.psdProvenance.sourceUpdatedAt ? new Date(row.psdProvenance.sourceUpdatedAt).toLocaleString('id-ID') : '—'}</b></span>
                        </div>
                        <p className="mt-3 text-[11px] text-slate-500">
                            PSD adalah evidence pendukung. Missing PSD atau unit yang masih menunggu controlled specification tidak mengubah PASS/FAIL outcome.
                        </p>
                    </section>

                    <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                        <h3 className="text-sm font-bold">Insight & evidence</h3>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{row.insight.summary}</p>
                        {row.insight.evidence.length === 0 ? (
                            <p className="mt-2 text-xs text-slate-400">Belum ada rule evidence yang aktif untuk baris ini.</p>
                        ) : (
                            <div className="mt-3 space-y-2">
                                {row.insight.evidence.map((evidence, index) => (
                                    <div key={`${evidence.ruleId}-${index}`} className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-900">
                                        <b>{evidence.ruleId}</b> • {evidence.canonicalCode} • {evidence.relation}
                                        <div className="mt-1 text-slate-500">
                                            observed {formatNumber(evidence.observedValue)}; reference {formatNumber(evidence.referenceMin)}–{formatNumber(evidence.referenceMax)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {row.dataQuality.warnings.length > 0 ? (
                        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30">
                            <h3 className="text-sm font-bold text-amber-800 dark:text-amber-300">Data quality warnings</h3>
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-700 dark:text-amber-400">
                                {row.dataQuality.warnings.map(warning => <li key={warning}>{warning}</li>)}
                            </ul>
                        </section>
                    ) : null}
                </div>
            </aside>
        </div>
    );
};

export const CementEvaluationPage: React.FC = () => {
    const { showToast } = useToast();
    const userProfile = useAuthStore(state => state.userProfile);
    const setUserProfile = useAuthStore(state => state.setUserProfile);
    const permissions = usePermissions(userProfile);
    const { plants, units, subUnits, samples, isLoading: metadataLoading } = useQueryMetadata();
    const [startDate, setStartDate] = useState(() => {
        const date = new Date();
        date.setDate(date.getDate() - 7);
        return date.toISOString().slice(0, 10);
    });
    const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [plantKey, setPlantKey] = useState('');
    const [sampleId, setSampleId] = useState('');
    const [outcomeState, setOutcomeState] = useState<'ALL' | EvaluationValueState>('ALL');
    const [severity, setSeverity] = useState<'ALL' | EvaluationSeverity>('ALL');
    const [insightSeverity, setInsightSeverity] = useState<'ALL' | EvaluationSeverity>('ALL');
    const [minimumCompleteness, setMinimumCompleteness] = useState(0);
    const [groups, setGroups] = useState(DEFAULT_GROUPS);
    const [selectedPsdCodes, setSelectedPsdCodes] = useState<Set<string>>(new Set());
    const [selectedRow, setSelectedRow] = useState<CementEvaluationRow | null>(null);
    const [isExporting, setIsExporting] = useState(false);
    const [isTargetEditorOpen, setIsTargetEditorOpen] = useState(false);

    const productOptions = useMemo(
        () => buildCementEvaluationProductOptions({
            plants,
            units,
            subUnits,
            samples,
            canAccessPlant: plantId => permissions.canAccessScope('plants', plantId),
        }),
        [plants, units, subUnits, samples, userProfile],
    );
    const accessibleProductOptions = useMemo(
        () => productOptions.filter(option => option.accessible),
        [productOptions],
    );
    const plantOptions = useMemo(() => {
        const byPlant = new Map<string, {
            key: string;
            name: string;
            accessible: boolean;
        }>();
        productOptions.forEach(option => {
            const current = byPlant.get(option.plantKey);
            byPlant.set(option.plantKey, {
                key: option.plantKey,
                name: option.plantName,
                accessible: Boolean(current?.accessible || option.accessible),
            });
        });
        return [...byPlant.values()].sort((left, right) =>
            left.name.localeCompare(right.name, 'id', {
                numeric: true,
                sensitivity: 'base',
            }),
        );
    }, [productOptions]);
    const productsForSelectedPlant = useMemo(
        () => accessibleProductOptions.filter(option => option.plantKey === plantKey),
        [accessibleProductOptions, plantKey],
    );
    const canManageTargets =
        userProfile?.role === 'admin' || userProfile?.role === 'manager';

    useEffect(() => {
        if (accessibleProductOptions.length === 0) {
            if (plantKey) setPlantKey('');
            if (sampleId) setSampleId('');
            return;
        }

        const currentProduct = accessibleProductOptions.find(
            option => option.sampleId === sampleId,
        );
        if (currentProduct) {
            if (plantKey !== currentProduct.plantKey) {
                setPlantKey(currentProduct.plantKey);
            }
            return;
        }

        setPlantKey(accessibleProductOptions[0].plantKey);
        setSampleId(accessibleProductOptions[0].sampleId);
    }, [accessibleProductOptions, plantKey, sampleId]);

    const handlePlantChange = (nextPlantKey: string) => {
        const firstProduct = accessibleProductOptions.find(
            option => option.plantKey === nextPlantKey,
        );
        setPlantKey(nextPlantKey);
        setSampleId(firstProduct?.sampleId ?? '');
        setSelectedRow(null);
    };

    const handleProductChange = (nextSampleId: string) => {
        setSampleId(nextSampleId);
        setSelectedRow(null);
    };

    const evaluation = useQuery({
        queryKey: ['cement-evaluation', sampleId, startDate, endDate],
        queryFn: () => api.cementEvaluation.getEvaluation({ sampleId, startDate, endDate }),
        enabled: Boolean(sampleId && startDate && endDate && startDate <= endDate),
        staleTime: 60_000,
    });

    const rows = evaluation.data?.rows ?? [];
    const psdParameters = evaluation.data?.psdParameters ?? [];
    useEffect(() => {
        const available = new Set(psdParameters.map(parameter => parameter.code));
        setSelectedPsdCodes(current => {
            const retained = new Set([...current].filter(code => available.has(code as any)));
            if (retained.size > 0 || psdParameters.length === 0) return retained;
            return new Set(
                psdParameters
                    .filter(parameter => parameter.defaultVisible)
                    .map(parameter => parameter.code),
            );
        });
    }, [psdParameters.map(parameter => parameter.code).join('|')]);
    const visibleRows = useMemo(() => rows.filter(row => {
        const outcomeValues = Object.values(row.outcomes);
        if (outcomeState !== 'ALL' && !outcomeValues.some(value => value.state === outcomeState)) return false;
        if (
            severity !== 'ALL' &&
            ![...outcomeValues.map(value => value.severity), row.insight.severity].includes(severity)
        ) return false;
        if (insightSeverity !== 'ALL' && row.insight.severity !== insightSeverity) return false;
        return row.dataQuality.completenessPct >= minimumCompleteness;
    }), [rows, outcomeState, severity, insightSeverity, minimumCompleteness]);

    const columns = useMemo(() => ({
        outcomes: uniqueCodes(rows, row => row.outcomes, OUTCOME_ORDER),
        cementQc: uniqueCodes(rows, row => row.cementQc),
        cementQa: uniqueCodes(rows, row => row.cementQa),
        qaQcDelta: uniqueCodes(rows, row => row.qaQcDelta),
        feeders: uniqueCodes(rows, row => row.feeders),
        xrd: uniqueCodes(rows, row => ({
            ...row.xrd.values,
            ...Object.assign({}, ...(row.xrd.candidates ?? []).map(candidate => candidate.values)),
        })),
        psd: uniqueCodes(rows, row => row.psd).filter(code => selectedPsdCodes.has(code)),
    }), [rows, selectedPsdCodes]);

    const handleRefresh = async () => {
        const version = useAuthStore.getState().sessionVersion;
        try {
            const { data } = await api.auth.getUser();
            if (!data.user) {
                throw new Error('Sesi login tidak aktif. Silakan login ulang.');
            }
            const freshProfile = await api.auth.getUserProfile(data.user.id, true);
            if (useAuthStore.getState().sessionVersion !== version) return;
            setUserProfile(freshProfile);
            await evaluation.refetch();
        } catch (error) {
            showToast('error', (error as Error).message);
        }
    };

    const setPreset = (preset: 'summary' | 'qa-qc' | 'process' | 'all') => {
        if (preset === 'summary') {
            setGroups({
                outcomes: true,
                cementQc: false,
                cementQa: false,
                qaQcDelta: false,
                feeders: false,
                xrd: false,
                psd: false,
                dataQuality: true,
                insight: true,
            });
        } else if (preset === 'qa-qc') {
            setGroups({
                outcomes: true,
                cementQc: true,
                cementQa: true,
                qaQcDelta: true,
                feeders: false,
                xrd: false,
                psd: false,
                dataQuality: true,
                insight: false,
            });
        } else if (preset === 'process') {
            setGroups({
                outcomes: true,
                cementQc: false,
                cementQa: false,
                qaQcDelta: false,
                feeders: true,
                xrd: true,
                psd: true,
                dataQuality: true,
                insight: true,
            });
        } else {
            setGroups(Object.fromEntries(
                Object.keys(DEFAULT_GROUPS).map(key => [key, true]),
            ) as Record<GroupKey, boolean>);
        }
    };

    const handleExport = async () => {
        if (visibleRows.length === 0) return;
        setIsExporting(true);
        try {
            const [{ default: ExcelJS }, { saveAs }] = await Promise.all([
                import('exceljs'),
                import('file-saver'),
            ]);
            const workbook = new ExcelJS.Workbook();
            workbook.creator = 'CemLab QC';
            workbook.created = new Date();
            const exportRows = visibleRows.map(row => ({
                ...row,
                psd: Object.fromEntries(
                    Object.entries(row.psd).filter(([code]) => selectedPsdCodes.has(code)),
                ),
            }));

            const addObjectSheet = (
                name: string,
                objectRows: Array<Record<string, unknown>>,
            ) => {
                const sheet = workbook.addWorksheet(name);
                const keys = objectRows.length > 0 ? Object.keys(objectRows[0]) : [];
                sheet.columns = keys.map(key => ({
                    header: key,
                    key,
                    width: Math.min(42, Math.max(14, key.length + 2)),
                }));
                sheet.addRows(objectRows);
                sheet.views = [{ state: 'frozen', ySplit: 1 }];
                sheet.autoFilter = keys.length > 0
                    ? { from: { row: 1, column: 1 }, to: { row: 1, column: keys.length } }
                    : undefined;
                const header = sheet.getRow(1);
                header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                header.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FF1E3A5F' },
                };
                header.alignment = { vertical: 'middle', horizontal: 'center' };
                header.height = 24;
                sheet.eachRow((row, rowNumber) => {
                    if (rowNumber > 1 && rowNumber % 2 === 1) {
                        row.fill = {
                            type: 'pattern',
                            pattern: 'solid',
                            fgColor: { argb: 'FFF8FAFC' },
                        };
                    }
                });
                return sheet;
            };

            addObjectSheet(
                'Evaluation Values',
                buildCementEvaluationExportValueRows(exportRows) as unknown as Array<Record<string, unknown>>,
            );
            addObjectSheet(
                'Row Metadata',
                buildCementEvaluationExportMetadataRows(exportRows) as unknown as Array<Record<string, unknown>>,
            );
            addObjectSheet(
                'Insight Evidence',
                visibleRows.flatMap(row =>
                    row.insight.evidence.map(evidence => ({
                        productionDate: row.productionDate,
                        cementSampleId: row.cementSampleId,
                        cementSampleName: row.cementSampleName,
                        insightSeverity: row.insight.severity,
                        insightConfidence: row.insight.confidence ?? 'UNKNOWN',
                        ...evidence,
                    })),
                ),
            );

            const buffer = await workbook.xlsx.writeBuffer();
            saveAs(
                new Blob([buffer], {
                    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                }),
                `Evaluasi_Mutu_Semen_${startDate}_${endDate}.xlsx`,
            );
        } catch (error) {
            showToast('error', `Export gagal: ${(error as Error).message}`);
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <div className="qc-analytics-standalone flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-6 pb-6">
            <section className="qc-analytics-filters shrink-0 rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div>
                        <h1 className="qc-analytics-heading text-xl font-bold text-slate-900 dark:text-white">
                            Outcome, QC, QA, feeder, dan XRD dalam satu grain harian
                        </h1>
                        <p className="mt-1 max-w-3xl text-xs text-slate-500 dark:text-slate-400">
                            Satu baris = satu production date × produk semen. Nilai nol tetap valid; kandidat XRD diberi label terpisah.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        {evaluation.data ? (
                            <div className="hidden text-right text-[10px] text-slate-400 sm:block">
                                <div>{evaluation.data.calculationVersion}</div>
                                <div>as of {new Date(evaluation.data.dataAsOf).toLocaleString('id-ID')}</div>
                            </div>
                        ) : null}
                        <button
                            type="button"
                            onClick={handleExport}
                            disabled={visibleRows.length === 0 || isExporting}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <Download size={14} />
                            {isExporting ? 'Exporting…' : 'Export Excel'}
                        </button>
                        <button
                            type="button"
                            onClick={handleRefresh}
                            disabled={!sampleId || evaluation.isFetching}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                            <RefreshCw size={14} className={evaluation.isFetching ? 'animate-spin' : ''} />
                            Refresh
                        </button>
                        {canManageTargets ? (
                            <button
                                type="button"
                                onClick={() => setIsTargetEditorOpen(true)}
                                disabled={!sampleId}
                                className="qc-analytics-primary inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                                <Database size={14} />
                                Input target
                            </button>
                        ) : null}
                    </div>
                </div>

                <div className="qc-analytics-filter-grid mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-7">
                    <label className="text-[11px] font-bold text-slate-500">
                        Plant
                        <select
                            aria-label="Plant evaluasi semen"
                            value={plantKey}
                            onChange={event => handlePlantChange(event.target.value)}
                            disabled={metadataLoading || accessibleProductOptions.length === 0}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                            {plantOptions.length === 0 ? (
                                <option value="">Tidak ada plant semen</option>
                            ) : null}
                            {plantOptions.map(plant => (
                                <option
                                    key={plant.key}
                                    value={plant.key}
                                    disabled={!plant.accessible}
                                >
                                    {plant.name}
                                    {plant.accessible ? '' : ' — di luar scope akses'}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Produk semen
                        <select
                            aria-label="Produk evaluasi semen"
                            value={sampleId}
                            onChange={event => handleProductChange(event.target.value)}
                            disabled={metadataLoading || !plantKey}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-blue-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                            {productsForSelectedPlant.length === 0 ? (
                                <option value="">Tidak ada produk semen</option>
                            ) : null}
                            {productsForSelectedPlant.map(product => (
                                <option key={product.sampleId} value={product.sampleId}>
                                    {product.sampleName}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Production date mulai
                        <input
                            type="date"
                            value={startDate}
                            max={endDate}
                            onChange={event => setStartDate(event.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Production date akhir
                        <input
                            type="date"
                            value={endDate}
                            min={startDate}
                            onChange={event => setEndDate(event.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Outcome state
                        <select
                            value={outcomeState}
                            onChange={event => setOutcomeState(event.target.value as typeof outcomeState)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                            <option value="ALL">Semua</option>
                            {Object.entries(stateLabel).map(([state, label]) => <option key={state} value={state}>{label}</option>)}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Overall severity
                        <select
                            value={severity}
                            onChange={event => setSeverity(event.target.value as typeof severity)}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                            <option value="ALL">Semua</option>
                            {(['OK', 'INFO', 'WARN', 'FAIL', 'UNKNOWN'] as const).map(item => <option key={item}>{item}</option>)}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-500">
                        Minimum completeness
                        <select
                            value={minimumCompleteness}
                            onChange={event => setMinimumCompleteness(Number(event.target.value))}
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                            {[0, 25, 50, 75, 100].map(value => <option key={value} value={value}>{value}%</option>)}
                        </select>
                    </label>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <Columns3 size={14} className="text-slate-400" />
                    {(['summary', 'qa-qc', 'process', 'all'] as const).map(preset => (
                        <button
                            key={preset}
                            type="button"
                            onClick={() => setPreset(preset)}
                            className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                        >
                            {preset === 'summary' ? 'Ringkas' : preset === 'qa-qc' ? 'QA–QC' : preset === 'process' ? 'Proses' : 'Semua'}
                        </button>
                    ))}
                    <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
                    {(Object.keys(GROUP_LABELS) as GroupKey[]).map(group => (
                        <label key={group} className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                            <input
                                type="checkbox"
                                checked={groups[group]}
                                onChange={() => setGroups(current => ({ ...current, [group]: !current[group] }))}
                                className="rounded border-slate-300"
                            />
                            {GROUP_LABELS[group]}
                        </label>
                    ))}
                    {psdParameters.length > 0 ? (
                        <details className="relative">
                            <summary className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                                Parameter PSD ({selectedPsdCodes.size}/{psdParameters.length})
                            </summary>
                            <div className="absolute right-0 z-50 mt-2 max-h-72 w-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-950">
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold uppercase text-slate-400">Column picker</span>
                                    <button
                                        type="button"
                                        className="text-[10px] font-bold text-blue-600"
                                        onClick={() => setSelectedPsdCodes(new Set(psdParameters.map(parameter => parameter.code)))}
                                    >
                                        Pilih semua
                                    </button>
                                </div>
                                <div className="space-y-1.5">
                                    {psdParameters.map(parameter => (
                                        <label key={parameter.code} className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 hover:bg-slate-50 dark:hover:bg-slate-900">
                                            <input
                                                type="checkbox"
                                                checked={selectedPsdCodes.has(parameter.code)}
                                                onChange={() => setSelectedPsdCodes(current => {
                                                    const next = new Set(current);
                                                    if (next.has(parameter.code)) next.delete(parameter.code);
                                                    else next.add(parameter.code);
                                                    return next;
                                                })}
                                                className="mt-0.5 rounded border-slate-300"
                                            />
                                            <span className="min-w-0 text-[11px]">
                                                <b className="block truncate">{parameter.displayName}</b>
                                                <span className="text-slate-400">{parameter.code} • {parameter.unit ?? 'unit pending'}</span>
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        </details>
                    ) : null}
                    <label className="ml-auto inline-flex items-center gap-2 text-[11px] font-bold text-slate-500">
                        Insight severity
                        <select
                            value={insightSeverity}
                            onChange={event => setInsightSeverity(event.target.value as typeof insightSeverity)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                        >
                            <option value="ALL">Semua</option>
                            {(['OK', 'INFO', 'WARN', 'FAIL', 'UNKNOWN'] as const).map(item => <option key={item}>{item}</option>)}
                        </select>
                    </label>
                </div>
            </section>

            <section className="qc-analytics-surface qc-analytics-results min-h-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
                {evaluation.isLoading || metadataLoading ? (
                    <div className="flex h-full items-center justify-center gap-3 text-sm text-slate-500">
                        <RefreshCw size={18} className="animate-spin" /> Memuat evaluasi…
                    </div>
                ) : evaluation.isError ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
                        <AlertCircle size={30} className="text-red-500" />
                        <p className="font-bold text-slate-800 dark:text-slate-100">Evaluasi gagal dimuat</p>
                        <p className="max-w-xl text-xs text-slate-500">{(evaluation.error as Error).message}</p>
                    </div>
                ) : visibleRows.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
                        <Database size={30} className="text-slate-300" />
                        <p className="font-bold text-slate-700 dark:text-slate-200">Tidak ada baris evaluasi</p>
                        <p className="max-w-xl text-xs text-slate-500">
                            Periksa profil efektif, mapping sumber, permission, rentang tanggal, atau filter aktif. Target resmi yang belum tersedia akan tampil sebagai NO_TARGET, bukan FAIL.
                        </p>
                    </div>
                ) : (
                    <div className="h-full overflow-auto" role="region" tabIndex={0} aria-label="Tabel Evaluasi Mutu Semen">
                        <table className="qc-analytics-table min-w-max border-separate border-spacing-0 text-left text-xs">
                            <thead className="sticky top-0 z-30 bg-slate-50 text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300">
                                <tr>
                                    <th rowSpan={2} className="sticky left-0 z-40 min-w-[112px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">Tanggal</th>
                                    <th rowSpan={2} className="sticky left-[112px] z-40 min-w-[160px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">Produk</th>
                                    <th rowSpan={2} className="sticky left-[272px] z-40 min-w-[92px] border-b border-r border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">Status</th>
                                    {groups.outcomes && columns.outcomes.length > 0 ? <th colSpan={columns.outcomes.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Goal / Outcome</th> : null}
                                    {groups.cementQc && columns.cementQc.length > 0 ? <th colSpan={columns.cementQc.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Semen QC</th> : null}
                                    {groups.cementQa && columns.cementQa.length > 0 ? <th colSpan={columns.cementQa.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Semen QA</th> : null}
                                    {groups.qaQcDelta && columns.qaQcDelta.length > 0 ? <th colSpan={columns.qaQcDelta.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Delta QA–QC</th> : null}
                                    {groups.feeders && columns.feeders.length > 0 ? <th colSpan={columns.feeders.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Feeder</th> : null}
                                    {groups.xrd && columns.xrd.length > 0 ? <th colSpan={columns.xrd.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">XRD candidate window</th> : null}
                                    {groups.psd && columns.psd.length > 0 ? <th colSpan={columns.psd.length} className="border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">PSD supporting evidence</th> : null}
                                    {groups.dataQuality ? <th rowSpan={2} className="min-w-[130px] border-b border-r border-slate-200 px-3 py-2 text-center dark:border-slate-800">Data Quality</th> : null}
                                    {groups.insight ? <th rowSpan={2} className="sticky right-0 z-40 min-w-[220px] border-b border-l border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">Insight Summary</th> : null}
                                </tr>
                                <tr>
                                    {groups.outcomes && columns.outcomes.map(code => <th key={`outcome-${code}`} className="min-w-[126px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{code}</th>)}
                                    {groups.cementQc && columns.cementQc.map(code => <th key={`qc-${code}`} className="min-w-[126px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{code}</th>)}
                                    {groups.cementQa && columns.cementQa.map(code => <th key={`qa-${code}`} className="min-w-[126px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{code}</th>)}
                                    {groups.qaQcDelta && columns.qaQcDelta.map(code => <th key={`delta-${code}`} className="min-w-[100px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{code}</th>)}
                                    {groups.feeders && columns.feeders.map(code => <th key={`feeder-${code}`} className="min-w-[126px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{code}</th>)}
                                    {groups.xrd && columns.xrd.map(code => <th key={`xrd-${code}`} className="min-w-[160px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{code}</th>)}
                                    {groups.psd && columns.psd.map(code => {
                                        const parameter = psdParameters.find(item => item.code === code);
                                        return <th key={`psd-${code}`} title={code} className="min-w-[140px] border-b border-r border-slate-200 px-2 py-1.5 text-center text-[10px] dark:border-slate-800">{parameter?.displayName ?? code}</th>;
                                    })}
                                </tr>
                            </thead>
                            <tbody>
                                {visibleRows.map(row => (
                                    <tr
                                        key={row.key}
                                        onClick={() => setSelectedRow(row)}
                                        className="cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-950/20"
                                        style={{ contentVisibility: 'auto', containIntrinsicSize: '54px' }}
                                    >
                                        <td className="sticky left-0 z-20 border-b border-r border-slate-100 bg-white px-3 py-2 font-bold tabular-nums dark:border-slate-900 dark:bg-slate-950">{row.productionDate}</td>
                                        <td className="sticky left-[112px] z-20 border-b border-r border-slate-100 bg-white px-3 py-2 font-semibold dark:border-slate-900 dark:bg-slate-950">{row.cementSampleName}</td>
                                        <td className="sticky left-[272px] z-20 border-b border-r border-slate-100 bg-white px-2 py-2 dark:border-slate-900 dark:bg-slate-950"><OverallBadge row={row} /></td>
                                        {groups.outcomes && columns.outcomes.map(code => <td key={`outcome-${code}`} className="border-b border-r border-slate-100 p-1.5 dark:border-slate-900"><ValueCell value={row.outcomes[code]} /></td>)}
                                        {groups.cementQc && columns.cementQc.map(code => <td key={`qc-${code}`} className="border-b border-r border-slate-100 p-1.5 dark:border-slate-900"><ValueCell value={row.cementQc[code]} /></td>)}
                                        {groups.cementQa && columns.cementQa.map(code => <td key={`qa-${code}`} className="border-b border-r border-slate-100 p-1.5 dark:border-slate-900"><ValueCell value={row.cementQa[code]} /></td>)}
                                        {groups.qaQcDelta && columns.qaQcDelta.map(code => (
                                            <td key={`delta-${code}`} className="border-b border-r border-slate-100 px-3 py-2 text-center font-semibold tabular-nums dark:border-slate-900">
                                                {row.qaQcDelta[code] === null || row.qaQcDelta[code] === undefined ? '—' : `${row.qaQcDelta[code]! > 0 ? '+' : ''}${formatNumber(row.qaQcDelta[code]!)}`}
                                            </td>
                                        ))}
                                        {groups.feeders && columns.feeders.map(code => <td key={`feeder-${code}`} className="border-b border-r border-slate-100 p-1.5 dark:border-slate-900"><ValueCell value={row.feeders[code]} /></td>)}
                                        {groups.xrd && columns.xrd.map(code => {
                                            const effective = row.xrd.values[code];
                                            return (
                                                <td key={`xrd-${code}`} className="border-b border-r border-slate-100 p-1.5 dark:border-slate-900">
                                                    {effective ? <ValueCell value={effective} /> : (
                                                        <div className="min-w-[145px] rounded-lg border border-dashed border-slate-300 px-2 py-1.5 dark:border-slate-700" title="Candidate window; belum menjadi nilai efektif">
                                                            <div className="mb-1 text-[9px] font-bold uppercase text-slate-400">candidate only</div>
                                                            <div className="flex gap-1">
                                                                {(row.xrd.candidates ?? []).map((candidate, index) => (
                                                                    <span key={candidate.date} className="rounded bg-slate-100 px-1.5 py-1 text-[10px] dark:bg-slate-800">
                                                                        D{index === 0 ? '' : `-${index}`} <b>{formatNumber(candidate.values[code]?.value ?? null)}</b>
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </td>
                                            );
                                        })}
                                        {groups.psd && columns.psd.map(code => <td key={`psd-${code}`} className="border-b border-r border-slate-100 p-1.5 dark:border-slate-900"><ValueCell value={row.psd[code]} /></td>)}
                                        {groups.dataQuality ? (
                                            <td className="border-b border-r border-slate-100 px-3 py-2 text-center dark:border-slate-900">
                                                <div className="font-bold">{row.dataQuality.completenessPct}%</div>
                                                <div className="mt-1 text-[10px] text-slate-400">{row.dataQuality.warnings.length} warning</div>
                                            </td>
                                        ) : null}
                                        {groups.insight ? (
                                            <td className="sticky right-0 z-20 border-b border-l border-slate-100 bg-white px-3 py-2 dark:border-slate-900 dark:bg-slate-950">
                                                <div className="flex items-start gap-2">
                                                    <span className={`mt-0.5 inline-flex rounded-full border p-1 ${severityStyle[row.insight.severity]}`}>{severityIcon(row.insight.severity)}</span>
                                                    <p className="line-clamp-2 max-w-[190px] text-[11px] leading-4 text-slate-600 dark:text-slate-300">{row.insight.summary}</p>
                                                    <ChevronRight size={14} className="ml-auto shrink-0 text-slate-300" />
                                                </div>
                                            </td>
                                        ) : null}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <footer className="flex shrink-0 items-center justify-between text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1"><Filter size={11} /> {visibleRows.length} dari {rows.length} baris</span>
                <span className="inline-flex items-center gap-1"><SlidersHorizontal size={11} /> Klik baris untuk evidence detail</span>
            </footer>

            {selectedRow ? (
                <DetailDrawer
                    row={selectedRow}
                    contextRows={rows}
                    onClose={() => setSelectedRow(null)}
                />
            ) : null}

            <CementTargetConfigDialog
                open={isTargetEditorOpen}
                onClose={() => setIsTargetEditorOpen(false)}
                sampleId={sampleId}
                productOptions={accessibleProductOptions}
                onSaved={savedSampleId => {
                    if (savedSampleId === sampleId) void evaluation.refetch();
                }}
            />
        </div>
    );
};
