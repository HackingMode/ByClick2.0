import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { store } from '../store.js';
import { PRIMARY_ADMIN_CONFIG, ensureAdminInMemoryStore } from './adminSeed.js';

test('store includes primary admin account with requested email and password', () => {
  const admin = store.utilizadores.find(
    (u) => u.email.toLowerCase() === PRIMARY_ADMIN_CONFIG.email.toLowerCase()
  );
  assert.ok(admin, 'Admin user should exist in store');
  assert.equal(admin.tipo_utilizador, 'admin');
  assert.equal(admin.ativo, true);
  assert.equal(admin.email_verificado, true);
  assert.equal(admin.telefone_verificado, true);
  assert.equal(bcrypt.compareSync(PRIMARY_ADMIN_CONFIG.senha_plana, admin.senha_hash), true);
});

test('ensureAdminInMemoryStore is idempotent and restores password/role if altered', () => {
  const countBefore = store.utilizadores.filter(
    (u) => u.email.toLowerCase() === PRIMARY_ADMIN_CONFIG.email.toLowerCase()
  ).length;
  assert.equal(countBefore, 1);

  const admin = ensureAdminInMemoryStore(store);
  admin.tipo_utilizador = 'comprador';
  admin.senha_hash = 'outro_hash';

  const restored = ensureAdminInMemoryStore(store);
  assert.equal(restored.tipo_utilizador, 'admin');
  assert.equal(bcrypt.compareSync(PRIMARY_ADMIN_CONFIG.senha_plana, restored.senha_hash), true);

  const countAfter = store.utilizadores.filter(
    (u) => u.email.toLowerCase() === PRIMARY_ADMIN_CONFIG.email.toLowerCase()
  ).length;
  assert.equal(countAfter, 1);
});
