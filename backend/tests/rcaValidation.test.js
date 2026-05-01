import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateMttrSeconds, validateRca } from '../src/domain/rcaValidation.js';
import { assertValidTransition, WorkItemStatus } from '../src/domain/workItemState.js';

test('RCA validation rejects missing mandatory fields', () => {
  const result = validateRca({
    start_time: '2026-04-30T10:00:00.000Z',
    end_time: '2026-04-30T10:15:00.000Z'
  });

  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /category is required/);
  assert.match(result.errors.join(' '), /fix_applied is required/);
  assert.match(result.errors.join(' '), /prevention_steps is required/);
});

test('RCA validation calculates MTTR in seconds', () => {
  const result = validateRca({
    start_time: '2026-04-30T10:00:00.000Z',
    end_time: '2026-04-30T10:15:30.000Z',
    category: 'Database saturation',
    fix_applied: 'Promoted replica',
    prevention_steps: 'Add connection pool alarms',
    submitted_by: 'sre'
  });

  assert.equal(result.valid, true);
  assert.equal(result.normalized.mttr_seconds, 930);
});

test('MTTR calculation rejects inverted timestamps', () => {
  assert.throws(
    () => calculateMttrSeconds('2026-04-30T10:15:00.000Z', '2026-04-30T10:00:00.000Z'),
    /end_time must be greater/
  );
});

test('state pattern prevents closing without complete RCA', () => {
  assert.throws(
    () => assertValidTransition(WorkItemStatus.RESOLVED, WorkItemStatus.CLOSED, { rca: null }),
    /complete RCA/
  );
});

test('state pattern allows closing with complete RCA', () => {
  assert.doesNotThrow(() => assertValidTransition(WorkItemStatus.RESOLVED, WorkItemStatus.CLOSED, {
    rca: {
      start_time: '2026-04-30T10:00:00.000Z',
      end_time: '2026-04-30T10:15:00.000Z',
      category: 'Database saturation',
      fix_applied: 'Promoted replica',
      prevention_steps: 'Add connection pool alarms'
    }
  }));
});

test('state pattern rejects illegal lifecycle jumps', () => {
  assert.throws(
    () => assertValidTransition(WorkItemStatus.OPEN, WorkItemStatus.CLOSED, {
      rca: {
        start_time: '2026-04-30T10:00:00.000Z',
        end_time: '2026-04-30T10:15:00.000Z',
        category: 'Database saturation',
        fix_applied: 'Promoted replica',
        prevention_steps: 'Add connection pool alarms'
      }
    }),
    /cannot transition/
  );
});
