import { calculateHaversineKm, clampRadiusMeters, MAX_RADIUS_METERS, MIN_RADIUS_METERS } from './vitrineGeo.js';

export type TravelMode = 'driving' | 'walking';

export interface ValidatedRouteCoords {
  fromLat: number;
  fromLon: number;
  toLat: number;
  toLon: number;
}

export interface RouteProximityCheck {
  allowed: boolean;
  distanceMeters: number;
  maxAllowedMeters: number;
  code: 'OK' | 'OUT_OF_RANGE';
  detail: string | null;
}

export interface RoadRouteSummary {
  distanceMeters: number;
  durationSeconds: number;
  durationMinutes: number;
  formattedDistance: string;
  formattedDuration: string;
  mode: TravelMode;
  modeLabel: string;
  viaRoad: string | null;
  fallback: boolean;
  label: string;
}

export interface RoadRouteResult extends RoadRouteSummary {
  coordinates: Array<[number, number]>; // [lat, lon] for Leaflet
  midpoint: [number, number];
  provider: string;
}

export function normalizeRouteMode(mode?: unknown): TravelMode {
  const raw = String(mode ?? '')
    .trim()
    .toLowerCase();
  if (raw === 'walking' || raw === 'foot' || raw === 'ape' || raw === 'a_pe' || raw === 'pedestrian') {
    return 'walking';
  }
  return 'driving';
}

export function validateRouteCoords(
  fromLatRaw: unknown,
  fromLonRaw: unknown,
  toLatRaw: unknown,
  toLonRaw: unknown
): ValidatedRouteCoords | null {
  if (
    fromLatRaw === null ||
    fromLatRaw === undefined ||
    fromLatRaw === '' ||
    fromLonRaw === null ||
    fromLonRaw === undefined ||
    fromLonRaw === '' ||
    toLatRaw === null ||
    toLatRaw === undefined ||
    toLatRaw === '' ||
    toLonRaw === null ||
    toLonRaw === undefined ||
    toLonRaw === ''
  ) {
    return null;
  }

  const fromLat = Number(fromLatRaw);
  const fromLon = Number(fromLonRaw);
  const toLat = Number(toLatRaw);
  const toLon = Number(toLonRaw);

  if (![fromLat, fromLon, toLat, toLon].every(Number.isFinite)) {
    return null;
  }
  if (Math.abs(fromLat) > 90 || Math.abs(toLat) > 90) {
    return null;
  }
  if (Math.abs(fromLon) > 180 || Math.abs(toLon) > 180) {
    return null;
  }

  return { fromLat, fromLon, toLat, toLon };
}

export function evaluateRouteProximity(
  coords: ValidatedRouteCoords,
  requestedMaxRadiusMeters?: unknown
): RouteProximityCheck {
  const clamped = clampRadiusMeters(
    requestedMaxRadiusMeters as number | string | null | undefined
  );
  const maxAllowedMeters =
    clamped !== null
      ? Math.min(MAX_RADIUS_METERS, Math.max(MIN_RADIUS_METERS, clamped))
      : MAX_RADIUS_METERS;

  const km = calculateHaversineKm(coords.fromLat, coords.fromLon, coords.toLat, coords.toLon) ?? 0;
  const distanceMeters = Math.round(km * 1000);

  if (distanceMeters > maxAllowedMeters) {
    const distFormatted =
      distanceMeters < 1000
        ? `${distanceMeters} m`
        : `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`;
    const maxKm = maxAllowedMeters / 1000;
    const maxFormatted =
      maxAllowedMeters < 1000
        ? `${maxAllowedMeters} m`
        : `${Number.isInteger(maxKm) ? maxKm : maxKm.toFixed(1).replace('.', ',')} km`;
    return {
      allowed: false,
      distanceMeters,
      maxAllowedMeters,
      code: 'OUT_OF_RANGE',
      detail: `Só é possível traçar rota para lojas próximas (alcance de 200 m a ${maxFormatted}). Esta loja está a ${distFormatted} de distância.`,
    };
  }

  return {
    allowed: true,
    distanceMeters,
    maxAllowedMeters,
    code: 'OK',
    detail: null,
  };
}

export function buildOsrmUpstreamUrls(coords: ValidatedRouteCoords, mode: TravelMode): string[] {
  const coordPair = `${coords.fromLon},${coords.fromLat};${coords.toLon},${coords.toLat}`;
  const query = 'overview=full&geometries=geojson&steps=true&alternatives=true';
  if (mode === 'walking') {
    return [
      `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordPair}?${query}`,
      `https://router.project-osrm.org/route/v1/foot/${coordPair}?${query}`,
    ];
  }
  return [
    `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordPair}?${query}`,
    `https://router.project-osrm.org/route/v1/driving/${coordPair}?${query}`,
  ];
}

