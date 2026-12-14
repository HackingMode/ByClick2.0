export type StoreOfferKind = 'produto' | 'servico' | 'imovel';
export type StoreCatalogFilter = 'all' | StoreOfferKind;

export interface StoreOfferItem {
  id: number;
  tipo: StoreOfferKind;
  nome: string;
  preco: number;
  condicao?: string | null;
  modalidade_resumo?: string | null;
  imagem_url?: string | null;
  finalidade?: string | null;
}

export interface StoreCatalogCounts {
  total: number;
  produto: number;
  servico: number;
  imovel: number;
}

export interface StoreBranchSummary {
  id: number;
  nome: string;
  provincia?: string | null;
  municipio?: string | null;
  bairro?: string | null;
  endereco_completo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  telefone?: string | null;
  whatsapp?: string | null;
  horario_funcionamento?: string | null;
  principal?: boolean;
}

export interface StoreProfileInput {
  id: number;
  nome_loja: string;
  descricao_loja?: string | null;
  logo_loja_url?: string | null;
  foto_perfil_url?: string | null;
  tipo_vendedor: 'individual' | 'empresa';
  tipo_loja: string;
  verificado: boolean;
  avaliacao_media: number;
  total_vendas: number;
  total_avaliacoes?: number;
  whatsapp?: string | null;
  telefone?: string | null;
  provincia?: string | null;
  municipio?: string | null;
  bairro?: string | null;
  endereco_completo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  horario_funcionamento?: string | null;
  branches?: StoreBranchSummary[];
}

export interface StoreGeoPoint {
  lat: number;
  lon: number;
}

export function haversineMeters(a: StoreGeoPoint, b: StoreGeoPoint): number | null {
  if (![a.lat, a.lon, b.lat, b.lon].every(Number.isFinite)) return null;
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.max(0, Math.round(R * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)))));
}

export function formatStoreDistanceLabel(distanceMeters: number | null | undefined): string | null {
  if (distanceMeters === null || distanceMeters === undefined || !Number.isFinite(distanceMeters)) {
    return null;
  }
  const m = Math.max(0, Math.round(distanceMeters));
  if (m < 1000) return `~${m} m de si`;
  return `~${(m / 1000).toFixed(1).replace('.', ',')} km de si`;
}

export function buildWhatsappStoreUrl(phone: string | null | undefined, storeName: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (!digits) return null;
  const full = digits.length === 9 ? `244${digits}` : digits;
  if (full.length < 9) return null;
  const text = `Olá ${storeName || 'loja'}! Vi o vosso perfil na ByClick e gostaria de obter mais informações.`;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function computeStoreCatalogCounts(items: StoreOfferItem[]): StoreCatalogCounts {
  const counts: StoreCatalogCounts = { total: 0, produto: 0, servico: 0, imovel: 0 };
  for (const item of items) {
    counts.total += 1;
    if (item.tipo === 'produto') counts.produto += 1;
    else if (item.tipo === 'servico') counts.servico += 1;
    else if (item.tipo === 'imovel') counts.imovel += 1;
  }
  return counts;
}

export function filterStoreCatalog(
  items: StoreOfferItem[],
  filter: StoreCatalogFilter = 'all',
  searchQuery = ''
): StoreOfferItem[] {
  const q = String(searchQuery || '').trim().toLowerCase();
  return items.filter((item) => {
    if (filter !== 'all' && item.tipo !== filter) return false;
    if (q) {
      const hay = `${item.nome} ${item.modalidade_resumo || ''} ${item.condicao || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function dedupeParts(parts: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const raw of parts) {
    const val = String(raw ?? '').trim();
    if (!val) continue;
    if (!out.some((item) => item.toLowerCase() === val.toLowerCase())) {
      out.push(val);
    }
  }
  return out;
}

export function buildStoreProfileSummary(
  loja: StoreProfileInput,
  buyerCoords?: StoreGeoPoint | null
) {
  const isEmpresa = loja.tipo_vendedor === 'empresa';
  const branches = isEmpresa ? loja.branches || [] : [];

  let activeBranch: StoreBranchSummary | null = null;
  let nearestDistMeters: number | null = null;

  if (isEmpresa && branches.length > 0) {
    if (buyerCoords && Number.isFinite(buyerCoords.lat) && Number.isFinite(buyerCoords.lon)) {
      let bestBranch = branches[0];
      let bestDist: number | null = null;
      for (const b of branches) {
        if (b.latitude !== null && b.latitude !== undefined && b.longitude !== null && b.longitude !== undefined) {
          const d = haversineMeters(buyerCoords, { lat: Number(b.latitude), lon: Number(b.longitude) });
          if (d !== null && (bestDist === null || d < bestDist)) {
            bestDist = d;
            bestBranch = b;
          }
        }
      }
      activeBranch = bestBranch;
      nearestDistMeters = bestDist;
    } else {
      activeBranch = branches.find((b) => b.principal) || branches[0];
    }
  }

  const safeProv = isEmpresa
    ? (activeBranch?.provincia ?? loja.provincia ?? null)
    : (loja.provincia ?? null);
  const safeMun = isEmpresa
    ? (activeBranch?.municipio ?? loja.municipio ?? null)
    : (loja.municipio ?? null);
  const safeRegion = dedupeParts([safeMun, safeProv]).join(', ') || 'Angola';

  const lat = isEmpresa
    ? (activeBranch?.latitude ?? loja.latitude ?? null)
    : null;
  const lon = isEmpresa
    ? (activeBranch?.longitude ?? loja.longitude ?? null)
    : null;

  if (
    isEmpresa &&
    nearestDistMeters === null &&
    buyerCoords &&
    lat !== null &&
    lon !== null &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lon))
  ) {
    nearestDistMeters = haversineMeters(buyerCoords, { lat: Number(lat), lon: Number(lon) });
  }

  const distanceLabel = isEmpresa ? formatStoreDistanceLabel(nearestDistMeters) : null;
  const addressText = isEmpresa
    ? (activeBranch?.endereco_completo || loja.endereco_completo || safeRegion)
    : `Zona de atuação: ${dedupeParts([loja.bairro, safeMun, safeProv]).join(', ') || 'Luanda, Angola'} · Morada oculta`;

  const podeTracarRota =
    isEmpresa &&
    lat !== null &&
    lon !== null &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lon));

  const horario = isEmpresa
    ? (activeBranch?.horario_funcionamento || loja.horario_funcionamento || '08h00 – 20h00')
    : 'Responde pelo chat interno';

  const whatsappNumber = isEmpresa
    ? (activeBranch?.whatsapp || activeBranch?.telefone || loja.whatsapp || loja.telefone || null)
    : (loja.whatsapp || loja.telefone || null);

  return {
    isEmpresa,
    safeRegion,
    addressText,
    horario,
    latitude: lat !== null ? Number(lat) : null,
    longitude: lon !== null ? Number(lon) : null,
    pode_tracar_rota: podeTracarRota,
    distancia_m: nearestDistMeters,
    distanceLabel,
    activeBranch,
    branchesCount: branches.length,
    whatsappUrl: buildWhatsappStoreUrl(whatsappNumber, loja.nome_loja),
    privacidadeNota: isEmpresa
      ? 'Loja física registada na ByClick. Levantamento presencial disponível dentro do raio de 200 m a 2,5 km.'
      : 'Por privacidade, a morada residencial deste anunciante não é exposta publicamente. Combine entrega ou ponto de encontro pelo chat.',
  };
}
