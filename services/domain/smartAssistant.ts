import type { EChartsOption } from 'echarts';
import type { UserProfile } from '../../types/users';
import type { AnswerResponse, ChartSpec, Dataset, Scalar, SmartAssistantErrorCode } from '../../shared/smartAssistant/contracts';
import { validateAnswerResponseV3 } from '../../shared/smartAssistant/contractsV3';
import { normalizeSmartAssistantScope } from '../../shared/smartAssistant/authorization';
import { validateAnswerResponse } from '../../shared/smartAssistant/validation';

/** UI visibility only. The gateway remains the authority for every read/write/export. */
export function canAccessSmartAssistant(profile: UserProfile | null, action: 'use' | 'configure' = 'use'): boolean {
    const grant = profile?.access_rules?.permissions?.smart_assistant?.[action];
    return (profile?.role === 'manager' || profile?.role === 'admin') && profile.status === 'active'
        && Number.isSafeInteger(profile.permission_version) && profile.permission_version! >= 1
        && (grant === true || grant === 'allow') && normalizeSmartAssistantScope(profile.access_rules).ok
        && (action === 'use' || canAccessSmartAssistant(profile, 'use'));
}

export function assistantAccessKey(profile: UserProfile | null, sessionUserId: string | null, action: 'use' | 'configure' = 'use'): string | null {
    if (!sessionUserId || profile?.id !== sessionUserId || !canAccessSmartAssistant(profile, action)) return null;
    return JSON.stringify([sessionUserId, profile.role, profile.status, profile.permission_version, profile.access_rules]);
}

export const formatAssistantValue = (value: Scalar | undefined): string => value === null || value === undefined
    ? 'Tidak tersedia' : typeof value === 'number' ? new Intl.NumberFormat('id-ID', { maximumSignificantDigits: 12 }).format(value)
        : typeof value === 'boolean' ? value ? 'Ya' : 'Tidak' : value;

export function validatedAnswer(answer: AnswerResponse | import('../../shared/smartAssistant/contractsV3').AnswerResponseV3,
    options: { allowEvidenceFreeRows?: boolean } = {}): AnswerResponse {
    if (answer.contractVersion === 'smart-assistant-contract-v3') {
        const v3 = validateAnswerResponseV3(structuredClone(answer));
        return validateAnswerResponse({
            contractVersion: 'smart-assistant-contract-v2', runId: v3.runId, conversationId: v3.conversationId,
            status: v3.status === 'NO_QUERY' ? 'NEEDS_CLARIFICATION' : v3.status,
            blocks: v3.blocks, datasets: v3.datasets, evidence: v3.evidence, warnings: v3.warnings,
        }, { allowEvidenceFreeRows: true });
    }
    return validateAnswerResponse(structuredClone(answer), options);
}

/** Only validated field references become options; no model options, HTML or formatter functions. */
export function buildAssistantChart(answer: AnswerResponse | import('../../shared/smartAssistant/contractsV3').AnswerResponseV3,
    spec: ChartSpec, options: { allowEvidenceFreeRows?: boolean } = {}): EChartsOption {
    const safe = validatedAnswer(answer, options);
    if (!safe.blocks.some(block => (block.type === 'chart' || block.type === 'image') && JSON.stringify(block.spec) === JSON.stringify(spec)))
        throw new Error('INVALID_MODEL_OUTPUT');
    const dataset = safe.datasets.find(item => item.id === spec.datasetId)!;
    const column = (id: string) => dataset.columns.find(item => item.id === id)!;
    const label = (id: string) => `${column(id).label}${column(id).unit === null ? ' (unit belum diketahui)' : column(id).unit ? ` (${column(id).unit})` : ''}`;
    const common: EChartsOption = { animation: false, aria: { enabled: true, label: {
        description: `${spec.title}. Nilai kosong tidak digambar. Nilai dan satuan tersedia di tabel alternatif.`,
    } },
        title: { text: spec.title, textStyle: { fontSize: 14 }, left: 8 },
        grid: { left: 22, right: 30, top: 78, bottom: 70, containLabel: true },
        tooltip: { trigger: 'item', renderMode: 'richText' },
        dataZoom: [{ type: 'inside' }, { type: 'slider', bottom: 8 }],
        legend: { top: 32, type: 'scroll' } };
    if (spec.kind === 'heatmap') {
        const x = [...new Set(dataset.rows.map(row => formatAssistantValue(row.values[spec.xColumnId])))];
        const y = [...new Set(dataset.rows.map(row => formatAssistantValue(row.values[spec.yColumnIds[0]])))];
        const cells = dataset.rows.filter(row => typeof row.values[spec.zColumnId!] === 'number').map(row => [
            x.indexOf(formatAssistantValue(row.values[spec.xColumnId])),
            y.indexOf(formatAssistantValue(row.values[spec.yColumnIds[0]])), row.values[spec.zColumnId!] as number]);
        if (!cells.length) throw new Error('NO_VISUAL_VALUES');
        return { ...common, grid: { left: 22, right: 40, top: 65, bottom: 110, containLabel: true },
            xAxis: { type: 'category', data: x, name: column(spec.xColumnId).label, nameLocation: 'middle', nameGap: 28 },
            yAxis: { type: 'category', data: y, name: column(spec.yColumnIds[0]).label },
            visualMap: { min: Math.min(...cells.map(cell => cell[2])), max: Math.max(...cells.map(cell => cell[2])),
                calculable: true, orient: 'horizontal', bottom: 42 },
            series: [{ type: 'heatmap', name: label(spec.zColumnId!), data: cells }] };
    }
    if (spec.kind === 'scatter') {
        const points = dataset.rows.filter(row => typeof row.values[spec.xColumnId] === 'number'
            && typeof row.values[spec.yColumnIds[0]] === 'number').map(row => [row.values[spec.xColumnId] as number, row.values[spec.yColumnIds[0]] as number]);
        if (!points.length) throw new Error('NO_VISUAL_VALUES');
        return { ...common, xAxis: { type: 'value', name: label(spec.xColumnId), nameLocation: 'middle', nameGap: 28, scale: true },
            yAxis: { type: 'value', name: label(spec.yColumnIds[0]), scale: true },
            series: [{ type: 'scatter', name: label(spec.yColumnIds[0]), data: points }] };
    }
    if (!dataset.rows.some(row => spec.yColumnIds.some(id => typeof row.values[id] === 'number'))) throw new Error('NO_VISUAL_VALUES');
    const units = [...new Set(spec.yColumnIds.map(id => column(id).unit))];
    return { ...common, xAxis: { type: 'category', name: column(spec.xColumnId).label, nameLocation: 'middle', nameGap: 28,
        data: dataset.rows.map(row => formatAssistantValue(row.values[spec.xColumnId])) },
        yAxis: units.map((unit, index) => ({ type: 'value', name: unit ?? 'Unit belum diketahui', offset: Math.floor(index / 2) * 55,
            position: index % 2 ? 'right' : 'left', scale: true })),
        series: spec.yColumnIds.map(id => ({ type: spec.kind as 'line' | 'bar', name: label(id),
            yAxisIndex: units.indexOf(column(id).unit), connectNulls: false,
            data: dataset.rows.map(row => row.values[id] as number | null) })) };
}

