import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviderRegistry, ProviderContractError, resolveConfiguredModel, SUPPORTED_LLM_PROVIDERS } from '../../shared/smartAssistant/providers.ts';
import type { ApprovedModel } from '../../shared/smartAssistant/providers.ts';

const openaiFixture: ApprovedModel = {
  provider: 'openai', modelId: 'fixture-model', toolCalling: true, structuredOutput: true,
  verification: { stage: 'staging', checkedAt: '2026-10-02T00:00:00Z', reference: 'test-fixture-only' },
};

test('registry exposes native and compatible providers but no invented live model default', () => {
  assert.deepEqual(SUPPORTED_LLM_PROVIDERS, ['openai', 'gemini', 'openrouter', 'sumopod', 'groq', '9router', 'custom']);
  const registry = createProviderRegistry();
  assert.deepEqual(registry.listModels('openai'), []);
  assert.throws(() => registry.resolve('openai', 'latest'), (error: unknown) => error instanceof ProviderContractError && error.code === 'UNSUPPORTED_MODEL');
  assert.throws(() => resolveConfiguredModel({ provider: 'openai', modelId: null }, registry), /PROVIDER_NOT_CONFIGURED/);
});

test('resolves only exact provider/model pairs with verified required capabilities', () => {
  const registry = createProviderRegistry([openaiFixture]);
  assert.equal(resolveConfiguredModel({ provider: 'openai', modelId: 'fixture-model' }, registry).provider, 'openai');
  assert.throws(() => registry.resolve('gemini', 'fixture-model'), /UNSUPPORTED_MODEL/);
  assert.throws(() => createProviderRegistry([{ ...openaiFixture, toolCalling: false }]), /INVALID_MODEL_CATALOG/);
  assert.throws(() => createProviderRegistry([{ ...openaiFixture, structuredOutput: false }]), /INVALID_MODEL_CATALOG/);
  assert.throws(() => createProviderRegistry([{ ...openaiFixture, verification: { ...openaiFixture.verification, checkedAt: 'invalid' } }]), /INVALID_MODEL_CATALOG/);
  assert.throws(() => createProviderRegistry([openaiFixture, openaiFixture]), /INVALID_MODEL_CATALOG/);
});

test('catalog snapshot cannot be changed by mutating the original input or returned model', () => {
  const input = structuredClone(openaiFixture);
  const registry = createProviderRegistry([input]);
  input.modelId = 'changed';
  input.verification.reference = 'changed';
  assert.equal(registry.resolve('openai', 'fixture-model').verification.reference, 'test-fixture-only');
  assert.equal(Object.isFrozen(registry.models), true);
  assert.equal(Object.isFrozen(registry.models[0]), true);
  assert.equal(Object.isFrozen(registry.models[0].verification), true);
});

test('unsupported providers and unsafe model identifiers are rejected at runtime', () => {
  assert.throws(() => createProviderRegistry([{ ...openaiFixture, provider: 'unknown' as 'openai' }]), /UNSUPPORTED_PROVIDER/);
  assert.throws(() => createProviderRegistry([{ ...openaiFixture, modelId: 'model?key=secret' }]), /INVALID_MODEL_CATALOG/);
  assert.throws(() => createProviderRegistry([{ ...openaiFixture, modelId: ' model' }]), /INVALID_MODEL_CATALOG/);
});
