import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

declare global {
  var _postgresPool: Pool | undefined;
}

function getSqlCredentials() {
  return {
    host: process.env.SQL_HOST,
    port: Number(process.env.SQL_PORT || 5432),
    user: process.env.SQL_USER || process.env.SQL_ADMIN_USER,
    password: process.env.SQL_PASSWORD ?? process.env.SQL_ADMIN_PASSWORD,
    database: process.env.SQL_DB_NAME,
  };
}

export function hasSqlConfig(): boolean {
  if (process.env.DATABASE_URL?.trim()) return true;
  const creds = getSqlCredentials();
  return Boolean(
    creds.host &&
      creds.user &&
      creds.password !== undefined &&
      creds.database,
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const creds = getSqlCredentials();
    const databaseUrl = process.env.DATABASE_URL?.trim();
    const sslRequired = process.env.SQL_SSL === 'true' ||
      process.env.NODE_ENV === 'production' ||
      /(?:^|[?&])sslmode=require(?:&|$)/i.test(databaseUrl || '');
    global._postgresPool = new Pool({
      ...(databaseUrl ? { connectionString: databaseUrl } : {
        host: creds.host,
        port: creds.port,
        user: creds.user,
        password: creds.password,
        database: creds.database,
      }),
      ...(sslRequired ? { ssl: { rejectUnauthorized: false } } : {}),
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
      global._postgresPool = undefined;
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
