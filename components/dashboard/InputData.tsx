import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import './InputData.css';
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

    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState(false);
    const savingRef = useRef(false);
    const slotTrigger = useRef<HTMLElement | null>(null);

    const closeEditor = () => {
        setEditingRecord(null);
        setEditingSample(null);
        requestAnimationFrame(() => slotTrigger.current?.focus());
    };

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
            slotTrigger.current = document.activeElement as HTMLElement | null;
            setSaveError(false);
            setEditingRecord(record);
            setEditingSample(sample);
        },
        [],
    );

    const handleSaveRecord = async (updatedRecord: AnalysisRecord) => {
        if (savingRef.current) return false;
        savingRef.current = true;
        setSaving(true);
        setSaveError(false);
        try {
            await api.records.save(updatedRecord);
            closeEditor();
            handleRefresh();
            return true;
        } catch (error) {
            console.error('Failed to save record:', error);
            setSaveError(true);
            return false;
        } finally {
            savingRef.current = false;
            setSaving(false);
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
        <div className="qc-entry-actions">
            <button type="button" className="qc-entry-button" onClick={() => setDataEntryMode(mode => mode === 'entry' ? 'spreadsheet' : 'entry')}>
                {dataEntryMode === 'entry' ? <FileText size={16} aria-hidden="true" /> : <Settings size={16} aria-hidden="true" />}
                {dataEntryMode === 'entry' ? 'Buka tabel' : 'Buka kartu slot'}
            </button>
            <button type="button" className="qc-entry-button" onClick={handleRefresh} aria-label="Muat ulang" title="Muat ulang"><RefreshCw size={16} /></button>
            <button type="button" className="qc-entry-button" onClick={() => setIsHourlyReportOpen(true)} aria-label="Laporan hourly" title="Laporan hourly"><Clock size={16} /></button>
            <button type="button" className="qc-entry-button" onClick={() => setIsShiftReportOpen(true)} aria-label="Laporan shift" title="Laporan shift"><Calendar size={16} /></button>
        </div>
    );

    return (
        <div className="qc-entry" data-qc-theme="refero">
            <h1>{pageTitle}</h1>
            <div className="qc-entry-body">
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
                        userProfile={userProfile}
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
                    onClose={closeEditor}
                    saving={saving}
                    saveError={saveError}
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
