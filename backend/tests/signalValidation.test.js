import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSignal, normalizeSignalBatch } from '../src/domain/signalValidation.js';

test('normalizes a valid signal with defaults', () => {
  const signal = normalizeSignal({
    component_id: 'CACHE_CLUSTER_01',
    component_type: 'cache',
    message: 'cache latency spike'
  });

  assert.equal(signal.component_type, 'CACHE');
  assert.equal(signal.event_type, 'ERROR');
  assert.equal(signal.source, 'unknown');
  assert.ok(signal.signal_id);
  assert.ok(signal.received_at);
});

test('rejects unsupported component types', () => {
  assert.throws(() => normalizeSignal({
    component_id: 'EDGE_01',
    component_type: 'CDN'
  }), /component_type must be one of/);
});

test('enforces configured batch size', () => {
  assert.throws(() => normalizeSignalBatch({
    signals: [
      { component_id: 'API_01', component_type: 'API' },
      { component_id: 'API_02', component_type: 'API' }
    ]
  }, 1), /batch size exceeds 1/);
});
