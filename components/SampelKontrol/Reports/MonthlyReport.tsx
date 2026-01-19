import React from 'react';
import StatisticsTable from './StatisticsTable';
import type { ControlSampleType } from '../../../types';
import { FileText, Info } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
}

export default function MonthlyReport({ selectedType }: Props) {
    if (!selectedType) {
        return (
            <div className="bg-white dark:bg-slate-900 rounded-[2rem] border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500">
                <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800 rounded-2xl flex items-center justify-center text-slate-300 dark:text-slate-700 mx-auto mb-4">
                    <FileText size={32} />
                </div>
                <p className="font-medium">Pilih tipe sampel kontrol untuk melihat laporan.</p>
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] border border-slate-200 dark:border-slate-800 p-8 shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-5">
                    <FileText size={120} />
                </div>

                <div className="relative z-10">
                    <div className="flex items-center gap-3 mb-4">
                        <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
                            <FileText size={20} />
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-slate-800 dark:text-white tracking-tight">
                                Laporan Analisis Bulanan
                            </h2>
                            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none">Tinjauan Performa Statistik</p>
                        </div>
                    </div>

                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                        <div className="max-w-2xl">
                            <h3 className="text-2xl font-black text-blue-600 dark:text-blue-400 mb-2">{selectedType.name}</h3>
                            <p className="text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
                                Catatan sampel kontrol terperinci dengan ringkasan statistik termasuk rata-rata, standar deviasi, presisi, dan analisis bias relatif terhadap nilai sebenarnya yang ditentukan.
                            </p>
                        </div>

                        <div className="flex items-center gap-3 px-4 py-3 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border border-blue-100 dark:border-blue-800/50">
                            <Info size={16} className="text-blue-500" />
                            <div className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-tight">
                                Menghasilkan statistik dinamis berdasarkan <br /> data arsip yang difilter
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <StatisticsTable selectedType={selectedType} />
        </div>
    );
}
