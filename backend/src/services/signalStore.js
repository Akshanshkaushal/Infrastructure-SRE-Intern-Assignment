import { rawSignalsCollection } from '../db/mongo.js';
import { withRetry } from '../utils/retry.js';
import { logger } from '../utils/logger.js';

export async function storeRawSignal(signal) {
  return withRetry(async () => {
    const collection = await rawSignalsCollection();
    await collection.updateOne(
      { signal_id: signal.signal_id },
      {
        $setOnInsert: {
          ...signal,
          received_at: new Date(signal.received_at),
          ingested_at: new Date(),
          work_item_id: null
        }
      },
      { upsert: true }
    );
    return collection.findOne(
      { signal_id: signal.signal_id },
      { projection: { _id: 0, signal_id: 1, work_item_id: 1 } }
    );
  }, {
    retries: 3,
    baseDelayMs: 50,
    onRetry: (error, attempt) => logger.warn({ error: error.message, attempt }, 'retrying raw signal write')
  });
}

export async function linkSignalToWorkItem(signalId, workItemId) {
  return withRetry(async () => {
    const collection = await rawSignalsCollection();
    const result = await collection.updateOne(
      {
        signal_id: signalId,
        $or: [
          { work_item_id: null },
          { work_item_id: { $exists: false } },
          { work_item_id: workItemId }
        ]
      },
      {
        $set: {
          work_item_id: workItemId,
          linked_at: new Date()
        }
      }
    );
    return result.modifiedCount > 0 || result.matchedCount > 0;
  }, {
    retries: 3,
    baseDelayMs: 50,
    onRetry: (error, attempt) => logger.warn({ error: error.message, attempt }, 'retrying raw signal link')
  });
}

export async function getSignalsForWorkItem(workItemId, limit = 250) {
  const collection = await rawSignalsCollection();
  return collection
    .find({ work_item_id: workItemId })
    .sort({ received_at: -1 })
    .limit(limit)
    .project({ _id: 0 })
    .toArray();
}
