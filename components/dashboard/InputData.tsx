import React, { useState, useEffect } from 'react';
import { DataEntryView } from './DataEntryView';
import { SpreadsheetView } from './SpreadsheetView';
import { HourlyReportModal } from '../HourlyReportModal';
import { ShiftReportModal } from '../ShiftReportModal';
import { Settings, RefreshCw, FileText, Clock, Calendar } from 'lucide-react';
import { t } from '../../utils/i18n';
import { api } from '../../services/apiProvider';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, Shift } from '../../types';

interface InputDataProps {
    units: ProductionUnit[];
    subUnits: SubUnit[]; // All subunits
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    currentUnits: ProductionUnit[]; // Filtered units for the current plant
    currentSubUnits: SubUnit[]; // Filtered subunits for the current plant/units
    onSlotClick: (record: AnalysisRecord, sample: SampleDefinition) => void;
    getCurrentShiftName: () => string;
    shifts: Shift[];
    onRefresh: () => void;
    userRole?: string;
    targetSubUnitId?: string | null; // New prop for external navigation
    plantId?: string; // For report modals
    sampleTypeFilter?: 'hourly' | 'composite'; // NEW: Filter samples by type
}

export const InputData: React.FC<InputDataProps> = ({
    units,
    subUnits,
    samples,
    parameters,
    records,
    currentUnits,
    currentSubUnits,
    onSlotClick,
    getCurrentShiftName,
    shifts,
    onRefresh,
    userRole,
    targetSubUnitId,
    plantId,
    sampleTypeFilter
}) => {
    const [dataEntryMode, setDataEntryMode] = useState<'entry' | 'spreadsheet'>('entry');

    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
    const [isHourlyReportOpen, setIsHourlyReportOpen] = useState(false);
    const [isShiftReportOpen, setIsShiftReportOpen] = useState(false);
    const [isDataEntryActive, setIsDataEntryActive] = useState(true);

    useEffect(() => {
        api.system.getDataEntryStatus().then(setIsDataEntryActive);
    }, []);

    // Filter samples by sample_type if filter is applied
    const filteredSamples = sampleTypeFilter
        ? samples.filter(s => {
            const sampleType = s.sample_type || 'hourly'; // Default to 'hourly' if not specified
            return sampleType === sampleTypeFilter;
        })
        : samples;

    // Determine page title based on filter
    const pageTitle = sampleTypeFilter === 'hourly'
        ? 'Input Data Hourly'
        : sampleTypeFilter === 'composite'
            ? 'Input Data Daily'
            : 'Input Data';

    // Handle scroll to subunit for Card View
    const handleSubUnitSelect = (subUnitId: string) => {
        setSelectedSubUnitId(subUnitId);

        if (dataEntryMode === 'entry') {
            const element = document.getElementById(`subunit-${subUnitId}`);
            if (element) {
                const headerOffset = 180;
                const elementPosition = element.getBoundingClientRect().top;
                const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

                const container = document.querySelector('main > div.overflow-y-auto'); // Adjust selector as needed based on Dashboard layout
                if (container) {
                    // Calculate relative position top of the element inside the container
                    // This can be tricky with offsets. simple scrollIntoView is easiest.
                    element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                } else {
                    // Fallback
                    window.scrollTo({
                        top: offsetPosition,
                        behavior: "smooth"
                    });
                }
            }
        }
    };

    // Watch for targetSubUnitId prop changes
    useEffect(() => {
        if (targetSubUnitId) {
            // Need a slight delay to ensure DOM is rendered if we just switched views
            setTimeout(() => {
                handleSubUnitSelect(targetSubUnitId);
            }, 300);
        }
    }, [targetSubUnitId, dataEntryMode]);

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
                <div className="flex items-center gap-3">
                    <div className="flex bg-white dark:bg-slate-800 rounded-xl p-1 shadow-sm border border-slate-200 dark:border-slate-700 transition-colors">
                        <button
                            onClick={() => setDataEntryMode(prev => prev === 'entry' ? 'spreadsheet' : 'entry')}
                            className="px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 bg-slate-900 dark:bg-slate-700 text-white shadow-md hover:bg-slate-800 dark:hover:bg-slate-600"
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

                    <button onClick={onRefresh} className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 transition-all">
                        <RefreshCw size={18} />
                    </button>
                </div>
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
                        onRecordsChange={onRefresh}
                        externalSubUnitId={selectedSubUnitId}
                        isDataEntryActive={sampleTypeFilter === 'composite' ? true : isDataEntryActive}
                        defaultToDaily={sampleTypeFilter === 'composite'}
                    />
                ) : (
                    <DataEntryView
                        units={currentUnits}
                        subUnits={subUnits}
                        samples={filteredSamples}
                        parameters={parameters}
                        records={records}
                        onSlotClick={onSlotClick}
                        getCurrentShiftName={getCurrentShiftName}
                        shifts={shifts}
                        defaultToDaily={sampleTypeFilter === 'composite'}
                    />
                )}
            </div>



            {/* Floating Action Buttons for Reports */}
            <div className="fixed bottom-8 right-8 z-50 flex flex-col gap-3">
                <button
                    onClick={() => setIsHourlyReportOpen(true)}
                    className="group w-14 h-14 rounded-full bg-blue-600 text-white shadow-lg shadow-blue-600/30 flex items-center justify-center hover:bg-blue-700 hover:shadow-xl hover:shadow-blue-600/40 transition-all hover:scale-105"
                    title="Hourly Report"
                >
                    <Clock size={24} />
                </button>
                <button
                    onClick={() => setIsShiftReportOpen(true)}
                    className="group w-14 h-14 rounded-full bg-purple-600 text-white shadow-lg shadow-purple-600/30 flex items-center justify-center hover:bg-purple-700 hover:shadow-xl hover:shadow-purple-600/40 transition-all hover:scale-105"
                    title="Shift Report"
                >
                    <Calendar size={24} />
                </button>
            </div>

            {/* Report Modals */}
            <HourlyReportModal
                isOpen={isHourlyReportOpen}
                onClose={() => setIsHourlyReportOpen(false)}
                plantId={plantId || ''}
            />
            <ShiftReportModal
                isOpen={isShiftReportOpen}
                onClose={() => setIsShiftReportOpen(false)}
                plantId={plantId || ''}
                shifts={shifts || []}
            />
        </div>
    );
};
