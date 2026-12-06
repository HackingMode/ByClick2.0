import fs from 'node:fs';
import path from 'node:path';

let lastMtimeMs = -1;
const previousFileValues = new Map<string, string>();

export function carregarEnv(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }

  const stat = fs.statSync(envPath);
  if (stat.mtimeMs === lastMtimeMs) {
    return;
  }
  lastMtimeMs = stat.mtimeMs;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    if (!key) continue;

    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    const current = process.env[key];
    const prevFromFile = previousFileValues.get(key);
    if (!current || (prevFromFile !== undefined && current === prevFromFile)) {
      process.env[key] = value;
      previousFileValues.set(key, value);
    }
  }
}

carregarEnv();
