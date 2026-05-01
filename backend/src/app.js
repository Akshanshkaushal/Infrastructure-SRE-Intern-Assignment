import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { redis } from './db/redis.js';
import { postgresHealth } from './db/postgres.js';
import { mongoHealth } from './db/mongo.js';
import { redisHealth } from './db/redis.js';
import { asyncHandler } from './utils/asyncHandler.js';
import { normalizeSignalBatch } from './domain/signalValidation.js';
import { WorkItemStatus } from './domain/workItemState.js';
import { enqueueSignals } from './services/signalQueue.js';
import { ingestionRateLimiter } from './services/rateLimiter.js';
import { recordAcceptedSignals, metricsText } from './services/metrics.js';
import {
  getIncidentDetail,
  listIncidents,
  submitRca,
  transitionWorkItem
} from './services/workItemService.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', asyncHandler(async (req, res) => {
    const checks = await Promise.allSettled([
      postgresHealth(),
      mongoHealth(),
      redisHealth()
    ]);
    const [postgres, mongo, redisCheck] = checks.map((check) => (
      check.status === 'fulfilled' ? check.value : { status: 'down', error: check.reason.message }
    ));
    const ok = [postgres, mongo, redisCheck].every((check) => check.status === 'ok');
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      dependencies: {
        postgres,
        mongo,
        redis: redisCheck
      }
    });
  }));

  app.get('/metrics', asyncHandler(async (req, res) => {
    res.set('Content-Type', 'text/plain; version=0.0.4');
    res.send(await metricsText());
  }));

  app.post('/api/v1/signals', ingestionRateLimiter(), asyncHandler(async (req, res) => {
    const signals = normalizeSignalBatch(req.body, config.ingestMaxBatchSize);
    const streamIds = await enqueueSignals(signals);
    recordAcceptedSignals(signals.length);

    res.status(202).json({
      accepted: signals.length,
      stream: config.signalStreamKey,
      stream_ids: streamIds,
      signal_ids: signals.map((signal) => signal.signal_id)
    });
  }));

  app.get('/api/v1/incidents', asyncHandler(async (req, res) => {
    const status = req.query.status ? String(req.query.status).toUpperCase() : 'ACTIVE';
    const limit = Math.min(Number(req.query.limit || 100), 250);
    const incidents = await listIncidents({ status, limit });
    res.json({ incidents });
  }));

  app.get('/api/v1/incidents/:id', asyncHandler(async (req, res) => {
    const detail = await getIncidentDetail(req.params.id);
    if (!detail) {
      return res.status(404).json({ error: 'incident not found' });
    }
    return res.json(detail);
  }));

  app.put('/api/v1/incidents/:id/rca', asyncHandler(async (req, res) => {
    const rca = await submitRca(req.params.id, req.body);
    res.json({ rca });
  }));

  app.patch('/api/v1/incidents/:id/status', asyncHandler(async (req, res) => {
    const targetStatus = String(req.body.status || '').toUpperCase();
    if (!Object.values(WorkItemStatus).includes(targetStatus)) {
      return res.status(400).json({ error: `status must be one of ${Object.values(WorkItemStatus).join(', ')}` });
    }
    const workItem = await transitionWorkItem(req.params.id, targetStatus, req.body.actor);
    return res.json({ work_item: workItem });
  }));

  app.get('/api/v1/queue/depth', asyncHandler(async (req, res) => {
    const depth = Number(await redis.xlen(config.signalStreamKey));
    res.json({ stream: config.signalStreamKey, depth });
  }));

  app.use((req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }
    const status = error.statusCode || 500;
    if (error.retryAfter) {
      res.set('Retry-After', String(error.retryAfter));
    }
    return res.status(status).json({
      error: status >= 500 ? 'internal server error' : error.message,
      details: error.details
    });
  });

  return app;
}
