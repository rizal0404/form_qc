

import React from 'react';
import { Calendar, Clock as ClockIcon, Factory, Plus, Layers } from 'lucide-react';
import { ProductionUnit, SubUnit, SampleDefinition, AnalysisParameter, AnalysisRecord } from '../../types';
import { SampleSlotCard } from '../SampleSlotCard';

interface Props {
  units: ProductionUnit[];
  subUnits: SubUnit[];
  samples: SampleDefinition[];
  parameters: AnalysisParameter[];
  records: AnalysisRecord[];
  onSlotClick: (record: AnalysisRecord, sample: SampleDefinition) => void;
  getCurrentShiftName: () => string;
}

export const DataEntryView: React.FC<Props> = ({ units, subUnits, samples, parameters, records, onSlotClick, getCurrentShiftName }) => {
    
  const getDisplaySlots = (sample: SampleDefinition) => {
    const slots: AnalysisRecord[] = [];
    const interval = sample.schedule_interval_hours || 1;
    const now = new Date();
    
    const sampleRecords = records.filter(r => r.sample_definition_id === sample.id);

    for (let i = 0; i < 6; i++) {
        const slotTime = new Date(now);
        slotTime.setHours(now.getHours() - (i * interval));
        slotTime.setMinutes(0);
        slotTime.setSeconds(0);
        slotTime.setMilliseconds(0);
        
        const existing = sampleRecords.find(r => {
            const rTime = new Date(r.scheduled_time);
            return Math.abs(rTime.getTime() - slotTime.getTime()) < 5 * 60 * 1000;
        });

        if (existing) {
            slots.push(existing);
        } else {
            slots.push({
                id: `phantom-${sample.id}-${slotTime.getTime()}`,
                sample_definition_id: sample.id,
                scheduled_time: slotTime.toISOString(),
                status: 'scheduled',
                shift: '', 
                values: {}
            });
        }
    }
    return slots.sort((a, b) => new Date(b.scheduled_time).getTime() - new Date(a.scheduled_time).getTime());
  };

  return (
    <div className="space-y-8">
        {units.map(unit => {
            const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);
            if (unitSubUnits.length === 0) return null;

            return (
              <div key={unit.id}>
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-3 mb-4">
                    <div className="w-2.5 h-8 rounded-full bg-blue-500" />
                    {unit.name}
                </h2>
                <div className="space-y-8 pl-6 border-l-2 border-slate-200 ml-4">
                  {unitSubUnits.map(subUnit => {
                    const subUnitSamples = samples.filter(s => s.sub_unit_id === subUnit.id && s.is_active !== false);
                    if (subUnitSamples.length === 0) return null;

                    return (
                         <div id={`subunit-${subUnit.id}`} key={subUnit.id} className="bg-white/60 backdrop-blur-sm rounded-3xl border border-slate-200/60 p-6 shadow-xl shadow-slate-200/40 scroll-mt-24">
                            <div className="flex items-center justify-between mb-6">
                                <h3 className="text-lg font-bold text-slate-700 flex items-center gap-2">
                                  <Layers size={16} className="text-slate-400" />
                                  {subUnit.name}
                                </h3>
                                <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-3 py-1 rounded-full">{subUnitSamples.length} Sample Types</span>
                            </div>
                            
                            {subUnitSamples.map(sample => {
                                const slots = getDisplaySlots(sample);
                                const now = new Date();
                                const sampleParams = parameters.filter(p => p.sample_definition_id === sample.id);
                                const displayParams = sampleParams.filter(p => p.is_displayed_on_card).sort((a,b) => a.order_index - b.order_index);

                                return (
                                    <div key={sample.id} className="mb-8 last:mb-0 animate-fade-in-up">
                                        <div className="flex items-center gap-3 mb-4">
                                            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shadow-sm">
                                                <Factory size={16} />
                                            </div>
                                            <h4 className="text-sm font-bold text-slate-700 uppercase tracking-wide">{sample.name}</h4>
                                            <div className="h-px bg-slate-200 flex-1 ml-4" />
                                        </div>
                                        
                                        <div className="flex gap-4 overflow-x-auto pb-8 pt-2 px-2 scrollbar-hide -mx-2">
                                            {/* Info Card - Start of Row */}
                                            <div className="flex-shrink-0 w-28 rounded-xl bg-slate-100 border border-slate-200/60 p-3 flex flex-col justify-center gap-2">
                                                <div>
                                                    <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                                                        <Calendar size={12} />
                                                        <span className="text-[10px] font-bold uppercase tracking-wider">Date</span>
                                                    </div>
                                                    <div className="text-sm font-bold text-slate-700">{now.toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</div>
                                                </div>
                                                <div className="w-full h-px bg-slate-200" />
                                                <div>
                                                    <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                                                        <ClockIcon size={12} />
                                                        <span className="text-[10px] font-bold uppercase tracking-wider">Shift</span>
                                                    </div>
                                                    <div className="text-sm font-bold text-slate-700">{getCurrentShiftName()}</div>
                                                </div>
                                            </div>

                                            {slots.map(record => {
                                                const recDate = new Date(record.scheduled_time);
                                                const isCurrent = recDate.getHours() === now.getHours() && 
                                                                recDate.toDateString() === now.toDateString();
                                                return (
                                                    <SampleSlotCard 
                                                        key={record.id} 
                                                        record={record} 
                                                        sampleDef={sample} 
                                                        onClick={() => onSlotClick(record, sample)}
                                                        isCurrent={isCurrent}
                                                        displayParameters={displayParams}
                                                    />
                                                );
                                            })}
                                            {/* Future Slot Placeholder */}
                                            <div className="flex-shrink-0 w-28 p-4 rounded-xl border border-dashed border-slate-200 flex flex-col items-center justify-center gap-2 opacity-40 hover:opacity-100 transition-opacity cursor-pointer hover:bg-slate-50">
                                                <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                                                    <Plus size={16} />
                                                </div>
                                                <span className="text-[10px] font-semibold text-slate-400">Next Slot</span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                         </div>
                    );
                  })}
                </div>
              </div>
            );
        })}
    </div>
  );
};