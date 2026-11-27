import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../../services/apiProvider';
import { Plant, ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, Shift, UserProfile, TimeSettings } from '../../types';
import { Calendar, Clock, ChevronRight, ChevronDown, RefreshCw, FileDown, Filter, Table } from 'lucide-react';
import './mobile.css';

type DateRangeOption = 'today' | 'yesterday' | 'week' | 'month';
type AggregationMode = 'none' | 'hourly' | 'daily';

interface Props {
    userProfile: UserProfile | null;
}

export const MobileReportView: React.FC<Props> = ({ userProfile }) => {
    const [loading, setLoading] = useState(false);
    const [initialLoading, setInitialLoading] = useState(true);

    // Metadata
    const [allPlants, setAllPlants] = useState<Plant[]>([]);
    const [units, setUnits] = useState<ProductionUnit[]>([]);
    const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
    const [samples, setSamples] = useState<SampleDefinition[]>([]);
    const [parameters, setParameters] = useState<AnalysisParameter[]>([]);
    const [shifts, setShifts] = useState<Shift[]>([]);
    const [timeSettings, setTimeSettings] = useState<TimeSettings>({ timezone: 'UTC', day_changeover_time: '00:00' });

    // Selections
    const [selectedPlantId, setSelectedPlantId] = useState<string>('');
    const [selectedUnitId, setSelectedUnitId] = useState<string>('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState<string>('');
    const [selectedSampleId, setSelectedSampleId] = useState<string>('');

    // Filters
    const [dateRange, setDateRange] = useState<DateRangeOption>('today');
    const [selectedShift, setSelectedShift] = useState<string>('all');
    const [aggregation, setAggregation] = useState<AggregationMode>('none');

    // Data
    const [processedData, setProcessedData] = useState<any[]>([]);

    // Filter UI State
    const [showFilters, setShowFilters] = useState(false);

    // Reactive Plant Filtering (User Access)
    const plants = useMemo(() => {
        if (!userProfile || userProfile.role === 'admin') return allPlants;
        const access = userProfile.access_rules || {};
        const allowedPlants = access.allowed_plants || access.plants || [];
        if (allowedPlants.includes('*')) return allPlants;
        return allPlants.filter(p => allowedPlants.includes(p.id));
    }, [allPlants, userProfile]);

    // Fetch metadata
    useEffect(() => {
        const fetchMetadata = async () => {
            try {
                const [p, u, su, s, pm, ts, sh] = await Promise.all([
                    api.plants.getAll(),
                    api.units.getAll(),
                    api.subUnits.getAll(),
                    api.samples.getAll(),
                    api.parameters.getAll(),
                    api.system.getTimeSettings(),
                    api.org.getShifts()
                ]);

                if (p) setAllPlants(p);
                if (u) setUnits(u);
                if (su) setSubUnits(su);
                if (s) setSamples(s);
                if (pm) setParameters(pm);
                if (ts) setTimeSettings(ts);
                if (sh) setShifts(sh);
            } catch (e) {
                console.error(e);
            } finally {
                setInitialLoading(false);
            }
        };
        fetchMetadata();
    }, []);

    // Auto-select cascading values
    useEffect(() => {
        if (plants.length > 0 && !selectedPlantId) {
            setSelectedPlantId(plants[0].id);
        }
    }, [plants]);

    useEffect(() => {
        if (selectedPlantId) {
            const plantUnits = units.filter(u => u.plant_id === selectedPlantId);
            if (plantUnits.length > 0 && !plantUnits.find(u => u.id === selectedUnitId)) {
                setSelectedUnitId(plantUnits[0].id);
            }
        }
    }, [selectedPlantId, units]);

    useEffect(() => {
        if (selectedUnitId) {
            const unitSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (unitSubUnits.length > 0 && !unitSubUnits.find(su => su.id === selectedSubUnitId)) {
                setSelectedSubUnitId(unitSubUnits[0].id);
            }
        }
    }, [selectedUnitId, subUnits]);

    useEffect(() => {
        if (selectedSubUnitId) {
            const subUnitSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
            if (subUnitSamples.length > 0 && !subUnitSamples.find(s => s.id === selectedSampleId)) {
                setSelectedSampleId(subUnitSamples[0].id);
            }
        }
    }, [selectedSubUnitId, samples]);

    // Fetch data when sample changes
    useEffect(() => {
        if (selectedSampleId) {
            fetchData();
        } else {
            setProcessedData([]);
        }
    }, [selectedSampleId, dateRange, aggregation]);

    const fetchData = async () => {
        if (!selectedSampleId) return;
        setLoading(true);

        const calculateBoundaries = () => {
            const { day_changeover_time } = timeSettings;
            const [coHours, coMinutes] = day_changeover_time.split(':').map(Number);
            const now = new Date();

            const todayAtChangeover = new Date(now);
            todayAtChangeover.setHours(coHours, coMinutes, 0, 0);

            const startOfCurrentProdDay = new Date(todayAtChangeover);
            if (now < todayAtChangeover) {
                startOfCurrentProdDay.setDate(startOfCurrentProdDay.getDate() - 1);
            }

            let startDate: Date;
            let endDate: Date;

            switch (dateRange) {
                case 'today':
                    startDate = new Date(startOfCurrentProdDay);
                    endDate = new Date(startDate);
                    endDate.setDate(endDate.getDate() + 1);
                    break;
                case 'yesterday':
                    endDate = new Date(startOfCurrentProdDay);
                    startDate = new Date(endDate);
                    startDate.setDate(startDate.getDate() - 1);
                    break;
                case 'week':
                    startDate = new Date(startOfCurrentProdDay);
                    startDate.setDate(startDate.getDate() - 6);
                    endDate = new Date(startOfCurrentProdDay);
                    endDate.setDate(endDate.getDate() + 1);
                    break;
                case 'month':
                    startDate = new Date(startOfCurrentProdDay);
                    startDate.setMonth(startDate.getMonth() - 1);
                    endDate = new Date(startOfCurrentProdDay);
                    endDate.setDate(endDate.getDate() + 1);
                    break;
            }
            return { startDate, endDate };
        };

        const { startDate, endDate } = calculateBoundaries();

        try {
            let data = [];
            if (aggregation === 'none') {
                const raw = await api.records.getRawByDateRange(selectedSampleId, startDate, endDate);
                data = raw.map((r: any) => ({ ...r, _timeLabel: new Date(r.scheduled_time).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Makassar' }) }));
            } else {
                const [hours] = timeSettings.day_changeover_time.split(':');
                data = await api.records.getAggregatedReport(selectedSampleId, startDate, endDate, aggregation, hours);
                data = data.map((r: any) => ({ ...r, _timeLabel: r.id.split('T')[0] }));
            }
            setProcessedData(data);
        } catch (e) {
            console.error(e);
            setProcessedData([]);
        } finally {
            setLoading(false);
        }
    };

    const activeParameters = useMemo(() => {
        return parameters
            .filter(p => p.sample_definition_id === selectedSampleId)
            .sort((a, b) => a.order_index - b.order_index);
    }, [selectedSampleId, parameters]);

    const finalData = useMemo(() => {
        const data = (selectedShift === 'all' || aggregation !== 'none')
            ? processedData
            : processedData.filter(r => r.shift === selectedShift);
        return [...data].sort((a, b) => {
            const timeA = new Date(a.scheduled_time || a.id).getTime();
            const timeB = new Date(b.scheduled_time || b.id).getTime();
            return timeB - timeA; // Descending
        });
    }, [processedData, selectedShift, aggregation]);

    const selectedSampleName = samples.find(s => s.id === selectedSampleId)?.name || 'Select Sample';

    if (initialLoading) {
        return (
            <div className="animate-fade-in" style={{ padding: '40px', textAlign: 'center', color: 'var(--ios-text-secondary)' }}>
                Loading...
            </div>
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="mobile-header mobile-report-header">
                <nav aria-label="Lokasi halaman laporan">
                    <ol className="mobile-report-breadcrumb">
                        <li>Laporan</li>
                        <li><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">Data tabular</span></li>
                    </ol>
                </nav>
                <button
                    onClick={() => setShowFilters(!showFilters)}
                    style={{
                        background: showFilters ? 'var(--ios-blue)' : 'var(--ios-surface)',
                        color: showFilters ? 'white' : 'var(--ios-blue)',
                        border: 'none',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        fontSize: '14px',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: 'var(--ios-shadow-sm)'
                    }}
                >
                    <Filter size={16} />
                    Filters
                </button>
            </div>

            {/* Filters Panel */}
            {showFilters && (
                <div style={{ padding: '0 20px 16px 20px' }} className="animate-fade-in">
                    <div className="mobile-card" style={{ padding: '16px' }}>
                        {/* Sample Selector */}
                        <div style={{ marginBottom: '16px' }}>
                            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ios-text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>Sample</label>
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                <select
                                    value={selectedPlantId}
                                    onChange={e => setSelectedPlantId(e.target.value)}
                                    style={{ flex: 1, minWidth: '80px', padding: '10px', borderRadius: '8px', border: '1px solid var(--ios-separator)', background: 'var(--ios-surface)', fontSize: '14px' }}
                                >
                                    {plants.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                </select>
                                <select
                                    value={selectedSampleId}
                                    onChange={e => setSelectedSampleId(e.target.value)}
                                    style={{ flex: 2, minWidth: '120px', padding: '10px', borderRadius: '8px', border: '1px solid var(--ios-blue)', background: 'rgba(0,122,255,0.05)', fontSize: '14px', fontWeight: 600, color: 'var(--ios-blue)' }}
                                >
                                    {samples.filter(s => {
                                        if (s.is_active === false) return false;
                                        // Get all unit IDs for the selected plant
                                        const plantUnitIds = units.filter(u => u.plant_id === selectedPlantId).map(u => u.id);
                                        // Get all sub-unit IDs for those units
                                        const plantSubUnitIds = subUnits.filter(su => plantUnitIds.includes(su.unit_id)).map(su => su.id);
                                        // Check if sample belongs to any of these sub-units
                                        return plantSubUnitIds.includes(s.sub_unit_id);
                                    }).map(s => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Date Range */}
                        <div style={{ marginBottom: '16px' }}>
                            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ios-text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>Period</label>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                {(['today', 'yesterday', 'week', 'month'] as DateRangeOption[]).map(opt => (
                                    <button
                                        key={opt}
                                        onClick={() => setDateRange(opt)}
                                        style={{
                                            flex: 1,
                                            padding: '10px 8px',
                                            borderRadius: '8px',
                                            border: 'none',
                                            background: dateRange === opt ? 'var(--ios-blue)' : 'var(--ios-surface-secondary)',
                                            color: dateRange === opt ? 'white' : 'var(--ios-text-primary)',
                                            fontSize: '13px',
                                            fontWeight: 600,
                                            textTransform: 'capitalize'
                                        }}
                                    >
                                        {opt === 'today' ? 'Hari Ini' : opt === 'yesterday' ? 'Kemarin' : opt === 'week' ? 'Minggu' : 'Bulan'}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Aggregation */}
                        <div style={{ marginBottom: '16px' }}>
                            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ios-text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>Tampilan</label>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                {(['none', 'hourly', 'daily'] as AggregationMode[]).map(opt => (
                                    <button
                                        key={opt}
                                        onClick={() => setAggregation(opt)}
                                        style={{
                                            flex: 1,
                                            padding: '10px 8px',
                                            borderRadius: '8px',
                                            border: 'none',
                                            background: aggregation === opt ? 'var(--ios-green)' : 'var(--ios-surface-secondary)',
                                            color: aggregation === opt ? 'white' : 'var(--ios-text-primary)',
                                            fontSize: '13px',
                                            fontWeight: 600
                                        }}
                                    >
                                        {opt === 'none' ? 'Raw' : opt === 'hourly' ? 'Per Jam' : 'Per Hari'}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Shift Filter */}
                        {aggregation === 'none' && (
                            <div>
                                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ios-text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>Shift</label>
                                <select
                                    value={selectedShift}
                                    onChange={e => setSelectedShift(e.target.value)}
                                    style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid var(--ios-separator)', background: 'var(--ios-surface)', fontSize: '14px' }}
                                >
                                    <option value="all">Semua Shift</option>
                                    {shifts.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                                </select>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Selected Sample Display */}
            <div style={{ padding: '0 20px 12px 20px' }}>
                <div style={{
                    background: 'var(--ios-surface)',
                    padding: '12px 16px',
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    boxShadow: 'var(--ios-shadow-sm)'
                }}>
                    <div>
                        <div style={{ fontSize: '11px', color: 'var(--ios-text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>Sample</div>
                        <div style={{ fontSize: '17px', fontWeight: 600, color: 'var(--ios-blue)' }}>{selectedSampleName}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--ios-text-secondary)', fontWeight: 600, textTransform: 'uppercase' }}>Records</div>
                        <div style={{ fontSize: '17px', fontWeight: 600 }}>{finalData.length}</div>
                    </div>
                </div>
            </div>

            {/* Data Table */}
            <div style={{ padding: '0 20px 20px 20px' }}>
                {loading ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--ios-text-secondary)' }}>
                        <RefreshCw size={24} style={{ animation: 'spin 1s linear infinite' }} />
                        <div style={{ marginTop: '8px' }}>Loading...</div>
                    </div>
                ) : finalData.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--ios-text-secondary)' }}>
                        <Table size={32} style={{ opacity: 0.3, marginBottom: '8px' }} />
                        <div>No data for this period</div>
                    </div>
                ) : (
                    <div style={{
                        background: 'var(--ios-surface)',
                        borderRadius: '12px',
                        overflow: 'hidden',
                        boxShadow: 'var(--ios-shadow-md)'
                    }}>
                        <div style={{
                            overflowX: 'auto',
                            WebkitOverflowScrolling: 'touch',
                            maxWidth: '100%'
                        }}>
                            <table style={{ width: 'max-content', minWidth: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                                <thead>
                                    <tr style={{ background: 'var(--ios-surface-secondary)' }}>
                                        <th style={{ padding: '12px 10px', textAlign: 'left', fontWeight: 600, color: 'var(--ios-text-secondary)', whiteSpace: 'nowrap', borderBottom: '1px solid var(--ios-separator)', position: 'sticky', left: 0, background: 'var(--ios-surface-secondary)', zIndex: 1 }}>Time</th>
                                        {activeParameters.map(p => (
                                            <th key={p.id} style={{ padding: '12px 10px', textAlign: 'right', fontWeight: 600, color: 'var(--ios-text-secondary)', whiteSpace: 'nowrap', borderBottom: '1px solid var(--ios-separator)' }}>
                                                {p.name}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {finalData.slice(0, 20).map((row, idx) => (
                                        <tr key={idx} style={{ borderBottom: idx < finalData.length - 1 ? '1px solid var(--ios-separator)' : 'none' }}>
                                            <td style={{ padding: '10px', fontSize: '12px', color: 'var(--ios-text-primary)', whiteSpace: 'nowrap', position: 'sticky', left: 0, background: 'var(--ios-surface)', zIndex: 1 }}>
                                                {row._timeLabel}
                                            </td>
                                            {activeParameters.map(p => {
                                                const val = row.values?.[p.code] ?? row.production_values?.[p.code];
                                                return (
                                                    <td key={p.id} style={{ padding: '10px', textAlign: 'right', fontFamily: 'monospace', fontSize: '13px', color: 'var(--ios-text-primary)', whiteSpace: 'nowrap' }}>
                                                        {typeof val === 'number' ? val.toFixed(2) : '-'}
                                                    </td>
                                                );
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {finalData.length > 20 && (
                            <div style={{ padding: '12px', textAlign: 'center', borderTop: '1px solid var(--ios-separator)', color: 'var(--ios-text-secondary)', fontSize: '12px' }}>
                                Showing 20 of {finalData.length} records. Use desktop for full view.
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Pro Tip */}
            <div style={{ padding: '0 20px 20px 20px' }}>
                <div className="mobile-card" style={{ background: 'linear-gradient(135deg, var(--ios-blue), #5E5CE6)', color: 'white' }}>
                    <h3 style={{ margin: '0 0 8px 0', fontSize: '16px' }}>Pro Tip</h3>
                    <p style={{ opacity: 0.9, fontSize: '14px', lineHeight: 1.4 }}>
                        Switch to desktop view for detailed analytics, statistics, and CSV export.
                    </p>
                </div>
            </div>
        </div>
    );
};
