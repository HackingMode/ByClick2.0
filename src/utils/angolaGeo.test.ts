import test from 'node:test';
import assert from 'node:assert/strict';
import { findNearestAngolaPoint, normalizeProvinciaName, parseNominatimAddress } from './angolaGeo';

const PROVINCIAS = ['Luanda', 'Benguela', 'Huambo', 'Huíla', 'Cabinda'];

test('findNearestAngolaPoint resolves Talatona coordinates accurately', () => {
  const nearest = findNearestAngolaPoint(-8.916, 13.186);
  assert.equal(nearest.provincia, 'Luanda');
  assert.equal(nearest.municipio, 'Talatona');
  assert.equal(nearest.bairro, 'Talatona');
});

test('findNearestAngolaPoint resolves Lobito / Benguela coordinates', () => {
  const nearest = findNearestAngolaPoint(-12.352, 13.535);
  assert.equal(nearest.provincia, 'Benguela');
  assert.equal(nearest.municipio, 'Lobito');
});

test('normalizeProvinciaName strips prefix and accents cleanly', () => {
  assert.equal(normalizeProvinciaName('Província de Luanda', PROVINCIAS, 'Benguela'), 'Luanda');
  assert.equal(normalizeProvinciaName('Huila', PROVINCIAS, 'Luanda'), 'Huíla');
});

test('parseNominatimAddress extracts provincia, municipio, bairro and rua', () => {
  const parsed = parseNominatimAddress(
    {
      address: {
        state: 'Luanda',
        municipality: 'Município de Talatona',
        suburb: 'Morro Bento',
        road: 'Avenida 21 de Janeiro',
        house_number: '45',
      },
    },
    -8.91,
    13.19,
    PROVINCIAS
  );
  assert.equal(parsed.fonte, 'nominatim');
  assert.equal(parsed.provincia, 'Luanda');
  assert.equal(parsed.municipio, 'Talatona');
  assert.equal(parsed.bairro, 'Morro Bento');
  assert.equal(parsed.endereco_completo, 'Avenida 21 de Janeiro, 45');
});

test('parseNominatimAddress falls back safely when Nominatim payload is null', () => {
  const parsed = parseNominatimAddress(null, -12.776, 15.739, PROVINCIAS);
  assert.equal(parsed.fonte, 'fallback');
  assert.equal(parsed.provincia, 'Huambo');
  assert.equal(parsed.municipio, 'Huambo');
  assert.ok(parsed.bairro.length > 0);
  assert.ok(parsed.endereco_completo.length > 0);
});
