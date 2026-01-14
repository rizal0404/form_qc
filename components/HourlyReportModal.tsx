import React, { useState, useEffect } from 'react';
import { X, Copy, RefreshCw, ClipboardList, Check, Send, MessageCircle } from 'lucide-react';
import { api } from '../services/api';
import { HourlyReportTemplate, HourlyReportItem, SampleDefinition } from '../types';
import { useToast } from './Toast';

interface HourlyReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    plantId: string; // Pre-select based on dashboard context
}

export const HourlyReportModal: React.FC<HourlyReportModalProps> = ({
    isOpen,
    onClose,
    plantId
}) => {
    const [templates, setTemplates] = useState<HourlyReportTemplate[]>([]);
    const [selectedTemplate, setSelectedTemplate] = useState<string>('');
    const [selectedHour, setSelectedHour] = useState<string>(''); // "07:00", "08:00" etc
    const [selectedDate, setSelectedDate] = useState<string>(() => {
        // Use local date to respect Asia/Makassar timezone
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    });
    const [reportText, setReportText] = useState('');
    const [loading, setLoading] = useState(false);
    const [copied, setCopied] = useState(false);
    const [showEmptyItems, setShowEmptyItems] = useState(false); // Default: hide empty items
    const [waEnabled, setWaEnabled] = useState(false); // WhatsApp toggle
    const [sending, setSending] = useState(false); // Sending state
    const { showToast } = useToast();

    // Load templates on open
    useEffect(() => {
        if (isOpen) {
            // Set default hour to current hour
            const now = new Date();
            const currentHour = now.getHours().toString().padStart(2, '0') + ':00';
            setSelectedHour(currentHour);

            // Load templates if plantId is available
            if (plantId) {
                loadTemplates();
            }
        }
    }, [isOpen, plantId]);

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

    const generateHoursList = () => {
        const hours = [];
        for (let i = 0; i < 24; i++) {
            hours.push(`${i.toString().padStart(2, '0')}:00`);
        }
        return hours;
    };

    const generateReport = async () => {
        if (!selectedTemplate || !selectedHour) return;

        setLoading(true);
        setReportText('Membuat laporan...');

        try {
            // 1. Get Items
            const items = await api.reports.getItems(selectedTemplate);
            if (!items || items.length === 0) {
                setReportText('Error: Template tidak memiliki item yang dikonfigurasi.');
                return;
            }

            // Pre-fetch sample definitions for category lookup
            const sampleIds = [...new Set(items.map(i => i.sample_id))];
            const sampleDefs = await api.samples.getByIds(sampleIds);
            const sampleDefMap = new Map(sampleDefs.map(s => [s.id, s]));

            // 2. Prepare time range (Selected Hour)
            // We want records that match this hour.
            // Assuming "20:00" means data entered for 20:00 slot.
            // So we target scheduled_time matching Today + Hour.
            // Note: "Today" needs to respect production day? 
            // For simplicity, let's assume Calendar Day overlapping with Production Day logic or just recent 24h.
            // Let's use `api.records.getRecent` 
            // or better: `getRawByDateRange` for a specific window.

            const [h, m] = selectedHour.split(':').map(Number);

            // Use selectedDate instead of today
            let targetDate = new Date(selectedDate);
            targetDate.setHours(h, m, 0, 0);

            // We need to fetch data for ALL samples in the template.
            // Optimization: Fetch all recent records and filter in memory?
            // Or fetch per sample? Fetching per sample is safer for distinct schedules.

            let reportLines: string[] = [];
            reportLines.push(`Jam :${selectedHour}`);

            // Group items by section header if present, or just flow
            // But template config allows section headers per item. This implies items are ordered blocks.
            // If adjacent items share same header, valid.

            let currentSection = '';
            let pendingSection = ''; // Track section header to only show if has data

            for (const item of items) {
                // Track section header but don't add yet
                if (item.section_header && item.section_header !== currentSection) {
                    pendingSection = item.section_header;
                    currentSection = item.section_header;
                }

                // Fetch Record
                const rangeStart = new Date(targetDate);
                rangeStart.setMinutes(-30);
                const rangeEnd = new Date(targetDate);
                rangeEnd.setMinutes(30);

                const records = await api.records.getRawByDateRange(item.sample_id, rangeStart, rangeEnd);
                const record = records.find(r => {
                    const rTime = new Date(r.scheduled_time);
                    return rTime.getHours() === h;
                }) || records[0];

                // Prepare labels
                const paramLabels = item.parameter_labels
                    ? item.parameter_labels.replace(/\//g, '|')
                    : item.parameters?.join(' | ');

                // Value Line
                if (record) {
                    const values = item.parameters?.map(code => {
                        // Check all possible storage locations for the parameter value
                        let val = record.values?.[code];
                        if (val === undefined) {
                            val = record.production_values?.[code];
                        }
                        if (typeof val === 'number') {
                            return val.toFixed(2);
                        }
                        return '';
                    }) || [];

                    const hasData = values.some(v => v !== '');

                    if (hasData) {
                        // Add section header FIRST if pending
                        if (pendingSection) {
                            reportLines.push(pendingSection);
                            pendingSection = '';
                        }
                        // Then add item header and values
                        reportLines.push(`${item.display_name} : ${paramLabels} :`);
                        reportLines.push(`${item.display_name} : ${values.join(' | ')}`);

                        // Setpoint Row for Cement samples
                        if (item.show_setpoint && item.setpoint_parameters && item.setpoint_parameters.length > 0) {
                            const setpointLabels = item.setpoint_labels ? item.setpoint_labels.replace(/\//g, '|') : item.setpoint_parameters.join(' | ');
                            reportLines.push(`Setpoint : ${setpointLabels}`);

                            const setpointValues = item.setpoint_parameters.map(code => {
                                let val = record.production_values?.[code] ?? record.values[code];
                                if (typeof val === 'number') {
                                    return val.toFixed(2);
                                }
                                return '';
                            });
                            reportLines.push(`Setpoint : ${setpointValues.join(' | ')}`);
                        }

                        if (item.show_estimasi_indeks) {
                            const estimasiKey = Object.keys(record.values).find(k => k.toLowerCase().includes('estimasi') || k.toLowerCase().includes('ikey') || k.toLowerCase().includes('ikest'));
                            if (estimasiKey && record.values[estimasiKey] !== undefined) {
                                reportLines.push(`Estimasi indeks dry : ${record.values[estimasiKey].toFixed(1)}`);
                            }
                        }

                        // Direction values based on sample category
                        if (record.direction_values) {
                            const sampleDef = sampleDefMap.get(item.sample_id);
                            const category = sampleDef?.category?.toLowerCase() || '';

                            if (category.includes('rawmeal') && record.direction_values.silo_destination) {
                                reportLines.push(`Arah Silo : ${record.direction_values.silo_destination}`);
                            } else if (category.includes('cement') && record.direction_values.silo_destination) {
                                reportLines.push(`Arah Silo : ${record.direction_values.silo_destination}`);
                            } else if (category.includes('clinker')) {
                                if (record.direction_values.dust_destination) {
                                    reportLines.push(`Arah Dust : ${record.direction_values.dust_destination}`);
                                }
                                if (record.direction_values.dust_percentage !== undefined) {
                                    reportLines.push(`% Dust : ${record.direction_values.dust_percentage}%`);
                                }
                            }
                        }
                        reportLines.push(''); // Spacer
                    } else if (showEmptyItems) {
                        // Show Unit Stop only if toggle is enabled
                        if (pendingSection) {
                            reportLines.push(pendingSection);
                            pendingSection = '';
                        }
                        reportLines.push(`${item.display_name} : Unit Stop / Tidak Ada Data`);
                        reportLines.push('');
                    }
                } else {
                    // No record found - only show if toggle enabled
                    if (showEmptyItems) {
                        if (pendingSection) {
                            reportLines.push(pendingSection);
                            pendingSection = '';
                        }
                        reportLines.push(`${item.display_name} : Unit Stop / Tidak Ada Data`);
                        reportLines.push('');
                    }
                }
            }

            setReportText(reportLines.join('\n'));

        } catch (e) {
            console.error(e);
            setReportText('Error membuat laporan.');
        } finally {
            setLoading(false);
        }
    };

    const handleCopy = () => {
        navigator.clipboard.writeText(reportText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleSendToWA = async () => {
        if (!reportText || !selectedTemplate) return;

        setSending(true);
        try {
            const result = await api.reports.sendToWhatsApp({
                templateId: selectedTemplate,
                targetHour: selectedHour,
                targetDate: selectedDate,
                reportText: reportText
            });

            // Check results
            const sent = result?.filter((r: any) => r.status === 'sent')?.length || 0;
            const failed = result?.filter((r: any) => r.status === 'failed')?.length || 0;

            if (sent > 0) {
                showToast('success', `Laporan berhasil dikirim ke ${sent} penerima${failed > 0 ? `, ${failed} gagal` : ''}.`);
            } else if (failed > 0) {
                showToast('error', `Gagal mengirim ke semua penerima (${failed}).`);
            } else {
                showToast('warning', 'Tidak ada penerima yang aktif.');
            }
        } catch (e: any) {
            console.error('Failed to send to WA:', e);
            showToast('error', `Gagal mengirim: ${e.message || 'Unknown error'}`);
        } finally {
            setSending(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-colors">
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh] animate-in fade-in zoom-in duration-200 border dark:border-slate-800 transition-colors">

                <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between transition-colors">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-blue-50 dark:bg-blue-900/40 rounded-lg text-blue-600 dark:text-blue-400 transition-colors">
                            <ClipboardList size={20} />
                        </div>
                        <div>
                            <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 transition-colors">Laporan Per Jam</h3>
                            <p className="text-xs text-slate-400 dark:text-slate-500 transition-colors">Laporan siap kirim ke WhatsApp</p>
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
                                className="w-full text-sm border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-700 dark:text-slate-200"
                                disabled={templates.length === 0}
                            >
                                {templates.map(t => <option key={t.id} value={t.id} className="dark:bg-slate-900">{t.name}</option>)}
                                {templates.length === 0 && <option value="" className="dark:bg-slate-900">Tidak ada template</option>}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 transition-colors">Tanggal</label>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                className="w-full text-sm border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-700 dark:text-slate-200"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 transition-colors">Jam</label>
                            <select
                                value={selectedHour}
                                onChange={(e) => setSelectedHour(e.target.value)}
                                className="w-full text-sm border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-700 dark:text-slate-200"
                            >
                                {generateHoursList().map(h => <option key={h} value={h} className="dark:bg-slate-900">{h}</option>)}
                            </select>
                        </div>
                    </div>

                    {/* Empty items toggle */}
                    <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={showEmptyItems}
                            onChange={(e) => setShowEmptyItems(e.target.checked)}
                            className="rounded text-blue-600 dark:text-blue-500 focus:ring-blue-500 dark:bg-slate-800 dark:border-slate-700"
                        />
                        <span className="text-xs text-slate-600 dark:text-slate-300 transition-colors">Tampilkan item tanpa data (Unit Stop)</span>
                    </label>

                    {/* WhatsApp toggle */}
                    <label className="flex items-center gap-2 cursor-pointer group">
                        <input
                            type="checkbox"
                            checked={waEnabled}
                            onChange={(e) => setWaEnabled(e.target.checked)}
                            className="rounded text-green-600 dark:text-green-500 focus:ring-green-500 dark:bg-slate-800 dark:border-slate-700"
                        />
                        <MessageCircle size={16} className="text-green-600 dark:text-green-400" />
                        <span className="text-xs text-slate-600 dark:text-slate-300 transition-colors">Aktifkan Kirim ke WhatsApp</span>
                    </label>

                    <button
                        onClick={generateReport}
                        disabled={loading || !selectedTemplate}
                        className="w-full py-2.5 bg-blue-600 dark:bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 active:bg-blue-800 text-white rounded-xl font-medium shadow-sm shadow-blue-600/20 transition-all flex items-center justify-center gap-2 group disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <RefreshCw size={18} className={`group-hover:rotate-180 transition-transform duration-500 ${loading ? 'animate-spin' : ''}`} />
                        {loading ? 'Membuat...' : 'Buat Laporan'}
                    </button>

                    {/* WhatsApp Send Button */}
                    {waEnabled && reportText && (
                        <button
                            onClick={handleSendToWA}
                            disabled={sending || loading}
                            className="w-full py-2.5 bg-green-600 dark:bg-green-600 hover:bg-green-700 dark:hover:bg-green-500 active:bg-green-800 text-white rounded-xl font-medium shadow-sm shadow-green-600/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <Send size={18} className={sending ? 'animate-pulse' : ''} />
                            {sending ? 'Mengirim...' : 'Kirim ke WhatsApp'}
                        </button>
                    )}

                    {/* Preview Area */}
                    <div className="relative">
                        <textarea
                            value={reportText}
                            readOnly
                            className="w-full h-64 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-4 font-mono text-xs text-slate-600 dark:text-slate-300 focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none resize-none transition-colors"
                            placeholder="Preview laporan akan muncul di sini..."
                        />
                        {reportText && (
                            <button
                                onClick={handleCopy}
                                className="absolute top-2 right-2 p-2 bg-white dark:bg-slate-700 shadow-sm border border-slate-200 dark:border-slate-600 rounded-lg text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-200 dark:hover:border-blue-900/50 transition-all"
                                title="Salin ke Clipboard"
                            >
                                {copied ? <Check size={16} className="text-green-500 dark:text-green-400" /> : <Copy size={16} />}
                            </button>
                        )}
                    </div>
                </div>

                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 rounded-b-2xl flex justify-between items-center transition-colors">
                    <span className="text-xs text-slate-400 dark:text-slate-500 italic transition-colors">Format dioptimalkan untuk WhatsApp</span>
                    {copied && <span className="text-xs font-bold text-green-600 dark:text-green-400 animate-in fade-in transition-colors">Tersalin!</span>}
                </div>

            </div>
        </div>
    );
};
