import React, { useState, useEffect } from 'react';
import { controlSampleApi } from '../../../services/api/controlSample';
import type { ControlSampleType, ControlSampleParameter } from '../../../types';
import { FlaskConical, LayoutGrid } from 'lucide-react';

interface Props {
    selectedType: ControlSampleType | null;
    selectedParameter: string;
    onSelectParameter: (code: string) => void;
}

export default function ParameterSelector({ selectedType, selectedParameter, onSelectParameter }: Props) {
    const [parameters, setParameters] = useState<ControlSampleParameter[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (selectedType) {
            loadParameters();
        } else {
            setParameters([]);
        }
    }, [selectedType]);

    const loadParameters = async () => {
        if (!selectedType) return;
        setLoading(true);
        try {
            const data = await controlSampleApi.parameters.getByType(selectedType.id);
            setParameters(data);
            if (data.length > 0 && !selectedParameter) {
                onSelectParameter(data[0].code);
            }
        } catch (err) {
            console.error('Failed to load parameters:', err);
        } finally {
            setLoading(false);
        }
    };

    if (!selectedType) return null;

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-600">
                    <FlaskConical size={16} />
                </div>
                <div>
                    <h3 className="text-sm font-black text-slate-800 dark:text-white uppercase tracking-widest leading-none mb-1">Pilih Parameter</h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Fokus Visualisasi</p>
                </div>
            </div>

            {loading ? (
                <div className="flex items-center gap-2 px-4 py-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl animate-pulse">
                    <div className="w-4 h-4 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-500 animate-spin"></div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Mendaftarkan parameter...</span>
                </div>
            ) : (
                <div className="flex flex-wrap gap-2.5 p-1">
                    {parameters.map(param => (
                        <button
                            key={param.id}
                            onClick={() => onSelectParameter(param.code)}
                            className={`group relative px-5 py-3 rounded-2xl transition-all duration-300 overflow-hidden
                                ${selectedParameter === param.code
                                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/25 ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900'
                                    : 'bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                                }`}
                        >
                            <div className="flex flex-col items-start gap-1">
                                <div className="flex items-center gap-2">
                                    <span className={`text-xs font-mono font-black tracking-tighter transition-transform group-hover:scale-110 ${selectedParameter === param.code ? 'scale-110' : ''}`}>
                                        {param.code}
                                    </span>
                                    {param.is_calculated && (
                                        <span className={`px-1 py-0.5 text-[7px] font-black uppercase tracking-tighter rounded border ${selectedParameter === param.code
                                            ? 'bg-white/20 text-white border-white/20'
                                            : 'bg-purple-50 dark:bg-purple-900/20 text-purple-500 border-purple-100 dark:border-purple-800'}`}>
                                            Kalkulasi
                                        </span>
                                    )}
                                </div>
                                <span className={`text-[9px] font-bold uppercase tracking-widest opacity-40 group-hover:opacity-100 transition-opacity ${selectedParameter === param.code ? 'text-white' : ''}`}>
                                    {param.unit}
                                </span>
                            </div>
                            {selectedParameter === param.code && (
                                <div className="absolute inset-0 bg-gradient-to-tr from-blue-600 to-blue-400 opacity-50"></div>
                            )}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
