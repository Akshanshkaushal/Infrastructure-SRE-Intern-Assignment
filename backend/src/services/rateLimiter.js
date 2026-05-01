import { config } from '../config.js';
import { redis } from '../db/redis.js';

export function ingestionRateLimiter() {
  return async (req, res, next) => {
    try {
      const identity = req.header('x-api-key') || req.ip || 'anonymous';
      const candidate = Array.isArray(req.body) ? req.body : req.body?.signals || [req.body];
      const cost = Array.isArray(candidate) ? Math.max(candidate.length, 1) : 1;
      const key = `ims:rate:${identity}:${Math.floor(Date.now() / 1000)}`;
      const count = await redis.incrby(key, cost);
      if (count === cost) {
        await redis.pexpire(key, 1500);
      }
      if (count > config.ingestRpsLimit) {
        res.set('Retry-After', '1');
        return res.status(429).json({
          error: 'rate limit exceeded',
          limit_per_second: config.ingestRpsLimit
        });
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
