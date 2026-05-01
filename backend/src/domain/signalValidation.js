import { randomUUID } from 'crypto';
import { Severity } from './severity.js';

const componentTypes = new Set(['API', 'MCP_HOST', 'CACHE', 'QUEUE', 'RDBMS', 'NOSQL']);
const severities = new Set(Object.values(Severity));

export function normalizeSignal(input = {}) {
  const errors = [];
  const componentId = String(input.component_id || input.componentId || '').trim();
  const componentType = String(input.component_type || input.componentType || '').trim().toUpperCase();

  if (!componentId) {
    errors.push('component_id is required');
  }
  if (!componentTypes.has(componentType)) {
    errors.push(`component_type must be one of ${Array.from(componentTypes).join(', ')}`);
  }

  let receivedAt = input.received_at || input.timestamp || new Date().toISOString();
  const parsedReceivedAt = new Date(receivedAt);
  if (Number.isNaN(parsedReceivedAt.getTime())) {
    errors.push('received_at must be a valid date-time value');
    receivedAt = new Date().toISOString();
  } else {
    receivedAt = parsedReceivedAt.toISOString();
  }

  let severity = input.severity ? String(input.severity).toUpperCase() : undefined;
  if (severity && !severities.has(severity)) {
    errors.push(`severity must be one of ${Array.from(severities).join(', ')}`);
  }

  if (errors.length > 0) {
    const error = new Error(errors.join('; '));
    error.statusCode = 400;
    throw error;
  }

  return {
    signal_id: String(input.signal_id || input.signalId || randomUUID()),
    component_id: componentId,
    component_type: componentType,
    severity,
    received_at: receivedAt,
    event_type: input.event_type || input.eventType || 'ERROR',
    message: input.message || 'component failure signal',
    payload: input.payload || {},
    source: input.source || 'unknown',
    trace_id: input.trace_id || input.traceId || null
  };
}

export function normalizeSignalBatch(body, maxBatchSize) {
  const candidate = Array.isArray(body) ? body : body?.signals || [body];
  if (!Array.isArray(candidate)) {
    const error = new Error('request body must be a signal object or an array of signals');
    error.statusCode = 400;
    throw error;
  }
  if (candidate.length === 0) {
    const error = new Error('at least one signal is required');
    error.statusCode = 400;
    throw error;
  }
  if (candidate.length > maxBatchSize) {
    const error = new Error(`batch size exceeds ${maxBatchSize}`);
    error.statusCode = 413;
    throw error;
  }
  return candidate.map(normalizeSignal);
}
