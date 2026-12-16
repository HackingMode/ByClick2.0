import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { db, hasSqlConfig } from './index.js';
import { utilizadores } from './schema.js';
import type { Utilizador, store as StoreType } from '../store.js';

export const PRIMARY_ADMIN_CONFIG = {
  nome_completo: 'Administrador ByClick',
  nome_utilizador: 'byclick_admin',
  email: 'byclickdevelopmente@gmail.com',
  numero_telefone: '244940000005',
  senha_plana: 'byclick2026',
} as const;

export function parseExtraAdminEmails(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean))];
}

/** Promote only existing users; this helper is also used by the in-memory store. */
export function promoteExtraAdminsInMemoryStore(
  targetStore: typeof StoreType,
  emails = parseExtraAdminEmails(process.env.EXTRA_ADMIN_EMAILS),
): { promoted: number; missing: number } {
  let promoted = 0;
  let missing = 0;
  for (const email of emails) {
    const user = targetStore.utilizadores.find((u) => u.email.toLowerCase() === email);
    if (!user) { missing++; continue; }
    if (user.tipo_utilizador !== 'admin' || !user.ativo || !user.email_verificado) {
      user.tipo_utilizador = 'admin';
      user.ativo = true;
      user.email_verificado = true;
      promoted++;
    }
  }
  return { promoted, missing };
}

export async function promoteExtraAdminsInPostgres(): Promise<{ promoted: number; missing: number; skipped: boolean }> {
  if (!hasSqlConfig()) return { promoted: 0, missing: 0, skipped: true };
  const emails = parseExtraAdminEmails(process.env.EXTRA_ADMIN_EMAILS);
  let promoted = 0;
  let missing = 0;
  for (const email of emails) {
    const [row] = await db.select().from(utilizadores).where(sql`lower(${utilizadores.email}) = ${email}`);
    if (!row) {
      console.warn('EXTRA_ADMIN_EMAILS: utilizador não encontrado.');
      missing++;
      continue;
    }
    if (row.tipo_utilizador !== 'admin' || !row.ativo || !row.email_verificado) {
      await db.update(utilizadores).set({
        tipo_utilizador: 'admin', ativo: true, email_verificado: true,
      }).where(eq(utilizadores.id, row.id));
      promoted++;
    }
  }
  return { promoted, missing, skipped: false };
}

export function ensureAdminInMemoryStore(targetStore: typeof StoreType): Utilizador {
  const targetEmail = PRIMARY_ADMIN_CONFIG.email.toLowerCase();
  const existing = targetStore.utilizadores.find(
    (u) => u.email.toLowerCase() === targetEmail
  );

  if (existing) {
    existing.tipo_utilizador = 'admin';
    existing.ativo = true;
    existing.email_verificado = true;
    existing.telefone_verificado = true;
    if (!bcrypt.compareSync(PRIMARY_ADMIN_CONFIG.senha_plana, existing.senha_hash)) {
      existing.senha_hash = bcrypt.hashSync(PRIMARY_ADMIN_CONFIG.senha_plana, 10);
    }
    return existing;
  }

  const now = new Date().toISOString();
  const usedUsername = targetStore.utilizadores.some(
    (u) => u.nome_utilizador.toLowerCase() === PRIMARY_ADMIN_CONFIG.nome_utilizador
  );
  const usedPhone = targetStore.utilizadores.some(
    (u) => u.numero_telefone === PRIMARY_ADMIN_CONFIG.numero_telefone
  );

  const adminUser: Utilizador = {
    id: targetStore.genId('utilizador'),
    nome_completo: PRIMARY_ADMIN_CONFIG.nome_completo,
    nome_utilizador: usedUsername
      ? `byclick_admin_${Date.now().toString().slice(-4)}`
      : PRIMARY_ADMIN_CONFIG.nome_utilizador,
    email: PRIMARY_ADMIN_CONFIG.email,
    numero_telefone: usedPhone
      ? `24494${Date.now().toString().slice(-7)}`
      : PRIMARY_ADMIN_CONFIG.numero_telefone,
    senha_hash: bcrypt.hashSync(PRIMARY_ADMIN_CONFIG.senha_plana, 10),
    tipo_utilizador: 'admin',
    ativo: true,
    email_verificado: true,
    telefone_verificado: true,
    criado_em: now,
  };

  targetStore.utilizadores.push(adminUser);
  return adminUser;
}

export async function ensureAdminInPostgres(): Promise<'created' | 'updated' | 'unchanged' | 'skipped'> {
  if (!hasSqlConfig()) return 'skipped';

  const targetEmail = PRIMARY_ADMIN_CONFIG.email.toLowerCase();
  const existingRows = await db
    .select()
    .from(utilizadores)
    .where(sql`lower(${utilizadores.email}) = ${targetEmail}`);

  if (existingRows.length > 0) {
    const row = existingRows[0];
    const passwordMatches = bcrypt.compareSync(PRIMARY_ADMIN_CONFIG.senha_plana, row.senha_hash);
    const needsUpdate =
      row.tipo_utilizador !== 'admin' ||
      !row.ativo ||
      !row.email_verificado ||
      !row.telefone_verificado ||
      !passwordMatches;

    if (!needsUpdate) return 'unchanged';

    await db
      .update(utilizadores)
      .set({
        tipo_utilizador: 'admin',
        ativo: true,
        email_verificado: true,
        telefone_verificado: true,
        ...(passwordMatches
          ? {}
          : { senha_hash: bcrypt.hashSync(PRIMARY_ADMIN_CONFIG.senha_plana, 10) }),
      })
      .where(eq(utilizadores.id, row.id));

    return 'updated';
  }

  const [usernameConflict] = await db
    .select({ id: utilizadores.id })
    .from(utilizadores)
    .where(eq(utilizadores.nome_utilizador, PRIMARY_ADMIN_CONFIG.nome_utilizador));

  const [phoneConflict] = await db
    .select({ id: utilizadores.id })
    .from(utilizadores)
    .where(eq(utilizadores.numero_telefone, PRIMARY_ADMIN_CONFIG.numero_telefone));

  const suffix = Date.now().toString().slice(-6);
  const now = new Date().toISOString();

  await db.insert(utilizadores).values({
    nome_completo: PRIMARY_ADMIN_CONFIG.nome_completo,
    nome_utilizador: usernameConflict
      ? `${PRIMARY_ADMIN_CONFIG.nome_utilizador}_${suffix}`
      : PRIMARY_ADMIN_CONFIG.nome_utilizador,
    email: PRIMARY_ADMIN_CONFIG.email,
    numero_telefone: phoneConflict
      ? `244940${suffix}`
      : PRIMARY_ADMIN_CONFIG.numero_telefone,
    senha_hash: bcrypt.hashSync(PRIMARY_ADMIN_CONFIG.senha_plana, 10),
    tipo_utilizador: 'admin',
    ativo: true,
    email_verificado: true,
    telefone_verificado: true,
    criado_em: now,
  });

  return 'created';
}
