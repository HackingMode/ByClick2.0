export interface AngolaGeoFallbackPoint {
  provincia: string;
  municipio: string;
  bairro: string;
  rua: string;
  lat: number;
  lon: number;
}

export const ANGOLA_REFERENCE_POINTS: AngolaGeoFallbackPoint[] = [
  { provincia: 'Luanda', municipio: 'Ingombota', bairro: 'Ingombota', rua: 'Avenida 4 de Fevereiro', lat: -8.8147, lon: 13.2302 },
  { provincia: 'Luanda', municipio: 'Maianga', bairro: 'Maianga', rua: 'Avenida Comandante Gika', lat: -8.8399, lon: 13.2494 },
  { provincia: 'Luanda', municipio: 'Talatona', bairro: 'Talatona', rua: 'Via S8, Talatona', lat: -8.916, lon: 13.186 },
  { provincia: 'Luanda', municipio: 'Talatona', bairro: 'Benfica', rua: 'Estrada da Samba', lat: -8.944, lon: 13.164 },
  { provincia: 'Luanda', municipio: 'Kilamba', bairro: 'Kilamba', rua: 'Centralidade do Kilamba', lat: -9.001, lon: 13.266 },
  { provincia: 'Luanda', municipio: 'Viana', bairro: 'Viana', rua: 'Estrada de Catete, KM 18', lat: -8.903, lon: 13.374 },
  { provincia: 'Luanda', municipio: 'Cacuaco', bairro: 'Cacuaco', rua: 'Via Expressa Cacuaco', lat: -8.778, lon: 13.372 },
  { provincia: 'Luanda', municipio: 'Cazenga', bairro: 'Cazenga', rua: 'Avenida Ngola Kiluanje', lat: -8.828, lon: 13.297 },
  { provincia: 'Luanda', municipio: 'Kilamba Kiaxi', bairro: 'Nova Vida', rua: 'Projeto Nova Vida, Rua 42', lat: -8.894, lon: 13.241 },
  { provincia: 'Icolo e Bengo', municipio: 'Catete', bairro: 'Catete', rua: 'Estrada Nacional 230, Catete', lat: -9.1167, lon: 13.7 },
  { provincia: 'Benguela', municipio: 'Benguela', bairro: 'Praia Morena', rua: 'Avenida Fausto Frazão', lat: -12.5763, lon: 13.4055 },
  { provincia: 'Benguela', municipio: 'Lobito', bairro: 'Restinga', rua: 'Avenida da Restinga', lat: -12.35, lon: 13.5333 },
  { provincia: 'Huambo', municipio: 'Huambo', bairro: 'Cidade Alta', rua: 'Avenida Norton de Matos', lat: -12.7761, lon: 15.7392 },
  { provincia: 'Huíla', municipio: 'Lubango', bairro: 'Comercial', rua: 'Avenida Dr. Agostinho Neto', lat: -14.9172, lon: 13.4925 },
  { provincia: 'Cabinda', municipio: 'Cabinda', bairro: 'Lombo-Lombo', rua: 'Rua Henrique de Carvalho', lat: -5.55, lon: 12.2 },
  { provincia: 'Namibe', municipio: 'Moçâmedes', bairro: 'Praia das Miragens', rua: 'Marginal de Moçâmedes', lat: -15.1961, lon: 12.1522 },
  { provincia: 'Malanje', municipio: 'Malanje', bairro: 'Maxinde', rua: 'Rua Comandante Dangereux', lat: -9.5402, lon: 16.341 },
  { provincia: 'Uíge', municipio: 'Uíge', bairro: 'Centro', rua: 'Rua 1º de Agosto', lat: -7.6087, lon: 15.0613 },
  { provincia: 'Zaire', municipio: 'Soyo', bairro: 'Kifuma', rua: 'Estrada Principal do Soyo', lat: -6.1349, lon: 12.3689 },
  { provincia: 'Bengo', municipio: 'Dande', bairro: 'Caxito', rua: 'Rua Principal de Caxito', lat: -8.5785, lon: 13.6642 },
  { provincia: 'Cuanza-Sul', municipio: 'Sumbe', bairro: 'Chingo', rua: 'Marginal do Sumbe', lat: -11.2061, lon: 13.8437 },
  { provincia: 'Cuanza-Norte', municipio: 'Cazengo', bairro: 'Ndalatando', rua: 'Avenida 28 de Maio', lat: -9.2978, lon: 14.9116 },
  { provincia: 'Bié', municipio: 'Cuito', bairro: 'Kunje', rua: 'Rua Artur de Paiva', lat: -12.3833, lon: 16.9333 },
  { provincia: 'Lunda-Sul', municipio: 'Saurimo', bairro: 'Txizainga', rua: 'Avenida Deolinda Rodrigues', lat: -9.6608, lon: 20.3916 },
  { provincia: 'Lunda-Norte', municipio: 'Chitato', bairro: 'Dundo', rua: 'Avenida 4 de Fevereiro, Dundo', lat: -7.38, lon: 20.83 },
  { provincia: 'Moxico', municipio: 'Luena', bairro: 'Luena', rua: 'Rua 11 de Novembro, Luena', lat: -11.7833, lon: 19.9167 },
  { provincia: 'Moxico Leste', municipio: 'Cazombo', bairro: 'Cazombo', rua: 'Centro de Cazombo', lat: -11.9, lon: 22.9 },
  { provincia: 'Cunene', municipio: 'Cuanhama', bairro: 'Ondjiva', rua: 'Avenida Agostinho Neto, Ondjiva', lat: -17.0667, lon: 15.7333 },
  { provincia: 'Cubango', municipio: 'Menongue', bairro: 'Paz', rua: 'Avenida 4 de Abril, Menongue', lat: -14.6585, lon: 17.691 },
  { provincia: 'Cuando', municipio: 'Cuito Cuanavale', bairro: 'Cuito Cuanavale', rua: 'Sede de Cuito Cuanavale', lat: -15.1667, lon: 19.1667 },
];

