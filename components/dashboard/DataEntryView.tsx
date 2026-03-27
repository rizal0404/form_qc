
import React, { useState, useEffect, useMemo } from 'react';
import { Calendar, Clock as ClockIcon, Factory, Layers, Search, Filter, Box } from 'lucide-react';
import { t } from '../../utils/i18n';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, Shift } from '../../types';
import { SampleSlotCard } from '../SampleSlotCard';

interface Props {
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    onSlotClick: (record: AnalysisRecord, sample: SampleDefinition) => void;
    getCurrentShiftName: () => string;
    shifts: Shift[];
    defaultToDaily?: boolean; // NEW: For composite samples, adjust display mode
    headerControls?: React.ReactNode;
}

export const DataEntryView: React.FC<Props> = ({ units, subUnits, samples, parameters, records, onSlotClick, getCurrentShiftName, shifts, defaultToDaily, headerControls }) => {
    // Helper function to get local YYYY-MM-DD string (avoids UTC timezone shift)
    const getLocalDateStr = (date: Date): string => {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const [filterDate, setFilterDate] = useState<string>(getLocalDateStr(new Date()));
    const [filterShift, setFilterShift] = useState<string>('');
    const [searchQuery, setSearchQuery] = useState('');
    const [subUnitFilters, setSubUnitFilters] = useState<Record<string, string>>({});

    // Set default shift on load
    useEffect(() => {
        if (shifts.length > 0 && !filterShift) {
            const current = getCurrentShiftName();
            // Try to match the name first, else default to first
            const match = shifts.find(s => s.name === current) || shifts[0];
            setFilterShift(match.id);
        }
    }, [shifts]);

    const generateShiftSlots = (sample: SampleDefinition) => {
        const activeShift = shifts.find(s => s.id === filterShift);
        if (!activeShift || !activeShift.start_time || !activeShift.end_time) return [];

        const slots: AnalysisRecord[] = [];
        const interval = sample.schedule_interval_hours || 1;

        // Parse schedule_start_time (e.g., "02:00") - defaults to "00:00"
        const startTimeStr = sample.schedule_start_time || '00:00';
        const [schedStartH] = startTimeStr.split(':').map(Number);

        // Construct Date Objects for Start and End of Shift
        const [startH, startM] = activeShift.start_time.split(':').map(Number);
        const [endH, endM] = activeShift.end_time.split(':').map(Number);

        const shiftStart = new Date(filterDate);
        const shiftEnd = new Date(filterDate);

        shiftStart.setHours(startH, startM, 0, 0);

        // Handle shift crossing midnight (e.g., 23:00 - 07:00)
        // If End Hour < Start Hour, the shift ends on the NEXT day
        // This means night shift on Jan 1 = 23:00 Jan 1 → 07:59 Jan 2
        if (endH < startH || (endH === startH && endM < startM)) {
            shiftEnd.setDate(shiftEnd.getDate() + 1);
        }
        shiftEnd.setHours(endH, endM, 0, 0);

        // Get existing records for this sample in this window
        const sampleRecords = records.filter(r => {
            if (r.sample_definition_id !== sample.id) return false;
            const rTime = new Date(r.scheduled_time).getTime();
            return rTime >= shiftStart.getTime() && rTime < shiftEnd.getTime(); // < End time (exclusive)
        });

        // Calculate the first valid slot time based on schedule_start_time and interval
        // Slots should be at hours that match the pattern: schedStartH, schedStartH+interval, schedStartH+2*interval, etc.
        let currentSlot = new Date(shiftStart);

        // Find the first slot hour that is >= shiftStart and matches the schedule pattern
        // Pattern: hour % interval === schedStartH % interval
        const targetRemainder = schedStartH % interval;
        let slotHour = currentSlot.getHours();

        // Adjust to find the first hour that matches the pattern
        while (slotHour % interval !== targetRemainder) {
            slotHour++;
        }

        // If adjusted hour is less than shift start, move to the matching hour
        if (slotHour < startH) {
            // Find the next matching hour after start
            while (slotHour < startH) {
                slotHour += interval;
            }
        }

        currentSlot.setHours(slotHour, 0, 0, 0);

        // Check if we are viewing the current day
        const now = new Date();
        const isViewingToday = filterDate === now.toISOString().split('T')[0];

        while (currentSlot.getTime() < shiftEnd.getTime()) {
            // Logic to hide future slots if viewing today
            // Slots appear 1 hour before their scheduled time
            // So if a slot is scheduled for 00:00, it will appear at 23:00
            const advanceTimeMs = 60 * 60 * 1000; // 1 hour in milliseconds
            if (isViewingToday && currentSlot.getTime() > now.getTime() + advanceTimeMs) {
                break;
            }

            const slotTimeStr = currentSlot.toISOString();

            // Find if record exists near this slot (tolerance 10 mins)
            const existing = sampleRecords.find(r => {
                const rTime = new Date(r.scheduled_time).getTime();
                return Math.abs(rTime - currentSlot.getTime()) < 10 * 60 * 1000;
            });

            if (existing) {
                slots.push(existing);
            } else {
                slots.push({
                    id: `phantom-${sample.id}-${currentSlot.getTime()}`,
                    sample_definition_id: sample.id,
                    scheduled_time: slotTimeStr,
                    status: 'scheduled',
                    shift: activeShift.name,
                    values: {}
                });
            }

            // Increment by interval
            currentSlot.setHours(currentSlot.getHours() + interval);
        }

        return slots.sort((a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime());
    };

    // Generate a single daily slot for composite samples (no shift filtering)
    const generateDailySlot = (sample: SampleDefinition): AnalysisRecord[] => {
        // For composite samples, create one slot per day at 00:00
        const dayStart = new Date(filterDate + 'T00:00:00');

        // Check for existing record for this sample on this day
        const existingRecord = records.find(r => {
            if (r.sample_definition_id !== sample.id) return false;
            const rDate = new Date(r.scheduled_time);
            const rDateStr = getLocalDateStr(rDate);
            return rDateStr === filterDate;
        });

        if (existingRecord) {
            return [existingRecord];
        }

        // Create phantom slot for the day using local time (not UTC)
        return [{
            id: `phantom-daily-${sample.id}-${dayStart.getTime()}`,
            sample_definition_id: sample.id,
            scheduled_time: dayStart.toISOString(),
            status: 'scheduled',
            shift: 'Composite',
            values: {}
        }];
    };

    const filteredData = useMemo(() => {
        const lowerQuery = searchQuery.toLowerCase();

        return units.map(unit => {
            // Filter SubUnits
            const matchingSubUnits = subUnits.filter(su => su.unit_id === unit.id).map(su => {
                // Filter Samples
                const matchingSamples = samples.filter(s => s.sub_unit_id === su.id && s.is_active !== false).filter(s => {
                    // Search Match Logic: Unit Name OR SubUnit Name OR Sample Name
                    if (!lowerQuery) return true;
                    return s.name.toLowerCase().includes(lowerQuery) ||
                        su.name.toLowerCase().includes(lowerQuery) ||
                        unit.name.toLowerCase().includes(lowerQuery);
                });

                return { ...su, samples: matchingSamples };
            }).filter(su => su.samples.length > 0);

            return { ...unit, subUnits: matchingSubUnits };
        }).filter(u => u.subUnits.length > 0);
    }, [units, subUnits, samples, searchQuery]);

    const activeShiftName = shifts.find(s => s.id === filterShift)?.name || '-';

    return (
        <div className="space-y-6">
            {/* Header Filter Bar */}
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-4 flex flex-col md:flex-row gap-4 items-center justify-between sticky top-0 z-20 transition-colors">
                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors">
                        <Calendar size={16} className="text-slate-400 dark:text-slate-500" />
                        <input
                            type="date"
                            value={filterDate}
                            onChange={(e) => setFilterDate(e.target.value)}
                            className="bg-transparent text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none"
                        />
                    </div>
                    {/* Only show shift filter for hourly view (not daily) */}
                    {!defaultToDaily && (
                        <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors">
                            <ClockIcon size={16} className="text-slate-400 dark:text-slate-500" />
                            <select
                                value={filterShift}
                                onChange={(e) => setFilterShift(e.target.value)}
                                className="bg-transparent text-sm font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer min-w-[100px]"
                            >
                                {shifts.map(s => <option key={s.id} value={s.id} className="dark:bg-slate-800">{s.name} {t('entry.shift')}</option>)}
                            </select>
                        </div>
                    )}
                    <div className="text-xs text-slate-400 dark:text-slate-500 font-medium px-2 hidden sm:block">
                        {defaultToDaily
                            ? `Menampilkan data untuk tanggal ${filterDate}`
                            : `${t('entry.showingSlots')} ${activeShiftName} (${filterDate})`
                        }
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
                    {headerControls}
                    <div className="relative w-full sm:w-64">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                        <input
                            type="text"
                            placeholder={t('entry.searchPlaceholder')}
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
                        />
                    </div>
                </div>
            </div>

            {/* Data Grid */}
            {filteredData.length === 0 ? (
                <div className="text-center py-20 bg-white/50 dark:bg-slate-800/20 rounded-3xl border border-dashed border-slate-200 dark:border-slate-700 transition-colors">
                    <Filter size={48} className="mx-auto text-slate-200 dark:text-slate-700 mb-4" />
                    <p className="text-slate-400 dark:text-slate-500 font-medium">{t('entry.noSamplesMatch')}</p>
                </div>
            ) : (
                <div className="space-y-8">
                    {filteredData.map(unit => (
                        <div key={unit.id}>
                            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-3 mb-4">
                                <div className="w-2.5 h-8 rounded-full bg-blue-500 shadow-sm shadow-blue-200 dark:shadow-blue-900/20" />
                                {unit.name}
                            </h2>
                            <div className="space-y-8 pl-4 md:pl-6 border-l-2 border-slate-200 dark:border-slate-800 ml-1 md:ml-4 transition-colors">
                                {unit.subUnits.map(subUnit => {
                                    // Logic to extract unique product types for this sub-unit
                                    const productTypes = Array.from(new Set(
                                        subUnit.samples
                                            .filter(s => s.product_type)
                                            .map(s => s.product_type!)
                                    )).sort();

                                    const activeFilter = subUnitFilters[subUnit.id] || 'ALL';

                                    // Filter samples based on toggle
                                    const displayedSamples = subUnit.samples.filter(s => {
                                        if (activeFilter === 'ALL') return true;
                                        // If sample has a specific product type, filter by it
                                        if (s.product_type && s.product_type !== activeFilter) return false;
                                        return true;
                                    });

                                    return (
                                        <div id={`subunit-${subUnit.id}`} key={subUnit.id} className="bg-white/80 dark:bg-slate-800/50 backdrop-blur-sm rounded-3xl border border-slate-200/60 dark:border-slate-700/50 p-6 shadow-xl shadow-slate-200/40 dark:shadow-slate-950/40 scroll-mt-32 hover:shadow-2xl hover:shadow-slate-200/60 dark:hover:shadow-slate-950/60 transition-all duration-500">
                                            <div className="flex items-center justify-between mb-6">
                                                <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                                                    <Layers size={18} className="text-slate-400 dark:text-slate-500" />
                                                    {subUnit.name}
                                                </h3>
                                                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-900/50 px-3 py-1.5 rounded-full uppercase tracking-wider">{subUnit.samples.length} {t('entry.streams')}</span>
                                            </div>

                                            {/* Product Type Toggles */}
                                            {productTypes.length > 0 && (
                                                <div className="flex items-center gap-2 mb-6 bg-slate-50/80 dark:bg-slate-900/50 p-1.5 rounded-lg border border-slate-100 dark:border-slate-800 w-fit transition-colors">
                                                    <div className="flex items-center gap-1.5 px-2 text-slate-400 dark:text-slate-500">
                                                        <Box size={14} />
                                                        <span className="text-[10px] font-bold uppercase tracking-wider">{t('entry.product')}</span>
                                                    </div>
                                                    <div className="flex gap-1">
                                                        <button
                                                            onClick={() => setSubUnitFilters(prev => ({ ...prev, [subUnit.id]: 'ALL' }))}
                                                            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${activeFilter === 'ALL'
                                                                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 shadow-sm'
                                                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200'
                                                                }`}
                                                        >
                                                            {t('entry.all')}
                                                        </button>
                                                        {productTypes.map(type => (
                                                            <button
                                                                key={type}
                                                                onClick={() => setSubUnitFilters(prev => ({ ...prev, [subUnit.id]: type }))}
                                                                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${activeFilter === type
                                                                    ? 'bg-blue-600 text-white shadow-sm'
                                                                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200'
                                                                    }`}
                                                            >
                                                                {type}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {displayedSamples.map(sample => {
                                                // For composite samples or daily mode, use daily slot; otherwise use shift-based slots
                                                const isComposite = sample.sample_type === 'composite' || defaultToDaily;
                                                const slots = isComposite ? generateDailySlot(sample) : generateShiftSlots(sample);
                                                const now = new Date();
                                                const sampleParams = parameters.filter(p => p.sample_definition_id === sample.id);
                                                const displayParams = sampleParams.filter(p => p.is_displayed_on_card).sort((a, b) => a.order_index - b.order_index);

                                                return (
                                                    <div key={sample.id} className="mb-8 last:mb-0 animate-fade-in-up">
                                                        <div className="flex items-center gap-3 mb-4">
                                                            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shadow-sm border border-blue-100 dark:border-blue-800/30 transition-colors">
                                                                <Factory size={14} />
                                                            </div>
                                                            <h4 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide">{sample.name}</h4>
                                                            <div className="h-px bg-slate-100 dark:bg-slate-800 flex-1 ml-4 transition-colors" />
                                                        </div>

                                                        <div className="flex gap-4 overflow-x-auto pb-6 pt-2 px-2 -mx-2 snap-x">
                                                            {slots.map(record => {
                                                                const recDate = new Date(record.scheduled_time);
                                                                const isCurrent = recDate.getHours() === now.getHours() &&
                                                                    recDate.toDateString() === now.toDateString();
                                                                return (
                                                                    <div key={record.id} className="snap-start">
                                                                        <SampleSlotCard
                                                                            record={record}
                                                                            sampleDef={sample}
                                                                            onClick={() => onSlotClick(record, sample)}
                                                                            isCurrent={isCurrent}
                                                                            displayParameters={displayParams}
                                                                        />
                                                                    </div>
                                                                );
                                                            })}

                                                            {slots.length === 0 && (
                                                                <div className="flex-1 flex items-center justify-center text-slate-400 text-xs italic py-4">
                                                                    {t('entry.noSlots')}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {displayedSamples.length === 0 && (
                                                <div className="p-4 text-center text-slate-400 italic bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 transition-colors">
                                                    {t('entry.noMatchingProduct')}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
