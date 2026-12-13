import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAcquisitionRequestMessage,
  canShowTraceRoute,
  normalizeProductAcquisition,
  resolveAcquisitionScenario,
  validateProductAcquisition,
} from './productAcquisition';

test('normalizeProductAcquisition sets safe defaults and clears disabled modality metadata', () => {
  const normalized = normalizeProductAcquisition(
    {
      condicao: 'usado',
      estado_disponibilidade: 'sob_consulta',
      entrega_disponivel: false,
      taxa_entrega: 3000,
      zonas_entrega: 'Maianga',
      aceita_estafeta: true,
      recolha_disponivel: true,
      zona_preferencial: 'Ingombota, Luanda',
      ponto_encontro_fixo: 'Largo da Independência',
    },
    { isEmpresa: false }
  );

  assert.equal(normalized.condicao, 'usado');
  assert.equal(normalized.estado_disponibilidade, 'sob_consulta');
  assert.equal(normalized.entrega_disponivel, false);
  assert.equal(normalized.taxa_entrega, null);
  assert.equal(normalized.zonas_entrega, null);
  assert.equal(normalized.aceita_estafeta, false);
  assert.equal(normalized.recolha_disponivel, true);
  assert.equal(normalized.zona_preferencial, 'Ingombota, Luanda');
  assert.equal(normalized.ponto_encontro_fixo, 'Largo da Independência');
});

test('validateProductAcquisition requires at least one acquisition modality and non-negative delivery fee', () => {
  const neither = normalizeProductAcquisition({
    entrega_disponivel: false,
    recolha_disponivel: false,
  });
  const resNeither = validateProductAcquisition(neither, true);
  assert.equal(resNeither.ok, false);

  const negativeFee = normalizeProductAcquisition({
    entrega_disponivel: true,
    entrega_gratuita: false,
    taxa_entrega: -500,
    recolha_disponivel: false,
  });
  const resNeg = validateProductAcquisition(negativeFee, true);
  assert.equal(resNeg.ok, false);

  const zeroPaidFee = normalizeProductAcquisition({
    entrega_disponivel: true,
    entrega_gratuita: false,
    taxa_entrega: 0,
    recolha_disponivel: false,
  });
  const resZeroPaid = validateProductAcquisition(zeroPaidFee, true);
  assert.equal(resZeroPaid.ok, false);

  const freeDelivery = normalizeProductAcquisition({
    entrega_disponivel: true,
    entrega_gratuita: true,
    taxa_entrega: 5000,
    recolha_disponivel: false,
  });
  assert.equal(freeDelivery.taxa_entrega, 0);
  assert.equal(validateProductAcquisition(freeDelivery, true).ok, true);
});

test('resolveAcquisitionScenario selects A (delivery only), B (pickup only), and C (both)', () => {
  assert.equal(
    resolveAcquisitionScenario({ entrega_disponivel: true, recolha_disponivel: false }),
    'A'
  );
  assert.equal(
    resolveAcquisitionScenario({ entrega_disponivel: false, recolha_disponivel: true }),
    'B'
  );
  assert.equal(
    resolveAcquisitionScenario({ entrega_disponivel: true, recolha_disponivel: true }),
    'C'
  );
});

test('canShowTraceRoute blocks individual sellers without public commercial point and enables physical company stores', () => {
  assert.equal(
    canShowTraceRoute({
      isEmpresa: false,
      latitude: -8.8147,
      longitude: 13.2302,
      hasPublicCommercialPoint: false,
    }),
    false
  );
  assert.equal(
    canShowTraceRoute({
      isEmpresa: false,
      latitude: null,
      longitude: null,
      hasPublicCommercialPoint: false,
    }),
    false
  );
  assert.equal(
    canShowTraceRoute({
      isEmpresa: true,
      latitude: -8.839,
      longitude: 13.289,
    }),
    true
  );
});

test('buildAcquisitionRequestMessage produces clear titles and structured intermediary details', () => {
  const delivery = buildAcquisitionRequestMessage({
    tipo_solicitacao: 'entrega',
    produtoNome: 'Smartphone premium',
    endereco_entrega: 'Talatona, Rua S8',
    ponto_referencia: 'Junto ao Belas Shopping',
  });
  assert.match(delivery.titulo, /Pedido de entrega/);
  assert.match(delivery.corpo, /Talatona, Rua S8/);
  assert.match(delivery.corpo, /Belas Shopping/);

  const pickup = buildAcquisitionRequestMessage({
    tipo_solicitacao: 'recolha',
    produtoNome: 'Portátil para trabalho',
    ponto_encontro: 'Shopping Fortaleza (Maianga)',
    data_hora_sugerida: 'Amanhã, 15h00',
  });
  assert.match(pickup.titulo, /Ponto de encontro/);
  assert.match(pickup.corpo, /Shopping Fortaleza/);
  assert.match(pickup.corpo, /Amanhã, 15h00/);
});