export interface ReverseAddressResult {
  provincia: string;
  municipio: string;
  bairro: string;
  endereco_completo: string;
  latitude: number;
  longitude: number;
  fonte: 'nominatim' | 'fallback';
}

function sqDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = lat1 - lat2;
  const dLon = lon1 - lon2;
  return dLat * dLat + dLon * dLon;
}

export function findNearestAngolaPoint(lat: number, lon: number): AngolaGeoFallbackPoint {
  let best = ANGOLA_REFERENCE_POINTS[0];
  let bestDist = sqDistance(lat, lon, best.lat, best.lon);
  for (let i = 1; i < ANGOLA_REFERENCE_POINTS.length; i++) {
    const pt = ANGOLA_REFERENCE_POINTS[i];
    const d = sqDistance(lat, lon, pt.lat, pt.lon);
    if (d < bestDist) {
      best = pt;
      bestDist = d;
    }
  }
  return best;
}

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

export function normalizeProvinciaName(
  raw: string | undefined | null,
  knownProvincias: string[],
  fallbackProvincia: string
): string {
  const val = String(raw || '').trim();
  if (!val) return fallbackProvincia;
  const clean = stripAccents(val).replace(/^provincia (do|da|de) /, '');

  const exact = knownProvincias.find((p) => stripAccents(p) === clean);
  if (exact) return exact;

  if (clean === 'cuando cubango') {
    const cubango = knownProvincias.find((p) => stripAccents(p) === 'cubango');
    if (cubango) return cubango;
  }

  const sortedKnown = [...knownProvincias].sort(
    (a, b) => stripAccents(b).length - stripAccents(a).length
  );
  const matched = sortedKnown.find((p) => {
    const norm = stripAccents(p);
    return clean.includes(norm) || norm.includes(clean);
  });
  return matched || val;
}

export function normalizeMunicipioName(
  candidates: Array<string | undefined | null>,
  knownMunicipios: string[] | undefined,
  fallbackMunicipio: string
): string {
  const cleaned = candidates
    .map((c) =>
      String(c || '')
        .replace(/^Munic[ií]pio (do|da|de) /i, '')
        .replace(/^(Distrito Urbano|Comuna) (do|da|de) /i, '')
        .trim()
    )
    .filter(Boolean);

  if (!knownMunicipios || knownMunicipios.length === 0) {
    return cleaned[0] || fallbackMunicipio;
  }

  for (const cand of cleaned) {
    const clean = stripAccents(cand);
    const exact = knownMunicipios.find((m) => stripAccents(m) === clean);
    if (exact) return exact;
  }

  const sortedKnown = [...knownMunicipios].sort(
    (a, b) => stripAccents(b).length - stripAccents(a).length
  );
  for (const cand of cleaned) {
    const clean = stripAccents(cand);
    if (!clean) continue;
    const partial = sortedKnown.find((m) => {
      const norm = stripAccents(m);
      return clean.includes(norm) || norm.includes(clean);
    });
    if (partial) return partial;
  }

  const exactFallback = knownMunicipios.find(
    (m) => stripAccents(m) === stripAccents(fallbackMunicipio)
  );
  return exactFallback || knownMunicipios[0] || fallbackMunicipio;
}

export function parseNominatimAddress(
  nominatimJson: {
    address?: Record<string, string | undefined>;
    display_name?: string;
  } | null,
  lat: number,
  lon: number,
  knownProvincias: string[],
  municipiosByProvincia?: Record<string, string[]>
): ReverseAddressResult {
  const nearest = findNearestAngolaPoint(lat, lon);
  const addr = nominatimJson?.address;
  if (!addr) {
    const provMuns = municipiosByProvincia?.[nearest.provincia];
    return {
      provincia: nearest.provincia,
      municipio: normalizeMunicipioName([nearest.municipio], provMuns, nearest.municipio),
      bairro: nearest.bairro,
      endereco_completo: nearest.rua,
      latitude: lat,
      longitude: lon,
      fonte: 'fallback',
    };
  }

  const rawState = addr.state || addr.region || addr.province || '';
  const provincia = normalizeProvinciaName(rawState, knownProvincias, nearest.provincia);
  const provMuns = municipiosByProvincia?.[provincia];

  const municipio = normalizeMunicipioName(
    [
      addr.municipality,
      addr.city_district,
      addr.county,
      addr.suburb,
      addr.city,
      addr.town,
      nearest.provincia === provincia ? nearest.municipio : '',
    ],
    provMuns,
    nearest.municipio
  );

  const bairro =
    addr.suburb ||
    addr.neighbourhood ||
    addr.quarter ||
    addr.village ||
    addr.hamlet ||
    addr.city_district ||
    addr.city ||
    addr.town ||
    nearest.bairro;

  const roadPart = [addr.road || addr.pedestrian || addr.residential, addr.house_number]
    .filter(Boolean)
    .join(', ');
  const districtPart = addr.city_district || addr.suburb || addr.quarter || '';
  const endereco_completo =
    roadPart || districtPart || nominatimJson?.display_name?.split(',')[0]?.trim() || nearest.rua;

  return {
    provincia,
    municipio,
    bairro,
    endereco_completo,
    latitude: lat,
    longitude: lon,
    fonte: 'nominatim',
  };
}
