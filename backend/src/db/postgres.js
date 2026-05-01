import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

export const pgPool = new Pool(config.postgres);

pgPool.on('error', (error) => {
  logger.error({ error: error.message }, 'unexpected postgres pool error');
});

export async function query(text, params = []) {
  return pgPool.query(text, params);
}

export async function withTransaction(callback) {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function postgresHealth() {
  await query('SELECT 1');
  return { status: 'ok' };
}

export async function closePostgres() {
  await pgPool.end();
}
