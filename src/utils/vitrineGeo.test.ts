import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampRadiusMeters,
  calculateHaversineKm,
  computeDynamicMovementRadiusMeters,
  evaluateOfferGeoAndPrivacy,
  MIN_RADIUS_METERS,
  MAX_RADIUS_METERS,
} from './vitrineGeo';

test('clampRadiusMeters enforces 10m minimum and 15km maximum', () => {
  assert.equal(clampRadiusMeters('all'), null);
  assert.equal(clampRadiusMeters(''), null);
  assert.equal(clampRadiusMeters(null), null);
  assert.equal(clampRadiusMeters(2), MIN_RADIUS_METERS);
  assert.equal(clampRadiusMeters(10), 10);
  assert.equal(clampRadiusMeters(500), 500);
  assert.equal(clampRadiusMeters(15000), MAX_RADIUS_METERS);
  assert.equal(clampRadiusMeters(50000), MAX_RADIUS_METERS);
});

test('individual seller product hides physical location and map pin while filtering nearby', () => {
  // Buyer in Ingombota, Luanda; seller also in Ingombota (~0.5 km away)
  const near = evaluateOfferGeoAndPrivacy({
    tipo: 'produto',
    tipoVendedor: 'individual',
    buyerLat: -8.8147,
    buyerLon: 13.2302,
    searchRadiusMeters: 5000,
    itemLat: -8.818,
    itemLon: 13.232,
    itemProvincia: 'Luanda',
    itemMunicipio: 'Ingombota',
    itemBairro: 'Maculusso',
    itemEndereco: 'Rua Comandante Gika, 10',
  });

  assert.equal(near.included, true);
  assert.equal(near.ocultarLocalizacao, true);
  assert.equal(near.podeExibirNoMapa, false);
  assert.equal(near.publicLatitude, null);
  assert.equal(near.publicLongitude, null);
  assert.equal(near.distanciaKm, null);
  assert.equal(near.publicEndereco, null);
  assert.match(near.localizacaoResumo, /Vendedor individual/i);

  // Strict 10m filter rejects item 400m away even for individual product
  const strictTooFar = evaluateOfferGeoAndPrivacy({
    tipo: 'produto',
    tipoVendedor: 'individual',
    buyerLat: -8.8147,
    buyerLon: 13.2302,
    searchRadiusMeters: 10,
    itemLat: -8.818,
    itemLon: 13.232,
    itemProvincia: 'Luanda',
    itemMunicipio: 'Ingombota',
  });
  assert.equal(strictTooFar.included, false);
});

test('company product exposes physical store location, coordinates, and distance', () => {
  const res = evaluateOfferGeoAndPrivacy({
    tipo: 'produto',
    tipoVendedor: 'empresa',
    buyerLat: -8.8147,
    buyerLon: 13.2302,
    searchRadiusMeters: 15000,
    itemLat: -8.8383,
    itemLon: 13.2344,
    itemProvincia: 'Luanda',
    itemMunicipio: 'Maianga',
    itemEndereco: 'Av. 21 de Janeiro, Maianga',
  });

  assert.equal(res.included, true);
  assert.equal(res.ocultarLocalizacao, false);
  assert.equal(res.podeExibirNoMapa, true);
  assert.equal(res.publicLatitude, -8.8383);
  assert.equal(res.publicLongitude, 13.2344);
  assert.ok(res.distanciaKm !== null && res.distanciaKm > 2 && res.distanciaKm < 3.5);
  assert.equal(res.publicMunicipio, 'Maianga');
});

test('imovel ALWAYS exposes real location and map pin even when seller is individual', () => {
  const res = evaluateOfferGeoAndPrivacy({
    tipo: 'imovel',
    tipoVendedor: 'individual',
    buyerLat: -8.916,
    buyerLon: 13.186,
    searchRadiusMeters: 5000,
    itemLat: -8.918,
    itemLon: 13.19,
    itemProvincia: 'Luanda',
    itemMunicipio: 'Talatona',
    itemEndereco: 'Condomínio Horizonte, Talatona',
  });

  assert.equal(res.included, true);
  assert.equal(res.ocultarLocalizacao, false);
  assert.equal(res.podeExibirNoMapa, true);
  assert.equal(res.publicLatitude, -8.918);
  assert.equal(res.publicLongitude, 13.19);
  assert.ok(res.distanciaMetros !== null && res.distanciaMetros < 1000);
  assert.equal(res.publicEndereco, 'Condomínio Horizonte, Talatona');
});

test('individual service is delivered when buyer is within service coverage radius without leaking home pin', () => {
  const inside = evaluateOfferGeoAndPrivacy({
    tipo: 'servico',
    tipoVendedor: 'individual',
    buyerLat: -8.84,
    buyerLon: 13.23,
    searchRadiusMeters: 15000,
    itemLat: -8.8147,
    itemLon: 13.2302,
    serviceRaioAtuacaoKm: 10,
  });

  assert.equal(inside.included, true);
  assert.equal(inside.emAreaAtendimento, true);
  assert.equal(inside.ocultarLocalizacao, true);
  assert.equal(inside.podeExibirNoMapa, false);
  assert.equal(inside.publicLatitude, null);

  // Outside provider's 5km service radius even when search radius is 15km
  const outsideServiceRadius = evaluateOfferGeoAndPrivacy({
    tipo: 'servico',
    tipoVendedor: 'individual',
    buyerLat: -8.918,
    buyerLon: 13.19,
    searchRadiusMeters: 15000,
    itemLat: -8.8147,
    itemLon: 13.2302,
    serviceRaioAtuacaoKm: 5,
  });

  assert.equal(outsideServiceRadius.included, false);
});

test('computeDynamicMovementRadiusMeters detects direction and adjusts adaptive radius inside 10m-15km', () => {
  // Stationary
  const still = computeDynamicMovementRadiusMeters({
    baseRadiusMeters: 1000,
    prevLat: -8.8147,
    prevLon: 13.2302,
    nextLat: -8.8147,
    nextLon: 13.2302,
    speedMps: 0,
    adaptiveEnabled: true,
  });
  assert.equal(still.isMoving, false);
  assert.equal(still.effectiveRadiusMeters, 1000);

  // Moving south toward Talatona at vehicle speed
  const moving = computeDynamicMovementRadiusMeters({
    baseRadiusMeters: 5000,
    prevLat: -8.8147,
    prevLon: 13.2302,
    nextLat: -8.825,
    nextLon: 13.2302,
    speedMps: 12,
    adaptiveEnabled: true,
  });
  assert.equal(moving.isMoving, true);
  assert.equal(moving.directionLabel, 'Sul');
  assert.ok(moving.displacementMeters > 1000);
  assert.equal(moving.effectiveRadiusMeters, 7000);

  // Never exceeds 15km
  const capped = computeDynamicMovementRadiusMeters({
    baseRadiusMeters: 14000,
    prevLat: -8.8147,
    prevLon: 13.2302,
    nextLat: -8.825,
    nextLon: 13.2302,
    speedMps: 14,
    adaptiveEnabled: true,
  });
  assert.equal(capped.effectiveRadiusMeters, MAX_RADIUS_METERS);
  assert.ok(calculateHaversineKm(-8.8147, 13.2302, -8.825, 13.2302)! > 1);
});
