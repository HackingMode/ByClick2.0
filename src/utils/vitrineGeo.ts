export const MIN_RADIUS_METERS = 200;
export const MAX_RADIUS_METERS = 2500;
export const DEFAULT_ACTIVE_RADIUS_METERS = 2500;

export type TipoOferta = 'produto' | 'servico' | 'imovel';
export type TipoVendedor = 'individual' | 'empresa';

export interface LocalPrestacaoItem {
  provincia: string;
  municipio?: string | null;
}

export interface EvaluateOfferInput {
  tipo: TipoOferta;
  tipoVendedor: TipoVendedor;
  buyerLat?: number | null;
  buyerLon?: number | null;
  buyerProvincia?: string | null;
  buyerMunicipio?: string | null;
  searchRadiusMeters?: number | null;
  itemLat?: number | null;
  itemLon?: number | null;
  itemProvincia?: string | null;
  itemMunicipio?: string | null;
  itemBairro?: string | null;
  itemEndereco?: string | null;
  serviceRaioAtuacaoKm?: number | null;
  serviceLocaisPrestacao?: LocalPrestacaoItem[] | null;
}

export interface EvaluatedOfferGeo {
  included: boolean;
  distanciaKm: number | null;
  distanciaMetros: number | null;
  ocultarLocalizacao: boolean;
  podeExibirNoMapa: boolean;
  publicLatitude: number | null;
  publicLongitude: number | null;
  publicProvincia: string | null;
  publicMunicipio: string | null;
  publicEndereco: string | null;
  emAreaAtendimento: boolean;
  localizacaoResumo: string;
}

export function clampRadiusMeters(
  raw: number | string | null | undefined
): number | null {
  if (raw === null || raw === undefined || raw === '' || raw === 'all') {
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return Math.min(MAX_RADIUS_METERS, Math.max(MIN_RADIUS_METERS, Math.round(num)));
}

export function calculateHaversineKm(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null
): number | null {
  if (
    lat1 === null ||
    lat1 === undefined ||
    lon1 === null ||
    lon1 === undefined ||
    lat2 === null ||
    lat2 === undefined ||
    lon2 === null ||
    lon2 === undefined
  ) {
    return null;
  }
  const aLat = Number(lat1);
  const aLon = Number(lon1);
  const bLat = Number(lat2);
  const bLon = Number(lon2);
  if (
    !Number.isFinite(aLat) ||
    !Number.isFinite(aLon) ||
    !Number.isFinite(bLat) ||
    !Number.isFinite(bLon)
  ) {
    return null;
  }

  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) *
      Math.cos(toRad(bLat)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return R * c;
}

export function calculateBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number | null {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return null;
  }
  if (lat1 === lat2 && lon1 === lon2) return null;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);

  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  const deg = (toDeg(Math.atan2(y, x)) + 360) % 360;
  return deg;
}

