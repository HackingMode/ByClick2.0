import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasAnySqlConfig,
  isValidNodePgUrl,
  resolvePostgresPoolConfig,
} from './dbConfig.js';

test('isValidNodePgUrl accepts postgres:// and postgresql:// but rejects postgresql+psycopg2://', () => {
  assert.equal(isValidNodePgUrl('postgres://user:pass@host:5432/db'), true);
  assert.equal(isValidNodePgUrl('postgresql://user:pass@host:5432/db'), true);
  assert.equal(isValidNodePgUrl('postgresql+psycopg2://postgres:123@localhost:5432/kitanda_db'), false);
  assert.equal(isValidNodePgUrl(''), false);
});

test('resolvePostgresPoolConfig prefers Cloud SQL unix socket over stale container postgresql+psycopg2 URL', () => {
  const config = resolvePostgresPoolConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql+psycopg2://postgres:123@localhost:5432/kitanda_db',
    SQL_HOST: '/app/cloudsql/project:region:instance',
    SQL_USER: 'postgres',
    SQL_PASSWORD: 'secret',
    SQL_DB_NAME: 'byclick',
  });

  assert.equal(config.connectionString, undefined);
  assert.equal(config.host, '/app/cloudsql/project:region:instance');
  assert.equal(config.user, 'postgres');
  assert.equal(config.database, 'byclick');
  assert.equal(config.ssl, undefined);
});

test('resolvePostgresPoolConfig uses DATABASE_URL and SSL in production on Render when SQL_* is absent', () => {
  const config = resolvePostgresPoolConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pass@dpg-xyz.oregon-postgres.render.com/byclick_prod',
  });

  assert.equal(config.connectionString, 'postgresql://user:pass@dpg-xyz.oregon-postgres.render.com/byclick_prod');
  assert.equal(config.host, undefined);
  assert.deepEqual(config.ssl, { rejectUnauthorized: false });
});

test('resolvePostgresPoolConfig disables SSL for local postgres:// URL unless SQL_SSL=true', () => {
  const localNoSsl = resolvePostgresPoolConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://postgres:12345@localhost:5432/byclick',
  });
  assert.equal(localNoSsl.ssl, undefined);

  const localExplicitSsl = resolvePostgresPoolConfig({
    NODE_ENV: 'development',
    SQL_SSL: 'true',
    DATABASE_URL: 'postgresql://postgres:12345@localhost:5432/byclick',
  });
  assert.deepEqual(localExplicitSsl.ssl, { rejectUnauthorized: false });
});

test('hasAnySqlConfig ignores invalid postgresql+psycopg2 URL when SQL_* is missing', () => {
  assert.equal(
    hasAnySqlConfig({
      DATABASE_URL: 'postgresql+psycopg2://postgres:123@localhost:5432/kitanda_db',
    }),
    false,
  );
  assert.equal(
    hasAnySqlConfig({
      DATABASE_URL: 'postgresql://postgres:123@remote.example.com:5432/byclick',
    }),
    true,
  );
});
