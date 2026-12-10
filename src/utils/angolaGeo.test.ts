import test from 'node:test';
import assert from 'node:assert/strict';
import { ANGOLA_PROVINCIAS } from '../data/angolaDivisao';
import { findNearestAngolaPoint, normalizeProvinciaName, parseNominatimAddress } from './angolaGeo';

const PROVINCIAS = Object.keys(ANGOLA_PROVINCIAS);

test('ANGOLA_PROVINCIAS matches the 2025 territorial division (21 provinces, 326 municipalities)', () => {
  assert.equal(PROVINCIAS.length, 21);

  const expectedCounts: Record<string, number> = {
    Cabinda: 10,
    Zaire: 11,
    Uíge: 23,
    Bengo: 12,
    Luanda: 16,
    'Icolo e Bengo': 7,
    'Cuanza-Norte': 17,
    'Cuanza-Sul': 24,
    Malanje: 27,
    'Lunda-Norte': 19,
    'Lunda-Sul': 14,
    Moxico: 12,
    'Moxico Leste': 9,
    Bié: 19,
    Huambo: 17,
    Benguela: 23,
    Namibe: 9,
    Huíla: 23,
    Cunene: 14,
    Cubango: 11,
    Cuando: 9,
  };

  let totalMunicipalities = 0;
  for (const [prov, muns] of Object.entries(ANGOLA_PROVINCIAS)) {
    assert.equal(muns.length, expectedCounts[prov], `Unexpected municipality count for ${prov}`);
    assert.equal(new Set(muns).size, muns.length, `Duplicate municipality found in ${prov}`);
    totalMunicipalities += muns.length;
  }

  assert.equal(totalMunicipalities, 326);
});

test('findNearestAngolaPoint resolves Talatona coordinates accurately', () => {
  const nearest = findNearestAngolaPoint(-8.916, 13.186);
  assert.equal(nearest.provincia, 'Luanda');
  assert.equal(nearest.municipio, 'Talatona');
  assert.equal(nearest.bairro, 'Talatona');
});

test('findNearestAngolaPoint resolves Lobito / Benguela and new provinces accurately', () => {
  const lobito = findNearestAngolaPoint(-12.352, 13.535);
  assert.equal(lobito.provincia, 'Benguela');
  assert.equal(lobito.municipio, 'Lobito');

  const catete = findNearestAngolaPoint(-9.117, 13.7);
  assert.equal(catete.provincia, 'Icolo e Bengo');
  assert.equal(catete.municipio, 'Catete');

  const cazombo = findNearestAngolaPoint(-11.9, 22.9);
  assert.equal(cazombo.provincia, 'Moxico Leste');
  assert.equal(cazombo.municipio, 'Cazombo');
});

test('normalizeProvinciaName strips prefix, accents, hyphens, and avoids substring shadowing', () => {
  assert.equal(normalizeProvinciaName('Província de Luanda', PROVINCIAS, 'Benguela'), 'Luanda');
  assert.equal(normalizeProvinciaName('Huila', PROVINCIAS, 'Luanda'), 'Huíla');
  assert.equal(normalizeProvinciaName('Cuanza Norte', PROVINCIAS, 'Luanda'), 'Cuanza-Norte');
  assert.equal(normalizeProvinciaName('Província do Icolo e Bengo', PROVINCIAS, 'Luanda'), 'Icolo e Bengo');
  assert.equal(normalizeProvinciaName('Moxico Leste', PROVINCIAS, 'Luanda'), 'Moxico Leste');
  assert.equal(normalizeProvinciaName('Moxico', PROVINCIAS, 'Luanda'), 'Moxico');
  assert.equal(normalizeProvinciaName('Cuando Cubango', PROVINCIAS, 'Luanda'), 'Cubango');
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

test('parseNominatimAddress resolves valid Luanda municipality when Nominatim county is Luanda', () => {
  const parsed = parseNominatimAddress(
    {
      address: {
        state: 'Luanda',
        county: 'Luanda',
        city_district: 'Ingombota',
        suburb: 'Ingombota',
        road: 'Avenida 4 de Fevereiro',
      },
    },
    -8.8147,
    13.2302,
    PROVINCIAS,
    ANGOLA_PROVINCIAS
  );
  assert.equal(parsed.provincia, 'Luanda');
  assert.equal(parsed.municipio, 'Ingombota');
  assert.equal(parsed.bairro, 'Ingombota');
  assert.equal(parsed.endereco_completo, 'Avenida 4 de Fevereiro');
});
