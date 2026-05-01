export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry(operation, options = {}) {
  const {
    retries = 3,
    baseDelayMs = 50,
    maxDelayMs = 1000,
    shouldRetry = () => true,
    onRetry = () => {}
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === retries || !shouldRetry(error)) {
        throw error;
      }
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      onRetry(error, attempt + 1, delay);
      await sleep(delay);
    }
  }
  throw lastError;
}