export function bearingToCardinalPt(bearingDeg: number | null): string | null {
  if (bearingDeg === null || !Number.isFinite(bearingDeg)) return null;
  const dirs = [
    'Norte',
    'Nordeste',
    'Este',
    'Sudeste',
    'Sul',
    'Sudoeste',
    'Oeste',
    'Noroeste',
  ];
  const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export interface MovementAdjustmentInput {
  baseRadiusMeters: number;
  prevLat?: number | null;
  prevLon?: number | null;
  nextLat: number;
  nextLon: number;
  speedMps?: number | null;
  headingDeg?: number | null;
  adaptiveEnabled?: boolean;
}

export interface MovementAdjustmentResult {
  effectiveRadiusMeters: number;
  displacementMeters: number;
  isMoving: boolean;
  bearingDeg: number | null;
  directionLabel: string | null;
}

/**
 * Computes movement vector and optional adaptive search radius (clamped within 200 m – 2,5 km).
 * When adaptiveEnabled is true and the buyer is actively moving, expands or contracts
 * within [MIN_RADIUS_METERS, MAX_RADIUS_METERS] proportionally to movement speed.
 */
export function computeDynamicMovementRadiusMeters(
  input: MovementAdjustmentInput
): MovementAdjustmentResult {
  const baseClamped =
    clampRadiusMeters(input.baseRadiusMeters) ?? DEFAULT_ACTIVE_RADIUS_METERS;

  const distKm =
    input.prevLat != null && input.prevLon != null
      ? calculateHaversineKm(input.prevLat, input.prevLon, input.nextLat, input.nextLon)
      : null;
  const displacementMeters = distKm !== null ? Math.round(distKm * 1000) : 0;

  const bearingFromDelta =
    input.prevLat != null && input.prevLon != null && displacementMeters >= 5
      ? calculateBearingDeg(input.prevLat, input.prevLon, input.nextLat, input.nextLon)
      : null;

  const bearingDeg =
    input.headingDeg != null && Number.isFinite(input.headingDeg)
      ? ((Number(input.headingDeg) % 360) + 360) % 360
      : bearingFromDelta;

  const speed = input.speedMps != null && Number.isFinite(input.speedMps) ? Number(input.speedMps) : 0;
  const isMoving = speed >= 1.2 || displacementMeters >= 15;
  const directionLabel = isMoving ? bearingToCardinalPt(bearingDeg) : null;

  if (!input.adaptiveEnabled || !isMoving) {
    return {
      effectiveRadiusMeters: baseClamped,
      displacementMeters,
      isMoving,
      bearingDeg,
      directionLabel,
    };
  }

  // Adaptive scaling in motion: walking (+15%) to vehicle (+40%), strictly bounded by [200 m, 2,5 km]
  const factor = speed >= 8 || displacementMeters >= 300 ? 1.4 : 1.15;
  const adjusted = clampRadiusMeters(Math.round(baseClamped * factor)) ?? baseClamped;

  return {
    effectiveRadiusMeters: adjusted,
    displacementMeters,
    isMoving,
    bearingDeg,
    directionLabel,
  };
}

function normalizeGeoText(val?: string | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function matchesServiceLocality(
  locais: LocalPrestacaoItem[] | null | undefined,
  buyerProvincia?: string | null,
  buyerMunicipio?: string | null
): boolean {
  if (!Array.isArray(locais) || locais.length === 0) return false;
  const bProv = normalizeGeoText(buyerProvincia);
  const bMun = normalizeGeoText(buyerMunicipio);
  if (!bProv && !bMun) return false;

  return locais.some((loc) => {
    const lProv = normalizeGeoText(loc.provincia);
    const lMun = normalizeGeoText(loc.municipio);
    if (lMun && bMun) {
      return lMun === bMun && (!lProv || !bProv || lProv === bProv);
    }
    return Boolean(lProv && bProv && lProv === bProv && !lMun);
  });
}

export function evaluateOfferGeoAndPrivacy(
  input: EvaluateOfferInput
): EvaluatedOfferGeo {
  const hasBuyerCoords =
    input.buyerLat !== null &&
    input.buyerLat !== undefined &&
    input.buyerLon !== null &&
    input.buyerLon !== undefined &&
    Number.isFinite(Number(input.buyerLat)) &&
    Number.isFinite(Number(input.buyerLon));

  const hasItemCoords =
    input.itemLat !== null &&
    input.itemLat !== undefined &&
    input.itemLon !== null &&
    input.itemLon !== undefined &&
    Number.isFinite(Number(input.itemLat)) &&
    Number.isFinite(Number(input.itemLon));

  const radiusMeters = clampRadiusMeters(input.searchRadiusMeters);
  const rawDistKm =
    hasBuyerCoords && hasItemCoords
      ? calculateHaversineKm(input.buyerLat, input.buyerLon, input.itemLat, input.itemLon)
      : null;
  const rawDistMeters = rawDistKm !== null ? rawDistKm * 1000 : null;

  const isIndividual = input.tipoVendedor === 'individual';
  const isImovel = input.tipo === 'imovel';
  const isServico = input.tipo === 'servico';
  const isProduto = input.tipo === 'produto';

  // Privacy rules:
  // - Individual seller selling a product MUST NOT expose coordinates, map pin, street, or exact distance.
  // - Individual seller offering a service MUST NOT expose private home pin/address, but service is delivered when buyer is within service radius.
  // - Imovel ALWAYS requires and displays real location & map pin regardless of seller type.
  // - Empresa ALWAYS displays physical store/company location & map pin for products, services, and imoveis.
  const ocultarLocalizacao =
    !isImovel && isIndividual && (isProduto || isServico);
  const podeExibirNoMapa = !ocultarLocalizacao && hasItemCoords;

  let included = true;
  let emAreaAtendimento = false;

  if (radiusMeters !== null && !hasBuyerCoords) {
    included = false;
  } else if (hasBuyerCoords) {
    if (isImovel) {
      if (radiusMeters !== null) {
        included = rawDistMeters !== null && rawDistMeters <= radiusMeters;
      }
    } else if (isProduto) {
      if (radiusMeters !== null) {
        included = rawDistMeters !== null && rawDistMeters <= radiusMeters;
      }
    } else if (isServico) {
      const hasServiceRadius =
        input.serviceRaioAtuacaoKm !== null &&
        input.serviceRaioAtuacaoKm !== undefined &&
        Number.isFinite(Number(input.serviceRaioAtuacaoKm)) &&
        Number(input.serviceRaioAtuacaoKm) > 0;

      const localityMatch = matchesServiceLocality(
        input.serviceLocaisPrestacao,
        input.buyerProvincia,
        input.buyerMunicipio
      );

      if (hasServiceRadius) {
        const serviceRadiusKm = Number(input.serviceRaioAtuacaoKm);
        const insideServiceKm =
          rawDistKm !== null ? rawDistKm <= serviceRadiusKm : localityMatch;
        emAreaAtendimento = insideServiceKm;
        if (!insideServiceKm) {
          included = false;
        }
      } else {
        emAreaAtendimento =
          rawDistKm !== null ? rawDistKm <= 15 : localityMatch;
      }

      if (included && radiusMeters !== null) {
        if (rawDistMeters !== null) {
          included = rawDistMeters <= radiusMeters;
        } else {
          included = localityMatch;
        }
      }
    }
  }

  const publicLatitude = podeExibirNoMapa ? Number(input.itemLat) : null;
  const publicLongitude = podeExibirNoMapa ? Number(input.itemLon) : null;

  const publicDistanciaKm = ocultarLocalizacao
    ? null
    : rawDistKm !== null
      ? Number(rawDistKm.toFixed(3))
      : null;
  const publicDistanciaMetros = ocultarLocalizacao
    ? null
    : rawDistMeters !== null
      ? Math.round(rawDistMeters)
      : null;

  const publicProvincia = ocultarLocalizacao ? null : input.itemProvincia ?? null;
  const publicMunicipio = ocultarLocalizacao ? null : input.itemMunicipio ?? null;
  const publicEndereco = ocultarLocalizacao
    ? null
    : input.itemEndereco ??
      ([input.itemBairro, input.itemMunicipio, input.itemProvincia]
        .filter(Boolean)
        .join(', ') ||
        null);

  let localizacaoResumo = 'Angola';
  if (isProduto && isIndividual) {
    localizacaoResumo = 'Vendedor individual · Entrega combinada';
  } else if (isServico && isIndividual) {
    if (hasBuyerCoords && emAreaAtendimento) {
      localizacaoResumo = input.serviceRaioAtuacaoKm
        ? `Atende na sua localização (raio ${input.serviceRaioAtuacaoKm} km)`
        : 'Atende na sua localização';
    } else {
      localizacaoResumo = input.serviceRaioAtuacaoKm
        ? `Serviço móvel · Raio de ${input.serviceRaioAtuacaoKm} km`
        : 'Serviço móvel ao domicílio';
    }
  } else {
    localizacaoResumo =
      [publicMunicipio, publicProvincia].filter(Boolean).join(', ') ||
      publicEndereco ||
      'Angola';
  }

  return {
    included,
    distanciaKm: publicDistanciaKm,
    distanciaMetros: publicDistanciaMetros,
    ocultarLocalizacao,
    podeExibirNoMapa,
    publicLatitude,
    publicLongitude,
    publicProvincia,
    publicMunicipio,
    publicEndereco,
    emAreaAtendimento,
    localizacaoResumo,
  };
}
