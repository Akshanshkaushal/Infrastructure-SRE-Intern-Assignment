import { redis } from '../db/redis.js';
import { severityRank } from '../domain/severity.js';

const activeSetKey = 'ims:dashboard:active';
const workItemKey = (id) => `ims:dashboard:work-item:${id}`;

function scoreFor(workItem) {
  const severityScore = severityRank[workItem.severity] ?? 99;
  const createdScore = new Date(workItem.first_signal_at || workItem.created_at).getTime();
  return severityScore * 10_000_000_000_000 + createdScore;
}

export async function upsertDashboardWorkItem(workItem) {
  const key = workItemKey(workItem.id);
  if (workItem.status === 'CLOSED') {
    await redis.zrem(activeSetKey, workItem.id);
    await redis.del(key);
    return;
  }

  await redis
    .multi()
    .set(key, JSON.stringify(workItem), 'EX', 3600)
    .zadd(activeSetKey, scoreFor(workItem), workItem.id)
    .exec();
}

export async function removeDashboardWorkItem(workItemId) {
  await redis.multi().zrem(activeSetKey, workItemId).del(workItemKey(workItemId)).exec();
}

export async function getActiveDashboardWorkItems(limit = 100) {
  const ids = await redis.zrange(activeSetKey, 0, limit - 1);
  if (ids.length === 0) {
    return [];
  }
  const values = await redis.mget(ids.map(workItemKey));
  return values
    .filter(Boolean)
    .map((value) => JSON.parse(value));
}
