import type {
  CementEvaluationRow,
  DailyAggregationRecord,
  TimeSettings,
} from '../../../types';

export interface SyntheticCementEvaluationFixture {
  name: 'CM552' | 'CM553';
  timeSettings: TimeSettings;
  records: DailyAggregationRecord[];
  qaObservations: Array<{
    date: string;
    unit: string;
    sourceParameter: string;
    value: number | null;
  }>;
  expectedRow: CementEvaluationRow;
}

const availableValue = (
  value: number,
  unit: string | null,
  validCount = 1,
  totalCount = validCount,
) => ({
  value,
  unit,
  targetMin: null,
  targetMax: null,
  state: 'AVAILABLE' as const,
  severity: 'UNKNOWN' as const,
  validCount,
  totalCount,
  excludedCount: totalCount - validCount,
});

export const SYNTHETIC_CEMENT_EVALUATION_FIXTURES: SyntheticCementEvaluationFixture[] = [
  {
    name: 'CM552',
    timeSettings: {
      timezone: 'Asia/Makassar',
      day_changeover_time: '00:00',
    },
    records: [
      {
        id: 'cm552-qc-1',
        scheduled_time: '2026-07-20T00:00:00+08:00',
        values: { Blaine: 3900, H2O: 0 },
        production_values: { persCL: 72 },
        updated_at: '2026-07-20T00:10:00+08:00',
      },
      {
        id: 'cm552-qc-2',
        scheduled_time: '2026-07-20T02:00:00+08:00',
        values: { Blaine: 3920, H2O: 0.2 },
        production_values: { persCL: 74 },
        updated_at: '2026-07-20T02:10:00+08:00',
      },
    ],
    qaObservations: [
      {
        date: '2026-07-20',
        unit: 'CM 552 PCC',
        sourceParameter: 'NC ( % )',
        value: 26.4,
      },
    ],
    expectedRow: {
      key: '2026-07-20:cm552-synthetic',
      productionDate: '2026-07-20',
      cementSampleId: 'cm552-synthetic',
      cementSampleName: 'CM 552 PCC',
      outcomes: {
        KT3D: {
          ...availableValue(158, null),
          targetMin: 150,
          state: 'AVAILABLE',
          severity: 'OK',
          dueDate: '2026-07-23',
        },
        KT7D: {
          value: null,
          unit: null,
          targetMin: 210,
          targetMax: null,
          state: 'PENDING_NOT_MATURE',
          severity: 'INFO',
          dueDate: '2026-07-27',
        },
      },
      cementQc: {
        H2O_CEMENT: availableValue(0.1, '%', 2, 2),
      },
      cementQa: {
        NC: availableValue(26.4, '%'),
      },
      qaQcDelta: {},
      feeders: {
        CLINKER_C3S: availableValue(57.2, '%', 4, 4),
      },
      psd: {},
      psdProvenance: {
        recordCount: 0,
        recordIds: [],
        sourceSampleNames: [],
        sourceWorkbookNames: [],
        sourceUpdatedAt: null,
      },
      xrd: {
        values: {
          ALITE_M1: availableValue(42.1, '%'),
        },
        method: 'CANDIDATE_WINDOW',
        candidateDates: ['2026-07-20', '2026-07-19', '2026-07-18'],
        weights: null,
        confidence: 'LOW',
      },
      dataQuality: {
        completenessPct: 82,
        sourceStates: {
          CEMENT_QC: 'COMPLETE',
          FEEDER: 'PARTIAL',
          XRD: 'AVAILABLE',
        },
        warnings: ['Gypsum feeder tidak tersedia pada production date ini.'],
      },
      insight: {
        severity: 'INFO',
        summary: 'KT7D belum matang; XRD memakai candidate window dengan confidence rendah.',
        ruleIds: ['MATURITY-KT7D', 'XRD-CANDIDATE-WINDOW'],
        evidence: [
          {
            ruleId: 'MATURITY-KT7D',
            canonicalCode: 'KT7D',
            observedValue: null,
            referenceMin: 210,
            referenceMax: null,
            sourceDate: '2026-07-20',
            relation: 'MISSING',
          },
        ],
      },
      dataAsOf: '2026-07-25T00:00:00.000Z',
    },
  },
  {
    name: 'CM553',
    timeSettings: {
      timezone: 'Asia/Makassar',
      day_changeover_time: '00:00',
    },
    records: [
      {
        id: 'cm553-qc-1',
        scheduled_time: '2026-06-20T01:00:00+08:00',
        values: { SO3: 2.1, FCaO: 0.8 },
        production_values: { persCL: 73 },
        updated_at: '2026-06-20T01:10:00+08:00',
      },
    ],
    qaObservations: [
      {
        date: '2026-06-20',
        unit: 'CM 553 PCC',
        sourceParameter: 'NC',
        value: 26.1,
      },
    ],
    expectedRow: {
      key: '2026-06-20:cm553-synthetic',
      productionDate: '2026-06-20',
      cementSampleId: 'cm553-synthetic',
      cementSampleName: 'CM 553 PCC',
      outcomes: {
        KT28D: {
          ...availableValue(301, null),
          state: 'NO_TARGET',
          severity: 'UNKNOWN',
          dueDate: '2026-07-18',
        },
      },
      cementQc: {
        SO3: availableValue(2.1, '%'),
      },
      cementQa: {
        NC: {
          value: null,
          unit: '%',
          targetMin: null,
          targetMax: null,
          state: 'SOURCE_STALE',
          severity: 'UNKNOWN',
          sourceUpdatedAt: '2026-06-20T00:00:00.000Z',
        },
      },
      qaQcDelta: {},
      feeders: {
        CLINKER_C3S: availableValue(56.8, '%'),
        GY_H2O: {
          value: null,
          unit: '%',
          targetMin: null,
          targetMax: null,
          state: 'SOURCE_STALE',
          severity: 'UNKNOWN',
        },
      },
      psd: {},
      psdProvenance: {
        recordCount: 0,
        recordIds: [],
        sourceSampleNames: [],
        sourceWorkbookNames: [],
        sourceUpdatedAt: null,
      },
      xrd: {
        values: {},
        method: 'CANDIDATE_WINDOW',
        candidateDates: ['2026-06-20', '2026-06-19', '2026-06-18'],
        weights: null,
        confidence: 'LOW',
      },
      dataQuality: {
        completenessPct: 61,
        sourceStates: {
          CEMENT_QA: 'SOURCE_STALE',
          FEEDER: 'PARTIAL',
          XRD: 'SOURCE_STALE',
        },
        warnings: [
          'Target KT28D belum tersedia.',
          'Data QA dan XRD melewati freshness threshold.',
        ],
      },
      insight: {
        severity: 'WARN',
        summary: 'KT28D memiliki nilai tetapi belum mempunyai target; source QA/XRD stale.',
        ruleIds: ['TARGET-MISSING', 'SOURCE-STALE'],
        evidence: [
          {
            ruleId: 'TARGET-MISSING',
            canonicalCode: 'KT28D',
            observedValue: 301,
            referenceMin: null,
            referenceMax: null,
            sourceDate: '2026-06-20',
            relation: 'MISSING',
          },
        ],
      },
      dataAsOf: '2026-07-25T00:00:00.000Z',
    },
  },
];
