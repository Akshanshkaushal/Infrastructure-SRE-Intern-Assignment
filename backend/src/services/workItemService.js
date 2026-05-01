import { randomUUID } from 'crypto';
import { query, withTransaction } from '../db/postgres.js';
import { selectAlertingStrategy } from '../domain/alertStrategies.js';
import { validateRca } from '../domain/rcaValidation.js';
import { assertValidTransition, WorkItemStatus } from '../domain/workItemState.js';
import { upsertDashboardWorkItem, removeDashboardWorkItem, getActiveDashboardWorkItems } from './dashboardCache.js';
import { getSignalsForWorkItem } from './signalStore.js';
import { withRetry } from '../utils/retry.js';
import { logger } from '../utils/logger.js';

function mapWorkItem(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    component_id: row.component_id,
    component_type: row.component_type,
    severity: row.severity,
    title: row.title,
    status: row.status,
    first_signal_at: row.first_signal_at,
    last_signal_at: row.last_signal_at,
    signal_count: Number(row.signal_count || 0),
    alert_channels: row.alert_channels || [],
    escalation_minutes: row.escalation_minutes,
    created_at: row.created_at,
    updated_at: row.updated_at,
    resolved_at: row.resolved_at,
    closed_at: row.closed_at,
    version: row.version
  };
}

