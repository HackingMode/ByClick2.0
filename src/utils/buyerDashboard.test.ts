import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVitrineSearchUrl,
  summarizeBuyerOrders,
  formatBuyerOfferUrl,
  computeDiscoveryCounts,
} from './buyerDashboard';

test('buildVitrineSearchUrl constrói URL de pesquisa com texto, preço máximo, categoria e coordenadas', () => {
  assert.equal(
    buildVitrineSearchUrl({
      q: 'Portátil',
      maxPreco: 500000,
      lat: -8.916,
      lon: 13.186,
      raioM: 15000,
      tipo: 'produto',
    }),
    '../../vitrine/?q=Port%C3%A1til&tipo=produto&max_preco=500000&lat=-8.916&lon=13.186&raio_m=15000'
  );
  assert.equal(buildVitrineSearchUrl({}), '../../vitrine/');
});

test('summarizeBuyerOrders calcula totais, em curso, entregues e valor gasto', () => {
  const summary = summarizeBuyerOrders(
    [
      { id: 1, status: 'pendente', valor_total: 25000 },
      { id: 2, status: 'entregue', valor_total: 40000 },
      { id: 3, status: 'cancelado', valor_total: 90000 },
    ],
    [{ id: 4, status: 'confirmado', valor_total: 15000 }]
  );
  assert.deepEqual(summary, {
    total: 4,
    pending: 2,
    delivered: 1,
    spentKz: 80000,
  });
});

test('formatBuyerOfferUrl resolve o caminho correto para produto, serviço e imóvel', () => {
  assert.equal(formatBuyerOfferUrl({ id: 5, tipo: 'produto' }), '../../produto/?id=5');
  assert.equal(formatBuyerOfferUrl({ id: 2, tipo: 'servico' }), '../../servico/?id=2');
  assert.equal(formatBuyerOfferUrl({ id: 9, tipo: 'imovel' }), '../../imovel/index.html?id=9');
});

test('computeDiscoveryCounts agrupa ofertas por imóveis, serviços e produtos', () => {
  const counts = computeDiscoveryCounts([
    { tipo: 'imovel' },
    { tipo: 'servico' },
    { tipo: 'servico' },
    { tipo: 'produto' },
    { tipo: 'produto' },
    { tipo: 'produto' },
  ]);
  assert.deepEqual(counts, { imoveis: 1, servicos: 2, produtos: 3, total: 6 });
});
