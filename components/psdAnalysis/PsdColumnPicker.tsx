import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Columns3, X } from 'lucide-react';
import type {
    PsdParameterCode,
    PsdParameterDefinition,
    PsdParameterGroup,
} from '../../types/psdCementAnalysis';
import {
    groupPsdParameters,
    getPsdReportParameterDisplayName,
    PSD_PARAMETER_GROUP_LABELS,
    PSD_PRESET_LABELS,
    type PsdColumnPreset,
} from '../../services/domain/psdCementAnalysis';

interface PsdColumnPickerProps {
    catalog: readonly PsdParameterDefinition[];
    selectedCodes: readonly PsdParameterCode[];
    activePreset: PsdColumnPreset;
    onPresetChange: (preset: Exclude<PsdColumnPreset, 'CUSTOM'>) => void;
    onSelectionChange: (codes: PsdParameterCode[]) => void;
}

const PRESETS: Array<Exclude<PsdColumnPreset, 'CUSTOM'>> = [
    'SUMMARY',
    'QUALITY_LINK',
    'FULL_DISTRIBUTION',
];

export const PsdColumnPicker: React.FC<PsdColumnPickerProps> = ({
    catalog,
    selectedCodes,
    activePreset,
    onPresetChange,
    onSelectionChange,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const selected = useMemo(() => new Set(selectedCodes), [selectedCodes]);
    const groups = useMemo(() => groupPsdParameters(catalog), [catalog]);

    useEffect(() => {
        if (!isOpen) return;
        closeButtonRef.current?.focus();
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen]);

    const toggle = (code: PsdParameterCode) => {
        if (selected.has(code) && selected.size === 1) return;
        const next = new Set(selected);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        onSelectionChange(catalog.filter(parameter => next.has(parameter.code)).map(parameter => parameter.code));
    };

    const toggleGroup = (group: PsdParameterGroup) => {
        const groupCodes = catalog
            .filter(parameter => parameter.group === group)
            .map(parameter => parameter.code);
        const allSelected = groupCodes.every(code => selected.has(code));
        const next = new Set(selected);
        groupCodes.forEach(code => allSelected ? next.delete(code) : next.add(code));
        if (next.size === 0) return;
        onSelectionChange(catalog.filter(parameter => next.has(parameter.code)).map(parameter => parameter.code));
    };

    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                <Columns3 size={14} aria-hidden="true" /> Preset
            </span>
            {PRESETS.map(preset => (
                <button
                    key={preset}
                    type="button"
                    aria-pressed={activePreset === preset}
                    onClick={() => onPresetChange(preset)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        activePreset === preset
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                >
                    {PSD_PRESET_LABELS[preset]}
                </button>
            ))}
            {activePreset === 'CUSTOM' ? (
                <span className="rounded-lg bg-violet-100 px-2.5 py-1.5 text-[11px] font-bold text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
                    Custom
                </span>
            ) : null}
            <button
                type="button"
                onClick={() => setIsOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-900"
            >
                Pilih kolom ({selected.size}) <ChevronDown size={13} aria-hidden="true" />
            </button>

            {isOpen ? (
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) setIsOpen(false);
                    }}
                >
                    <section
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="psd-column-picker-title"
                        className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
                    >
                        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                            <div>
                                <h2 id="psd-column-picker-title" className="font-bold text-slate-900 dark:text-white">
                                    Kolom report PSD
                                </h2>
                                <p className="mt-1 text-xs text-slate-500">
                                    Pilih minimal satu parameter. Perubahan manual mengaktifkan preset Custom.
                                </p>
                            </div>
                            <button
                                ref={closeButtonRef}
                                type="button"
                                onClick={() => setIsOpen(false)}
                                aria-label="Tutup pemilih kolom"
                                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:hover:bg-slate-800"
                            >
                                <X size={18} />
                            </button>
                        </header>
                        <div className="grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
                            {groups.map(({ group, parameters }) => {
                                const allSelected = parameters.every(parameter => selected.has(parameter.code));
                                return (
                                    <fieldset key={group} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                                        <legend className="px-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                                            {PSD_PARAMETER_GROUP_LABELS[group]} ({parameters.length})
                                        </legend>
                                        <button
                                            type="button"
                                            onClick={() => toggleGroup(group)}
                                            className="mb-2 text-[11px] font-bold text-blue-600 hover:underline dark:text-blue-400"
                                        >
                                            {allSelected ? 'Kosongkan grup' : 'Pilih seluruh grup'}
                                        </button>
                                        <div className="space-y-1">
                                            {parameters.map(parameter => {
                                                const checked = selected.has(parameter.code);
                                                return (
                                                    <label
                                                        key={parameter.code}
                                                        className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-900"
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            disabled={checked && selected.size === 1}
                                                            onChange={() => toggle(parameter.code)}
                                                            className="sr-only"
                                                        />
                                                        <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                                            checked
                                                                ? 'border-blue-600 bg-blue-600 text-white'
                                                                : 'border-slate-300 dark:border-slate-600'
                                                        }`} aria-hidden="true">
                                                            {checked ? <Check size={11} /> : null}
                                                        </span>
                                                        <span className="min-w-0">
                                                            <span className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                                                                {getPsdReportParameterDisplayName(parameter)}
                                                                {parameter.unit ? ` (${parameter.unit})` : ''}
                                                            </span>
                                                            <span className="block text-[10px] text-slate-400">
                                                                {parameter.code} • kolom {parameter.sourceColumnLetter}
                                                                {parameter.unitSource === 'CONTROLLED_SPEC_PENDING'
                                                                    ? ' • unit menunggu spesifikasi'
                                                                    : ''}
                                                            </span>
                                                        </span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </fieldset>
                                );
                            })}
                        </div>
                        <footer className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-500 dark:border-slate-800">
                            <span aria-live="polite">{selected.size} dari {catalog.length} parameter dipilih</span>
                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                className="rounded-lg bg-blue-600 px-4 py-2 font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                Selesai
                            </button>
                        </footer>
                    </section>
                </div>
            ) : null}
        </div>
    );
};
