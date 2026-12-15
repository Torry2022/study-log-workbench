import test from 'node:test';
import assert from 'node:assert/strict';
import { aiSettingsAccess, aiSettingsState, validAiEndpoint } from '../lib/ai-settings-form.ts';

const saved = {
  hasEndpoint: true, provider: 'custom', model: 'model-a', lightModel: 'small',
  contextWindowTokens: '150000', thinking: '',
};
const initial = { provider: 'custom', endpoint: '', keyChanged: false, model: 'model-a', lightModel: 'small' };
const state = overrides => aiSettingsState(saved, { ...initial, ...overrides });

test('reverting the target restores the saved context window without a pending change', () => {
  assert.deepEqual(state({ model: 'model-b' }), { dirty: true, capacity: '' });
  assert.deepEqual(state({ endpoint: 'https://example.invalid/chat' }), { dirty: true, capacity: '' });
  assert.deepEqual(state({ model: ' model-a ', lightModel: 'small ' }), { dirty: false, capacity: '150000' });
  assert.deepEqual(state({ model: 'model-b', contextWindowTokens: '160000' }), { dirty: true, capacity: '160000' });
  assert.deepEqual(state({ contextWindowTokens: '' }), { dirty: true, capacity: '' });
  assert.equal(state({ contextWindowTokens: '150000' }).dirty, false);
});

test('key, provider and auxiliary settings count only when they actually change', () => {
  for (const change of [{ keyChanged: true }, { provider: 'deepseek' }, { lightModel: '' }, { thinking: 'low' }]) {
    assert.equal(state(change).dirty, true);
  }
  const blank = { hasEndpoint: false, provider: 'custom', model: '', lightModel: '', contextWindowTokens: '' };
  assert.equal(aiSettingsState(blank, { ...initial, provider: 'deepseek', model: '', lightModel: '' }).dirty, false);
});

test('only the local form accepts HTTP endpoints and neither form accepts embedded credentials', () => {
  for (const local of [true, false]) {
    assert.ok(validAiEndpoint('https://example.invalid/v1/chat?version=1', local));
    assert.equal(validAiEndpoint('http://localhost:9000/chat', local), local);
    for (const url of ['example.invalid', 'https://', 'https://user:pass@example.invalid', 'https://example.invalid#part',
      'https://example.invalid/ space', 'https://example.invalid\\chat', 'ftp://example.invalid']) {
      assert.equal(validAiEndpoint(url, local), false);
    }
  }
});

test('feature actions reflect verified AI settings permissions and the reauthentication requirement', () => {
  const ai = { protocolVersion: 1, readable: true, writable: true, reauthRequired: true, reason: 'enabled' };
  assert.equal(aiSettingsAccess(ai), 'edit');
  assert.equal(aiSettingsAccess({ ...ai, writable: false }), 'view');
  assert.equal(aiSettingsAccess({ ...ai, reauthRequired: false }), 'view');
  for (const value of [undefined, { ...ai, protocolVersion: 2 }, { ...ai, readable: false }, { ...ai, reason: undefined }]) {
    assert.equal(aiSettingsAccess(value), '');
  }
});
