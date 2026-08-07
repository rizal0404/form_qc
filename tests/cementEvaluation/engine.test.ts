import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  BuildCementEvaluationRowsInput,
  CementEvaluationParameterMapping,
  CementEvaluationProfile,
  CementEvaluationTarget,
} from '../../types';
import {
  aggregateDaily,
  buildEvaluationRows,
} from '../../services/domain/cementEvaluation';
import {
  buildEvaluationRows as buildServerEvaluationRows,
} from '../../server/src/services/cementEvaluationEngine';

const profile: CementEvaluationProfile = {
  id: 'profile-cm552',
  cementSampleId: 'sample-cm552',
  cementSampleName: 'CM 552 PCC',
  qaUnit: 'CM 552 PCC',
  xrdSampleId: 'sample-xrd',
  timezoneOverride: null,
  xrdLagMethod: 'CANDIDATE_WINDOW',
  xrdLagConfig: {
    candidateDayOffsets: [0, -1, -2],
    confidence: 'LOW',
  },
  isActive: true,
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
};

const mapping = (
  input: Partial<CementEvaluationParameterMapping> &
    Pick<
      CementEvaluationParameterMapping,
      'id' | 'sourceType' | 'sourceRole' | 'sourceSampleId' | 'sourceField' |
      'sourceParameter' | 'canonicalCode'
    >,
): CementEvaluationParameterMapping => ({
  profileId: profile.id,
  displayName: input.canonicalCode,
  unit: '%',
  conversionFactor: 1,
  aggregationMethod: 'MEAN',
  validMin: null,
  validMax: null,
  includeZero: true,
  isActive: true,
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  ...input,
});

const parameterMap: CementEvaluationParameterMapping[] = [
  mapping({
    id: 'qc-h2o',
    sourceType: 'CEMENT_QC',
    sourceRole: 'CEMENT',
    sourceSampleId: 'sample-cm552',
    sourceField: 'values',
    sourceParameter: 'H2O',
    canonicalCode: 'H2O_CEMENT',
  }),
  mapping({
    id: 'qa-kt3',
    sourceType: 'CEMENT_QA',
    sourceRole: 'CEMENT',
    sourceSampleId: null,
    sourceField: 'lab_results',
    sourceParameter: 'Kuat Tekan 3 Hari',
    canonicalCode: 'KT3D',
    unit: 'kg/cm2',
  }),
  mapping({
    id: 'qa-kt7',
    sourceType: 'CEMENT_QA',
    sourceRole: 'CEMENT',
    sourceSampleId: null,
    sourceField: 'lab_results',
    sourceParameter: 'Kuat Tekan 7 Hari',
    canonicalCode: 'KT7D',
    unit: 'kg/cm2',
  }),
  mapping({
    id: 'qa-setting',
    sourceType: 'CEMENT_QA',
    sourceRole: 'CEMENT',
    sourceSampleId: null,
    sourceField: 'lab_results',
    sourceParameter: 'Setting Awal',
    canonicalCode: 'SET_AWAL',
    unit: 'minute',
  }),
  mapping({
    id: 'feeder-clinker',
    sourceType: 'FEEDER',
    sourceRole: 'CLINKER',
    sourceSampleId: 'sample-clinker',
    sourceField: 'production_values',
    sourceParameter: 'persCL',
    canonicalCode: 'CLINKER_PCT',
  }),
  mapping({
    id: 'xrd-c3s',
    sourceType: 'XRD',
    sourceRole: 'CLINKER',
    sourceSampleId: 'sample-xrd',
    sourceField: 'values',
    sourceParameter: 'C3S',
    canonicalCode: 'XRD_C3S',
  }),
];

const targets: CementEvaluationTarget[] = [
  {
    id: 'target-kt3',
    cementSampleId: profile.cementSampleId,
    canonicalCode: 'KT3D',
    minValue: 150,
    maxValue: null,
    nominalValue: null,
    warnMin: 155,
    warnMax: null,
    unit: 'kg/cm2',
    effectiveFrom: '2026-01-01',
    effectiveTo: null,
    specificationRef: 'SPEC-TEST-ONLY',
    approvalStatus: 'APPROVED',
  },
];

