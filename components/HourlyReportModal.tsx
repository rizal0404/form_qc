import React, { useState, useEffect } from 'react';
import { X, Copy, RefreshCw, ClipboardList, Check, Send, MessageCircle } from 'lucide-react';
import { api } from '../services/apiProvider';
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
                                let val = record.production_values?.[code] ?? record.values?.[code];
                                if (val !== null && val !== undefined && typeof val === 'number') {
                                    return val.toFixed(2);
                                }
                                return '';
                            });
                            reportLines.push(`Setpoint : ${setpointValues.join(' | ')}`);
                        }

                        if (item.show_estimasi_indeks) {
                            const estimasiKey = Object.keys(record.values || {}).find(k => k.toLowerCase().includes('estimasi') || k.toLowerCase().includes('ikey') || k.toLowerCase().includes('ikest'));
                            const estimasiValue = estimasiKey ? record.values?.[estimasiKey] : undefined;
                            if (estimasiKey && estimasiValue !== null && estimasiValue !== undefined && typeof estimasiValue === 'number') {
                                reportLines.push(`Estimasi indeks dry : ${estimasiValue.toFixed(1)}`);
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
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 transition-colors duration-200 overflow-y-auto">
            <div className="w-full max-w-2xl bg-white dark:bg-[#111b21] rounded-2xl shadow-2xl overflow-hidden flex flex-col transition-colors duration-200 scale-100 animate-in fade-in zoom-in duration-200">
                {/* Header */}
                <div className="bg-whatsapp-teal dark:bg-whatsapp-teal-dark px-6 py-4 flex items-center justify-between text-white">
                    <div className="flex items-center gap-4">
                        <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                            <span className="material-icons-round text-white text-2xl">description</span>
                        </div>
                        <div>
                            <h1 className="text-lg font-semibold leading-none">Laporan Per Jam</h1>
                            <p className="text-xs text-white/80 mt-1">LIMS Report Generator V2</p>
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
                                >
                                    {templates.map(t => <option key={t.id} value={t.id} className="dark:bg-[#111b21]">{t.name}</option>)}
                                    {templates.length === 0 && <option value="">Tidak ada template</option>}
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

                        <div className="flex flex-col gap-1.5">
                            <label className="text-[11px] font-bold text-gray-500 dark:text-gray-400 tracking-wider uppercase">Jam</label>
                            <div className="relative">
                                <select
                                    value={selectedHour}
                                    onChange={(e) => setSelectedHour(e.target.value)}
                                    className="w-full bg-gray-50 dark:bg-[#202c33] border-none rounded-xl py-3 px-4 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-whatsapp-teal shadow-sm appearance-none outline-none"
                                >
                                    {generateHoursList().map(h => <option key={h} value={h} className="dark:bg-[#111b21]">{h}</option>)}
                                </select>
                                <span className="material-icons-round absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">schedule</span>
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

                        <label className="flex items-center gap-3 cursor-pointer group">
                            <div className="relative flex items-center">
                                <input
                                    type="checkbox"
                                    checked={waEnabled}
                                    onChange={(e) => setWaEnabled(e.target.checked)}
                                    className="w-5 h-5 rounded border-gray-300 dark:border-gray-600 text-whatsapp-teal focus:ring-whatsapp-teal dark:bg-[#202c33]"
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <svg className="w-5 h-5 text-whatsapp-teal" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.885-9.896 9.885zM20.52 3.449C18.24 1.245 15.24 0 12.045 0 5.463 0 .104 5.36.101 11.944c0 2.105.547 4.16 1.587 5.96L0 24l6.335-1.662c1.72.94 3.659 1.437 5.63 1.438h.004c6.581 0 11.94-5.361 11.943-11.945a11.88 11.88 0 00-3.392-8.382z"></path></svg>
                                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Aktifkan Kirim ke WhatsApp</span>
                            </div>
                        </label>
                    </div>

                    {/* Buttons */}
                    <div className="flex flex-col gap-3">
                        <button
                            onClick={generateReport}
                            disabled={loading || !selectedTemplate}
                            className="w-full bg-[#3b82f6] hover:bg-blue-600 text-white font-semibold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <span className={`material-icons-round text-[20px] ${loading ? 'animate-spin' : ''}`}>refresh</span>
                            {loading ? 'Membuat...' : 'Buat Laporan'}
                        </button>

                        {waEnabled && (
                            <button
                                onClick={handleSendToWA}
                                disabled={sending || !reportText}
                                className="w-full bg-whatsapp-green hover:bg-[#20bd5a] text-white font-semibold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg shadow-green-500/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <span className={`material-icons-round text-[20px] ${sending ? 'animate-pulse' : ''}`}>send</span>
                                {sending ? 'Mengirim...' : 'Kirim ke WhatsApp'}
                            </button>
                        )}
                    </div>

                    {/* Preview Section */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400 tracking-wider uppercase">Preview Laporan</span>
                            <span className="text-[10px] text-gray-400 italic">Format dioptimalkan untuk WhatsApp</span>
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
                    <div className="flex gap-4">
                        {/* Status indicators or other small info can go here */}
                        <span className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">LIMS v2.0</span>
                    </div>
                </div>
            </div>
        </div>
    );
};
