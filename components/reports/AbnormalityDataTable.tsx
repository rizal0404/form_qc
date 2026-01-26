import React from 'react';
import { NoteAbnormality } from '../../types/abnormality';
import { FileText, Calendar } from 'lucide-react';

interface Props {
    data: NoteAbnormality[];
    loading?: boolean;
}

export const AbnormalityDataTable: React.FC<Props> = ({ data, loading }) => {
    if (loading) {
        return (
            <div className="p-8 text-center text-slate-400 dark:text-slate-500 animate-pulse">
                Loading abnormality notes...
            </div>
        );
    }

    if (data.length === 0) {
        return (
            <div className="p-8 text-center text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-100 dark:border-slate-800">
                <FileText size={24} className="mx-auto mb-2 opacity-50" />
                <p>No abnormality notes found for the selected period.</p>
            </div>
        );
    }

    return (
        <div className="overflow-hidden bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm transition-colors">
            <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <FileText size={18} className="text-purple-500" />
                    Catatan Abnormalitas (Notes)
                </h3>
                <span className="text-xs text-slate-400 font-medium bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded-full">
                    {data.length} Records
                </span>
            </div>

            <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                <table className="w-full text-left text-sm relative">
                    <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 backdrop-blur-sm">
                        <tr>
                            <th className="px-4 py-3 font-semibold w-40">Waktu</th>
                            <th className="px-4 py-3 font-semibold w-64">Lokasi (Unit / Sample)</th>
                            <th className="px-4 py-3 font-semibold w-48">Kategori</th>
                            <th className="px-4 py-3 font-semibold w-64">Sub-Kategori</th>
                            <th className="px-4 py-3 font-semibold">Deskripsi Abnormalitas</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.map((item) => (
                            <tr key={`${item.recordId}-${item.abnormalityRecordId || item.kategori}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                                <td className="px-4 py-3 text-slate-600 dark:text-slate-300 align-top whitespace-nowrap">
                                    <div className="flex items-center gap-2">
                                        <Calendar size={14} className="text-slate-400" />
                                        <span>{new Date(item.scheduledTime).toLocaleString('id-ID')}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3 align-top">
                                    <div className="flex flex-col">
                                        <span className="font-medium text-slate-700 dark:text-slate-200">{item.unitName}</span>
                                        <span className="text-xs text-slate-400">{item.subUnitName} - {item.sampleName}</span>
                                    </div>
                                </td>
                                <td className="px-4 py-3 align-top">
                                    <span className="text-slate-700 dark:text-slate-300">{item.kategori || '-'}</span>
                                </td>
                                <td className="px-4 py-3 align-top">
                                    <span className="text-slate-700 dark:text-slate-300">{item.subKategori || '-'}</span>
                                </td>
                                <td className="px-4 py-3 text-slate-700 dark:text-slate-300 align-top">
                                    <p className="whitespace-pre-wrap leading-relaxed">{item.abnormalDesc || item.notes || '-'}</p>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
