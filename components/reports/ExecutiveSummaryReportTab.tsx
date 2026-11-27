import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Calendar, FileDown, Settings, Factory, RefreshCw, Printer, LineChart as LineChartIcon, BarChart3, ChevronLeft, ChevronRight } from 'lucide-react';

import { api } from '../../services/apiProvider';
import { executiveReport, ExecutiveReportConfigItem, ExecutiveReportNote, ReportPeriod } from '../../services/api/executiveReport';
import { UserProfile, Plant, AnalysisParameter, SampleDefinition, TimeSettings } from '../../types';
import { ExecutiveSection } from '../executive/ExecutiveSection';
import { ExecutiveReportConfigModal } from '../configuration/ExecutiveReportConfigModal';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

interface Props {
    userProfile: UserProfile | null;
}

const SECTIONS = ['rawmeal', 'kilnfeed', 'clinker', 'cement'] as const;

export const ExecutiveSummaryReportTab: React.FC<Props> = ({ userProfile }) => {
    const [loading, setLoading] = useState(false);
    // Default to yesterday in Asia/Makassar timezone
    const [selectedDate, setSelectedDate] = useState<string>(() => {
        const now = new Date();
        // Convert to Asia/Makassar timezone (UTC+8)
        const makassarTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Makassar' }));
        // Subtract 1 day to get yesterday
        makassarTime.setDate(makassarTime.getDate() - 1);
        return makassarTime.toISOString().split('T')[0];
    });
    const [plants, setPlants] = useState<Plant[]>([]);
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');

    // Data
    const [configs, setConfigs] = useState<ExecutiveReportConfigItem[]>([]);
    const [notes, setNotes] = useState<ExecutiveReportNote[]>([]);
    const [allParameters, setAllParameters] = useState<AnalysisParameter[]>([]);
    const [allSamples, setAllSamples] = useState<SampleDefinition[]>([]);
    const [timeSettings, setTimeSettings] = useState<TimeSettings>({ timezone: 'Asia/Makassar', day_changeover_time: '00:00' });

    // Notes from analysis_records (grouped by sample_definition_id)
    const [analysisNotes, setAnalysisNotes] = useState<Record<string, string[]>>({});
    // Locally edited notes (stored in localStorage, keyed by section)
    const [editedNotes, setEditedNotes] = useState<Record<string, string>>({});

    // UI
    const [configModalOpen, setConfigModalOpen] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [viewMode, setViewMode] = useState<'line' | 'boxplot' | 'histogram'>('line');

    // Period
    const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('daily');

    // Helper to format date to YYYY-MM-DD in local time
    const formatLocalDate = (date: Date) => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    // Calculate date range based on period and selected date
    const dateRange = useMemo(() => {
        const baseDate = new Date(selectedDate);

        if (reportPeriod === 'daily') {
            return { from: selectedDate, to: selectedDate };
        } else if (reportPeriod === 'weekly') {
            // Week starts on Monday
            const dayOfWeek = baseDate.getDay();
            const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
            const weekStart = new Date(baseDate);
            weekStart.setDate(baseDate.getDate() + mondayOffset);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 6);
            return {
                from: formatLocalDate(weekStart),
                to: formatLocalDate(weekEnd)
            };
        } else {
            // Monthly: First and last day of month
            const monthStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
            const monthEnd = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
            return {
                from: formatLocalDate(monthStart),
                to: formatLocalDate(monthEnd)
            };
        }
    }, [selectedDate, reportPeriod]);

    // Helper to navigate weeks/months
    const navigatePeriod = (direction: 'prev' | 'next') => {
        const baseDate = new Date(selectedDate);
        if (reportPeriod === 'weekly') {
            baseDate.setDate(baseDate.getDate() + (direction === 'next' ? 7 : -7));
        } else if (reportPeriod === 'monthly') {
            baseDate.setMonth(baseDate.getMonth() + (direction === 'next' ? 1 : -1));
        } else {
            baseDate.setDate(baseDate.getDate() + (direction === 'next' ? 1 : -1));
        }
        setSelectedDate(baseDate.toISOString().split('T')[0]);
    };

    // Format period label for display
    const periodLabel = useMemo(() => {
        if (reportPeriod === 'daily') {
            return new Date(selectedDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
        } else if (reportPeriod === 'weekly') {
            const from = new Date(dateRange.from);
            const to = new Date(dateRange.to);
            return `${from.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} - ${to.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`;
        } else {
            return new Date(selectedDate).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
        }
    }, [selectedDate, reportPeriod, dateRange]);

    // Report title based on period
    const reportTitle = useMemo(() => {
        if (reportPeriod === 'daily') return 'Daily Executive Report';
        if (reportPeriod === 'weekly') return 'Weekly Executive Report';
        return 'Monthly Executive Report';
    }, [reportPeriod]);

    // Check sessionStorage for persistence
    const [hasLoaded, setHasLoaded] = useState(() => {
        const key = `exec-loaded-${selectedPlantId}-${selectedDate}`;
        return sessionStorage.getItem(key) === 'true';
    });

    const generatedAt = useMemo(() => {
        return new Date().toLocaleString();
    }, [hasLoaded, selectedPlantId, selectedDate]);

    const printRef = useRef<HTMLDivElement>(null);

    // 1. Initial Load: Plants, Params, Samples
    useEffect(() => {
        const init = async () => {
            setLoading(true);
            try {
                const [pData, paramData, sampleData, tsData] = await Promise.all([
                    api.plants.getAll(),
                    api.parameters.getAll(),
                    api.samples.getAll(),
                    api.system.getTimeSettings()
                ]);

                // Filter plants based on user access
                let allowedPlants = pData;
                if (userProfile && userProfile.role !== 'admin') {
                    const rules = userProfile.access_rules?.plants || [];
                    if (!rules.includes('*')) {
                        allowedPlants = pData.filter(p => rules.includes(p.id));
                    }
                }
                setPlants(allowedPlants);
                if (allowedPlants.length > 0) setSelectedPlantId(allowedPlants[0].id);

                setAllParameters(paramData);
                setAllSamples(sampleData);
                if (tsData) setTimeSettings(tsData);
            } catch (e) {
                console.error("Failed to init executive report", e);
            } finally {
                setLoading(false);
            }
        };
        init();
    }, [userProfile]);

    // 2. Fetch Config & Notes when Plant/Date changes
    useEffect(() => {
        if (selectedPlantId && hasLoaded) {
            fetchReportData();
        }
    }, [selectedPlantId, selectedDate, hasLoaded]);

    // Reset hasLoaded when plant or date changes, BUT check sessionStorage first
    useEffect(() => {
        const key = `exec-loaded-${selectedPlantId}-${selectedDate}`;
        const persisted = sessionStorage.getItem(key) === 'true';
        setHasLoaded(persisted);
    }, [selectedPlantId, selectedDate]);

    // Persist hasLoaded to sessionStorage
    useEffect(() => {
        if (selectedPlantId) {
            const key = `exec-loaded-${selectedPlantId}-${selectedDate}`;
            if (hasLoaded) {
                sessionStorage.setItem(key, 'true');
            } else {
                sessionStorage.removeItem(key);
            }
        }
    }, [hasLoaded, selectedPlantId, selectedDate]);

    const fetchReportData = async () => {
        if (!selectedPlantId) return;
        setLoading(true);
        try {
            // Get all sample IDs from existing config parameters
            // First fetch config, then get sample IDs from the params
            const confData = await executiveReport.getConfig(selectedPlantId);

            // Collect all sample IDs from all section configs
            const allParamIdsInConfig = new Set<string>();
            confData.forEach(c => {
                c.chart_parameter_ids.forEach(id => allParamIdsInConfig.add(id));
                c.summary_parameter_ids.forEach(id => allParamIdsInConfig.add(id));
                c.qaf_parameter_ids.forEach(id => allParamIdsInConfig.add(id));
            });

            // Get sample IDs from these parameters
            const sampleIds = new Set<string>();
            allParamIdsInConfig.forEach(pid => {
                const param = allParameters.find(p => p.id === pid);
                if (param) sampleIds.add(param.sample_definition_id);
            });

            const [notesData, recordNotesData] = await Promise.all([
                executiveReport.getNotes(selectedPlantId, selectedDate, selectedDate),
                executiveReport.getRecordNotes(Array.from(sampleIds), new Date(selectedDate), timeSettings.day_changeover_time)
            ]);
            setConfigs(confData);
            setNotes(notesData);
            setAnalysisNotes(recordNotesData);

            // Load locally edited notes from localStorage
            const storageKey = `exec-notes-${selectedPlantId}-${selectedDate}`;
            const savedEdits = localStorage.getItem(storageKey);
            if (savedEdits) {
                try {
                    setEditedNotes(JSON.parse(savedEdits));
                } catch {
                    setEditedNotes({});
                }
            } else {
                setEditedNotes({});
            }
        } catch (e) {
            console.error("Failed to fetch report data", e);
        } finally {
            setLoading(false);
        }
    };

    const handleSaveNote = async (section: string, content: string) => {
        try {
            const saved = await executiveReport.saveNote({
                plant_id: selectedPlantId,
                date: selectedDate,
                section,
                content
            });
            // Update local state
            setNotes(prev => {
                const idx = prev.findIndex(n => n.section === section);
                if (idx >= 0) {
                    const newNotes = [...prev];
                    newNotes[idx] = saved;
                    return newNotes;
                } else {
                    return [...prev, saved];
                }
            });
        } catch (e) {
            console.error("Failed to save note", e);
            alert("Failed to save note");
        }
    };

    const handleExportPDF = async () => {
        if (!printRef.current) return;

        // Immediately set exporting to true for button state only
        setExporting(true);

        try {
            const element = printRef.current;

            // Clone the element to an off-screen container for capture
            // This prevents any re-renders from affecting the capture
            const cloneContainer = document.createElement('div');
            cloneContainer.style.position = 'absolute';
            cloneContainer.style.left = '-9999px';
            cloneContainer.style.top = '0';
            cloneContainer.style.width = '1200px';
            cloneContainer.style.padding = '40px';
            cloneContainer.style.background = '#ffffff';
            cloneContainer.style.zIndex = '-1';

            // Deep clone the content
            const clone = element.cloneNode(true) as HTMLElement;
            clone.style.width = '100%';
            clone.style.minHeight = 'auto';

            cloneContainer.appendChild(clone);
            document.body.appendChild(cloneContainer);

            // Wait for clone to render
            await new Promise(resolve => setTimeout(resolve, 300));

            const pdf = new jsPDF({
                orientation: 'landscape',
                unit: 'mm',
                format: 'a4'
            });

            const pageWidth = pdf.internal.pageSize.getWidth();
            const pageHeight = pdf.internal.pageSize.getHeight();
            const margin = 10;
            const contentWidth = pageWidth - (margin * 2);

            // 1. Capture Header (Date/Plant) - stays on first page or we could put it on every page
            const headerItem = clone.querySelector('.pdf-export-item') as HTMLElement | null;
            if (headerItem) {
                const canvas = await html2canvas(headerItem, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
                const imgData = canvas.toDataURL('image/jpeg', 0.9);
                const imgRatio = canvas.width / canvas.height;
                const pdfImgHeight = contentWidth / imgRatio;
                pdf.addImage(imgData, 'JPEG', margin, margin, contentWidth, pdfImgHeight);
                // We'll start content below header or on next page. 
                // Let's start content on next page to keep it clean, or just below if small.
            }

            // 2. Iterate through sections, then samples within sections
            const sections = clone.querySelectorAll('.pdf-export-section');

            for (let i = 0; i < sections.length; i++) {
                const sectionElem = sections[i] as HTMLElement;
                const sectionNameElem = sectionElem.querySelector('.pdf-export-section-header') as HTMLElement | null;
                const samples = sectionElem.querySelectorAll('.pdf-export-sample');
                const notes = sectionElem.querySelector('.pdf-export-notes') as HTMLElement | null;

                const sectionTitle = sectionNameElem?.innerText || "";

                // For each sample in this section
                for (let j = 0; j < samples.length; j++) {
                    const sampleElem = samples[j] as HTMLElement;
                    if (sampleElem.offsetHeight === 0) continue;

                    pdf.addPage();

                    // Add Section Title at top of page
                    pdf.setFontSize(14);
                    pdf.setTextColor(40, 40, 40);
                    pdf.text(sectionTitle, margin, margin + 5);

                    const canvas = await html2canvas(sampleElem, {
                        scale: 2,
                        backgroundColor: '#ffffff',
                        logging: false,
                        useCORS: true
                    });

                    const imgData = canvas.toDataURL('image/jpeg', 0.9);
                    const imgRatio = canvas.width / canvas.height;

                    let pdfImgWidth = contentWidth;
                    let pdfImgHeight = pdfImgWidth / imgRatio;

                    // If it's too tall for one page (unlikely for a single sample but possible), scale it
                    const maxContentHeight = pageHeight - (margin * 2) - 15; // 15 for title space
                    if (pdfImgHeight > maxContentHeight) {
                        pdfImgHeight = maxContentHeight;
                        pdfImgWidth = pdfImgHeight * imgRatio;
                    }

                    const xOffset = (contentWidth - pdfImgWidth) / 2;
                    pdf.addImage(imgData, 'JPEG', margin + xOffset, margin + 15, pdfImgWidth, pdfImgHeight);
                }

                // Capture notes if they exist and have content
                if (notes && notes.innerText.trim().length > 0 && !notes.innerText.includes("No notes recorded")) {
                    pdf.addPage();
                    pdf.setFontSize(14);
                    pdf.setTextColor(40, 40, 40);
                    pdf.text(`${sectionTitle} - Abnormalities / Notes`, margin, margin + 5);

                    const canvas = await html2canvas(notes, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
                    const imgData = canvas.toDataURL('image/jpeg', 0.9);
                    const imgRatio = canvas.width / canvas.height;
                    const pdfImgWidth = Math.min(contentWidth, 180); // Notes don't need to be full width
                    const pdfImgHeight = pdfImgWidth / imgRatio;

                    pdf.addImage(imgData, 'JPEG', margin, margin + 15, pdfImgWidth, pdfImgHeight);
                }
            }

            // Remove the clone container
            document.body.removeChild(cloneContainer);

            pdf.save(`Executive_Report_${selectedPlantId}_${selectedDate}.pdf`);

        } catch (e) {
            console.error("PDF Export failed", e);
            alert("PDF Export failed");
        } finally {
            setExporting(false);
        }
    };

    const selectedPlantName = plants.find(p => p.id === selectedPlantId)?.name || 'Unknown Plant';

    return (
        <div className="flex flex-col h-full space-y-4">

            {/* Configuration Modal */}
            <ExecutiveReportConfigModal
                isOpen={configModalOpen}
                onClose={() => setConfigModalOpen(false)}
                plantId={selectedPlantId}
                allSamples={allSamples}
                allParameters={allParameters}
                onConfigChange={fetchReportData}
            />

            {/* Header Controls */}
            <div className="qc-analytics-filters bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-2xl border border-white/40 dark:border-slate-800 shadow-lg shadow-slate-200/50 dark:shadow-none p-4 sticky top-0 z-20 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-xl">
                            <Printer size={20} className="text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 dark:text-slate-100">{reportTitle}</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Overview of quality trends, statistics, and QAF.</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">

                        {/* Plant Selector */}
                        <div className="flex items-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 shadow-sm transition-colors">
                            <Factory size={14} className="text-slate-400 mr-2" />
                            <select
                                value={selectedPlantId}
                                onChange={(e) => setSelectedPlantId(e.target.value)}
                                className="text-xs font-bold text-slate-700 dark:text-slate-200 outline-none bg-transparent min-w-[120px]"
                                disabled={loading}
                            >
                                {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                        </div>

                        {/* Period Selector */}
                        <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
                            {(['daily', 'weekly', 'monthly'] as ReportPeriod[]).map((period) => (
                                <button
                                    key={period}
                                    onClick={() => setReportPeriod(period)}
                                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all capitalize ${reportPeriod === period
                                        ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                                        }`}
                                >
                                    {period}
                                </button>
                            ))}
                        </div>

                        {/* Date Picker with Navigation */}
                        <div className="flex items-center gap-1">
                            <button
                                onClick={() => navigatePeriod('prev')}
                                className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                            >
                                <ChevronLeft size={14} />
                            </button>
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                    <Calendar size={14} className="text-slate-400" />
                                </div>
                                <input
                                    type="date"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                    className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm focus:ring-2 focus:ring-indigo-500/20 outline-none transition-colors"
                                />
                            </div>
                            <button
                                onClick={() => navigatePeriod('next')}
                                className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                            >
                                <ChevronRight size={14} />
                            </button>
                        </div>

                        {/* Actions */}
                        {userProfile?.role === 'admin' && (
                            <button
                                onClick={() => setConfigModalOpen(true)}
                                disabled={!selectedPlantId}
                                className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-all shadow-sm"
                                title="Configure Report"
                            >
                                <Settings size={16} />
                            </button>
                        )}

                        <button
                            onClick={() => setHasLoaded(true)}
                            disabled={loading || !selectedPlantId || hasLoaded}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all shadow-sm ${hasLoaded ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700' : 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 font-bold'}`}
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
                            <span className="text-xs">{loading ? 'Loading...' : 'Load Data'}</span>
                        </button>

                        <button
                            onClick={handleExportPDF}
                            disabled={loading || exporting}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-600 dark:bg-indigo-500 text-white hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-all shadow-lg shadow-indigo-200 dark:shadow-none disabled:opacity-50"
                        >
                            <FileDown size={14} className={exporting ? 'animate-bounce' : ''} />
                            <span className="text-xs font-medium">{exporting ? 'Exporting...' : 'Export PDF'}</span>
                        </button>

                    </div>
                </div>
            </div>

            {/* View Toggle */}
            <div className="flex justify-end px-4 mt-2">
                <div className="flex bg-slate-200/50 dark:bg-slate-800/50 p-1 rounded-lg">
                    <button
                        onClick={() => setViewMode('line')}
                        className={`px-3 py-1 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewMode === 'line' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        <LineChartIcon size={14} />
                        Trend
                    </button>
                    <button
                        onClick={() => setViewMode('boxplot')}
                        className={`px-3 py-1 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewMode === 'boxplot' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        <BarChart3 size={14} />
                        Boxplot
                    </button>
                    <button
                        onClick={() => setViewMode('histogram')}
                        className={`px-3 py-1 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewMode === 'histogram' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        <BarChart3 size={14} className="rotate-90" />
                        Histogram
                    </button>
                </div>
            </div>


            {/* Report Content */}
            <div className="qc-analytics-surface flex-1 overflow-auto bg-slate-50/50 dark:bg-slate-900/50 rounded-3xl pb-12 transition-colors">

                {/* Printable Container */}
                <div ref={printRef} className="mx-auto max-w-7xl bg-white dark:bg-slate-900 min-h-screen p-8 shadow-sm dark:shadow-none print:shadow-none print:w-full transition-colors">

                    {/* PDF Header */}
                    <div className="pdf-export-item flex justify-between items-end mb-8 border-b-2 border-slate-800 dark:border-slate-200 pb-4">
                        <div>
                            <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 uppercase tracking-tighter transition-colors">{reportTitle}</h1>
                            <p className="text-slate-500 dark:text-slate-400 font-medium transition-colors">{selectedPlantName}</p>
                        </div>
                        <div className="text-right">
                            <div className="text-3xl font-bold text-slate-800 dark:text-slate-100 transition-colors uppercase">{periodLabel}</div>
                            <div className="text-xs text-slate-400 dark:text-slate-500 transition-colors">Generated on {generatedAt}</div>
                        </div>
                    </div>

                    {/* Sections */}
                    {!hasLoaded ? (
                        <div className="flex flex-col items-center justify-center py-24 text-center">
                            <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-900/20 rounded-full flex items-center justify-center mb-4">
                                <Factory size={40} className="text-indigo-400 dark:text-indigo-600 animate-pulse" />
                            </div>
                            <h2 className="text-xl font-bold text-slate-700 dark:text-slate-200 mb-2">Ready to Generate Report</h2>
                            <p className="text-slate-500 dark:text-slate-400 max-w-xs mb-6">Click the "Load Data" button to fetch and process quality data for {selectedPlantName} on {new Date(selectedDate).toLocaleDateString()}.</p>
                            <button
                                onClick={() => setHasLoaded(true)}
                                className="px-6 py-2 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 dark:shadow-none"
                            >
                                Load Data Now
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-8">
                            {SECTIONS.map(section => {
                                // Memoize section config to keep reference stable
                                const sectionConfig = configs.find(c => c.section === section) || {
                                    id: `temp-${section}`,
                                    plant_id: selectedPlantId,
                                    section: section,
                                    chart_parameter_ids: [],
                                    summary_parameter_ids: [],
                                    qaf_parameter_ids: []
                                };

                                const note = notes.find(n => n.section === section);

                                // Collect notes from analysis_records for samples in this section
                                // Get sample IDs from the section config's parameters
                                const allConfigParamIds = [
                                    ...sectionConfig.chart_parameter_ids,
                                    ...sectionConfig.summary_parameter_ids,
                                    ...sectionConfig.qaf_parameter_ids
                                ];
                                const sectionSampleIds = new Set<string>();
                                allConfigParamIds.forEach(pid => {
                                    const param = allParameters.find(p => p.id === pid);
                                    if (param) sectionSampleIds.add(param.sample_definition_id);
                                });

                                const recordNotesForSection: string[] = [];
                                sectionSampleIds.forEach(sid => {
                                    if (analysisNotes[sid]) {
                                        recordNotesForSection.push(...analysisNotes[sid]);
                                    }
                                });

                                // Handle local note changes (save to localStorage)
                                const handleLocalNoteChange = (content: string) => {
                                    const storageKey = `exec-notes-${selectedPlantId}-${selectedDate}`;
                                    const newEdited = { ...editedNotes, [section]: content };
                                    setEditedNotes(newEdited);
                                    localStorage.setItem(storageKey, JSON.stringify(newEdited));
                                };

                                return (
                                    <ExecutiveSection
                                        key={`${section}-${selectedPlantId}-${selectedDate}-${reportPeriod}`}
                                        section={section}
                                        plantId={selectedPlantId}
                                        dateString={selectedDate}
                                        config={sectionConfig}
                                        allParameters={allParameters}
                                        allSamples={allSamples}
                                        noteContent={note?.content || ''}
                                        onSaveNote={(content) => handleSaveNote(section, content)}
                                        isPrinting={exporting}
                                        dayChangeover={timeSettings.day_changeover_time}
                                        viewMode={viewMode}
                                        recordNotes={recordNotesForSection}
                                        editedNote={editedNotes[section]}
                                        onLocalNoteChange={handleLocalNoteChange}
                                        reportPeriod={reportPeriod}
                                        dateRange={dateRange}
                                    />
                                );
                            })}
                        </div>
                    )}

                </div>

            </div>

        </div >
    );
};