export function datasetCaption(dataset: Dataset): string {
    return `${dataset.label} · ${dataset.filters.dateFrom}–${dataset.filters.dateTo} · ${dataset.timezone} · pergantian hari ${dataset.dayChangeoverTime} · ${dataset.provenance.methodVersion} · ${dataset.completeness}`;
}

export const ASSISTANT_ACCESS_ERRORS: readonly string[] = ['UNAUTHENTICATED', 'MANAGER_ONLY', 'ACCOUNT_INACTIVE', 'STATUS_UNVERIFIED', 'PERMISSION_DENIED', 'SCOPE_DENIED'];
export function assistantErrorMessage(code: SmartAssistantErrorCode | string): string {
    const accessMessages: Partial<Record<SmartAssistantErrorCode, string>> = {
        UNAUTHENTICATED: 'Sesi Agus sudah kedaluwarsa atau belum dapat diverifikasi. Masuk kembali lalu muat ulang.',
        MANAGER_ONLY: 'Akun ini belum dikenali sebagai Manager atau Admin Smart Assistant.',
        ACCOUNT_INACTIVE: 'Profil Agus belum berstatus aktif pada layanan Smart Assistant.',
        STATUS_UNVERIFIED: 'Status profil Agus belum dapat diverifikasi pada layanan Smart Assistant.',
        PERMISSION_DENIED: 'Izin Smart Assistant use/configure belum tersedia pada profil layanan Agus.',
        SCOPE_DENIED: 'Scope akses Smart Assistant pada profil layanan Agus belum valid.',
    };
    if (ASSISTANT_ACCESS_ERRORS.includes(code)) return accessMessages[code as SmartAssistantErrorCode] ?? 'Akses Smart Assistant tidak tersedia. Data percakapan telah dibersihkan.';
    const messages: Partial<Record<SmartAssistantErrorCode, string>> = {
        SOURCE_NOT_ENABLED: 'Smart Assistant belum diaktifkan. Riwayat dan chat tersedia setelah layanan siap.',
        PROVIDER_NOT_CONFIGURED: 'Provider belum tersedia. Hubungi Manager atau Admin dengan akses konfigurasi.',
        RATE_LIMITED: 'Batas permintaan tercapai. Tunggu sebelum mencoba kembali.', BUDGET_EXCEEDED: 'Anggaran pemakaian hari ini tercapai.',
        QUERY_TIMEOUT: 'Pembacaan data melewati batas waktu.', PROVIDER_TIMEOUT: 'Analisis melewati batas waktu. Periksa kembali permintaan yang sama.',
        REQUEST_CANCELLED: 'Menunggu jawaban dihentikan. Permintaan mungkin sudah diproses; periksa dengan ID yang sama.',
        REQUEST_CONFLICT: 'Permintaan atau percakapan masih aktif. Selesaikan sebelum mengubahnya.',
        INVALID_MODEL_OUTPUT: 'Jawaban tidak lolos pemeriksaan. Visual dan angka tidak ditampilkan.',
        HISTORY_SAVE_FAILED: 'Riwayat belum dapat disimpan.', NEEDS_CLARIFICATION: 'Lengkapi pilihan sampel, parameter, atau periode.',
        PARTIAL_DATA: 'Data belum lengkap. Perhatikan cakupan dan batas tampilan.',
    };
    return messages[code as SmartAssistantErrorCode] ?? 'Permintaan tidak dapat diselesaikan. Periksa pilihan dan coba kembali.';
}
