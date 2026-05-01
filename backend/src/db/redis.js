import Redis from 'ioredis';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false
});

redis.on('error', (error) => {
  logger.error({ error: error.message }, 'redis connection error');
});

export async function redisHealth() {
  const pong = await redis.ping();
  return { status: pong === 'PONG' ? 'ok' : 'degraded' };
}

export async function closeRedis() {
  redis.disconnect();
}
