export interface BuyerSearchParamsInput {
  q?: string | null;
  maxPreco?: string | number | null;
  lat?: number | null;
  lon?: number | null;
  raioM?: number | null;
  tipo?: 'todos' | 'produto' | 'servico' | 'imovel' | null;
}

export interface BuyerOrderLike {
  id: number | string;
  status?: string | null;
  valor_total?: number | null;
}

export interface BuyerOfferLike {
  id: number | string;
  tipo?: string | null;
}

export function buildVitrineSearchUrl(input: BuyerSearchParamsInput): string {
  const params = new URLSearchParams();
  const q = String(input.q || '').trim();
  if (q) params.set('q', q);

  if (input.tipo && input.tipo !== 'todos') {
    params.set('tipo', input.tipo);
  }

  const maxPrecoNum = Number(input.maxPreco);
  if (Number.isFinite(maxPrecoNum) && maxPrecoNum > 0) {
    params.set('max_preco', String(maxPrecoNum));
  }

  if (typeof input.lat === 'number' && Number.isFinite(input.lat) && typeof input.lon === 'number' && Number.isFinite(input.lon)) {
    params.set('lat', String(input.lat));
    params.set('lon', String(input.lon));
    if (typeof input.raioM === 'number' && Number.isFinite(input.raioM) && input.raioM > 0) {
      params.set('raio_m', String(input.raioM));
    }
  }

  const qs = params.toString();
  return qs ? `../../vitrine/?${qs}` : '../../vitrine/';
}

export function summarizeBuyerOrders(
  productOrders: BuyerOrderLike[],
  serviceOrders: BuyerOrderLike[]
): {
  total: number;
  pending: number;
  delivered: number;
  spentKz: number;
} {
  const all = [...(productOrders || []), ...(serviceOrders || [])];
  const pendingStatuses = new Set(['pendente', 'confirmado', 'em_processamento', 'enviado']);
  let pending = 0;
  let delivered = 0;
  let spentKz = 0;

  for (const order of all) {
    const st = String(order.status || '').toLowerCase();
    if (pendingStatuses.has(st)) pending++;
    if (st === 'entregue' || st === 'concluido') delivered++;
    const val = Number(order.valor_total || 0);
    if (Number.isFinite(val) && st !== 'cancelado') spentKz += val;
  }

  return {
    total: all.length,
    pending,
    delivered,
    spentKz,
  };
}

export function formatBuyerOfferUrl(offer: BuyerOfferLike): string {
  const id = encodeURIComponent(String(offer.id));
  if (offer.tipo === 'imovel') return `../../imovel/index.html?id=${id}`;
  if (offer.tipo === 'servico') return `../../servico/?id=${id}`;
  return `../../produto/?id=${id}`;
}

export function computeDiscoveryCounts(items: Array<{ tipo?: string | null }>): {
  imoveis: number;
  servicos: number;
  produtos: number;
  total: number;
} {
  let imoveis = 0;
  let servicos = 0;
  let produtos = 0;
  for (const item of items || []) {
    if (item.tipo === 'imovel') imoveis++;
    else if (item.tipo === 'servico') servicos++;
    else produtos++;
  }
  return {
    imoveis,
    servicos,
    produtos,
    total: (items || []).length,
  };
}
