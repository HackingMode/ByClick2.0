import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { db } from './index.js';
import { utilizadores } from './schema.js';

export async function getOrCreateUser(uid: string, email: string, nomeCompleto?: string) {
  try {
    const existingByUid = await db
      .select()
      .from(utilizadores)
      .where(eq(utilizadores.uid, uid))
      .limit(1);

    if (existingByUid[0]) {
      const updated = await db
        .update(utilizadores)
        .set({ email, ultimo_login: new Date().toISOString() })
        .where(eq(utilizadores.uid, uid))
        .returning();
      return updated[0];
    }

    const existingByEmail = await db
      .select()
      .from(utilizadores)
      .where(eq(utilizadores.email, email.toLowerCase()))
      .limit(1);

    if (existingByEmail[0]) {
      const linked = await db
        .update(utilizadores)
        .set({ uid, email_verificado: true, ultimo_login: new Date().toISOString() })
        .where(eq(utilizadores.id, existingByEmail[0].id))
        .returning();
      return linked[0];
    }

    const baseUsername = email.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24) || 'utilizador';
    const uniqueSuffix = crypto.randomInt(100, 999);
    const placeholderHash = bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 8);
    const now = new Date().toISOString();

    const inserted = await db
      .insert(utilizadores)
      .values({
        uid,
        nome_completo: nomeCompleto?.trim() || baseUsername,
        nome_utilizador: `${baseUsername}.${uniqueSuffix}`,
        email: email.toLowerCase(),
        numero_telefone: `244900${String(crypto.randomInt(100000, 999999))}`,
        senha_hash: placeholderHash,
        tipo_utilizador: 'comprador',
        ativo: true,
        email_verificado: true,
        telefone_verificado: false,
        criado_em: now,
        ultimo_login: now,
      })
      .onConflictDoUpdate({
        target: utilizadores.uid,
        set: { email: email.toLowerCase(), ultimo_login: now },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getUsers() {
  try {
    return await db.select().from(utilizadores);
  } catch (error) {
    console.error('Database query failed in getUsers:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
