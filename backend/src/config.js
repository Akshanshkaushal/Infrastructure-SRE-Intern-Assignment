export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 8080),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',

  postgres: {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: Number(process.env.POSTGRES_PORT || 5432),
    database: process.env.POSTGRES_DB || 'ims',
    user: process.env.POSTGRES_USER || 'ims',
    password: process.env.POSTGRES_PASSWORD || 'ims',
    max: Number(process.env.POSTGRES_POOL_SIZE || 20)
  },

  mongo: {
    url: process.env.MONGO_URL || 'mongodb://localhost:27017',
    database: process.env.MONGO_DB || 'ims_data_lake'
  },

  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  signalStreamKey: process.env.SIGNAL_STREAM_KEY || 'ims:signals',
  signalDlqStreamKey: process.env.SIGNAL_DLQ_STREAM_KEY || 'ims:signals:dlq',
  signalConsumerGroup: process.env.SIGNAL_CONSUMER_GROUP || 'ims-workers',
  signalConsumerName: process.env.SIGNAL_CONSUMER_NAME || `worker-${process.pid}`,

  ingestRpsLimit: Number(process.env.INGEST_RPS_LIMIT || 20000),
  ingestMaxBatchSize: Number(process.env.INGEST_MAX_BATCH_SIZE || 500),
  maxStreamDepth: Number(process.env.MAX_STREAM_DEPTH || 250000),
  debounceWindowMs: Number(process.env.DEBOUNCE_WINDOW_MS || 10000),
  debounceGraceMs: Number(process.env.DEBOUNCE_GRACE_MS || 30000),
  workerBatchSize: Number(process.env.WORKER_BATCH_SIZE || 200),
  workerBlockMs: Number(process.env.WORKER_BLOCK_MS || 5000),
  workerParallelism: Number(process.env.WORKER_PARALLELISM || 16),
  pendingMinIdleMs: Number(process.env.PENDING_MIN_IDLE_MS || 60000)
};
