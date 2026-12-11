import { calculateHaversineKm } from './vitrineGeo';

export interface ProductRouteEstimate {
  distanceMeters: number;
  formattedDistance: string;
  estimatedMinutes: number;
  label: string;
}

export interface ProductPrivacySummary {
  isEmpresa: boolean;
  canShowMap: boolean;
  displayLocation: string;
  displaySellerSubtitle: string;
  badgeLabel: string;
}

export interface ProductSpecChip {
  icon: string;
  tone: 'primary' | 'tertiary' | 'success';
  value: string;
  label: string;
}

export function computeDiscountPercent(
  preco?: number | null,
  precoPromocional?: number | null
): number | null {
  const base = Number(preco);
  const promo = Number(precoPromocional);
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(promo) || promo <= 0) {
    return null;
  }
  if (promo >= base) return null;
  const pct = Math.round(((base - promo) / base) * 100);
  return pct > 0 ? pct : null;
}

export function formatKz(valor?: number | null): string {
  const num = Number(valor || 0);
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  return `Kz ${safe.toLocaleString('pt-AO')}`;
}

export function buildWhatsappProductUrl(
  telefone?: string | null,
  produtoNome?: string | null,
  vendedorNome?: string | null
): string | null {
  const digits = String(telefone || '').replace(/\D/g, '').replace(/^00/, '');
  if (!digits) return null;
  const normalized = digits.length === 9 ? `244${digits}` : digits;
  if (normalized.length < 9) return null;
  const texto = `Olá${vendedorNome ? ` ${vendedorNome}` : ''}! Vi "${produtoNome || 'este produto'}" na ByClick e gostaria de mais informações.`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(texto)}`;
}

export function computeRouteEstimate(
  buyerLat?: number | null,
  buyerLon?: number | null,
  storeLat?: number | null,
  storeLon?: number | null
): ProductRouteEstimate | null {
  const km = calculateHaversineKm(buyerLat, buyerLon, storeLat, storeLon);
  if (km === null) return null;
  const distanceMeters = Math.max(10, Math.round(km * 1000));
  const formattedDistance =
    distanceMeters < 1000
      ? `${distanceMeters} m`
      : `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`;
  // Urban Luanda estimate: walking (<900m) ~ 60m/min, driving (>=900m) ~ 450m/min
  const estimatedMinutes =
    distanceMeters < 900
      ? Math.max(1, Math.round(distanceMeters / 60))
      : Math.max(2, Math.round(distanceMeters / 450));
  return {
    distanceMeters,
    formattedDistance,
    estimatedMinutes,
    label: `Rota: ${formattedDistance} • ~${estimatedMinutes} min`,
  };
}

export function buildSellerPrivacySummary(produto: {
  vendedor_tipo?: string | null;
  vendedor_nome?: string | null;
  vendedor_verificado?: boolean | null;
  vendedor_latitude?: number | null;
  vendedor_longitude?: number | null;
  localizacao?: string | null;
  vendedor_provincia?: string | null;
  vendedor_municipio?: string | null;
}): ProductPrivacySummary {
  const isEmpresa = produto.vendedor_tipo === 'empresa';
  const hasCoords =
    isEmpresa &&
    Number.isFinite(Number(produto.vendedor_latitude)) &&
    Number.isFinite(Number(produto.vendedor_longitude)) &&
    produto.vendedor_latitude !== null &&
    produto.vendedor_longitude !== null;

  if (!isEmpresa) {
    return {
      isEmpresa: false,
      canShowMap: false,
      displayLocation: 'Entrega combinada',
      displaySellerSubtitle: 'Vendedor individual · Sem morada física pública',
      badgeLabel: produto.vendedor_verificado ? 'Vendedor verificado' : 'Vendedor individual',
    };
  }

  const loc =
    produto.localizacao ||
    [produto.vendedor_municipio, produto.vendedor_provincia].filter(Boolean).join(', ') ||
    'Luanda, Angola';

  return {
    isEmpresa: true,
    canShowMap: hasCoords,
    displayLocation: loc,
    displaySellerSubtitle: `Empresa: ${produto.vendedor_nome || 'Loja ByClick'}`,
    badgeLabel: produto.vendedor_verificado ? 'Loja verificada' : 'Empresa registada',
  };
}

export function formatProdutoSpecs(produto: {
  stock?: number | null;
  condicao?: string | null;
  vendedor_tipo?: string | null;
}): ProductSpecChip[] {
  const stockNum = Number(produto.stock ?? 0);
  const stockValue = stockNum > 0 ? `${stockNum} un.` : 'Sob consulta';
  const condValue =
    String(produto.condicao || 'novo').toLowerCase() === 'usado' ? 'Usado' : 'Novo';
  const entregaValue =
    produto.vendedor_tipo === 'empresa' ? 'Na loja' : 'Combinada';

  return [
    { icon: 'inventory_2', tone: 'primary', value: stockValue, label: 'Disponibilidade' },
    { icon: 'verified', tone: 'tertiary', value: condValue, label: 'Condição' },
    { icon: 'local_shipping', tone: 'success', value: entregaValue, label: 'Entrega' },
  ];
}
