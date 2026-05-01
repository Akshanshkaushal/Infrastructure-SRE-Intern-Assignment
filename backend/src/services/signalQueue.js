import { config } from '../config.js';
import { redis } from '../db/redis.js';

export async function enqueueSignals(signals) {
  const depth = Number(await redis.xlen(config.signalStreamKey));
  if (depth >= config.maxStreamDepth) {
    const error = new Error('ingestion queue is saturated; retry later');
    error.statusCode = 503;
    error.retryAfter = 2;
    throw error;
  }

  const pipeline = redis.pipeline();
  for (const signal of signals) {
    pipeline.xadd(
      config.signalStreamKey,
      'MAXLEN',
      '~',
      config.maxStreamDepth * 2,
      '*',
      'payload',
      JSON.stringify(signal)
    );
  }
  const results = await pipeline.exec();
  return results.map(([error, streamId]) => {
    if (error) {
      throw error;
    }
    return streamId;
  });
}

export async function ensureConsumerGroup() {
  try {
    await redis.xgroup('CREATE', config.signalStreamKey, config.signalConsumerGroup, '0', 'MKSTREAM');
  } catch (error) {
    if (!String(error.message).includes('BUSYGROUP')) {
      throw error;
    }
  }
}

export async function moveToDlq({ streamId, signal, error }) {
  await redis.xadd(
    config.signalDlqStreamKey,
    'MAXLEN',
    '~',
    100000,
    '*',
    'failed_stream_id',
    streamId,
    'payload',
    JSON.stringify(signal),
    'error',
    error.message,
    'failed_at',
    new Date().toISOString()
  );
}
