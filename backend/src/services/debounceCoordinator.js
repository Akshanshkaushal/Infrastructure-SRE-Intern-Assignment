import { randomUUID } from 'crypto';
import { config } from '../config.js';
import { redis } from '../db/redis.js';
import { DebounceWindowPolicy } from '../domain/debouncePolicy.js';
import { sleep } from '../utils/retry.js';

const policy = new DebounceWindowPolicy(config.debounceWindowMs);

function debounceKey(componentId) {
  return `ims:debounce:${componentId}`;
}

function lockKey(componentId) {
  return `ims:debounce-lock:${componentId}`;
}

async function readUsableWindow(componentId, signalTimestamp) {
  const raw = await redis.get(debounceKey(componentId));
  if (!raw) {
    return null;
  }
  const existing = JSON.parse(raw);
  return policy.canReuse(existing, signalTimestamp) ? existing : null;
}

export async function resolveDebouncedWorkItem({ componentId, signalTimestamp, createWorkItem }) {
  const existing = await readUsableWindow(componentId, signalTimestamp);
  if (existing) {
    return { workItemId: existing.workItemId, created: false };
  }

  const lockValue = randomUUID();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const locked = await redis.set(lockKey(componentId), lockValue, 'NX', 'PX', 5000);
    if (locked) {
      try {
        const rechecked = await readUsableWindow(componentId, signalTimestamp);
        if (rechecked) {
          return { workItemId: rechecked.workItemId, created: false };
        }

        const workItem = await createWorkItem();
        if (!workItem?.id) {
          throw new Error(`failed to resolve work item for component ${componentId}`);
        }
        await redis.set(
          debounceKey(componentId),
          JSON.stringify({ workItemId: workItem.id, windowStart: signalTimestamp }),
          'PX',
          config.debounceWindowMs + config.debounceGraceMs
        );
        return {
          workItemId: workItem.id,
          workItem,
          created: !workItem.reusedExistingSignal
        };
      } finally {
        const releaseScript = `
          if redis.call("GET", KEYS[1]) == ARGV[1] then
            return redis.call("DEL", KEYS[1])
          end
          return 0
        `;
        await redis.eval(releaseScript, 1, lockKey(componentId), lockValue);
      }
    }

    await sleep(25);
    const windowAfterWait = await readUsableWindow(componentId, signalTimestamp);
    if (windowAfterWait) {
      return { workItemId: windowAfterWait.workItemId, created: false };
    }
  }

  const error = new Error(`debounce lock timeout for component ${componentId}`);
  error.retryable = true;
  throw error;
}
