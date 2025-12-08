

import React, { useState, useEffect } from 'react';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord } from '../../types';
import { TrendChart } from '../TrendChart';

interface Props {
  units: ProductionUnit[];
  subUnits: SubUnit[];
  samples: SampleDefinition[];
  parameters: AnalysisParameter[];
  records: AnalysisRecord[];
}

export const TrendsView: React.FC<Props> = ({ units, subUnits, samples, parameters, records }) => {
  const [selectedTrendSampleId, setSelectedTrendSampleId] = useState<string>('');

  // Auto-select first sample
  useEffect(() => {
      if (!selectedTrendSampleId && samples.length > 0) {
          const firstSample = samples.find(s => s.is_active !== false);
          if (firstSample) setSelectedTrendSampleId(firstSample.id);
      }
  }, [samples, selectedTrendSampleId]);

  const activeSample = samples.find(s => s.id === selectedTrendSampleId);

  if (!activeSample) return <div className="p-8 text-gray-500">Please select a sample to view trends.</div>;

  const sampleParams = parameters
    .filter(p => p.sample_definition_id === activeSample.id)
    .sort((a,b) => a.order_index - b.order_index);
  
  const sampleRecords = records
    .filter(r => r.sample_definition_id === activeSample.id)
    .sort((a,b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime());

  return (
      <div className="p-6 bg-white rounded-3xl border border-slate-200 shadow-sm m-6">
          <div className="mb-6 flex items-center gap-4 p-1">
              <label className="text-sm font-bold text-slate-600">Sample Stream:</label>
              <select 
                value={selectedTrendSampleId}
                onChange={(e) => setSelectedTrendSampleId(e.target.value)}
                className="border-slate-300 border rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-slate-50"
              >
                  {units.map(u => (
                      <optgroup key={u.id} label={u.name}>
                          {subUnits.filter(su => su.unit_id === u.id).map(su => (
                              <optgroup key={su.id} label={`  ${su.name}`}>
                                  {samples
                                    .filter(s => s.sub_unit_id === su.id && s.is_active !== false)
                                    .map(s => (
                                      <option key={s.id} value={s.id}>{s.name}</option>
                                  ))}
                              </optgroup>
                          ))}
                      </optgroup>
                  ))}
              </select>
              <div className="text-xs text-slate-400 ml-auto font-medium">
                  Last 24 hours
              </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {sampleParams.map(param => {
                  const chartData = sampleRecords
                    .filter(r => r.values && r.values[param.code] !== undefined)
                    .map(r => ({
                        label: new Date(r.scheduled_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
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
          </div>
      </div>
  );
};