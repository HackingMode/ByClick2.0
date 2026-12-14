import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackRoadRoute,
  buildOsrmUpstreamUrls,
  evaluateRouteProximity,
  formatRoadRouteSummary,
  geoJsonCoordsToLatLngs,
  normalizeRouteMode,
  parseOsrmRoutePayload,
  validateRouteCoords,
} from './roadRouting.js';

test('normalizeRouteMode maps driving and walking aliases cleanly', () => {
  assert.equal(normalizeRouteMode('walking'), 'walking');
  assert.equal(normalizeRouteMode('foot'), 'walking');
  assert.equal(normalizeRouteMode('a_pe'), 'walking');
  assert.equal(normalizeRouteMode('driving'), 'driving');
  assert.equal(normalizeRouteMode(undefined), 'driving');
  assert.equal(normalizeRouteMode('invalid'), 'driving');
});

test('validateRouteCoords enforces finite lat/lon bounds', () => {
  const ok = validateRouteCoords('-8.842', '13.231', '-8.8147', '13.2302');
  assert.deepEqual(ok, {
    fromLat: -8.842,
    fromLon: 13.231,
    toLat: -8.8147,
    toLon: 13.2302,
  });

  assert.equal(validateRouteCoords('', '13.23', '-8.81', '13.23'), null);
  assert.equal(validateRouteCoords('95', '13.23', '-8.81', '13.23'), null);
  assert.equal(validateRouteCoords('-8.84', '200', '-8.81', '13.23'), null);
  assert.equal(validateRouteCoords('abc', '13.23', '-8.81', '13.23'), null);
});

test('evaluateRouteProximity allows stores within 200m-2,5km and rejects stores farther than 2,5km', () => {
  const nearby = evaluateRouteProximity({
    fromLat: -8.83,
    fromLon: 13.234,
    toLat: -8.8383,
    toLon: 13.2344,
  });
  assert.equal(nearby.allowed, true);
  assert.equal(nearby.code, 'OK');
  assert.ok(nearby.distanceMeters <= 2500);

  const far = evaluateRouteProximity({
    fromLat: -8.8147,
    fromLon: 13.2302,
    toLat: -12.35,
    toLon: 13.5333,
  });
  assert.equal(far.allowed, false);
  assert.equal(far.code, 'OUT_OF_RANGE');
  assert.ok(far.distanceMeters > 2500);
  assert.ok(far.detail?.includes('2,5 km'));
  assert.ok(far.detail?.includes('200 m'));

  const customTight = evaluateRouteProximity(
    { fromLat: -8.83, fromLon: 13.234, toLat: -8.8383, toLon: 13.2344 },
    500
  );
  assert.equal(customTight.allowed, false);
  assert.equal(customTight.maxAllowedMeters, 500);
});

test('buildOsrmUpstreamUrls picks routed-car for driving and routed-foot for walking with alternatives and steps', () => {
  const coords = { fromLat: -8.842, fromLon: 13.231, toLat: -8.8147, toLon: 13.2302 };
  const carUrls = buildOsrmUpstreamUrls(coords, 'driving');
  assert.ok(carUrls[0].startsWith('https://routing.openstreetmap.de/routed-car/route/v1/driving/13.231,-8.842;13.2302,-8.8147'));
  assert.ok(carUrls[0].includes('steps=true') && carUrls[0].includes('alternatives=true'));

  const footUrls = buildOsrmUpstreamUrls(coords, 'walking');
  assert.ok(footUrls[0].startsWith('https://routing.openstreetmap.de/routed-foot/route/v1/foot/13.231,-8.842;13.2302,-8.8147'));
});

test('geoJsonCoordsToLatLngs flips [lon, lat] into Leaflet [lat, lon]', () => {
  const result = geoJsonCoordsToLatLngs([
    [13.231, -8.842],
    [13.232, -8.835],
    [13.2302, -8.8147],
  ]);
  assert.deepEqual(result, [
    [-8.842, 13.231],
    [-8.835, 13.232],
    [-8.8147, 13.2302],
  ]);
});

test('parseOsrmRoutePayload picks fastest/shortest alternative, extracts main street name and midpoint', () => {
  const mockOsrm = {
    code: 'Ok',
    routes: [
      {
        distance: 3200,
        duration: 310,
        legs: [{ steps: [{ name: 'Rua Longa', distance: 2000 }] }],
        geometry: {
          coordinates: [
            [13.231, -8.842],
            [13.233, -8.83],
            [13.2302, -8.8147],
          ],
        },
      },
      {
        distance: 2494.3,
        duration: 185,
        legs: [{ steps: [{ name: 'Av. Ho Chi Minh', distance: 1800 }, { name: 'Rua 6', distance: 400 }] }],
        geometry: {
          coordinates: [
            [13.231, -8.842],
            [13.2315, -8.832],
            [13.2308, -8.822],
            [13.2302, -8.8147],
          ],
        },
      },
    ],
  };

  const parsed = parseOsrmRoutePayload(mockOsrm, 'driving', 'routing.openstreetmap.de');
  assert.ok(parsed);
  assert.equal(parsed.coordinates.length, 4);
  assert.deepEqual(parsed.coordinates[0], [-8.842, 13.231]);
  assert.deepEqual(parsed.midpoint, [-8.822, 13.2308]);
  assert.equal(parsed.distanceMeters, 2494);
  assert.equal(parsed.durationMinutes, 3);
  assert.equal(parsed.viaRoad, 'Av. Ho Chi Minh');
  assert.equal(parsed.fallback, false);
  assert.equal(parsed.label, 'De carro: 2,5 km • ~3 min · por Av. Ho Chi Minh');
});

test('formatRoadRouteSummary formats walking hours cleanly and fallback handles offline mode', () => {
  const walkSummary = formatRoadRouteSummary(5200, 4200, 'walking', false);
  assert.equal(walkSummary.label, 'A pé: 5,2 km • ~1 h 10 min');

  const fallback = buildFallbackRoadRoute(
    { fromLat: -8.842, fromLon: 13.231, toLat: -8.8147, toLon: 13.2302 },
    'walking'
  );
  assert.equal(fallback.fallback, true);
  assert.equal(fallback.coordinates.length, 2);
  assert.ok(fallback.label.startsWith('A pé (aprox.):'));
});
