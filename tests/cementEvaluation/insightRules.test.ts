import assert from 'node:assert/strict';
import test from 'node:test';
import type { EvaluatedValue } from '../../types';
import {
  buildCementInsight,
  INSIGHT_RULE_IDS,
} from '../../services/domain/cementEvaluation';

const value = (
  overrides: Partial<EvaluatedValue>,
): EvaluatedValue => ({
  value: 160,
  unit: 'kg/cm2',
  targetMin: 150,
  targetMax: null,
  state: 'AVAILABLE',
  severity: 'OK',
  ...overrides,
});

test('golden insight reports a target miss without claiming causation', () => {
  const insight = buildCementInsight({
    productionDate: '2026-07-20',
    outcomes: {
      KT3D: value({
        value: 145,
        severity: 'FAIL',
      }),
    },
    dataQuality: {
      completenessPct: 100,
      sourceStates: {
        CEMENT_QC: 'COMPLETE',
        CEMENT_QA: 'COMPLETE',
        FEEDER: 'COMPLETE',
        XRD: 'AVAILABLE',
      },
      warnings: [],
    },
    xrd: {
      method: 'WEIGHTED_WINDOW',
      candidateDates: ['2026-07-20', '2026-07-19', '2026-07-18'],
      confidence: 'HIGH',
    },
  });

  assert.equal(insight.severity, 'FAIL');
  assert.equal(insight.confidence, 'HIGH');
  assert.equal(
    insight.summary,
    'KT3D di luar target (145 kg/cm2). Arah dan threshold kandidat driver belum disetujui process owner; tidak ada klaim sebab-akibat.',
  );
  assert.deepEqual(insight.ruleIds, [INSIGHT_RULE_IDS.targetFail]);
  assert.deepEqual(insight.evidence[0], {
    ruleId: INSIGHT_RULE_IDS.targetFail,
    canonicalCode: 'KT3D',
    observedValue: 145,
    referenceMin: 150,
    referenceMax: null,
    sourceDate: '2026-07-20',
    relation: 'BELOW',
  });
});

test('missing target and weak coverage prevent a PASS and downgrade confidence', () => {
  const insight = buildCementInsight({
    productionDate: '2026-07-20',
    outcomes: {
      KT3D: value({
        targetMin: null,
        state: 'NO_TARGET',
        severity: 'UNKNOWN',
      }),
    },
    dataQuality: {
      completenessPct: 50,
      sourceStates: {
        CEMENT_QC: 'COMPLETE',
        CEMENT_QA: 'COMPLETE',
        FEEDER: 'PARTIAL',
        XRD: 'SOURCE_STALE',
      },
      warnings: ['Data feeder tidak lengkap.', 'Kandidat XRD tidak tersedia.'],
    },
    xrd: {
      method: 'CANDIDATE_WINDOW',
      candidateDates: ['2026-07-20', '2026-07-19', '2026-07-18'],
      confidence: 'LOW',
    },
  });

  assert.equal(insight.severity, 'UNKNOWN');
  assert.equal(insight.confidence, 'LOW');
  assert.match(insight.summary, /target approved belum ada/);
  assert.match(insight.summary, /Coverage sumber 50%/);
  assert.match(insight.summary, /tidak diperlakukan sebagai clinker efektif tunggal/);
  assert.ok(insight.ruleIds.includes(INSIGHT_RULE_IDS.noTarget));
  assert.ok(insight.ruleIds.includes(INSIGHT_RULE_IDS.lowCoverage));
  assert.ok(insight.ruleIds.includes(INSIGHT_RULE_IDS.xrdLowConfidence));
});

test('pending maturity is informational and never rendered as failure', () => {
  const insight = buildCementInsight({
    productionDate: '2026-07-20',
    outcomes: {
      KT7D: value({
        value: null,
        state: 'PENDING_NOT_MATURE',
        severity: 'INFO',
        dueDate: '2026-07-27',
      }),
    },
    dataQuality: {
      completenessPct: 100,
      sourceStates: {
        CEMENT_QC: 'COMPLETE',
        CEMENT_QA: 'COMPLETE',
        FEEDER: 'COMPLETE',
        XRD: 'AVAILABLE',
      },
      warnings: [],
    },
    xrd: {
      method: 'WEIGHTED_WINDOW',
      candidateDates: ['2026-07-20', '2026-07-19', '2026-07-18'],
      confidence: 'HIGH',
    },
  });

  assert.equal(insight.severity, 'INFO');
  assert.equal(insight.summary, 'KT7D belum jatuh tempo sampai 2026-07-27.');
  assert.equal(insight.evidence.length, 0);
});
