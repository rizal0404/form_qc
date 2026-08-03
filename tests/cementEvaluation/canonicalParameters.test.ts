import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalizeParameter } from '../../services/domain/cementEvaluation';

test('QA aliases NC and NC ( % ) resolve to one canonical code', () => {
  assert.equal(
    canonicalizeParameter({
      sourceType: 'CEMENT_QA',
      sourceParameter: 'NC',
    }),
    'NC',
  );
  assert.equal(
    canonicalizeParameter({
      sourceType: 'CEMENT_QA',
      sourceParameter: ' NC ( % ) ',
    }),
    'NC',
  );
});

test('FCaO resolves differently for cement, feeder clinker, and XRD roles', () => {
  assert.equal(
    canonicalizeParameter({
      sourceType: 'CEMENT_QC',
      sourceRole: 'CEMENT',
      sourceParameter: 'FCaO',
    }),
    'FCAO_CEMENT',
  );
  assert.equal(
    canonicalizeParameter({
      sourceType: 'FEEDER',
      sourceRole: 'CLINKER',
      sourceParameter: 'FCaO',
    }),
    'CLINKER_FCAO',
  );
  assert.equal(
    canonicalizeParameter({
      sourceType: 'XRD',
      sourceRole: 'CLINKER',
      sourceParameter: 'FCaO',
    }),
    'XRD_FCAO',
  );
});

test('role-specific feeder mapping does not match the wrong material', () => {
  assert.equal(
    canonicalizeParameter({
      sourceType: 'FEEDER',
      sourceRole: 'LIMESTONE',
      sourceParameter: 'FCaO',
    }),
    null,
  );
});

test('cross-plant report aliases resolve fly ash and clinker moisture', () => {
  assert.equal(
    canonicalizeParameter({
      sourceType: 'CEMENT_QC',
      sourceRole: 'CEMENT',
      sourceParameter: 'FA',
    }),
    'FA_PCT',
  );
  assert.equal(
    canonicalizeParameter({
      sourceType: 'FEEDER',
      sourceRole: 'CLINKER',
      sourceParameter: 'H2O',
    }),
    'CLINKER_H2O',
  );
  assert.equal(
    canonicalizeParameter({
      sourceType: 'FEEDER',
      sourceRole: 'FLY_ASH',
      sourceParameter: 'H2O',
    }),
    'FA_H2O',
  );
});
