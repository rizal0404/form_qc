import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { DataEntryView } from './DataEntryView';
import { SpreadsheetView } from './SpreadsheetView';
import { HourlyReportModal } from '../HourlyReportModal';
import { ShiftReportModal } from '../ShiftReportModal';
import { AnalysisModal } from '../AnalysisModal';
import { Settings, RefreshCw, FileText, Clock, Calendar } from 'lucide-react';
import { t } from '../../utils/i18n';
import { api } from '../../services/apiProvider';
import { AnalysisRecord, SampleDefinition } from '../../types';
import { useQueryMetadata } from '../../hooks';
import { useAppStore } from '../../stores/appStore';
import { useAuthStore } from '../../stores/authStore';

interface InputDataProps {
    sampleTypeFilter?: 'hourly' | 'composite';
}

export const InputData: React.FC<InputDataProps> = ({ sampleTypeFilter }) => {
    const [dataEntryMode, setDataEntryMode] = useState<'entry' | 'spreadsheet'>('entry');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
    const [isHourlyReportOpen, setIsHourlyReportOpen] = useState(false);
    const [isShiftReportOpen, setIsShiftReportOpen] = useState(false);
    const [isDataEntryActive, setIsDataEntryActive] = useState(true);
    const [records, setRecords] = useState<AnalysisRecord[]>([]);
    const [refreshKey, setRefreshKey] = useState(0);

    // Modal state
    const [editingRecord, setEditingRecord] = useState<AnalysisRecord | null>(null);
    const [editingSample, setEditingSample] = useState<SampleDefinition | null>(null);

    // Auth/selection state
    const userProfile = useAuthStore((s) => s.userProfile);
    const { selectedPlantId, selectedSubUnitId: globalSubUnitId } = useAppStore();

    // Self-fetch all metadata
    const { units, subUnits, samples, parameters, shifts, plants } = useQueryMetadata();

    useEffect(() => {
        api.system.getDataEntryStatus().then(setIsDataEntryActive);
    }, []);

    // Filtered units/subUnits for the selected plant
    const currentUnits = useMemo(
        () => units.filter((u) => u.plant_id === selectedPlantId),
        [units, selectedPlantId],
    );
    const currentSubUnits = useMemo(
        () => subUnits.filter((su) => currentUnits.some((u) => u.id === su.unit_id)),
        [subUnits, currentUnits],
    );

    // Filter samples by type
    const filteredSamples = useMemo(
        () =>
            sampleTypeFilter
                ? samples.filter((s: SampleDefinition) => {
                    const sampleType = s.sample_type || 'hourly';
                    return sampleType === sampleTypeFilter;
                })
                : samples,
        [samples, sampleTypeFilter],
    );

    // Fetch records based on filtered samples
    useEffect(() => {
        const sampleIds = filteredSamples.map((s: SampleDefinition) => s.id);
        if (sampleIds.length > 0) {
            // Fetch records for the last 7 days for hourly (recent history)
            // For composite (Daily), fetch 35 days to cover the entire month view in Spreadsheet
            const fetchDays = sampleTypeFilter === 'composite' ? 35 : 7;
            api.records.getRecent(sampleIds, fetchDays).then(setRecords).catch(console.error);
        } else {
            setRecords([]);
        }
    }, [filteredSamples, refreshKey, sampleTypeFilter]);

    // Determine shift name (simplified — based on system time)
    const getCurrentShiftName = useCallback(() => {
        const hour = new Date().getHours();
        if (hour >= 7 && hour < 15) return 'Shift 1';
        if (hour >= 15 && hour < 23) return 'Shift 2';
        return 'Shift 3';
    }, []);

    // Handle slot click — open a modal
    const handleSlotClick = useCallback(
        (record: AnalysisRecord, sample: SampleDefinition) => {
            setEditingRecord(record);
            setEditingSample(sample);
        },
        [],
    );

    const handleSaveRecord = async (updatedRecord: AnalysisRecord) => {
        try {
            await api.records.save(updatedRecord);
            setEditingRecord(null);
            setEditingSample(null);
            handleRefresh();
        } catch (error) {
            console.error('Failed to save record:', error);
            alert('Gagal menyimpan data');
        }
    };

    // Handle refresh — re-fetch records
    const handleRefresh = useCallback(() => {
        setRefreshKey((k) => k + 1);
    }, []);

    // Scroll to subunit
    const handleSubUnitSelect = useCallback(
        (subUnitId: string) => {
            setSelectedSubUnitId(subUnitId);
            if (dataEntryMode === 'entry') {
                setTimeout(() => {
                    const element = document.getElementById(`subunit-${subUnitId}`);
                    if (element) {
                        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 150);
            }
        },
        [dataEntryMode],
    );

    // Respond to global subunit selection from Sidebar plant tree
    useEffect(() => {
        if (globalSubUnitId) {
            handleSubUnitSelect(globalSubUnitId);
        }
    }, [globalSubUnitId]);

    const pageTitle =
        sampleTypeFilter === 'hourly'
            ? 'Input Data Hourly'
            : sampleTypeFilter === 'composite'
                ? 'Input Data Daily'
                : 'Input Data';

    const headerControls = (
        <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-slate-50 dark:bg-slate-900/50 rounded-xl p-1 border border-slate-200 dark:border-slate-700 transition-colors">
                <button
                    onClick={() => setDataEntryMode((prev) => (prev === 'entry' ? 'spreadsheet' : 'entry'))}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide transition-all flex items-center gap-2 bg-slate-800 dark:bg-slate-700 text-white shadow-sm hover:bg-slate-700 dark:hover:bg-slate-600"
                >
                    {dataEntryMode === 'entry' ? (
                        <>
                            <Settings size={14} className="text-blue-400" />
                            <span>Card View</span>
                        </>
                    ) : (
                        <>
                            <FileText size={14} className="text-emerald-400" />
                            <span>Spreadsheet</span>
                        </>
                    )}
                </button>
            </div>

            <button
                onClick={handleRefresh}
                className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-all"
                title="Refresh"
            >
                <RefreshCw size={14} />
            </button>
            
            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 opacity-80 mx-1 hidden sm:block" />
            
            <button
                onClick={() => setIsHourlyReportOpen(true)}
                className="w-8 h-8 rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-all"
                title="Hourly Report"
            >
                <Clock size={14} />
            </button>
            
            <button
                onClick={() => setIsShiftReportOpen(true)}
                className="w-8 h-8 rounded-xl border border-purple-200 dark:border-purple-900/50 bg-purple-50 dark:bg-purple-900/20 flex items-center justify-center text-purple-600 dark:text-purple-400 hover:bg-purple-100 dark:hover:bg-purple-900/40 transition-all"
                title="Shift Report"
            >
                <Calendar size={14} />
            </button>
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{pageTitle}</h2>
                    <p className="text-slate-500 dark:text-slate-400 text-sm">
                        {sampleTypeFilter === 'hourly' && 'Manage hourly sample analysis data.'}
                        {sampleTypeFilter === 'composite' && 'Manage daily composite sample analysis data.'}
                        {!sampleTypeFilter && 'Manage and record quality analysis data.'}
                    </p>
                </div>
                {/* Controls moved to inner view 'filter bar' */}
            </div>

            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
                {dataEntryMode === 'spreadsheet' ? (
                    <SpreadsheetView
                        units={currentUnits}
                        subUnits={currentSubUnits}
                        samples={filteredSamples}
                        parameters={parameters}
                        records={records}
                        shifts={shifts}
                        getCurrentShiftName={getCurrentShiftName}
                        onRecordsChange={handleRefresh}
                        externalSubUnitId={selectedSubUnitId}
                        isDataEntryActive={sampleTypeFilter === 'composite' ? true : isDataEntryActive}
                        defaultToDaily={sampleTypeFilter === 'composite'}
                        headerControls={headerControls}
                    />
                ) : (
                    <DataEntryView
                        units={currentUnits}
                        subUnits={subUnits}
                        samples={filteredSamples}
                        parameters={parameters}
                        records={records}
                        onSlotClick={handleSlotClick}
                        getCurrentShiftName={getCurrentShiftName}
                        shifts={shifts}
                        defaultToDaily={sampleTypeFilter === 'composite'}
                        headerControls={headerControls}
                    />
                )}
            </div>

            {/* Floating Action Buttons for Reports completely moved to filter bar */}
            {/* Report Modals */}
            <HourlyReportModal
                isOpen={isHourlyReportOpen}
                onClose={() => setIsHourlyReportOpen(false)}
                plantId={selectedPlantId || ''}
            />
            <ShiftReportModal
                isOpen={isShiftReportOpen}
                onClose={() => setIsShiftReportOpen(false)}
                plantId={selectedPlantId || ''}
                shifts={shifts || []}
            />

            {/* Analysis Data Entry Modal */}
            {editingSample && editingRecord && (
                <AnalysisModal
                    isOpen={true}
                    onClose={() => {
                        setEditingRecord(null);
                        setEditingSample(null);
                    }}
                    record={editingRecord}
                    sampleDef={editingSample}
                    parameters={parameters.filter((p: any) => p.sample_definition_id === editingSample.id)}
                    onSave={handleSaveRecord}
                    defaultOperator={localStorage.getItem('cemlab_operator') || ''}
                    defaultShift={localStorage.getItem('cemlab_shift') || ''}
                    onSessionUpdate={(operator, shift) => {
                        localStorage.setItem('cemlab_operator', operator);
                        localStorage.setItem('cemlab_shift', shift);
                    }}
                    userRole={userProfile?.role}
                    userFullName={userProfile?.full_name}
                    userId={userProfile?.id}
                    userAccessRules={userProfile?.access_rules}
                />
            )}
        </div>
    );
};
