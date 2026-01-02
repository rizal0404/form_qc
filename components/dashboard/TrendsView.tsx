
import React, { useState, useEffect } from 'react';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord } from '../../types';
import { TrendChart } from '../TrendChart';
import { Layers, FlaskConical, Calendar, Clock } from 'lucide-react';

interface Props {
    units: ProductionUnit[];
    subUnits: SubUnit[];
    samples: SampleDefinition[];
    parameters: AnalysisParameter[];
    records: AnalysisRecord[];
    trendRange: number;
    onTrendRangeChange: (days: number) => void;
}

export const TrendsView: React.FC<Props> = ({ units, subUnits, samples, parameters, records, trendRange, onTrendRangeChange }) => {
    const [selectedUnitId, setSelectedUnitId] = useState('');
    const [selectedSubUnitId, setSelectedSubUnitId] = useState('');
    const [selectedSampleId, setSelectedSampleId] = useState('');

    // Auto-select Unit
    useEffect(() => {
        if (units.length > 0 && !selectedUnitId) {
            setSelectedUnitId(units[0].id);
        } else if (units.length === 0) {
            setSelectedUnitId('');
        }
    }, [units]);

    // Auto-select SubUnit based on Unit
    useEffect(() => {
        if (selectedUnitId) {
            const availableSubUnits = subUnits.filter(su => su.unit_id === selectedUnitId);
            if (availableSubUnits.length > 0) {
                if (!availableSubUnits.find(su => su.id === selectedSubUnitId)) {
                    setSelectedSubUnitId(availableSubUnits[0].id);
                }
            } else {
                setSelectedSubUnitId('');
            }
        } else {
            setSelectedSubUnitId('');
        }
    }, [selectedUnitId, subUnits]);

    // Auto-select Sample based on SubUnit
    useEffect(() => {
        if (selectedSubUnitId) {
            const availableSamples = samples.filter(s => s.sub_unit_id === selectedSubUnitId && s.is_active !== false);
            if (availableSamples.length > 0) {
                if (!availableSamples.find(s => s.id === selectedSampleId)) {
                    setSelectedSampleId(availableSamples[0].id);
                }
            } else {
                setSelectedSampleId('');
            }
        } else {
            setSelectedSampleId('');
        }
    }, [selectedSubUnitId, samples]);

    const activeSample = samples.find(s => s.id === selectedSampleId);

    if (!activeSample) return <div className="p-8 text-gray-500 text-center bg-white rounded-3xl m-6 border border-slate-200">Please select a sample stream to view trends.</div>;

    const sampleParams = parameters
        .filter(p => p.sample_definition_id === activeSample.id)
        .sort((a, b) => a.order_index - b.order_index);

    const sampleRecords = records
        .filter(r => r.sample_definition_id === activeSample.id)
        .sort((a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime());

    return (
        <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-sm m-6 animate-fade-in-up">
            <div className="mb-8 flex flex-wrap items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 shadow-inner">

                {/* Unit Filter */}
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-white border border-slate-200 rounded-lg text-slate-400 shadow-sm"><Layers size={16} /></div>
                    <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Unit</span>
                        <select
                            value={selectedUnitId}
                            onChange={e => setSelectedUnitId(e.target.value)}
                            className="bg-transparent font-bold text-slate-700 outline-none border-b border-transparent hover:border-slate-300 transition-colors py-1 cursor-pointer min-w-[120px]"
                        >
                            {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                    </div>
                    <div className="h-8 w-px bg-slate-200 mx-2" />
                </div>

                {/* SubUnit Filter */}
                <div className="flex items-center gap-2">
                    <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-1">Sub-Unit</span>
                        <select
                            value={selectedSubUnitId}
                            onChange={e => setSelectedSubUnitId(e.target.value)}
                            className="bg-transparent font-bold text-slate-700 outline-none border-b border-transparent hover:border-slate-300 transition-colors py-1 cursor-pointer min-w-[140px]"
                        >
                            {subUnits.filter(su => su.unit_id === selectedUnitId).map(su => <option key={su.id} value={su.id}>{su.name}</option>)}
                        </select>
                    </div>
                    <div className="h-8 w-px bg-slate-200 mx-2" />
                </div>

                {/* Sample Filter */}
                <div className="flex items-center gap-2 flex-1">
                    <div className="p-2 bg-blue-100 border border-blue-200 rounded-lg text-blue-600 shadow-sm"><FlaskConical size={16} /></div>
                    <div className="flex flex-col w-full">
                        <span className="text-[10px] font-bold text-blue-400 uppercase tracking-wider ml-1">Sample Stream</span>
                        <select
                            value={selectedSampleId}
                            onChange={e => setSelectedSampleId(e.target.value)}
                            className="bg-transparent font-bold text-blue-700 outline-none border-b border-transparent hover:border-blue-300 transition-colors py-1 cursor-pointer w-full"
                        >
                            {samples.filter(s => s.sub_unit_id === selectedSubUnitId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>
                </div>

                {/* Date Range Filter */}
                <div className="flex items-center gap-3 ml-auto pl-4 border-l border-slate-200">
                    <div className="text-right hidden md:block">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Time Range</div>
                        <div className="text-xs font-semibold text-slate-600 flex items-center justify-end gap-1">
                            <Clock size={10} />
                            {trendRange === 1 ? 'Last 24 Hours' : `Last ${trendRange} Days`}
                        </div>
                    </div>
                    <div className="flex bg-white rounded-lg border border-slate-200 p-1 shadow-sm">
                        {[1, 7, 30].map(days => (
                            <button
                                key={days}
                                onClick={() => onTrendRangeChange(days)}
                                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${trendRange === days ? 'bg-slate-800 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}
                            >
                                {days === 1 ? '24h' : `${days}d`}
                            </button>
                        ))}
                    </div>
                </div>

            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {sampleParams.map(param => {
                    const chartData = sampleRecords
                        .filter(r => r.values && r.values[param.code] !== undefined)
                        .map(r => ({
                            label: trendRange > 1
                                ? new Date(r.scheduled_time).toLocaleString('id-ID', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' })
                                : new Date(r.scheduled_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Makassar' }),
                            value: r.values[param.code],
                            timestamp: new Date(r.scheduled_time).getTime()
                        }));

                    return (
                        <TrendChart
                            key={param.id}
                            title={`${param.name} (${param.code})`}
                            unit={param.unit}
                            data={chartData}
                            minValid={param.min_valid}
                            maxValid={param.max_valid}
                            color="#0f172a"
                        />
                    );
                })}
                {sampleParams.length === 0 && <div className="col-span-full text-center py-12 text-slate-400 italic">No parameters defined for this sample.</div>}
            </div>
        </div>
    );
};
