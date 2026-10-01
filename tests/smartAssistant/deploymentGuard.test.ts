import assert from 'node:assert/strict';
import test from 'node:test';
import { assertPreviewDeploymentTarget, SMART_ASSISTANT_DEVELOPMENT_BRANCH } from '../../scripts/smartAssistant/assertPreviewTarget.mjs';

test('allows local builds and the named Git-backed Vercel Preview', () => {
  assert.equal(assertPreviewDeploymentTarget({}), 'local');
  assert.equal(assertPreviewDeploymentTarget({
    VERCEL: '1', VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: SMART_ASSISTANT_DEVELOPMENT_BRANCH,
  }), 'preview');
});

test('blocks Production even if the development branch is accidentally tracked as production', () => {
  assert.throws(() => assertPreviewDeploymentTarget({
    VERCEL: '1', VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: SMART_ASSISTANT_DEVELOPMENT_BRANCH,
  }), /Production is blocked/);
  assert.throws(() => assertPreviewDeploymentTarget({
    VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'main',
  }), /Production is blocked/);
});

test('fails closed for missing environment, unknown branch, or manual unlinked deployment', () => {
  assert.throws(() => assertPreviewDeploymentTarget({ VERCEL: '1' }), /Production is blocked/);
  assert.throws(() => assertPreviewDeploymentTarget({ VERCEL_ENV: 'preview' }), /requires Git branch/);
  assert.throws(() => assertPreviewDeploymentTarget({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'main' }), /requires Git branch/);
});
