import { config } from './config.js';
import { redis } from './db/redis.js';
import { closePostgres } from './db/postgres.js';
import { closeMongo } from './db/mongo.js';
import { closeRedis } from './db/redis.js';
import { createApp } from './app.js';
import { startThroughputLogger } from './services/metrics.js';
import { logger } from './utils/logger.js';

const app = createApp();
const server = app.listen(config.port, () => {
  startThroughputLogger({ redis, streamKey: config.signalStreamKey });
  logger.info({ port: config.port }, 'ims api listening');
});

async function shutdown() {
  logger.info('api shutting down');
  server.close(async () => {
    await Promise.allSettled([closePostgres(), closeMongo(), closeRedis()]);
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
