import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Clock, Database, Server } from 'lucide-react';
import type { EChartsOption, LineSeriesOption } from 'echarts';
import { useTheme } from '../ThemeProvider';
import { Chart } from '../ui/Chart';
import { supabase } from '../../services/supabaseClient';
import { api } from '../../services/apiProvider';
import { qafClinkerService } from '../../services/api/qafClinker';
import './MainDashboard.css';

const MB = 1024 * 1024;
const PROJECTION_DAYS = [1, 7, 30];
const REFRESH_MS = 5 * 60 * 1000;
const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });

const STORAGE = [
    { key: 'supabase_bytes', label: 'Penyimpanan utama', limit: 500 * MB, icon: Database, symbol: 'circle' },
    { key: 'neon_bytes', label: 'Arsip (Neon)', limit: 512 * MB, icon: Server, symbol: 'diamond' },
] as const;

interface StorageDay {
    date: string;
    supabase_bytes: number;
    neon_bytes: number;
}

interface StorageStats {
    supabase_bytes: number | null;
    neon_bytes: number | null;
    supabase_online: boolean;
    neon_online: boolean;
    history?: StorageDay[];
}

type Result<T> =
    | { status: 'loading' | 'error' }
    | { status: 'ready'; value: T };

type Connection = 'loading' | 'online' | 'offline' | 'unknown';

