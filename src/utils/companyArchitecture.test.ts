import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPerformCompanyAction,
  computeTotalProductStock,
  normalizeAccountRole,
  normalizeImovelOwnership,
  normalizeLegacyUserType,
  normalizeProductStoreStocks,
  resolveProductStoreBranches,
} from './companyArchitecture';
import type { LojaEmpresa } from '../store';

test('normalizeAccountRole and normalizeLegacyUserType map 2-entity terminology cleanly', () => {
  assert.equal(normalizeAccountRole('cliente'), 'cliente');
  assert.equal(normalizeAccountRole('comprador'), 'cliente');
  assert.equal(normalizeAccountRole('anunciante'), 'anunciante');
  assert.equal(normalizeAccountRole('vendedor'), 'anunciante');
  assert.equal(normalizeAccountRole('admin'), 'admin');

  assert.equal(normalizeLegacyUserType('cliente'), 'comprador');
  assert.equal(normalizeLegacyUserType('anunciante'), 'vendedor');
  assert.equal(normalizeLegacyUserType('admin'), 'admin');
});

test('canPerformCompanyAction enforces RBAC for administrador, gestor_comercial, gestor_loja, and funcionario', () => {
  assert.equal(
    canPerformCompanyAction({ papel: 'administrador', ativo: true, lojas_ids: [] }, 'manage_members'),
    true
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'gestor_comercial', ativo: true, lojas_ids: [] }, 'manage_stores'),
    true
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'gestor_comercial', ativo: true, lojas_ids: [] }, 'manage_members'),
    false
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'gestor_loja', ativo: true, lojas_ids: [10] }, 'manage_store_stock', 10),
    true
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'gestor_loja', ativo: true, lojas_ids: [10] }, 'manage_store_stock', 11),
    false
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'gestor_loja', ativo: true, lojas_ids: [10] }, 'manage_stores'),
    false
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'funcionario', ativo: true, lojas_ids: [] }, 'view_company'),
    true
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'funcionario', ativo: true, lojas_ids: [] }, 'manage_orders'),
    false
  );
  assert.equal(
    canPerformCompanyAction({ papel: 'administrador', ativo: false, lojas_ids: [] }, 'view_company'),
    false
  );
});

test('resolveProductStoreBranches selects nearest in-stock branch and computes route reachability (200m-2,5km)', () => {
  const stores: LojaEmpresa[] = [
    {
      id: 1,
      empresa_id: 3,
      nome: 'Loja Maianga',
      provincia: 'Luanda',
      municipio: 'Maianga',
      bairro: 'Maianga',
      endereco_completo: 'Av. Revolução de Outubro, Maianga',
      latitude: -8.8383,
      longitude: 13.2344,
      ativo: true,
      principal: true,
      criado_em: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 2,
      empresa_id: 3,
      nome: 'Loja Talatona',
      provincia: 'Luanda',
      municipio: 'Talatona',
      bairro: 'Talatona',
      endereco_completo: 'Belas Business Park, Talatona',
      latitude: -8.918,
      longitude: 13.19,
      ativo: true,
      principal: false,
      criado_em: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 3,
      empresa_id: 3,
      nome: 'Loja Viana (Esgotada)',
      provincia: 'Luanda',
      municipio: 'Viana',
      bairro: 'Viana',
      endereco_completo: 'Estrada de Catete, Viana',
      latitude: -8.902,
      longitude: 13.372,
      ativo: true,
      principal: false,
      criado_em: '2026-12-03T10:00:00.000Z',
    },
  ];

  const lojasStock = normalizeProductStoreStocks(
    [
      { loja_id: 1, disponivel: true, stock: 7, preco_loja: null },
      { loja_id: 2, disponivel: true, stock: 4, preco_loja: 49500 },
      { loja_id: 3, disponivel: false, stock: 12 },
      { loja_id: 999, disponivel: true, stock: 5 },
    ],
    [1, 2, 3],
    50000
  );

  assert.equal(lojasStock.length, 3);
  assert.equal(computeTotalProductStock(lojasStock, 0), 11);

  // Buyer near Talatona (-8.916, 13.186) -> Loja Talatona is closest (~480m)
  const resolution = resolveProductStoreBranches(
    { preco: 50000, preco_promocional: null, stock: 11, lojas_stock: lojasStock },
    stores,
    -8.916,
    13.186
  );

  assert.equal(resolution.totalStock, 11);
  assert.equal(resolution.inStockBranches.length, 2);
  assert.equal(resolution.primaryBranch?.loja_id, 2);
  assert.equal(resolution.primaryBranch?.preco, 49500);
  assert.equal(resolution.primaryBranch?.dentro_alcance_rota, true);
  assert.ok((resolution.primaryBranch?.distancia_metros ?? 99999) < 1000);
});

test('normalizeImovelOwnership preserves authorization info only for third-party properties', () => {
  assert.deepEqual(normalizeImovelOwnership('proprio', 'Qualquer texto'), {
    proprietario_tipo: 'proprio',
    autorizacao_terceiro_info: null,
  });
  assert.deepEqual(normalizeImovelOwnership('terceiro', '  Contrato nº 44/2026 - Sr. Domingos  '), {
    proprietario_tipo: 'terceiro',
    autorizacao_terceiro_info: 'Contrato nº 44/2026 - Sr. Domingos',
  });
});
