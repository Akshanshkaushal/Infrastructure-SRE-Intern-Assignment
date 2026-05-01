import { config } from './config.js';
import { redis } from './db/redis.js';
import { ensureConsumerGroup, moveToDlq } from './services/signalQueue.js';
import { processSignal } from './services/signalProcessor.js';
import { recordFailedSignal, startThroughputLogger } from './services/metrics.js';
import { withRetry } from './utils/retry.js';
import { logger } from './utils/logger.js';
import { closePostgres } from './db/postgres.js';
import { closeMongo } from './db/mongo.js';
import { closeRedis } from './db/redis.js';

let shuttingDown = false;

function fieldsToObject(fields) {
  const result = {};
  for (let index = 0; index < fields.length; index += 2) {
    result[fields[index]] = fields[index + 1];
  }
  return result;
}

async function processEntry(streamId, fields) {
  const entry = fieldsToObject(fields);
  let signal;

  try {
    signal = JSON.parse(entry.payload);
    await withRetry(() => processSignal(signal), {
      retries: 3,
      baseDelayMs: 100,
      onRetry: (error, attempt) => logger.warn({
        stream_id: streamId,
        signal_id: signal.signal_id,
        attempt,
        error: error.message
      }, 'retrying signal processing')
    });
    await redis.xack(config.signalStreamKey, config.signalConsumerGroup, streamId);
  } catch (error) {
    logger.error({
      stream_id: streamId,
      signal_id: signal?.signal_id,
      error: error.message
    }, 'moving signal to DLQ');
    await moveToDlq({ streamId, signal: signal || { raw_payload: entry.payload }, error });
    recordFailedSignal();
    await redis.xack(config.signalStreamKey, config.signalConsumerGroup, streamId);
  }
}

async function runLimited(entries, limit) {
  const executing = new Set();
  for (const [streamId, fields] of entries) {
    const promise = processEntry(streamId, fields).finally(() => executing.delete(promise));
    executing.add(promise);
    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }
  await Promise.all(executing);
}

async function reclaimStalePending() {
  const response = await redis.xautoclaim(
    config.signalStreamKey,
    config.signalConsumerGroup,
    config.signalConsumerName,
    config.pendingMinIdleMs,
    '0-0',
    'COUNT',
    config.workerBatchSize
  );
  const entries = response?.[1] || [];
  if (entries.length > 0) {
    logger.warn({ count: entries.length }, 'reclaiming stale pending signals');
    await runLimited(entries, config.workerParallelism);
  }
}

async function workerLoop() {
  await ensureConsumerGroup();
  startThroughputLogger({ redis, streamKey: config.signalStreamKey });
  logger.info({
    stream: config.signalStreamKey,
    group: config.signalConsumerGroup,
    consumer: config.signalConsumerName,
    parallelism: config.workerParallelism
  }, 'signal worker started');

  while (!shuttingDown) {
    await reclaimStalePending();

    const response = await redis.xreadgroup(
      'GROUP',
      config.signalConsumerGroup,
      config.signalConsumerName,
      'COUNT',
      config.workerBatchSize,
      'BLOCK',
      config.workerBlockMs,
      'STREAMS',
      config.signalStreamKey,
      '>'
    );

    if (!response) {
      continue;
    }

    for (const [, entries] of response) {
      await runLimited(entries, config.workerParallelism);
    }
  }
}

async function shutdown() {
  shuttingDown = true;
  logger.info('worker shutting down');
  await Promise.allSettled([closePostgres(), closeMongo(), closeRedis()]);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

workerLoop().catch(async (error) => {
  logger.fatal({ error: error.message, stack: error.stack }, 'worker crashed');
  await shutdown();
  process.exit(1);
});
