import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCardMetadataForProdutoContacto,
  contarConversasPorFiltro,
  filtrarConversasChat,
  formatarHoraMensagem,
  gerarIniciaisContato,
  obterRespostasRapidas,
} from './messaging';

test('gerarIniciaisContato handles full names, single names, and empty values', () => {
  assert.equal(gerarIniciaisContato('João Manuel'), 'JM');
  assert.equal(gerarIniciaisContato('Ana Maria de Sousa'), 'AS');
  assert.equal(gerarIniciaisContato('KitandaTech'), 'KI');
  assert.equal(gerarIniciaisContato(''), 'BC');
});

test('filtrarConversasChat filters by category, unread status, and search query', () => {
  const sample = [
    { id: 1, categoria: 'produto' as const, titulo_anuncio: 'Smartphone premium', contraparte_nome: 'Ana Manuel', ultima_mensagem: 'Confirmado para hoje', nao_lidas: 2 },
    { id: 2, categoria: 'servico' as const, titulo_anuncio: 'Assistência informática', contraparte_nome: 'Mário Costa', ultima_mensagem: 'Amanhã às 10h', nao_lidas: 0 },
    { id: 3, categoria: 'imovel' as const, titulo_anuncio: 'Apartamento T3 em Talatona', contraparte_nome: 'Carlos Neto', ultima_mensagem: 'Visita marcada', nao_lidas: 1 },
  ];

  assert.equal(filtrarConversasChat(sample, 'all').length, 3);
  assert.deepEqual(filtrarConversasChat(sample, 'unread').map((c) => c.id), [1, 3]);
  assert.deepEqual(filtrarConversasChat(sample, 'servico').map((c) => c.id), [2]);
  assert.deepEqual(filtrarConversasChat(sample, 'all', 'talatona').map((c) => c.id), [3]);
  assert.deepEqual(filtrarConversasChat(sample, 'unread', 'ana').map((c) => c.id), [1]);

  const counts = contarConversasPorFiltro(sample);
  assert.deepEqual(counts, { all: 3, unread: 2, produto: 1, servico: 1, imovel: 1 });
});

test('formatarHoraMensagem formats today, yesterday, and older dates cleanly', () => {
  const now = new Date('2026-12-12T15:00:00Z').getTime();
  const todayStr = '2026-12-12T10:42:00Z';
  const yesterdayStr = '2026-12-11T16:20:00Z';
  const olderStr = '2026-12-05T09:15:00Z';

  assert.match(formatarHoraMensagem(todayStr, now), /^\d{2}:\d{2}$/);
  assert.match(formatarHoraMensagem(yesterdayStr, now), /^Ontem, \d{2}:\d{2}$/);
  assert.match(formatarHoraMensagem(olderStr, now), /^05 Dez \d{2}:\d{2}$/);
});

test('obterRespostasRapidas adapts presets to role and listing category', () => {
  const buyerProduct = obterRespostasRapidas('comprador', 'produto');
  assert.equal(buyerProduct.length, 3);
  assert.ok(buyerProduct.some((r) => r.id === 'delivery'));

  const buyerImovel = obterRespostasRapidas('comprador', 'imovel');
  assert.ok(buyerImovel.some((r) => r.id === 'visit'));

  const sellerProduct = obterRespostasRapidas('vendedor', 'produto');
  assert.ok(sellerProduct.some((r) => r.id === 'confirm-delivery'));
});

test('buildCardMetadataForProdutoContacto generates structured cards for delivery and pickup', () => {
  const delivery = buildCardMetadataForProdutoContacto({
    tipo_solicitacao: 'entrega',
    endereco_entrega: 'Talatona, Casa 14',
    ponto_referencia: 'Junto ao Belas Shopping',
  });
  assert.equal(delivery.tipo_mensagem, 'card_entrega');
  assert.equal(delivery.card_meta?.badgeVariant, 'primary');
  assert.match(delivery.card_meta?.detalhes || '', /Talatona, Casa 14/);

  const pickup = buildCardMetadataForProdutoContacto({
    tipo_solicitacao: 'recolha',
    ponto_encontro: 'Shopping Avenida Morro Bento',
    data_hora_sugerida: '16:30',
  });
  assert.equal(pickup.tipo_mensagem, 'card_recolha');
  assert.equal(pickup.card_meta?.badgeVariant, 'warning');
  assert.match(pickup.card_meta?.detalhes || '', /Shopping Avenida Morro Bento/);
});