const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${numberFormat.format(bytes)} B`;
    if (bytes < MB) return `${numberFormat.format(bytes / 1024)} KB`;
    if (bytes < 1024 * MB) return `${numberFormat.format(bytes / MB)} MB`;
    return `${numberFormat.format(bytes / (1024 * MB))} GB`;
};

function Status({ state }: { state: Connection }) {
    const { label, Icon } = {
        loading: { label: 'Memuat', Icon: Clock },
        online: { label: 'Aktif', Icon: CheckCircle2 },
        offline: { label: 'Tidak terhubung', Icon: AlertCircle },
        unknown: { label: 'Status belum diketahui', Icon: Clock },
    }[state];
    return (
        <span className="qc-dashboard__status" data-state={state}>
            <Icon size={15} aria-hidden="true" />
            {label}
        </span>
    );
}

function Metric({ label, period, result, suffix = '' }: {
    label: string;
    period: string;
    result: Result<number | null>;
    suffix?: string;
}) {
    return (
        <div className="qc-dashboard__metric" aria-busy={result.status === 'loading'}>
            <dt>{label}<span>{period}</span></dt>
            <dd>
                {result.status === 'loading' && <span className="qc-dashboard__skeleton" role="status" aria-label="Memuat" />}
                {result.status === 'error' && <span className="qc-dashboard__metric-note" data-error>Gagal memuat</span>}
                {result.status === 'ready' && (
                    <>
                        {result.value === null ? '—' : `${numberFormat.format(result.value)}${suffix}`}
                        {result.value === null && <span className="qc-dashboard__metric-note">Belum ada data</span>}
                    </>
                )}
            </dd>
        </div>
    );
}

function getForecast(history: StorageDay[], { key, limit }: typeof STORAGE[number]) {
    const first = history[0];
    const last = history[history.length - 1];
    if (!first || !last) return null;

    const days = (Date.parse(last.date) - Date.parse(first.date)) / 86_400_000;
    if (days <= 0) return null;

    const growthPerDay = (last[key] - first[key]) / days;
    return {
        growthPerDay,
        daysUntilFull: growthPerDay > 0 ? Math.max(0, (limit - last[key]) / growthPerDay) : null,
    };
}

function StorageUsage({ service, stats, status, forecast }: {
    service: typeof STORAGE[number];
    stats: StorageStats | null;
    status: Connection;
    forecast: ReturnType<typeof getForecast>;
}) {
    const { icon: Icon, label, key, limit } = service;
    const usedBytes = stats?.[key] ?? null;
    const percentage = usedBytes === null ? null : (usedBytes / limit) * 100;
    return (
        <div className="qc-dashboard__storage-item">
            <div className="qc-dashboard__storage-heading">
                <h3><Icon size={17} aria-hidden="true" />{label}</h3>
                <Status state={status} />
            </div>
            {usedBytes === null || percentage === null ? (
                <p className="qc-dashboard__muted">
                    {status === 'loading' ? 'Memuat kapasitas…' : 'Kapasitas belum tersedia'}
                </p>
            ) : (
                <>
                    <div className="qc-dashboard__usage">
                        <span><strong>{formatBytes(usedBytes)}</strong> / {formatBytes(limit)}</span>
                        <span>{numberFormat.format(percentage)}%</span>
                    </div>
                    <progress aria-label={`Pemakaian ${label.toLowerCase()}`} value={usedBytes} max={limit} />
                    {percentage >= 70 && (
                        <p className="qc-dashboard__warning">
                            <AlertCircle size={14} aria-hidden="true" />
                            {percentage >= 100 ? 'Kapasitas tercapai' : percentage >= 90 ? 'Mendekati batas' : 'Pemakaian tinggi'}
                        </p>
                    )}
                </>
            )}
            <div className="qc-dashboard__forecast">
                <div>
                    <span>Estimasi hingga penuh</span>
                    <strong>{forecast?.daysUntilFull != null ? `${Math.ceil(forecast.daysUntilFull)} hari` : forecast ? 'Tidak bertambah' : '—'}</strong>
                </div>
                <div>
                    <span>Pertumbuhan</span>
                    <strong>{forecast ? `${numberFormat.format(forecast.growthPerDay / 1024)} KB/hari` : '—'}</strong>
                </div>
            </div>
        </div>
    );
}

function useDashboardData() {
    const [connection, setConnection] = useState<Connection>('loading');
    const [storage, setStorage] = useState<Result<StorageStats | null>>({ status: 'loading' });
    const [monthly, setMonthly] = useState<Result<{ qaf: number | null; qisi: number | null }>>({ status: 'loading' });
    const [daily, setDaily] = useState<Result<number | null>>({ status: 'loading' });

    useEffect(() => {
        let active = true;
        const poll = (interval: number, request: () => Promise<void>) => {
            let pending = false;
            const run = async () => {
                if (pending) return;
                pending = true;
                try {
                    await request();
                } finally {
                    pending = false;
                }
            };
            void run();
            return window.setInterval(run, interval);
        };

        const intervals = [
            poll(30_000, async () => {
                try {
                    if (supabase) {
                        const { error } = await supabase.from('plants').select('id').limit(1);
                        if (error) throw error;
                    } else {
                        await api.plants.getAll();
                    }
                    if (active) setConnection('online');
                } catch {
                    if (active) setConnection('offline');
                }
            }),
            poll(REFRESH_MS, async () => {
                try {
                    const { data, error }: { data: StorageStats | null; error: unknown } = await api.functions.invoke('get-db-stats');
                    if (error) throw error;
                    if (active) setStorage({ status: 'ready', value: data ?? null });
                } catch {
                    if (active) setStorage({ status: 'error' });
                }
            }),
            poll(REFRESH_MS, async () => {
                try {
                    const now = new Date();
                    const clinkerSamples = await qafClinkerService.getClinkerSamples();
                    const rows = await qafClinkerService.getQAFClinkerData(clinkerSamples, now.getFullYear(), now.getMonth() + 1);
                    const average = (field: 'export' | 'qisi') => {
                        const values = rows.map(row => row.statistics.average[field]).filter(value => value !== null);
                        return values.length
                            ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2))
                            : null;
                    };
                    if (active) setMonthly({ status: 'ready', value: { qaf: average('export'), qisi: average('qisi') } });
                } catch {
                    if (active) setMonthly({ status: 'error' });
                }
            }),
            poll(REFRESH_MS, async () => {
                try {
                    let value: number | null;
                    if (supabase) {
                        const startOfDay = new Date();
                        startOfDay.setHours(0, 0, 0, 0);
                        const { count, error } = await supabase
                            .from('analysis_records')
                            .select('*', { count: 'exact', head: true })
                            .gte('scheduled_time', startOfDay.toISOString());
                        if (error) throw error;
                        value = count;
                    } else {
                        const { http } = await import('../../services/providers/rest/httpClient');
                        const data = await http.get<{ count: number | null }>('/records/today-count');
                        value = data?.count ?? null;
                    }
                    if (active) setDaily({ status: 'ready', value });
                } catch {
                    if (active) setDaily({ status: 'error' });
                }
            }),
        ];
        return () => {
            active = false;
            intervals.forEach(interval => window.clearInterval(interval));
        };
    }, []);

    return { connection, storage, monthly, daily };
}

function StorageTrend({ history, forecasts, storageStatus }: {
    history: StorageDay[];
    forecasts: ReturnType<typeof getForecast>[];
    storageStatus: Result<StorageStats | null>['status'];
}) {
    const { resolvedTheme } = useTheme();
    const [visible, setVisible] = useState({ supabase_bytes: true, neon_bytes: true });
    const isDark = resolvedTheme === 'dark';
    const chartData = useMemo(() => {
        if (history.length < 2) return null;
        const actualLabels = history.map(day => dateFormat.format(new Date(day.date)));
        const labels = [...actualLabels, 'Besok', '+7 hari', '+30 hari'];
        const actual = STORAGE.map(({ key }) => history.map(row => row[key] / MB));
        const projected = actual.map((values, index) =>
            PROJECTION_DAYS.map(days => {
                const forecast = forecasts[index];
                return forecast ? (values[values.length - 1] + forecast.growthPerDay * days / MB) : null;
            })
        );
        return { labels, actual, projected };
    }, [history, forecasts]);
    const chart = useMemo<EChartsOption>(() => {
        if (!chartData) return {};
        const { labels, actual, projected } = chartData;
        const ink = isDark ? '#f4f0e8' : '#202020';
        const secondary = isDark ? '#c5bdb0' : '#4d4d4d';
        const gridColor = isDark ? '#463f36' : '#e8e8e8';
        const colors = [ink, isDark ? '#ff9b75' : '#ae3c10'];
        const series = STORAGE.flatMap<LineSeriesOption>((service, index) => {
            if (!visible[service.key]) return [];
            const values = actual[index];
            const style = { color: colors[index], width: 2 };
            return [
                {
                    name: `${service.label} · Aktual`,
                    type: 'line',
                    symbol: service.symbol,
                    symbolSize: 6,
                    itemStyle: { color: colors[index] },
                    lineStyle: style,
                    data: values,
                },
                {
                    name: `${service.label} · Proyeksi`,
                    type: 'line',
                    symbol: service.symbol,
                    symbolSize: 6,
                    itemStyle: { color: colors[index] },
                    lineStyle: { ...style, type: 'dashed' },
                    data: [...Array<number | null>(values.length - 1).fill(null), values[values.length - 1], ...projected[index]],
                },
            ];
        });
        return {
            animation: false,
            backgroundColor: 'transparent',
            textStyle: { fontFamily: 'Inter, sans-serif' },
            tooltip: {
                trigger: 'axis',
                confine: true,
                backgroundColor: isDark ? '#27241f' : '#ffffff',
                borderColor: gridColor,
                textStyle: { color: ink, fontSize: 12 },
                formatter: raw => {
                    const points = Array.isArray(raw) ? raw : [raw];
                    const isProjection = points[0]?.dataIndex >= history.length;
                    const available = points.filter(point =>
                        typeof point.value === 'number' && (point.seriesName?.endsWith('Proyeksi') === isProjection)
                    );
                    return [
                        labels[points[0]?.dataIndex] ?? '',
                        ...available.map(point => `${point.marker ?? ''} ${point.seriesName} <strong>${numberFormat.format(point.value as number)} MB</strong>`),
                    ].join('<br>');
                },
            },
            grid: { top: 16, right: 12, bottom: 32, left: 8, containLabel: true },
            xAxis: {
                type: 'category',
                data: labels,
                boundaryGap: true,
                axisLine: { lineStyle: { color: gridColor } },
                axisTick: { show: false },
                axisLabel: { color: secondary, hideOverlap: true, showMinLabel: true, showMaxLabel: true },
            },
            yAxis: {
                type: 'value',
                axisLabel: { color: secondary, formatter: '{value} MB' },
                splitLine: { lineStyle: { color: gridColor } },
            },
            series,
        };
    }, [chartData, history.length, isDark, visible]);

    return (
        <section className="qc-dashboard__chart" aria-labelledby="qc-storage-trend">
            <h2 id="qc-storage-trend">Tren penyimpanan</h2>
            {chartData ? (
                <>
                    <p className="qc-dashboard__muted">
                        {chartData.labels[0]} – {chartData.labels[history.length - 1]} · MB · Proyeksi 30 hari
                    </p>
                    <ul className="qc-dashboard__legend" aria-label="Legenda grafik">
                        {STORAGE.map(({ key, label }, index) => (
                            <li key={key}>
                                <button
                                    type="button"
                                    aria-pressed={visible[key]}
                                    onClick={() => setVisible(current => ({ ...current, [key]: !current[key] }))}
                                >
                                    <span className={index === 0 ? 'qc-dashboard__point' : 'qc-dashboard__point qc-dashboard__point--archive'} />
                                    {label}
                                </button>
                            </li>
                        ))}
                        <li><span className="qc-dashboard__line" />Aktual</li>
                        <li><span className="qc-dashboard__line qc-dashboard__line--projected" />Proyeksi</li>
                    </ul>
                    <div className="qc-dashboard__plot" aria-hidden="true">
                        <Chart option={chart} height="100%" />
                    </div>
                    <details className="qc-dashboard__chart-data">
                        <summary>Lihat data grafik</summary>
                        <div className="qc-dashboard__table-scroll" tabIndex={0} role="region" aria-label="Data grafik yang dapat digulir">
                            <table aria-label="Tren penyimpanan dalam MB">
                                <thead><tr><th scope="col">Periode</th><th scope="col">Jenis</th><th scope="col">Utama (MB)</th><th scope="col">Arsip (MB)</th></tr></thead>
                                <tbody>
                                    {chartData.labels.map((label, index) => {
                                        const isProjection = index >= history.length;
                                        const values = isProjection ? chartData.projected : chartData.actual;
                                        const row = isProjection ? index - history.length : index;
                                        return <tr key={index}>
                                            <th scope="row">{label}</th>
                                            <td>{isProjection ? 'Proyeksi' : 'Aktual'}</td>
                                            {values.map((series, service) => <td key={STORAGE[service].key}>{series[row] == null ? '—' : numberFormat.format(series[row])}</td>)}
                                        </tr>;
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </details>
                </>
            ) : (
                <div className="qc-dashboard__chart-placeholder" aria-busy={storageStatus === 'loading'}>
                    {storageStatus === 'loading' ? <Clock size={22} aria-hidden="true" /> : <AlertCircle size={22} aria-hidden="true" />}
                    <p>{storageStatus === 'error' ? 'Gagal memuat riwayat penyimpanan' : storageStatus === 'loading' ? 'Memuat riwayat penyimpanan…' : 'Belum ada data tren'}</p>
                    {storageStatus === 'ready' && <span>Tren memerlukan minimal dua hari pencatatan.</span>}
                </div>
            )}
        </section>
    );
}

export function MainDashboard() {
    const { connection, storage, monthly, daily } = useDashboardData();
    const stats = storage.status === 'ready' ? storage.value : null;
    const history = useMemo(() => [...(stats?.history ?? [])].sort((a, b) => Date.parse(a.date) - Date.parse(b.date)), [stats]);
    const forecasts = useMemo(() => STORAGE.map(service => getForecast(history, service)), [history]);
    const storageConnection = (state: boolean | undefined): Connection => {
        if (storage.status === 'loading') return 'loading';
        if (state === undefined) return 'unknown';
        return state ? 'online' : 'offline';
    };
    const qaf: Result<number | null> = monthly.status === 'ready' ? { status: 'ready', value: monthly.value.qaf } : monthly;
    const qisi: Result<number | null> = monthly.status === 'ready' ? { status: 'ready', value: monthly.value.qisi } : monthly;

    return (
        <div className="qc-dashboard" data-qc-theme="refero">
            <header className="qc-dashboard__header">
                <div>
                    <h1>Ringkasan Dasbor</h1>
                    <p>Mutu klinker, aktivitas sampel, dan kapasitas penyimpanan.</p>
                </div>
                <div className="qc-dashboard__connection" role="status">
                    <Activity size={16} aria-hidden="true" />
                    <span>Status layanan:</span>
                    <Status state={connection} />
                </div>
            </header>

            <section className="qc-dashboard__metrics" aria-label="Indikator laboratorium">
                <dl>
                    <Metric label="QAF Klinker Ekspor" period="Bulan ini" result={qaf} suffix="%" />
                    <Metric label="Skor QISI" period="Bulan ini" result={qisi} suffix="%" />
                    <Metric label="Sampel diproses" period="Hari ini" result={daily} />
                </dl>
                <p>QAF dan QISI mencakup sampel klinker yang tersedia.</p>
            </section>

            <div className="qc-dashboard__storage-grid">
                <StorageTrend history={history} forecasts={forecasts} storageStatus={storage.status} />
                <section className="qc-dashboard__storage" aria-labelledby="qc-storage-heading">
                    <h2 id="qc-storage-heading">Kapasitas penyimpanan</h2>
                    {STORAGE.map((service, index) => (
                        <StorageUsage
                            key={service.key}
                            service={service}
                            stats={stats}
                            status={storageConnection(index === 0 ? stats?.supabase_online : stats?.neon_online)}
                            forecast={forecasts[index]}
                        />
                    ))}
                </section>
            </div>
        </div>
    );
}
