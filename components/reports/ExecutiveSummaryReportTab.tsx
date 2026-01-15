import React, { useState, useEffect, useRef } from 'react';
import { Calendar, FileDown, Settings, Factory, RefreshCw, Printer, LineChart as LineChartIcon, BarChart3 } from 'lucide-react';

import { api } from '../../services/api';
import { executiveReport, ExecutiveReportConfigItem, ExecutiveReportNote } from '../../services/api/executiveReport';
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
    const [viewMode, setViewMode] = useState<'line' | 'boxplot'>('line');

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
        if (selectedPlantId) {
            fetchReportData();
        }
    }, [selectedPlantId, selectedDate]);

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
            const maxContentHeight = pageHeight - (margin * 2);

            let currentY = margin;

            // Items to capture from the CLONE: header + sections
            const headerItem = clone.querySelector('.pdf-export-item') as HTMLElement | null;
            const sectionItems = clone.querySelectorAll('.pdf-export-section');

            const allItems: HTMLElement[] = [];
            if (headerItem) allItems.push(headerItem);
            sectionItems.forEach(s => allItems.push(s as HTMLElement));

            for (let i = 0; i < allItems.length; i++) {
                const item = allItems[i];

                // Skip invisible items
                if (item.offsetHeight === 0) continue;

                try {
                    const canvas = await html2canvas(item, {
                        scale: 1.5, // Reduced from 2 to optimize file size
                        backgroundColor: '#ffffff',
                        logging: false,
                        useCORS: true
                    });

                    // Use JPEG with 80% quality for smaller file size (vs PNG which is lossless)
                    const imgData = canvas.toDataURL('image/jpeg', 0.8);
                    const imgRatio = canvas.width / canvas.height;

                    let pdfImgWidth = contentWidth;
                    let pdfImgHeight = pdfImgWidth / imgRatio;

                    // If item is taller than page, scale it down to fit
                    if (pdfImgHeight > maxContentHeight) {
                        pdfImgHeight = maxContentHeight;
                        pdfImgWidth = pdfImgHeight * imgRatio;
                    }

                    // Check if we need a new page
                    if (currentY + pdfImgHeight > pageHeight - margin) {
                        if (currentY > margin) {
                            pdf.addPage();
                            currentY = margin;
                        }
                    }

                    // Center horizontally if scaled down
                    const xOffset = (contentWidth - pdfImgWidth) / 2;
                    pdf.addImage(imgData, 'JPEG', margin + xOffset, currentY, pdfImgWidth, pdfImgHeight);
                    currentY += pdfImgHeight + 5;

                } catch (canvasErr) {
                    console.error("Error capturing item", canvasErr);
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
            <div className="bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm rounded-2xl border border-white/40 dark:border-slate-800 shadow-lg shadow-slate-200/50 dark:shadow-none p-4 sticky top-0 z-20 transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-xl">
                            <Printer size={20} className="text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 dark:text-slate-100">Daily Executive Summary</h3>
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

                        {/* Date Picker */}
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
                            onClick={fetchReportData}
                            disabled={loading || !selectedPlantId}
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-all shadow-sm"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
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
                <div className="flex bg-slate-200/50 p-1 rounded-lg">
                    <button
                        onClick={() => setViewMode('line')}
                        className={`px-3 py-1 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewMode === 'line' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        <LineChartIcon size={14} />
                        Trend Line
                    </button>
                    <button
                        onClick={() => setViewMode('boxplot')}
                        className={`px-3 py-1 text-xs font-bold rounded-md transition-all flex items-center gap-2 ${viewMode === 'boxplot' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
                    >
                        <BarChart3 size={14} />
                        Boxplot
                    </button>
                </div>
            </div>


            {/* Report Content */}
            <div className="flex-1 overflow-auto bg-slate-50/50 dark:bg-slate-900/50 rounded-3xl pb-12 transition-colors">

                {/* Printable Container */}
                <div ref={printRef} className="mx-auto max-w-7xl bg-white dark:bg-slate-900 min-h-screen p-8 shadow-sm dark:shadow-none print:shadow-none print:w-full transition-colors">

                    {/* PDF Header */}
                    <div className="pdf-export-item flex justify-between items-end mb-8 border-b-2 border-slate-800 dark:border-slate-200 pb-4">
                        <div>
                            <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 uppercase tracking-tighter transition-colors">Daily Executive Report</h1>
                            <p className="text-slate-500 dark:text-slate-400 font-medium transition-colors">{selectedPlantName}</p>
                        </div>
                        <div className="text-right">
                            <div className="text-3xl font-bold text-slate-800 dark:text-slate-100 transition-colors">{new Date(selectedDate).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
                            <div className="text-xs text-slate-400 dark:text-slate-500 transition-colors">Generated on {new Date().toLocaleString()}</div>
                        </div>
                    </div>

                    {/* Sections */}
                    <div className="space-y-8">
                        {SECTIONS.map(section => {
                            const config = configs.find(c => c.section === section);
                            const note = notes.find(n => n.section === section);

                            // Default config if missing
                            const safeConfig: ExecutiveReportConfigItem = config || {
                                id: 'temp',
                                plant_id: selectedPlantId,
                                section: section,
                                chart_parameter_ids: [],
                                summary_parameter_ids: [],
                                qaf_parameter_ids: []
                            };

                            // Collect notes from analysis_records for samples in this section
                            // Get sample IDs from the section config's parameters
                            const allConfigParamIds = [
                                ...safeConfig.chart_parameter_ids,
                                ...safeConfig.summary_parameter_ids,
                                ...safeConfig.qaf_parameter_ids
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
                                    key={section}
                                    section={section}
                                    plantId={selectedPlantId}
                                    date={new Date(selectedDate)}
                                    config={safeConfig}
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
                                />
                            );
                        })}
                    </div>

                </div>

            </div>

        </div >
    );
};
