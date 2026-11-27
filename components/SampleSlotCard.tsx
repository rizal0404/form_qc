
import React from 'react';
import { AnalysisRecord, SampleDefinition, AnalysisParameter } from '../types';
import { Clock, CheckCircle2, Ban, TestTube, ShieldCheck, FileEdit } from 'lucide-react';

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
    if (isValidated) return <ShieldCheck size={16} className="text-emerald-500 dark:text-emerald-400" aria-hidden="true" />;
    if (isCompleted) return <CheckCircle2 size={16} className="text-blue-500 dark:text-blue-400" aria-hidden="true" />;
    if (isRevision) return <FileEdit size={16} className="text-amber-600 dark:text-amber-500" aria-hidden="true" />;
    if (isPartial) return <TestTube size={16} className="text-amber-500 dark:text-amber-400" aria-hidden="true" />;
    if (isIssue) return <Ban size={16} className="text-rose-500 dark:text-rose-400" aria-hidden="true" />;
    return <Clock size={16} className="text-slate-300 dark:text-slate-600" aria-hidden="true" />;
  };

  const statusLabel = isValidated ? 'Tervalidasi' : isCompleted ? 'Selesai' : isRevision ? 'Revisi'
    : isPartial ? 'Dalam proses' : isIssue ? 'Plant stop' : 'Terjadwal';

  const fields = displayParameters?.length
    ? displayParameters.map(({ name, code, min_valid, max_valid }) => ({ name, code, min: min_valid, max: max_valid }))
    : ['LSF', 'SM', 'AM', 'C3S', 'FCaO', 'R90', 'LW'].map(code => ({ name: code, code, min: undefined, max: undefined }));
  const readings = isIssue ? [] : fields.flatMap(({ name, code, min, max }) => {
    const value = record.values?.[code];
    if (typeof value !== 'number' || !Number.isFinite(value)) return [];
    const outside = (min != null && value < min) || (max != null && value > max);
    const severe = (min != null && value < min - Math.abs(min) * 0.1)
      || (max != null && value > max + Math.abs(max) * 0.1);
    return [{ name, code, value, outside, severe }];
  }).slice(0, 3);

  return (
    <button type="button" onClick={onClick} className="qc-entry-slot" data-current={isCurrent || undefined}
      data-status={status} aria-haspopup="dialog" aria-label={sampleDef.name + ', ' + time + ', ' + statusLabel}>
      <span className="qc-slot-time"><time dateTime={record.scheduled_time}>{time}</time><StatusIcon /></span>
      <span className="qc-slot-status">{statusLabel}</span>
      <span className="qc-slot-values">
        {readings.map(({ name, code, value, outside, severe }) => (
          <span key={code} className="qc-slot-value">
            <span className="qc-slot-key">{name}</span>
            <span className="qc-slot-number" data-outside={outside || undefined}
              title={outside ? (severe ? 'Jauh di luar batas valid' : 'Di luar batas valid') : undefined}>
              {outside && <span aria-hidden="true">{severe ? '!! ' : '! '}</span>}{value.toFixed(2)}
            </span>
          </span>
        ))}
      </span>
    </button>
  );
};