function mapRca(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    work_item_id: row.work_item_id,
    start_time: row.start_time,
    end_time: row.end_time,
    category: row.category,
    fix_applied: row.fix_applied,
    prevention_steps: row.prevention_steps,
    submitted_by: row.submitted_by,
    mttr_seconds: Number(row.mttr_seconds),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function markReusedExistingSignal(workItem) {
  if (workItem) {
    Object.defineProperty(workItem, 'reusedExistingSignal', {
      value: true,
      enumerable: false
    });
  }
  return workItem;
}

async function findWorkItemBySignalId(client, signalId) {
  const result = await client.query(
    `SELECT wi.*
     FROM work_items wi
     JOIN work_item_signal_links links ON links.work_item_id = wi.id
     WHERE links.signal_id = $1
     LIMIT 1`,
    [signalId]
  );
  return mapWorkItem(result.rows[0]);
}

async function upsertAggregate(client, signal) {
  await client.query(
    `INSERT INTO signal_aggregates (bucket, component_id, component_type, severity, count)
     VALUES (date_trunc('minute', $1::timestamptz), $2, $3, $4, 1)
     ON CONFLICT (bucket, component_id, severity)
     DO UPDATE SET count = signal_aggregates.count + 1`,
    [signal.received_at, signal.component_id, signal.component_type, signal.severity]
  );
}

export async function createWorkItemForSignal(signal) {
  const strategy = selectAlertingStrategy(signal.component_type);
  const alert = strategy.classify(signal);
  const workItemId = randomUUID();

  const workItem = await withRetry(async () => withTransaction(async (client) => {
    const existing = await findWorkItemBySignalId(client, signal.signal_id);
    if (existing) {
      return markReusedExistingSignal(existing);
    }

    const inserted = await client.query(
      `INSERT INTO work_items (
        id, component_id, component_type, severity, title, status,
        first_signal_at, last_signal_at, signal_count, alert_channels, escalation_minutes
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 1, $8::jsonb, $9)
      RETURNING *`,
      [
        workItemId,
        signal.component_id,
        signal.component_type,
        alert.severity,
        alert.summary,
        WorkItemStatus.OPEN,
        signal.received_at,
        JSON.stringify(alert.channels),
        alert.escalation_minutes
      ]
    );

    const linkResult = await client.query(
      `INSERT INTO work_item_signal_links (work_item_id, signal_id, received_at)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING
       RETURNING work_item_id`,
      [workItemId, signal.signal_id, signal.received_at]
    );

    if (linkResult.rowCount === 0) {
      await client.query('DELETE FROM work_items WHERE id = $1', [workItemId]);
      return markReusedExistingSignal(await findWorkItemBySignalId(client, signal.signal_id));
    }

    await upsertAggregate(client, { ...signal, severity: alert.severity });
    return mapWorkItem(inserted.rows[0]);
  }), {
    retries: 3,
    baseDelayMs: 75,
    onRetry: (error, attempt) => logger.warn({ error: error.message, attempt }, 'retrying work item creation')
  });

  await upsertDashboardWorkItem(workItem);
  return workItem;
}

export async function appendSignalToWorkItem(workItemId, signal) {
  const updated = await withRetry(async () => withTransaction(async (client) => {
    const linkResult = await client.query(
      `INSERT INTO work_item_signal_links (work_item_id, signal_id, received_at)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING
       RETURNING work_item_id`,
      [workItemId, signal.signal_id, signal.received_at]
    );

    if (linkResult.rowCount === 0) {
      const existing = await findWorkItemBySignalId(client, signal.signal_id);
      return existing || mapWorkItem((await client.query('SELECT * FROM work_items WHERE id = $1', [workItemId])).rows[0]);
    }

    const result = await client.query(
      `UPDATE work_items
       SET last_signal_at = GREATEST(last_signal_at, $2::timestamptz),
           signal_count = signal_count + 1,
           updated_at = now(),
           version = version + 1
       WHERE id = $1
       RETURNING *`,
      [workItemId, signal.received_at]
    );

    if (result.rowCount === 0) {
      throw new Error(`work item ${workItemId} not found`);
    }

    const workItem = mapWorkItem(result.rows[0]);
    await upsertAggregate(client, { ...signal, severity: workItem.severity });
    return workItem;
  }), {
    retries: 3,
    baseDelayMs: 75,
    onRetry: (error, attempt) => logger.warn({ error: error.message, attempt }, 'retrying work item append')
  });

  await upsertDashboardWorkItem(updated);
  return updated;
}

export async function listIncidents({ status, limit = 100 } = {}) {
  if (!status || status === 'ACTIVE') {
    const cached = await getActiveDashboardWorkItems(limit);
    if (cached.length > 0) {
      return cached;
    }
  }

  const params = [];
  let where = '';
  if (status && status !== 'ACTIVE') {
    params.push(status);
    where = `WHERE status = $${params.length}`;
  } else {
    where = "WHERE status <> 'CLOSED'";
  }

  params.push(limit);
  const result = await query(
    `SELECT * FROM work_items
     ${where}
     ORDER BY
       CASE severity WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END,
       first_signal_at ASC
     LIMIT $${params.length}`,
    params
  );

  const workItems = result.rows.map(mapWorkItem);
  await Promise.all(workItems.map(upsertDashboardWorkItem));
  return workItems;
}

export async function getIncidentDetail(workItemId) {
  const workItemResult = await query('SELECT * FROM work_items WHERE id = $1', [workItemId]);
  const rcaResult = await query('SELECT * FROM rca_records WHERE work_item_id = $1', [workItemId]);
  const workItem = mapWorkItem(workItemResult.rows[0]);
  if (!workItem) {
    return null;
  }
  const signals = await getSignalsForWorkItem(workItemId);
  return {
    work_item: workItem,
    rca: mapRca(rcaResult.rows[0]),
    signals
  };
}

export async function submitRca(workItemId, input) {
  const workItemResult = await query('SELECT * FROM work_items WHERE id = $1', [workItemId]);
  const workItem = mapWorkItem(workItemResult.rows[0]);
  if (!workItem) {
    const error = new Error('work item not found');
    error.statusCode = 404;
    throw error;
  }

  const validation = validateRca(input);
  if (!validation.valid) {
    const error = new Error('RCA is incomplete');
    error.statusCode = 422;
    error.details = validation.errors;
    throw error;
  }

  const rca = await withTransaction(async (client) => {
    const result = await client.query(
      `INSERT INTO rca_records (
        id, work_item_id, start_time, end_time, category,
        fix_applied, prevention_steps, submitted_by, mttr_seconds
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (work_item_id)
      DO UPDATE SET
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        category = EXCLUDED.category,
        fix_applied = EXCLUDED.fix_applied,
        prevention_steps = EXCLUDED.prevention_steps,
        submitted_by = EXCLUDED.submitted_by,
        mttr_seconds = EXCLUDED.mttr_seconds,
        updated_at = now()
      RETURNING *`,
      [
        randomUUID(),
        workItemId,
        validation.normalized.start_time,
        validation.normalized.end_time,
        validation.normalized.category,
        validation.normalized.fix_applied,
        validation.normalized.prevention_steps,
        validation.normalized.submitted_by,
        validation.normalized.mttr_seconds
      ]
    );
    return mapRca(result.rows[0]);
  });

  return rca;
}

export async function transitionWorkItem(workItemId, targetStatus, actor = 'unknown') {
  const result = await withTransaction(async (client) => {
    const workItemResult = await client.query('SELECT * FROM work_items WHERE id = $1 FOR UPDATE', [workItemId]);
    const current = mapWorkItem(workItemResult.rows[0]);
    if (!current) {
      const error = new Error('work item not found');
      error.statusCode = 404;
      throw error;
    }

    const rcaResult = await client.query('SELECT * FROM rca_records WHERE work_item_id = $1', [workItemId]);
    const rca = mapRca(rcaResult.rows[0]);
    assertValidTransition(current.status, targetStatus, { rca });

    const timestamps = {
      resolvedAt: targetStatus === WorkItemStatus.RESOLVED ? new Date().toISOString() : current.resolved_at,
      closedAt: targetStatus === WorkItemStatus.CLOSED ? new Date().toISOString() : current.closed_at
    };

    const updated = await client.query(
      `UPDATE work_items
       SET status = $2,
           resolved_at = $3,
           closed_at = $4,
           updated_at = now(),
           version = version + 1
       WHERE id = $1
       RETURNING *`,
      [workItemId, targetStatus, timestamps.resolvedAt, timestamps.closedAt]
    );

    await client.query(
      `INSERT INTO work_item_transitions (id, work_item_id, from_status, to_status, actor)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), workItemId, current.status, targetStatus, actor]
    );

    return mapWorkItem(updated.rows[0]);
  });

  if (result.status === WorkItemStatus.CLOSED) {
    await removeDashboardWorkItem(result.id);
  } else {
    await upsertDashboardWorkItem(result);
  }
  return result;
}
