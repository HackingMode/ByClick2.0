import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStoreProfileSummary,
  buildWhatsappStoreUrl,
  computeStoreCatalogCounts,
  filterStoreCatalog,
  formatStoreDistanceLabel,
  type StoreOfferItem,
} from './storeProfile';

const SAMPLE_ITEMS: StoreOfferItem[] = [
  { id: 1, tipo: 'produto', nome: 'Portátil Ultrabook', preco: 640000, condicao: 'Novo', modalidade_resumo: 'Entrega ou recolha na loja' },
  { id: 2, tipo: 'servico', nome: 'Assistência informática', preco: 15000, modalidade_resumo: 'Online ou presencial' },
  { id: 3, tipo: 'imovel', nome: 'Apartamento T3 Talatona', preco: 85000000, modalidade_resumo: 'Venda • Visita presencial' },
];

test('computeStoreCatalogCounts and filterStoreCatalog filter by kind and search query', () => {
  const counts = computeStoreCatalogCounts(SAMPLE_ITEMS);
  assert.deepEqual(counts, { total: 3, produto: 1, servico: 1, imovel: 1 });

  assert.equal(filterStoreCatalog(SAMPLE_ITEMS, 'all').length, 3);
  assert.equal(filterStoreCatalog(SAMPLE_ITEMS, 'produto').length, 1);
  assert.equal(filterStoreCatalog(SAMPLE_ITEMS, 'servico').length, 1);
  assert.equal(filterStoreCatalog(SAMPLE_ITEMS, 'imovel').length, 1);
  assert.equal(filterStoreCatalog(SAMPLE_ITEMS, 'all', 'talatona')[0]?.id, 3);
});

test('buildStoreProfileSummary exposes address, route capability, and nearest branch for companies', () => {
  const summary = buildStoreProfileSummary(
    {
      id: 3,
      nome_loja: 'Kwanza Tech & Casa Lda',
      tipo_vendedor: 'empresa',
      tipo_loja: 'ambos',
      verificado: true,
      avaliacao_media: 4.9,
      total_vendas: 41,
      whatsapp: '244923000005',
      provincia: 'Luanda',
      municipio: 'Maianga',
      endereco_completo: 'Av. Revolução de Outubro, Maianga, Luanda',
      latitude: -8.8383,
      longitude: 13.2344,
      branches: [
        {
          id: 10,
          nome: 'Kwanza Tech · Talatona',
          provincia: 'Luanda',
          municipio: 'Talatona',
          endereco_completo: 'Via S8, Talatona',
          latitude: -8.918,
          longitude: 13.188,
          horario_funcionamento: '08h00 – 20h00',
          principal: false,
        },
        {
          id: 11,
          nome: 'Kwanza Tech · Maianga',
          provincia: 'Luanda',
          municipio: 'Maianga',
          endereco_completo: 'Av. Revolução de Outubro',
          latitude: -8.8383,
          longitude: 13.2344,
          principal: true,
        },
      ],
    },
    { lat: -8.917, lon: 13.188 }
  );

  assert.equal(summary.isEmpresa, true);
  assert.equal(summary.pode_tracar_rota, true);
  assert.equal(summary.activeBranch?.id, 10);
  assert.ok(summary.distancia_m !== null && summary.distancia_m < 300);
  assert.match(summary.distanceLabel || '', /m de si/);
  assert.equal(summary.branchesCount, 2);
  assert.match(summary.whatsappUrl || '', /^https:\/\/wa\.me\/244923000005\?/);
});

test('buildStoreProfileSummary hides residential coordinates and route for individual sellers', () => {
  const summary = buildStoreProfileSummary(
    {
      id: 1,
      nome_loja: 'Luanda Concept Store',
      tipo_vendedor: 'individual',
      tipo_loja: 'ambos',
      verificado: true,
      avaliacao_media: 4.9,
      total_vendas: 38,
      whatsapp: '923000002',
      provincia: 'Luanda',
      municipio: 'Ingombota',
      bairro: 'Ingombota',
      endereco_completo: 'Rua privada 123, Apartamento 4',
      latitude: -8.8147,
      longitude: 13.2302,
    },
    { lat: -8.815, lon: 13.23 }
  );

  assert.equal(summary.isEmpresa, false);
  assert.equal(summary.pode_tracar_rota, false);
  assert.equal(summary.latitude, null);
  assert.equal(summary.longitude, null);
  assert.equal(summary.distancia_m, null);
  assert.doesNotMatch(summary.addressText, /Apartamento 4/);
  assert.match(summary.addressText, /Morada oculta/);
  assert.match(summary.whatsappUrl || '', /^https:\/\/wa\.me\/244923000002\?/);
});

test('formatStoreDistanceLabel and buildWhatsappStoreUrl handle edge inputs cleanly', () => {
  assert.equal(formatStoreDistanceLabel(180), '~180 m de si');
  assert.equal(formatStoreDistanceLabel(2450), '~2,5 km de si');
  assert.equal(formatStoreDistanceLabel(null), null);
  assert.equal(buildWhatsappStoreUrl('', 'Loja'), null);
});
