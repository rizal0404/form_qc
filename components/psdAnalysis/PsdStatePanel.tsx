import React from 'react';
import {
    AlertCircle,
    CalendarX2,
    DatabaseZap,
    LoaderCircle,
    LockKeyhole,
    PackageSearch,
} from 'lucide-react';

export type PsdStatePanelKind =
    | 'LOADING'
    | 'EMPTY'
    | 'NO_PRODUCT_DATA'
    | 'PERMISSION_DENIED'
    | 'SESSION_EXPIRED'
    | 'CONFIG_MISSING'
    | 'ERROR';

interface PsdStatePanelProps {
    kind: PsdStatePanelKind;
    title?: string;
    description?: string;
    actionLabel?: string;
    onAction?: () => void;
}

const COPY: Record<PsdStatePanelKind, { title: string; description: string }> = {
    LOADING: {
        title: 'Memuat report PSD',
        description: 'Mengambil data, katalog parameter, dan provenance sesuai scope akses Anda.',
    },
    EMPTY: {
        title: 'Tidak ada data pada periode ini',
        description: 'Ubah rentang tanggal atau filter. Data yang belum pernah diimpor tidak dibuat menjadi nilai nol.',
    },
    NO_PRODUCT_DATA: {
        title: 'Belum ada PSD untuk produk terpilih',
        description: 'Produk tersedia pada metadata, tetapi belum mempunyai pengukuran PSD aktif yang cocok dengan filter.',
    },
    PERMISSION_DENIED: {
        title: 'Akses PSD tidak tersedia',
        description: 'Permission analysis.psd_analysis atau scope plant Anda tidak mengizinkan data ini.',
    },
    SESSION_EXPIRED: {
        title: 'Sesi perlu diperbarui',
        description: 'Identitas sesi tidak dapat diverifikasi. Login ulang lalu coba kembali.',
    },
    CONFIG_MISSING: {
        title: 'Konfigurasi PSD belum lengkap',
        description: 'Periksa migration, mapping produk semen, dan katalog pada environment aktif.',
    },
    ERROR: {
        title: 'Report PSD gagal dimuat',
        description: 'Terjadi kesalahan saat membaca report. Coba lagi atau periksa detail error.',
    },
};

const StateIcon: React.FC<{ kind: PsdStatePanelKind }> = ({ kind }) => {
    const className = kind === 'ERROR' || kind === 'PERMISSION_DENIED'
        ? 'text-red-500'
        : kind === 'CONFIG_MISSING' || kind === 'SESSION_EXPIRED'
            ? 'text-amber-500'
            : 'text-slate-300 dark:text-slate-600';
    if (kind === 'LOADING') return <LoaderCircle size={34} className="animate-spin text-blue-500" />;
    if (kind === 'EMPTY') return <CalendarX2 size={34} className={className} />;
    if (kind === 'NO_PRODUCT_DATA') return <PackageSearch size={34} className={className} />;
    if (kind === 'PERMISSION_DENIED' || kind === 'SESSION_EXPIRED') {
        return <LockKeyhole size={34} className={className} />;
    }
    if (kind === 'CONFIG_MISSING') return <DatabaseZap size={34} className={className} />;
    return <AlertCircle size={34} className={className} />;
};

export const PsdStatePanel: React.FC<PsdStatePanelProps> = ({
    kind,
    title,
    description,
    actionLabel,
    onAction,
}) => {
    const copy = COPY[kind];
    return (
        <div
            role={kind === 'LOADING' ? 'status' : 'alert'}
            aria-live={kind === 'LOADING' ? 'polite' : 'assertive'}
            className="flex min-h-[320px] flex-col items-center justify-center gap-3 p-8 text-center"
        >
            <StateIcon kind={kind} />
            <div>
                <p className="font-bold text-slate-800 dark:text-slate-100">{title ?? copy.title}</p>
                <p className="mt-1 max-w-xl text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {description ?? copy.description}
                </p>
            </div>
            {actionLabel && onAction ? (
                <button
                    type="button"
                    onClick={onAction}
                    className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                >
                    {actionLabel}
                </button>
            ) : null}
        </div>
    );
};
