import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord, Shift, UserProfile } from '../../types';
import { MobileLayout } from './MobileLayout';
import { MobileAnalysisForm } from './MobileAnalysisForm';
import { ChevronRight, Search, Factory, Filter } from 'lucide-react';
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

            // Fetch records for last 24h to detect existing slots
            // Optimization: Only fetch for active samples
            const activeSampleIds = s.filter(x => x.is_active !== false).map(x => x.id);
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

    const handleSelectSample = (sample: SampleDefinition) => {
        // Find existing record for "now" or create a fresh phantom
        const now = new Date();
        // Simple logic: find record within last 1 hour, else create new
        const existing = records.find(r =>
            r.sample_definition_id === sample.id &&
            Math.abs(new Date(r.scheduled_time).getTime() - now.getTime()) < 60 * 60 * 1000
        );

        if (existing) {
            setSelectedRecord(existing);
        } else {
            // Create phantom
            const activeShift = shifts.find(s => {
                // Simple shift detection logic (simplified helper)
                return true; // Fallback to let backend/user decide or enhance later if strict needed
            });

            setSelectedRecord({
                id: `phantom-${sample.id}-${now.getTime()}`,
                sample_definition_id: sample.id,
                scheduled_time: now.toISOString(),
                status: 'scheduled',
                shift: '', // Let user select or auto-detect in form
                values: {},
                production_values: {}
            });
        }

        setSelectedSample(sample);
        setViewMode('form');
    };

    const handleSaveRecord = async (record: AnalysisRecord) => {
        await api.records.save(record);
        // Refresh records
        const activeSampleIds = samples.filter(x => x.is_active !== false).map(x => x.id);
        const recs = await api.records.getRecent(activeSampleIds, 1);
        setRecords(recs);

        setViewMode('list');
        setSelectedSample(null);
        setSelectedRecord(null);
    };

    const filteredUnits = units.filter(unit => {
        // Access Check
        if (!userProfile || userProfile.role === 'admin') return true;
        const access = userProfile.access_rules || {};
        const allowedPlants = access.allowed_plants || access.plants || [];
        // If wildcard, allow all
        if (allowedPlants.includes('*')) return true;
        // Check if unit's plant is allowed
        // Note: unit object has plant_id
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
            <MobileAnalysisForm
                sample={selectedSample}
                record={selectedRecord}
                parameters={parameters.filter(p => p.sample_definition_id === selectedSample.id)}
                onSave={handleSaveRecord}
                onCancel={() => { setViewMode('list'); setSelectedSample(null); }}
                userRole={userProfile?.role}
                userFullName={userProfile?.full_name}
                shifts={shifts}
                operators={operators}
            />
        );
    }

    return (
        <div className="animate-fade-in">
            <div className="mobile-header">
                <h1 className="mobile-h1">Data Entry</h1>
            </div>

            <div style={{ padding: '0 20px 20px 20px' }}>
                <div style={{ position: 'relative' }}>
                    <Search size={18} style={{ position: 'absolute', left: '12px', top: '12px', color: 'var(--ios-text-secondary)' }} />
                    <input
                        className="mobile-input"
                        style={{ paddingLeft: '40px', background: 'var(--ios-surface-secondary)', border: 'none' }}
                        placeholder="Search samples..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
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
