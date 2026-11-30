import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../services/apiProvider';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, Shift, UserProfile } from '../../types';
import { MobileAnalysisForm } from './MobileAnalysisForm';
import { ChevronRight, Search, Factory, Filter, Calendar, Clock } from 'lucide-react';
import './mobile.css';

interface Props {
    userProfile: UserProfile | null;
}

export const MobileDataEntry: React.FC<Props> = ({ userProfile }) => {
    const [loading, setLoading] = useState(true);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [records, setRecords] = useState<AnalysisRecord[]>([]);
    const [shifts, setShifts] = useState<Shift[]>([]);
    const [operators, setOperators] = useState<any[]>([]);

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedSample, setSelectedSample] = useState<SampleDefinition | null>(null);
    const [selectedRecord, setSelectedRecord] = useState<AnalysisRecord | null>(null);
    const [viewMode, setViewMode] = useState<'list' | 'form'>('list');

    // Filter State
    const [filterDate, setFilterDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [filterShift, setFilterShift] = useState<string>('');
    const [filterTime, setFilterTime] = useState<string>(''); // Selected time slot

    // Helper: Get current shift based on time
    const getCurrentShiftName = () => {
        if (shifts.length === 0) return '';
        const now = new Date();
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();
        const currentTimeStr = `${currentHour.toString().padStart(2, '0')}:${currentMinute.toString().padStart(2, '0')}`;

        const foundShift = shifts.find(shift => {
            if (shift.start_time > shift.end_time) {
                return currentTimeStr >= shift.start_time || currentTimeStr < shift.end_time;
            }
            return currentTimeStr >= shift.start_time && currentTimeStr < shift.end_time;
        });
        return foundShift ? foundShift.id : '';
    };

    // Generate time slots for selected shift
    const timeSlots = useMemo(() => {
        const activeShift = shifts.find(s => s.id === filterShift);
        if (!activeShift || !activeShift.start_time || !activeShift.end_time) return [];

        const slots: string[] = [];
        const [startH, startM] = activeShift.start_time.split(':').map(Number);
        const [endH, endM] = activeShift.end_time.split(':').map(Number);

        const shiftStart = new Date(filterDate);
        shiftStart.setHours(startH, startM, 0, 0);

        const shiftEnd = new Date(filterDate);
        if (endH < startH || (endH === startH && endM < startM)) {
            shiftEnd.setDate(shiftEnd.getDate() + 1);
        }
        shiftEnd.setHours(endH, endM, 0, 0);

        let currentSlot = new Date(shiftStart);
        const now = new Date();
        const isToday = filterDate === now.toISOString().split('T')[0];

        while (currentSlot.getTime() < shiftEnd.getTime()) {
            // Only show past/current slots if viewing today
            if (isToday && currentSlot.getTime() > now.getTime()) {
                break;
            }
            slots.push(currentSlot.toISOString());
            currentSlot.setHours(currentSlot.getHours() + 1); // 1 hour interval
        }

        return slots;
    }, [filterShift, filterDate, shifts]);

    // Load initial data
    const fetchData = async () => {
        try {
            const [u, su, s, p, sh, ops] = await Promise.all([
                api.units.getAll(),
                api.subUnits.getAll(),
                api.samples.getAll(),
                api.parameters.getAll(),
                api.org.getShifts(),
                api.org.getActiveOperators()
            ]);

            setUnits(u);
            setSubUnits(su);
            setSamples(s);
            setParameters(p);
            setShifts(sh);
            setOperators(ops);

            // Auto-select current shift
            if (sh.length > 0) {
                const now = new Date();
                const currentHour = now.getHours();
                const currentMinute = now.getMinutes();
                const currentTimeStr = `${currentHour.toString().padStart(2, '0')}:${currentMinute.toString().padStart(2, '0')}`;

                const foundShift = sh.find((shift: Shift) => {
                    if (shift.start_time > shift.end_time) {
                        return currentTimeStr >= shift.start_time || currentTimeStr < shift.end_time;
                    }
                    return currentTimeStr >= shift.start_time && currentTimeStr < shift.end_time;
                });
                if (foundShift) {
                    setFilterShift(foundShift.id);
                } else {
                    setFilterShift(sh[0].id);
                }
            }

            // Fetch records for last 24h
            const activeSampleIds = s.filter((x: SampleDefinition) => x.is_active !== false).map((x: SampleDefinition) => x.id);
            if (activeSampleIds.length > 0) {
                const recs = await api.records.getRecent(activeSampleIds, 1);
                setRecords(recs);
            }

            setLoading(false);
        } catch (e) {
            console.error(e);
            alert("Failed to load data.");
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    // Auto-select latest time slot when slots change
    useEffect(() => {
        if (timeSlots.length > 0) {
            setFilterTime(timeSlots[timeSlots.length - 1]); // Default to latest
        }
    }, [timeSlots]);

    const handleSelectSample = (sample: SampleDefinition) => {
        // Use selected time slot for the record
        const slotTime = filterTime ? new Date(filterTime) : new Date();
        const activeShift = shifts.find(s => s.id === filterShift);

        // Find existing record for this slot
        const existing = records.find(r =>
            r.sample_definition_id === sample.id &&
            Math.abs(new Date(r.scheduled_time).getTime() - slotTime.getTime()) < 10 * 60 * 1000
        );

        if (existing) {
            setSelectedRecord(existing);
        } else {
            setSelectedRecord({
                id: `phantom-${sample.id}-${slotTime.getTime()}`,
                sample_definition_id: sample.id,
                scheduled_time: slotTime.toISOString(),
                status: 'scheduled',
                shift: activeShift?.name || '',
                values: {},
                production_values: {}
            });
        }

        setSelectedSample(sample);
        setViewMode('form');
    };

    const handleSaveRecord = async (record: AnalysisRecord) => {
        await api.records.save(record);
        const activeSampleIds = samples.filter(x => x.is_active !== false).map(x => x.id);
        const recs = await api.records.getRecent(activeSampleIds, 1);
        setRecords(recs);

        setViewMode('list');
        setSelectedSample(null);
        setSelectedRecord(null);
    };

    const filteredUnits = units.filter(unit => {
        if (!userProfile || userProfile.role === 'admin') return true;
        const access = userProfile.access_rules || {};
        const allowedPlants = access.allowed_plants || access.plants || [];
        if (allowedPlants.includes('*')) return true;
        return allowedPlants.includes(unit.plant_id);
    }).map(unit => {
        const matchingSubUnits = subUnits.filter(su => su.unit_id === unit.id).map(su => {
            const matchingSamples = samples.filter(s => s.sub_unit_id === su.id && s.is_active !== false).filter(s =>
                s.name.toLowerCase().includes(searchQuery.toLowerCase())
            );
            return { ...su, samples: matchingSamples };
        }).filter(su => su.samples.length > 0);
        return { ...unit, subUnits: matchingSubUnits };
    }).filter(u => u.subUnits.length > 0);

    if (viewMode === 'form' && selectedSample && selectedRecord) {
        return (
            <div style={{
                height: '100vh',
                overflowY: 'auto',
                overflowX: 'hidden',
                WebkitOverflowScrolling: 'touch',
                background: 'var(--ios-background)'
            }}>
                <MobileAnalysisForm
                    sample={selectedSample}
                    record={selectedRecord}
                    parameters={parameters.filter(p => p.sample_definition_id === selectedSample.id)}
                    onSave={handleSaveRecord}
                    onCancel={() => { setViewMode('list'); setSelectedSample(null); }}
                    userRole={userProfile?.role}
                    userAccessRules={userProfile?.access_rules}
                    userFullName={userProfile?.full_name}
                    shifts={shifts}
                    operators={operators}
                />
            </div>
        );
    }

    const activeShiftName = shifts.find(s => s.id === filterShift)?.name || '-';

    return (
        <div className="animate-fade-in">
            <div className="mobile-header">
                <h1 className="mobile-h1">Data Entry</h1>
            </div>

            <div style={{ padding: '0 20px 12px 20px' }}>
                {/* Search */}
                <div style={{ position: 'relative', marginBottom: '12px' }}>
                    <Search size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--ios-text-secondary)' }} />
                    <input
                        className="mobile-input"
                        style={{ paddingLeft: '40px', background: 'var(--ios-surface-secondary)', border: 'none' }}
                        placeholder="Search samples..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>

                {/* Filter Row */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {/* Date Filter */}
                    <div style={{
                        flex: '1 1 auto',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        background: 'var(--ios-surface)',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        boxShadow: 'var(--ios-shadow-sm)'
                    }}>
                        <Calendar size={16} color="var(--ios-blue)" />
                        <input
                            type="date"
                            value={filterDate}
                            onChange={(e) => setFilterDate(e.target.value)}
                            style={{
                                border: 'none',
                                background: 'transparent',
                                fontSize: '15px',
                                fontWeight: 500,
                                color: 'var(--ios-text-primary)',
                                outline: 'none',
                                width: '100%'
                            }}
                        />
                    </div>

                    {/* Shift Filter */}
                    <div style={{
                        flex: '1 1 auto',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        background: 'var(--ios-surface)',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        boxShadow: 'var(--ios-shadow-sm)'
                    }}>
                        <Clock size={16} color="var(--ios-green)" />
                        <select
                            value={filterShift}
                            onChange={(e) => setFilterShift(e.target.value)}
                            style={{
                                border: 'none',
                                background: 'transparent',
                                fontSize: '15px',
                                fontWeight: 500,
                                color: 'var(--ios-text-primary)',
                                outline: 'none',
                                flex: 1
                            }}
                        >
                            {shifts.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Time Slot Selector */}
                {timeSlots.length > 0 && (
                    <div style={{ marginTop: '12px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ios-text-secondary)', marginBottom: '8px', textTransform: 'uppercase' }}>
                            Jam Sampling
                        </div>
                        <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
                            {timeSlots.map(slot => {
                                const time = new Date(slot);
                                const isActive = filterTime === slot;
                                return (
                                    <button
                                        key={slot}
                                        onClick={() => setFilterTime(slot)}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: '20px',
                                            border: 'none',
                                            background: isActive ? 'var(--ios-blue)' : 'var(--ios-surface)',
                                            color: isActive ? 'white' : 'var(--ios-text-primary)',
                                            fontSize: '14px',
                                            fontWeight: 600,
                                            boxShadow: isActive ? '0 2px 8px rgba(0,122,255,0.3)' : 'var(--ios-shadow-sm)',
                                            whiteSpace: 'nowrap',
                                            transition: 'all 0.2s'
                                        }}
                                    >
                                        {time.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false })}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>

            {loading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--ios-text-secondary)' }}>
                    Loading data...
                </div>
            ) : filteredUnits.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--ios-text-secondary)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <Filter size={32} style={{ marginBottom: '12px', opacity: 0.5 }} />
                    <span>No samples found</span>
                </div>
            ) : (
                <div style={{ paddingBottom: '20px' }}>
                    {filteredUnits.map(unit => (
                        <div key={unit.id} style={{ marginBottom: '24px' }}>
                            <div style={{ padding: '0 20px 8px 20px', fontSize: '13px', fontWeight: 700, color: 'var(--ios-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                {unit.name}
                            </div>
                            <div className="mobile-list-group" style={{ margin: '0 20px' }}>
                                {unit.subUnits.map(subUnit => (
                                    <React.Fragment key={subUnit.id}>
                                        <div className="mobile-list-item" style={{ background: 'var(--ios-surface-secondary)', borderBottom: 'none', padding: '10px 16px' }}>
                                            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ios-text-primary)' }}>{subUnit.name}</span>
                                        </div>
                                        {subUnit.samples.map(sample => (
                                            <div key={sample.id} className="mobile-list-item" onClick={() => handleSelectSample(sample)}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                                    <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'rgba(0,122,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ios-blue)' }}>
                                                        <Factory size={16} />
                                                    </div>
                                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                        <span className="mobile-body" style={{ fontWeight: 500 }}>{sample.name}</span>
                                                    </div>
                                                </div>
                                                <ChevronRight size={20} color="var(--ios-text-secondary)" />
                                            </div>
                                        ))}
                                    </React.Fragment>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