const buildInput: BuildCementEvaluationRowsInput = {
  profile,
  parameterMap,
  targets,
  analysisRecords: [
    {
      sample_definition_id: 'sample-cm552',
      scheduled_time: '2026-07-20T00:10:00+08:00',
      values: { H2O: 0 },
      production_values: {},
      updated_at: '2026-07-20T00:15:00+08:00',
      created_at: '2026-07-20T00:15:00+08:00',
    } as BuildCementEvaluationRowsInput['analysisRecords'][number] & {
      created_at: string;
    },
    {
      sample_definition_id: 'sample-clinker',
      scheduled_time: '2026-07-20T01:00:00+08:00',
      values: {},
      production_values: { persCL: 72 },
      updated_at: '2026-07-20T01:05:00+08:00',
      created_at: '2026-07-20T01:05:00+08:00',
    } as BuildCementEvaluationRowsInput['analysisRecords'][number] & {
      created_at: string;
    },
    {
      sample_definition_id: 'sample-xrd',
      scheduled_time: '2026-07-19T02:00:00+08:00',
      values: { C3S: 56 },
      production_values: {},
      updated_at: '2026-07-19T02:05:00+08:00',
      created_at: '2026-07-19T02:05:00+08:00',
    } as BuildCementEvaluationRowsInput['analysisRecords'][number] & {
      created_at: string;
    },
  ],
  labResults: [
    {
      date: '2026-07-20',
      unit: profile.qaUnit,
      parameter_uji: 'Kuat Tekan 3 Hari',
      value: 158,
      imported_at: '2026-07-24T08:00:00+08:00',
    },
    {
      date: '2026-07-20',
      unit: profile.qaUnit,
      parameter_uji: 'Setting Awal',
      value: 125,
      imported_at: '2026-07-24T08:00:00+08:00',
    },
  ],
  timeSettings: {
    timezone: 'Asia/Makassar',
    day_changeover_time: '00:00',
  },
  startDate: '2026-07-20',
  endDate: '2026-07-20',
  dataAsOf: '2026-07-24T09:00:00+08:00',
};

test('evaluation engine emits one auditable row with maturity, no-target, zero, feeder, and XRD candidates', () => {
  const [row] = buildEvaluationRows(buildInput);

  assert.equal(row.key, '2026-07-20:sample-cm552');
  assert.equal(row.cementQc.H2O_CEMENT.value, 0);
  assert.equal(row.cementQc.H2O_CEMENT.state, 'AVAILABLE');
  assert.equal(row.outcomes.KT3D.severity, 'OK');
  assert.equal(row.outcomes.KT7D.state, 'PENDING_NOT_MATURE');
  assert.equal(row.outcomes.KT7D.dueDate, '2026-07-27');
  assert.equal(row.outcomes.SET_AWAL.state, 'NO_TARGET');
  assert.equal(row.feeders.CLINKER_PCT.value, 72);
  assert.deepEqual(row.xrd.candidateDates, [
    '2026-07-20',
    '2026-07-19',
    '2026-07-18',
  ]);
  assert.equal(row.xrd.candidates?.[1].values.XRD_C3S.value, 56);
  assert.equal(row.xrd.values.XRD_C3S, undefined);
  assert.equal(row.dataQuality.completenessPct, 100);
});

test('REST server engine preserves provider-neutral states and values', () => {
  const [directRow] = buildEvaluationRows(buildInput);
  const [serverRow] = buildServerEvaluationRows({
    ...buildInput,
    analysisRecords: buildInput.analysisRecords.map(record => ({
      ...record,
      created_at: (record as any).created_at,
    })),
  });

  assert.deepEqual(
    {
      h2o: serverRow.cementQc.H2O_CEMENT,
      kt3: serverRow.outcomes.KT3D,
      kt7: serverRow.outcomes.KT7D,
      setting: serverRow.outcomes.SET_AWAL,
      feeder: serverRow.feeders.CLINKER_PCT,
      xrdDates: serverRow.xrd.candidateDates,
      xrdD1: serverRow.xrd.candidates[1].values.XRD_C3S,
      completeness: serverRow.dataQuality.completenessPct,
      insight: serverRow.insight,
    },
    {
      h2o: directRow.cementQc.H2O_CEMENT,
      kt3: directRow.outcomes.KT3D,
      kt7: directRow.outcomes.KT7D,
      setting: directRow.outcomes.SET_AWAL,
      feeder: directRow.feeders.CLINKER_PCT,
      xrdDates: directRow.xrd.candidateDates,
      xrdD1: directRow.xrd.candidates?.[1].values.XRD_C3S,
      completeness: directRow.dataQuality.completenessPct,
      insight: directRow.insight,
    },
  );
});

test('profile without an XRD source excludes XRD from completeness and insight', () => {
  const noXrdProfile: CementEvaluationProfile = {
    ...profile,
    id: 'profile-no-xrd',
    cementSampleId: 'sample-no-xrd',
    cementSampleName: 'CM 2 PCC',
    qaUnit: 'CM 2 PCC',
    xrdSampleId: null,
    xrdLagMethod: 'NONE',
    xrdLagConfig: {
      candidateDayOffsets: [],
      confidence: 'NONE',
    },
  };
  const noXrdParameterMap = parameterMap
    .filter(item => item.sourceType !== 'XRD')
    .map(item => ({
      ...item,
      profileId: noXrdProfile.id,
      sourceSampleId:
        item.sourceType === 'CEMENT_QC'
          ? noXrdProfile.cementSampleId
          : item.sourceSampleId,
    }));
  const noXrdInput: BuildCementEvaluationRowsInput = {
    ...buildInput,
    profile: noXrdProfile,
    parameterMap: noXrdParameterMap,
    targets: [],
    analysisRecords: buildInput.analysisRecords
      .filter(record => record.sample_definition_id !== 'sample-xrd')
      .map(record => ({
        ...record,
        sample_definition_id:
          record.sample_definition_id === profile.cementSampleId
            ? noXrdProfile.cementSampleId
            : record.sample_definition_id,
      })),
    labResults: buildInput.labResults.map(result => ({
      ...result,
      unit: noXrdProfile.qaUnit,
    })),
  };

  const [directRow] = buildEvaluationRows(noXrdInput);
  const [serverRow] = buildServerEvaluationRows(noXrdInput);

  for (const row of [directRow, serverRow]) {
    assert.deepEqual(row.xrd.candidateDates, []);
    assert.deepEqual(row.xrd.candidates, []);
    assert.equal(row.xrd.confidence, 'NONE');
    assert.equal(row.dataQuality.completenessPct, 100);
    assert.equal(row.dataQuality.sourceStates.XRD, 'NOT_APPLICABLE');
    assert.ok(!row.dataQuality.warnings.includes('Kandidat XRD tidak tersedia.'));
    assert.ok(!row.insight.summary.includes('XRD masih berupa kandidat'));
  }
});

