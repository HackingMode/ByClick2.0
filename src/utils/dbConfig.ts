export interface DiscreteSqlCredentials {
  host?: string;
  port: number;
  user?: string;
  password?: string;
  database?: string;
}

export interface PostgresPoolConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl?: { rejectUnauthorized: boolean };
  max: number;
  connectionTimeoutMillis: number;
}

const VALID_NODE_PG_URL_RE = /^postgres(?:ql)?:\/\//i;

export function isValidNodePgUrl(rawUrl?: string | null): boolean {
  const value = (rawUrl || '').trim();
  if (!value) return false;
  return VALID_NODE_PG_URL_RE.test(value);
}

export function isLocalhostConnectionUrl(rawUrl?: string | null): boolean {
  const value = (rawUrl || '').trim();
  if (!value) return false;
  try {
    const normalized = value.replace(/^postgresql\+\w+:\/\//i, 'postgresql://');
    const parsed = new URL(normalized);
    const host = (parsed.hostname || '').toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

export function getDiscreteSqlCredentials(
  env: Record<string, string | undefined> = process.env,
): DiscreteSqlCredentials {
  const portNum = Number(env.SQL_PORT || 5432);
  return {
    host: env.SQL_HOST?.trim() || undefined,
    port: Number.isFinite(portNum) && portNum > 0 ? portNum : 5432,
    user: (env.SQL_USER || env.SQL_ADMIN_USER)?.trim() || undefined,
    password: env.SQL_PASSWORD ?? env.SQL_ADMIN_PASSWORD,
    database: env.SQL_DB_NAME?.trim() || undefined,
  };
}

export function hasDiscreteSqlConfig(
  creds: DiscreteSqlCredentials,
): boolean {
  return Boolean(
    creds.host &&
      creds.user &&
      creds.password !== undefined &&
      creds.database,
  );
}

export function hasAnySqlConfig(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (hasDiscreteSqlConfig(getDiscreteSqlCredentials(env))) return true;
  return isValidNodePgUrl(env.DATABASE_URL);
}

export function resolvePostgresPoolConfig(
  env: Record<string, string | undefined> = process.env,
): PostgresPoolConfig {
  const creds = getDiscreteSqlCredentials(env);
  const discreteAvailable = hasDiscreteSqlConfig(creds);
  const rawDatabaseUrl = env.DATABASE_URL?.trim() || '';
  const validPgUrl = isValidNodePgUrl(rawDatabaseUrl);
  const isCloudSqlUnixSocket = Boolean(creds.host?.startsWith('/'));

  // Prefer discrete SQL_* credentials when Cloud SQL Unix socket is configured
  // or when DATABASE_URL is absent / uses a non-node-postgres scheme (e.g. postgresql+psycopg2://).
  const useDiscrete =
    discreteAvailable &&
    (!validPgUrl || (isCloudSqlUnixSocket && isLocalhostConnectionUrl(rawDatabaseUrl)));

  const sslFlag = (env.SQL_SSL || '').trim().toLowerCase();
  const isProd = (env.NODE_ENV || '').trim().toLowerCase() === 'production';

  let sslRequired = false;
  if (sslFlag === 'true') {
    sslRequired = true;
  } else if (sslFlag === 'false') {
    sslRequired = false;
  } else if (useDiscrete) {
    sslRequired = !isCloudSqlUnixSocket && isProd && !isLocalHostName(creds.host);
  } else if (validPgUrl) {
    sslRequired =
      /(?:^|[?&])sslmode=(?:require|verify-ca|verify-full)(?:&|$)/i.test(rawDatabaseUrl) ||
      (isProd && !isLocalhostConnectionUrl(rawDatabaseUrl));
  }

  const base: PostgresPoolConfig = useDiscrete
    ? {
        host: creds.host,
        port: creds.port,
        user: creds.user,
        password: creds.password,
        database: creds.database,
        max: 10,
        connectionTimeoutMillis: 15000,
      }
    : {
        connectionString: validPgUrl ? rawDatabaseUrl : undefined,
        max: 10,
        connectionTimeoutMillis: 15000,
      };

  if (sslRequired) {
    base.ssl = { rejectUnauthorized: false };
  }

  return base;
}

function isLocalHostName(host?: string): boolean {
  const normalized = (host || '').trim().toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}
