import client from 'prom-client';
import { logger } from '../utils/logger.js';

client.collectDefaultMetrics({ prefix: 'ims_' });

export const acceptedSignalsCounter = new client.Counter({
  name: 'ims_signals_accepted_total',
  help: 'Signals accepted by the ingestion API'
});

export const processedSignalsCounter = new client.Counter({
  name: 'ims_signals_processed_total',
  help: 'Signals processed by workers'
});

export const failedSignalsCounter = new client.Counter({
  name: 'ims_signals_failed_total',
  help: 'Signals moved to DLQ after processing failures'
});

export const queueDepthGauge = new client.Gauge({
  name: 'ims_signal_queue_depth',
  help: 'Approximate Redis Stream depth'
});

export const workItemsCreatedCounter = new client.Counter({
  name: 'ims_work_items_created_total',
  help: 'Work items created from debounced signals'
});

export function recordAcceptedSignals(count) {
  acceptedSignalsCounter.inc(count);
}

export function recordProcessedSignal() {
  processedSignalsCounter.inc();
}

export function recordFailedSignal() {
  failedSignalsCounter.inc();
}

export async function metricsText() {
  return client.register.metrics();
}

export function startThroughputLogger({ redis, streamKey, intervalMs = 5000 }) {
  let previousAccepted = 0;
  let previousProcessed = 0;

  const interval = setInterval(async () => {
    try {
      const accepted = await acceptedSignalsCounter.get();
      const processed = await processedSignalsCounter.get();
      const acceptedTotal = accepted.values[0]?.value || 0;
      const processedTotal = processed.values[0]?.value || 0;
      const queueDepth = Number(await redis.xlen(streamKey));
      queueDepthGauge.set(queueDepth);

      logger.info({
        accepted_per_sec: (acceptedTotal - previousAccepted) / (intervalMs / 1000),
        processed_per_sec: (processedTotal - previousProcessed) / (intervalMs / 1000),
        queue_depth: queueDepth
      }, 'throughput metrics');

      previousAccepted = acceptedTotal;
      previousProcessed = processedTotal;
    } catch (error) {
      logger.warn({ error: error.message }, 'failed to collect throughput metrics');
    }
  }, intervalMs);

  interval.unref();
  return interval;
}
