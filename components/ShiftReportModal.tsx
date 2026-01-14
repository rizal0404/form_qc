import React, { useState, useEffect } from 'react';
import { X, Copy, RefreshCw, ClipboardList, Check, Calendar } from 'lucide-react';
import { api } from '../services/api';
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
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-colors">
            <div className="bg-white dark:bg-slate-900 border dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh] animate-in fade-in zoom-in duration-200 transition-colors">

                <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between transition-colors">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-emerald-50 dark:bg-emerald-900/40 rounded-lg text-emerald-600 dark:text-emerald-400 transition-colors">
                            <ClipboardList size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 transition-colors">Laporan Shift</h3>
                            <p className="text-xs text-slate-400 dark:text-slate-500 transition-colors">Rerata kualitas per shift</p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors">
                        <X size={20} />
                    </button>
                </div>

                <div className="p-6 space-y-4 overflow-y-auto flex-1">
                    {/* Controls */}
                    <div className="grid grid-cols-3 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 transition-colors">Template</label>
                            <select
                                value={selectedTemplate}
                                onChange={(e) => setSelectedTemplate(e.target.value)}
                                className="w-full text-sm border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-medium text-slate-700 dark:text-slate-200"
                                disabled={templates.length === 0}
                            >
                                {templates.map(t => <option key={t.id} value={t.id} className="dark:bg-slate-900">{t.name}</option>)}
                                {templates.length === 0 && <option value="" className="dark:bg-slate-900">No templates</option>}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 transition-colors">Shift</label>
                            <select
                                value={selectedShiftId}
                                onChange={(e) => setSelectedShiftId(e.target.value)}
                                className="w-full text-sm border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-medium text-slate-700 dark:text-slate-200"
                                disabled={shifts.length === 0}
                            >
                                {shifts.map(s => (
                                    <option key={s.id} value={s.id} className="dark:bg-slate-900">
                                        {s.name} ({s.start_time}-{s.end_time})
                                    </option>
                                ))}
                                {shifts.length === 0 && <option value="" className="dark:bg-slate-900">No shifts</option>}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 transition-colors">Tanggal</label>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                className="w-full text-sm border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all font-medium text-slate-700 dark:text-slate-200"
                            />
                        </div>
                    </div>

                    {/* Empty items toggle */}
                    <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={showEmptyItems}
                            onChange={(e) => setShowEmptyItems(e.target.checked)}
                            className="rounded text-emerald-600 dark:text-emerald-500 focus:ring-emerald-500 dark:bg-slate-800 dark:border-slate-700"
                        />
                        <span className="text-xs text-slate-600 dark:text-slate-300 transition-colors">Tampilkan item tanpa data (Unit Stop)</span>
                    </label>

                    <button
                        onClick={generateReport}
                        disabled={loading || !selectedTemplate || !selectedShiftId}
                        className="w-full py-2.5 bg-emerald-600 dark:bg-emerald-600 hover:bg-emerald-700 dark:hover:bg-emerald-500 active:bg-emerald-800 text-white rounded-xl font-medium shadow-sm shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 group disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <RefreshCw size={18} className={`group-hover:rotate-180 transition-transform duration-500 ${loading ? 'animate-spin' : ''}`} />
                        {loading ? 'Generating...' : 'Generate Report'}
                    </button>

                    {/* Preview Area */}
                    <div className="relative">
                        <textarea
                            value={reportText}
                            readOnly
                            className="w-full h-64 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-4 font-mono text-xs text-slate-600 dark:text-slate-300 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none resize-none transition-colors"
                            placeholder="Report preview will appear here..."
                        />
                        {reportText && (
                            <button
                                onClick={handleCopy}
                                className="absolute top-2 right-2 p-2 bg-white dark:bg-slate-700 shadow-sm border border-slate-200 dark:border-slate-600 rounded-lg text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-200 dark:hover:border-emerald-900/50 transition-all"
                                title="Copy to Clipboard"
                            >
                                {copied ? <Check size={16} className="text-green-500 dark:text-green-400" /> : <Copy size={16} />}
                            </button>
                        )}
                    </div>
                </div>

                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-2xl flex justify-between items-center transition-colors">
                    <span className="text-xs text-slate-400 dark:text-slate-500 italic transition-colors">Nilai rata-rata dari semua data dalam shift</span>
                    {copied && <span className="text-xs font-bold text-green-600 dark:text-green-400 animate-in fade-in transition-colors">Copied to clipboard!</span>}
                </div>

            </div>
        </div>
    );
};