export function geoJsonCoordsToLatLngs(rawCoords: unknown): Array<[number, number]> {
  if (!Array.isArray(rawCoords)) return [];
  const out: Array<[number, number]> = [];
  for (const pt of rawCoords) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lon = Number(pt[0]);
    const lat = Number(pt[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    out.push([lat, lon]);
  }
  return out;
}

export function estimateFallbackDurationSeconds(distanceMeters: number, mode: TravelMode): number {
  const safeMeters = Math.max(0, Number(distanceMeters) || 0);
  if (mode === 'walking') {
    return Math.max(60, Math.round(safeMeters / 1.25));
  }
  return Math.max(60, Math.round(safeMeters / 7.5));
}

export function formatRoadRouteSummary(
  distanceMeters: number,
  durationSeconds: number,
  mode: TravelMode,
  fallback = false,
  viaRoad: string | null = null
): RoadRouteSummary {
  const safeMeters = Math.max(10, Math.round(Number(distanceMeters) || 0));
  const safeSeconds = Math.max(60, Math.round(Number(durationSeconds) || 0));
  const durationMinutes = Math.max(1, Math.round(safeSeconds / 60));

  const formattedDistance =
    safeMeters < 1000 ? `${safeMeters} m` : `${(safeMeters / 1000).toFixed(1).replace('.', ',')} km`;

  let formattedDuration: string;
  if (durationMinutes >= 60) {
    const hrs = Math.floor(durationMinutes / 60);
    const rem = durationMinutes % 60;
    formattedDuration = rem > 0 ? `${hrs} h ${rem} min` : `${hrs} h`;
  } else {
    formattedDuration = `${durationMinutes} min`;
  }

  const modeLabel = mode === 'walking' ? 'A pé' : 'De carro';
  const viaSuffix = viaRoad ? ` · por ${viaRoad}` : '';
  const label = fallback
    ? `${modeLabel} (aprox.): ${formattedDistance} • ~${formattedDuration}`
    : `${modeLabel}: ${formattedDistance} • ~${formattedDuration}${viaSuffix}`;

  return {
    distanceMeters: safeMeters,
    durationSeconds: safeSeconds,
    durationMinutes,
    formattedDistance,
    formattedDuration,
    mode,
    modeLabel,
    viaRoad,
    fallback,
    label,
  };
}

function extractMainRoadName(legs: unknown): string | null {
  if (!Array.isArray(legs)) return null;
  let bestName: string | null = null;
  let bestDist = -1;

  for (const leg of legs) {
    if (!leg || typeof leg !== 'object') continue;
    const steps = (leg as { steps?: unknown }).steps;
    if (!Array.isArray(steps)) continue;
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      const st = step as { name?: unknown; ref?: unknown; distance?: unknown };
      const rawName = String(st.name || st.ref || '').trim();
      const dist = Number(st.distance || 0);
      if (rawName && dist > bestDist) {
        bestDist = dist;
        bestName = rawName;
      }
    }
  }
  return bestName;
}

export function parseOsrmRoutePayload(
  payload: unknown,
  mode: TravelMode,
  provider = 'osrm'
): RoadRouteResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as {
    code?: string;
    routes?: Array<{
      distance?: number;
      duration?: number;
      geometry?: { coordinates?: unknown };
      legs?: unknown;
    }>;
  };
  if (obj.code !== 'Ok' || !Array.isArray(obj.routes) || obj.routes.length === 0) {
    return null;
  }

  const validRoutes = obj.routes
    .map((r) => ({
      route: r,
      coordinates: geoJsonCoordsToLatLngs(r?.geometry?.coordinates),
      duration: Number(r?.duration || Infinity),
      distance: Number(r?.distance || Infinity),
    }))
    .filter((item) => item.coordinates.length >= 2);

  if (validRoutes.length === 0) return null;

  validRoutes.sort((a, b) => {
    if (a.duration !== b.duration) return a.duration - b.duration;
    return a.distance - b.distance;
  });

  const best = validRoutes[0];
  const rawDistance = Number(best.route?.distance);
  const rawDuration = Number(best.route?.duration);
  const distanceMeters = Number.isFinite(rawDistance) && rawDistance > 0 ? rawDistance : 10;
  const durationSeconds =
    Number.isFinite(rawDuration) && rawDuration > 0
      ? rawDuration
      : estimateFallbackDurationSeconds(distanceMeters, mode);
  const viaRoad = extractMainRoadName(best.route?.legs);
  const midpoint = best.coordinates[Math.floor(best.coordinates.length / 2)];

  return {
    ...formatRoadRouteSummary(distanceMeters, durationSeconds, mode, false, viaRoad),
    coordinates: best.coordinates,
    midpoint,
    provider,
  };
}

export function buildFallbackRoadRoute(coords: ValidatedRouteCoords, mode: TravelMode): RoadRouteResult {
  const km = calculateHaversineKm(coords.fromLat, coords.fromLon, coords.toLat, coords.toLon) ?? 0;
  const distanceMeters = Math.max(10, Math.round(km * 1000));
  const durationSeconds = estimateFallbackDurationSeconds(distanceMeters, mode);

  return {
    ...formatRoadRouteSummary(distanceMeters, durationSeconds, mode, true, null),
    coordinates: [
      [coords.fromLat, coords.fromLon],
      [coords.toLat, coords.toLon],
    ],
    midpoint: [(coords.fromLat + coords.toLat) / 2, (coords.fromLon + coords.toLon) / 2],
    provider: 'haversine-fallback',
  };
}