test('daily aggregation honors configured LAST, SUM, MIN, and MAX methods', () => {
  const records = [
    {
      scheduled_time: '2026-07-20T02:00:00+08:00',
      values: { P: 3 },
    },
    {
      scheduled_time: '2026-07-20T01:00:00+08:00',
      values: { P: 1 },
    },
  ];
  const settings = {
    timezone: 'Asia/Makassar',
    day_changeover_time: '00:00',
  };

  for (const [method, expected] of [
    ['MEAN', 2],
    ['LAST', 3],
    ['SUM', 4],
    ['MIN', 1],
    ['MAX', 3],
  ] as const) {
    const result = aggregateDaily(records, {
      timeSettings: settings,
      rules: { values: { P: { aggregationMethod: method } } },
    });
    assert.equal(result.days[0].values.P.value, expected, method);
  }
});

test('PSD is daily optional evidence with provider-parity mean/count and provenance', () => {
  const psdMapping = mapping({
    id: 'psd-dx50',
    sourceType: 'PSD',
    sourceRole: 'CEMENT',
    sourceSampleId: profile.cementSampleId,
    sourceField: 'psd_metrics',
    sourceParameter: 'dx50Um',
    canonicalCode: 'PSD_DX50',
    unit: 'µm',
  });
  const psdRecords = [
    {
      id: 'psd-1',
      cementSampleId: profile.cementSampleId,
      sampleDate: '2026-07-20',
      metrics: { dx50Um: 10 },
      resultSizes: {} as any,
      validationIssues: [],
      sourceSampleName: 'PCC FM 5.52/1 20/07',
      sourceWorkbookName: 'PSD JULI.xlsx',
      updatedAt: '2026-07-20T08:00:00+08:00',
    },
    {
      id: 'psd-2',
      cementSampleId: profile.cementSampleId,
      sampleDate: '2026-07-20',
      metrics: { dx50Um: 14 },
      resultSizes: {} as any,
      validationIssues: [{ code: 'CONTEXT_VALUE_MISSING', severity: 'WARNING', message: 'context pending' }] as any,
      sourceSampleName: 'PCC FM 5.52/2 20/07',
      sourceWorkbookName: 'PSD JULI.xlsx',
      updatedAt: '2026-07-20T09:00:00+08:00',
    },
  ];
  const input = {
    ...buildInput,
    parameterMap: [...parameterMap, psdMapping],
    psdRecords,
  };

  const [directRow] = buildEvaluationRows(input);
  const [serverRow] = buildServerEvaluationRows(input);
  for (const row of [directRow, serverRow]) {
    assert.equal(row.psd.PSD_DX50.value, 12);
    assert.equal(row.psd.PSD_DX50.validCount, 2);
    assert.equal(row.psd.PSD_DX50.totalCount, 2);
    assert.equal(row.dataQuality.sourceStates.PSD, 'COMPLETE');
    assert.equal(row.dataQuality.completenessPct, 100);
    assert.equal(row.outcomes.KT3D.severity, 'OK');
    assert.equal(row.psdProvenance.recordCount, 2);
    assert.deepEqual(row.psdProvenance.recordIds, ['psd-1', 'psd-2']);
    assert.match(row.dataQuality.warnings.join(' '), /validation warning/);
  }

  const [missingRow] = buildEvaluationRows({ ...input, psdRecords: [] });
  assert.equal(missingRow.psd.PSD_DX50.state, 'SOURCE_STALE');
  assert.equal(missingRow.dataQuality.sourceStates.PSD, 'SOURCE_STALE');
  assert.equal(missingRow.dataQuality.completenessPct, 100);
  assert.equal(missingRow.outcomes.KT3D.severity, directRow.outcomes.KT3D.severity);
  assert.match(missingRow.dataQuality.warnings.join(' '), /outcome tidak berubah/);

  const [notApplicableRow] = buildEvaluationRows(buildInput);
  assert.equal(notApplicableRow.dataQuality.sourceStates.PSD, 'NOT_APPLICABLE');
});
