import pino from 'pino';
import { config } from '../config.js';

export const logger = pino({
  level: process.env.LOG_LEVEL || (config.nodeEnv === 'production' ? 'info' : 'debug'),
  base: {
    service: 'ims-backend'
  },
  timestamp: pino.stdTimeFunctions.isoTime
});
