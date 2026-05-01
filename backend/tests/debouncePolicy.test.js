import test from 'node:test';
import assert from 'node:assert/strict';
import { DebounceWindowPolicy } from '../src/domain/debouncePolicy.js';

test('debounce policy reuses a work item inside the configured window', () => {
  const policy = new DebounceWindowPolicy(10_000);
  const existing = {
    workItemId: 'wi-1',
    windowStart: '2026-04-30T10:00:00.000Z'
  };

  assert.equal(policy.canReuse(existing, '2026-04-30T10:00:09.999Z'), true);
});

test('debounce policy creates a new work item after the window', () => {
  const policy = new DebounceWindowPolicy(10_000);
  const existing = {
    workItemId: 'wi-1',
    windowStart: '2026-04-30T10:00:00.000Z'
  };

  assert.equal(policy.canReuse(existing, '2026-04-30T10:00:10.000Z'), false);
});

test('debounce policy does not reuse malformed windows', () => {
  const policy = new DebounceWindowPolicy(10_000);
  assert.equal(policy.canReuse({ workItemId: 'wi-1', windowStart: 'bad-date' }, '2026-04-30T10:00:01.000Z'), false);
});
