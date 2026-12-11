import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDiscountPercent,
  buildWhatsappProductUrl,
  computeRouteEstimate,
  buildSellerPrivacySummary,
  formatProdutoSpecs,
} from './productDetail';

test('computeDiscountPercent computes valid discount and rejects invalid inputs', () => {
  assert.equal(computeDiscountPercent(210000, 185000), 12);
  assert.equal(computeDiscountPercent(100000, 100000), null);
  assert.equal(computeDiscountPercent(100000, 120000), null);
  assert.equal(computeDiscountPercent(100000, null), null);
});

test('buildWhatsappProductUrl normalizes Angolan phone and encodes product message', () => {
  const url = buildWhatsappProductUrl('928 144 032', 'Cafeteira Espresso Pro', 'Café & Cia');
  assert.ok(url?.startsWith('https://wa.me/244928144032?text='));
  assert.ok(url?.includes(encodeURIComponent('Cafeteira Espresso Pro')));
  assert.equal(buildWhatsappProductUrl('', 'Produto'), null);
});

test('computeRouteEstimate calculates distance and walking/driving ETA', () => {
  const shortRoute = computeRouteEstimate(-8.918, 13.19, -8.9195, 13.19);
  assert.ok(shortRoute);
  assert.ok(shortRoute.distanceMeters > 100 && shortRoute.distanceMeters < 250);
  assert.match(shortRoute.label, /^Rota: \d+ m • ~\d+ min$/);

  const missingCoords = computeRouteEstimate(-8.918, 13.19, null, null);
  assert.equal(missingCoords, null);
});

test('buildSellerPrivacySummary hides physical map and address for individual sellers', () => {
  const individual = buildSellerPrivacySummary({
    vendedor_tipo: 'individual',
    vendedor_nome: 'Vendedor Luanda',
    vendedor_latitude: -8.9,
    vendedor_longitude: 13.2,
  });
  assert.equal(individual.isEmpresa, false);
  assert.equal(individual.canShowMap, false);
  assert.equal(individual.displayLocation, 'Entrega combinada');

  const empresa = buildSellerPrivacySummary({
    vendedor_tipo: 'empresa',
    vendedor_nome: 'Kwanza Tech & Casa',
    vendedor_verificado: true,
    vendedor_latitude: -8.836,
    vendedor_longitude: 13.237,
    localizacao: 'Maianga, Luanda',
  });
  assert.equal(empresa.isEmpresa, true);
  assert.equal(empresa.canShowMap, true);
  assert.equal(empresa.badgeLabel, 'Loja verificada');
  assert.equal(empresa.displayLocation, 'Maianga, Luanda');
});

test('formatProdutoSpecs builds 3 spec chips matching stock, condition, and delivery mode', () => {
  const specs = formatProdutoSpecs({ stock: 10, condicao: 'novo', vendedor_tipo: 'empresa' });
  assert.equal(specs.length, 3);
  assert.equal(specs[0].value, '10 un.');
  assert.equal(specs[1].value, 'Novo');
  assert.equal(specs[2].value, 'Na loja');
});
