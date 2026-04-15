import React, { useState, useEffect } from 'react';
import { X, Copy, RefreshCw, ClipboardList, Check, Calendar } from 'lucide-react';
import { api } from '../services/apiProvider';
import { HourlyReportTemplate, HourlyReportItem, Shift, SampleDefinition } from '../types';

interface ShiftReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    plantId: string;
    shifts: Shift[];
}

export const ShiftReportModal: React.FC<ShiftReportModalProps> = ({
    isOpen,
    onClose,
    plantId,
    shifts
}) => {
    const [templates, setTemplates] = useState<HourlyReportTemplate[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<string>('');
    const [selectedShiftId, setSelectedShiftId] = useState<string>('');
    const [selectedDate, setSelectedDate] = useState<string>(() => {
        // Default to today in YYYY-MM-DD format
        const now = new Date();
        return now.toISOString().split('T')[0];
    });
    const [reportText, setReportText] = useState('');
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    const [showEmptyItems, setShowEmptyItems] = useState(false); // Default: hide empty items

    // Load templates on open
    useEffect(() => {
        if (isOpen && plantId) {
            loadTemplates();
            // Auto-select current shift
            if (shifts.length > 0) {
                const currentShift = getCurrentShift();
                if (currentShift) {
                    setSelectedShiftId(currentShift.id);
                } else {
                    setSelectedShiftId(shifts[0].id);
                }
            }
        }
    }, [isOpen, plantId, shifts]);

    const getCurrentShift = (): Shift | undefined => {
        const now = new Date();
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();
        const currentTimeStr = `${currentHour.toString().padStart(2, '0')}:${currentMinute.toString().padStart(2, '0')}`;

        return shifts.find(shift => {
            if (shift.start_time > shift.end_time) {
                // Crosses midnight
                return currentTimeStr >= shift.start_time || currentTimeStr < shift.end_time;
            }
            return currentTimeStr >= shift.start_time && currentTimeStr < shift.end_time;
        });
    };

    const loadTemplates = async () => {
        try {
            setLoading(true);
            const data = await api.reports.getTemplates(plantId);
            setTemplates(data || []);
            if (data && data.length > 0) {
                setSelectedTemplate(data[0].id);
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const generateReport = async () => {
        if (!selectedTemplate || !selectedShiftId) return;

        const shift = shifts.find(s => s.id === selectedShiftId);
        if (!shift) return;

        setLoading(true);
        setReportText('Generating report...');

        try {
            // 1. Get template items
            const items = await api.reports.getItems(selectedTemplate);
            if (!items || items.length === 0) {
                setReportText('Error: Template has no items configured.');
                return;
            }

            // Pre-fetch sample definitions for category lookup
            const sampleIds = [...new Set(items.map(i => i.sample_id))];
            const sampleDefs = await api.samples.getByIds(sampleIds);
            const sampleDefMap = new Map(sampleDefs.map(s => [s.id, s]));

            // 2. Calculate date range for the shift
            const [startH, startM] = shift.start_time.split(':').map(Number);
            const [endH, endM] = shift.end_time.split(':').map(Number);

            const baseDate = new Date(selectedDate);
            const startDate = new Date(baseDate);
            startDate.setHours(startH, startM, 0, 0);

            const endDate = new Date(baseDate);
            endDate.setHours(endH, endM, 0, 0);

            // Handle shifts that cross midnight
            if (shift.start_time > shift.end_time) {
                endDate.setDate(endDate.getDate() + 1);
            }

            let reportLines: string[] = [];
            reportLines.push(`Shift: ${shift.name}`);
            reportLines.push(`Tanggal: ${baseDate.toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`);
            reportLines.push(`Jam: ${shift.start_time} - ${shift.end_time}`);
            reportLines.push('');

            let currentSection = '';

            for (const item of items) {
                // Section Header
                if (item.section_header && item.section_header !== currentSection) {
                    reportLines.push(item.section_header);
                    currentSection = item.section_header;
                }

                // Fetch all records for this sample in the shift time range
                const records = await api.records.getRawByDateRange(item.sample_id, startDate, endDate);

                // Compute averages for each parameter
                const paramLabels = item.parameter_labels
                    ? item.parameter_labels.replace(/\//g, '|')
                    : item.parameters?.join(' | ');

                if (records && records.length > 0) {
                    const avgValues = item.parameters?.map(code => {
                        const values = records
                            .map(r => {
                                // Check all possible storage locations
                                let val = r.values?.[code];
                                if (val === undefined) {
                                    val = r.production_values?.[code];
                                }
                                return val;
                            })
                            .filter(v => typeof v === 'number') as number[];

                        if (values.length === 0) return '';
                        const avg = values.reduce((sum, val) => sum + val, 0) / values.length;
                        return avg.toFixed(2);
                    }) || [];

                    const hasData = avgValues.some(v => v !== '');

                    if (hasData) {
                        reportLines.push(`${item.display_name} : ${paramLabels} :`);
                        reportLines.push(`${item.display_name} : ${avgValues.join(' | ')}`);

                        // Standard deviation
                        if (item.show_stddev && item.stddev_parameters && item.stddev_parameters.length > 0) {
                            const stddevValues = item.stddev_parameters.map(code => {
                                const values = records
                                    .map(r => {
                                        let val = r.values?.[code];
                                        if (val === undefined) {
                                            val = r.production_values?.[code];
                                        }
                                        return val;
                                    })
                                    .filter(v => typeof v === 'number') as number[];

                                if (values.length <= 1) return '0.00';
                                const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
                                const variance = values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (values.length - 1);
                                return Math.sqrt(variance).toFixed(2);
                            });

                            const stddevLabels = item.stddev_labels || item.stddev_parameters.join('/');
                            reportLines.push(`Std. deviasi : `);
                            reportLines.push(`${stddevLabels} : ${stddevValues.join('/')}`);
                        }

                        reportLines.push(`(n=${records.length} data)`);

                        // Direction values based on sample category (use last record with direction)
                        const sampleDef = sampleDefMap.get(item.sample_id);
                        const category = sampleDef?.category?.toLowerCase() || '';
                        const lastRecordWithDirection = records.find(r => r.direction_values?.silo_destination || r.direction_values?.dust_destination);

                        if (lastRecordWithDirection?.direction_values) {
                            const dv = lastRecordWithDirection.direction_values;
                            if (category.includes('rawmeal') && dv.silo_destination) {
                                reportLines.push(`Arah Silo : ${dv.silo_destination}`);
                            } else if (category.includes('cement') && dv.silo_destination) {
                                reportLines.push(`Arah Silo : ${dv.silo_destination}`);
                            } else if (category.includes('clinker')) {
                                if (dv.dust_destination) reportLines.push(`Arah Dust : ${dv.dust_destination}`);
                                if (dv.dust_percentage !== undefined) reportLines.push(`% Dust : ${dv.dust_percentage}%`);
                            }
                        }
                        reportLines.push('');
                    } else if (showEmptyItems) {
                        reportLines.push(`${item.display_name} : Unit Stop / Tidak Ada Data`);
                        reportLines.push('');
                    }
                } else {
                    if (showEmptyItems) {
                        reportLines.push(`${item.display_name} : Unit Stop / Tidak Ada Data`);
                        reportLines.push('');
                    }
                }
            }

            setReportText(reportLines.join('\n'));

        } catch (e) {
            console.error(e);
            setReportText('Error generating report.');
        } finally {
            setLoading(false);
        }
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(reportText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-colors duration-200 overflow-y-auto">
            <div className="w-full max-w-2xl bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl overflow-hidden flex flex-col transition-colors duration-200 scale-100 animate-in fade-in zoom-in duration-200">
                {/* Header */}
                <div className="bg-whatsapp-teal dark:bg-whatsapp-teal-dark px-6 py-4 flex items-center justify-between text-white border-b border-whatsapp-teal/20">
                    <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                            <span className="material-icons-round text-white text-2xl">assignment_turned_in</span>
                        </div>
                        <div>
                            <h1 className="text-lg font-semibold leading-none">Laporan Shift</h1>
                            <p className="text-xs text-white/80 mt-1">Rerata kualitas per shift</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="hover:bg-white/10 p-2 rounded-full transition-colors">
                        <span className="material-icons-round">close</span>
                    </button>
                </div>

                <div className="p-6 space-y-6 overflow-y-auto max-h-[75vh]">
                    {/* Controls Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 tracking-wider uppercase">Template</label>
                            <div className="relative">
                                <select
                                    value={selectedTemplate}
                                    onChange={(e) => setSelectedTemplate(e.target.value)}
                                    className="w-full bg-gray-50 dark:bg-[#202c33] border-none rounded-xl py-3 px-4 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-whatsapp-teal shadow-sm appearance-none outline-none"
                                    disabled={templates.length === 0}
                                >
                                    {templates.map(t => <option key={t.id} value={t.id} className="dark:bg-[#111b21]">{t.name}</option>)}
                                    {templates.length === 0 && <option value="">No templates</option>}
                                </select>
                                <span className="material-icons-round absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">expand_more</span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 tracking-wider uppercase">Shift</label>
                            <div className="relative">
                                <select
                                    value={selectedShiftId}
                                    onChange={(e) => setSelectedShiftId(e.target.value)}
                                    className="w-full bg-gray-50 dark:bg-[#202c33] border-none rounded-xl py-3 px-4 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-whatsapp-teal shadow-sm appearance-none outline-none"
                                    disabled={shifts.length === 0}
                                >
                                    {shifts.map(s => (
                                        <option key={s.id} value={s.id} className="dark:bg-[#111b21]">
                                            {s.name} ({s.start_time}-{s.end_time})
                                        </option>
                                    ))}
                                    {shifts.length === 0 && <option value="">No shifts</option>}
                                </select>
                                <span className="material-icons-round absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">expand_more</span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 tracking-wider uppercase">Tanggal</label>
                            <div className="relative">
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    className="w-full bg-gray-50 dark:bg-[#202c33] border-none rounded-xl py-3 px-4 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-whatsapp-teal shadow-sm outline-none"
                                />
                                <span className="material-icons-round absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">calendar_today</span>
                            </div>
                        </div>
                    </div>

                    {/* Toggles */}
                    <div className="space-y-3">
                        <label className="flex items-center gap-3 cursor-pointer group">
                            <div className="relative flex items-center">
                                <input
                                    type="checkbox"
                                    checked={showEmptyItems}
                                    onChange={(e) => setShowEmptyItems(e.target.checked)}
                                    className="w-5 h-5 rounded border-gray-300 dark:border-gray-600 text-whatsapp-teal focus:ring-whatsapp-teal dark:bg-[#202c33]"
                                />
                            </div>
                            <span className="text-sm text-gray-600 dark:text-gray-400 group-hover:text-gray-900 dark:group-hover:text-gray-200 transition-colors">Tampilkan item tanpa data (Unit Stop)</span>
                        </label>
                    </div>

                    {/* Main Action Button */}
                    <div className="flex flex-col gap-3">
                        <button
                            onClick={generateReport}
                            disabled={loading || !selectedTemplate || !selectedShiftId}
                            className="w-full bg-whatsapp-green hover:bg-[#20bd5a] text-white font-semibold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg shadow-green-500/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <span className={`material-icons-round text-[20px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                            {loading ? 'Generating...' : 'Generate Report'}
                        </button>
                    </div>

                    {/* Preview Section */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 tracking-wider uppercase">Preview Laporan</span>
                        </div>

                        <div className="relative bg-whatsapp-background-light dark:bg-[#0b141a] rounded-2xl p-6 min-h-[300px] border border-gray-100 dark:border-[#222d34] overflow-hidden">
                            <div className="whatsapp-pattern absolute inset-0"></div>

                            {reportText ? (
                                <div className="relative flex justify-end">
                                    <div className="max-w-[90%] bg-whatsapp-bubble dark:bg-whatsapp-bubble-dark p-4 rounded-xl rounded-tr-none shadow-sm relative group animate-in slide-in-from-right-4 duration-300">
                                        <div className="absolute -right-2 top-0 w-4 h-4 bg-whatsapp-bubble dark:bg-whatsapp-bubble-dark" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}></div>

                                        <button
                                            onClick={handleCopy}
                                            className="absolute -left-12 top-0 p-2 bg-white dark:bg-[#202c33] rounded-lg shadow-md text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white transition-all opacity-0 group-hover:opacity-100 flex items-center justify-center"
                                            title="Salin Laporan"
                                        >
                                            <span className="material-icons-round text-sm">{copied ? 'check' : 'content_copy'}</span>
                                        </button>

                                        <pre className="whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-gray-800 dark:text-gray-100">
                                            {reportText}
                                        </pre>

                                        <div className="flex justify-end items-center gap-1 mt-1">
                                            <span className="text-[10px] text-gray-500 dark:text-gray-300">
                                                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                                            </span>
                                            <span className="material-icons-round text-[14px] text-[#53bdeb]">done_all</span>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="relative h-full flex items-center justify-center text-gray-400 dark:text-gray-600 italic text-sm">
                                    Belum ada laporan yang dibuat
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="bg-gray-50 dark:bg-[#182229] px-6 py-4 flex items-center justify-between border-t border-gray-100 dark:border-[#222d34]">
                    <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-whatsapp-green animate-pulse"></div>
                        <span className="text-xs text-gray-500 dark:text-gray-400">System Ready</span>
                    </div>
                    <div>
                        <span className="text-xs text-slate-400 dark:text-slate-500 italic">Nilai rata-rata dari semua data dalam shift</span>
                    </div>
                </div>
            </div>
        </div>
    );
};
