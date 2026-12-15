import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';
import {
  hasAnySqlConfig,
  resolvePostgresPoolConfig,
} from '../utils/dbConfig.js';

declare global {
  var _postgresPool: Pool | undefined;
}

export function hasSqlConfig(): boolean {
  return hasAnySqlConfig(process.env);
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(resolvePostgresPoolConfig(process.env));

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
      global._postgresPool = undefined;
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
