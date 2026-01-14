
import React from 'react';
import { AnalysisRecord, SampleDefinition, AnalysisParameter } from '../types';
import { Clock, CheckCircle2, Ban, TestTube, Check, ShieldCheck, FileEdit } from 'lucide-react';

interface Props {
  record: AnalysisRecord;
  sampleDef: SampleDefinition;
  onClick: () => void;
  isCurrent?: boolean;
  displayParameters?: AnalysisParameter[];
}

export const SampleSlotCard: React.FC<Props> = ({ record, sampleDef, onClick, isCurrent, displayParameters }) => {
  const time = new Date(record.scheduled_time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });

  // Status Logic
  const status = record.status as string;
  const isValidated = status === 'validated';
  const isCompleted = status === 'completed';
  const isRevision = status === 'revision';
  const isPartial = status === 'partial' || status === 'analyzed' || status === 'collected';
  const isIssue = status === 'stopped';

  // Helper for Status Icon
  const StatusIcon = () => {
    if (isValidated) return <ShieldCheck size={16} className="text-emerald-500 dark:text-emerald-400" anchor="status-icon" />;
    if (isCompleted) return <CheckCircle2 size={16} className="text-blue-500 dark:text-blue-400" anchor="status-icon" />;
    if (isRevision) return <FileEdit size={16} className="text-amber-600 dark:text-amber-500" anchor="status-icon" />;
    if (isPartial) return <TestTube size={16} className="text-amber-500 dark:text-amber-400" anchor="status-icon" />;
    if (isIssue) return <Ban size={16} className="text-rose-500 dark:text-rose-400" anchor="status-icon" />;
    return <Clock size={16} className="text-slate-300 dark:text-slate-600" anchor="status-icon" />;
  };

  // Helper for Value Color Coding
  const getValueColor = (val: number, min?: number, max?: number) => {
    if (val === undefined || val === null || isNaN(val)) return 'text-slate-700 dark:text-slate-300';

    // If no limits defined, return default
    if (min === undefined && max === undefined) return 'text-slate-700 dark:text-slate-300';

    const minOk = min === undefined || val >= min;
    const maxOk = max === undefined || val <= max;

    // Green: Inside Range
    if (minOk && maxOk) return 'text-emerald-600 dark:text-emerald-400';

    // Check Severity
    let isSevere = false;

    // Check Lower Bound Severity
    if (!minOk && min !== undefined) {
      const lowerLimit = min - (Math.abs(min) * 0.10);
      if (val < lowerLimit) isSevere = true;
    }

    // Check Upper Bound Severity
    if (!maxOk && max !== undefined) {
      const upperLimit = max + (Math.abs(max) * 0.10);
      if (val > upperLimit) isSevere = true;
    }

    return isSevere ? 'text-red-600 dark:text-red-400 font-bold' : 'text-amber-500 dark:text-amber-400 font-bold';
  };

  // Define styles for inner container based on status
  let containerStyles = 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 hover:bg-white dark:hover:bg-slate-800 hover:border-blue-200 dark:hover:border-blue-900/50'; // Default

  if (isValidated) containerStyles = 'bg-white dark:bg-slate-800 border-emerald-200 dark:border-emerald-800/50 shadow-sm hover:shadow-emerald-500/10';
  else if (isCompleted) containerStyles = 'bg-white dark:bg-slate-800 border-blue-300 dark:border-blue-800/50 shadow-sm hover:shadow-blue-500/10';
  else if (isRevision) containerStyles = 'bg-white dark:bg-slate-800 border-amber-400 dark:border-amber-800/50 shadow-sm hover:shadow-amber-500/10 border-dashed';
  else if (isPartial) containerStyles = 'bg-white dark:bg-slate-800 border-amber-200 dark:border-amber-800/50 shadow-sm hover:shadow-amber-500/10';
  else if (isIssue) containerStyles = 'bg-white dark:bg-slate-800 border-rose-100 dark:border-rose-900/30 shadow-sm hover:shadow-rose-500/10';

  const renderContent = () => {
    if (isIssue) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center opacity-50">
          <span className="text-xs font-bold text-rose-500 dark:text-rose-400">STOPPED</span>
        </div>
      );
    }

    // Prepare display items with limit metadata if available
    let displayItems: { key: string; val: number; min?: number; max?: number }[] = [];

    if (displayParameters && displayParameters.length > 0) {
      displayItems = displayParameters.map(p => ({
        key: p.name,
        val: record.values ? record.values[p.code] : undefined,
        min: p.min_valid,
        max: p.max_valid
      })).filter(item => item.val !== undefined && item.val !== null) as any;
    } else {
      const targetParams = ['LSF', 'SM', 'AM', 'C3S', 'FCaO', 'R90', 'LW'];
      const availableParams = targetParams.filter(k => record.values && record.values[k] !== undefined);
      const keysToShow = availableParams.length > 0 ? availableParams.slice(0, 3) : [];
      displayItems = keysToShow.map(k => ({ key: k, val: record.values[k] }));
    }

    const hasData = displayItems.length > 0;

    if (!hasData && !isPartial && !isCompleted && !isValidated && !isRevision) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center">
          <span className="text-[10px] text-slate-300 dark:text-slate-600 italic">Scheduled</span>
        </div>
      );
    }

    if (isPartial && !hasData) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center">
          <span className="text-[10px] text-amber-500 dark:text-amber-400 font-medium">In Progress</span>
        </div>
      );
    }

    return (
      <div className="mt-2 space-y-1">
        {displayItems.slice(0, 3).map(item => {
          const colorClass = getValueColor(item.val, item.min, item.max);
          return (
            <div key={item.key} className="flex justify-between items-center bg-slate-50/80 dark:bg-slate-900/50 rounded px-1.5 py-0.5 transition-colors">
              <span className="text-[9px] font-bold text-slate-400 dark:text-slate-500">{item.key}</span>
              <span className={`text-[10px] font-bold font-mono ${colorClass}`}>{item.val.toFixed(2)}</span>
            </div>
          );
        })}
        <div className="text-xs font-mono text-center text-slate-600 dark:text-slate-500 mt-2">
          {Object.keys(record.values)[0]}: {Object.values(record.values)[0]}
        </div>
      </div>
    );
  };

  return (
    <div
      onClick={onClick}
      className={`
        relative flex-shrink-0 w-28 rounded-xl cursor-pointer
        transition-all duration-300 ease-out
        hover:-translate-y-1 hover:shadow-xl
        group
      `}
    >
      {/* Pulsing Ring Overlay */}
      {isCurrent && (
        <div className="absolute inset-0 rounded-xl ring-2 ring-blue-500 ring-offset-1 animate-pulse z-20 pointer-events-none" />
      )}

      {/* Inner Content Container */}
      <div className={`
        relative w-full h-full p-2.5 rounded-xl overflow-hidden border flex flex-col min-h-[100px]
        ${containerStyles}
      `}>
        {/* Background Glow Effect */}
        <div className="absolute -top-10 -right-10 w-24 h-24 bg-gradient-to-br from-blue-500/0 to-blue-500/0 group-hover:from-blue-500/5 group-hover:to-purple-500/5 rounded-full blur-2xl transition-all duration-500" />

        <div className="flex justify-between items-center mb-1 relative z-10">
          <span className={`text-[10px] font-bold ${isCurrent ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'}`}>{time}</span>
          <StatusIcon />
        </div>

        <div className="relative z-10 flex-1 flex flex-col justify-center">
          {renderContent()}
        </div>
      </div>
    </div>
  );
};
