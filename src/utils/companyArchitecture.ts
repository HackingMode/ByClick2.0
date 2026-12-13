import { calculateHaversineKm, MIN_RADIUS_METERS, MAX_RADIUS_METERS } from './vitrineGeo.js';
import type {
  EmpresaMembro,
  EmpresaPapel,
  LojaEmpresa,
  Produto,
  ProdutoLojaStock,
} from '../store.js';

export type AccountRole = 'cliente' | 'anunciante' | 'admin';

export type CompanyAction =
  | 'view_company'
  | 'manage_company_profile'
  | 'manage_stores'
  | 'manage_catalog'
  | 'manage_store_stock'
  | 'manage_employees'
  | 'manage_members'
  | 'manage_orders';

export interface ResolvedProductBranch {
  loja_id: number;
  nome_loja: string;
  endereco: string;
  provincia: string | null;
  municipio: string | null;
  bairro: string | null;
  latitude: number | null;
  longitude: number | null;
  horario_funcionamento: string | null;
  telefone: string | null;
  whatsapp: string | null;
  disponivel: boolean;
  stock: number;
  preco: number;
  distancia_km: number | null;
  distancia_metros: number | null;
  dentro_alcance_rota: boolean;
}

export interface ProductBranchesResolution {
  isMultiStore: boolean;
  totalStock: number;
  branches: ResolvedProductBranch[];
  inStockBranches: ResolvedProductBranch[];
  primaryBranch: ResolvedProductBranch | null;
}

export function normalizeAccountRole(raw?: string | null): AccountRole {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'admin') return 'admin';
  if (val === 'vendedor' || val === 'anunciante' || val === 'empresa') return 'anunciante';
  return 'cliente';
}

export function normalizeLegacyUserType(raw?: string | null): 'comprador' | 'vendedor' | 'admin' {
  const role = normalizeAccountRole(raw);
  if (role === 'admin') return 'admin';
  if (role === 'anunciante') return 'vendedor';
  return 'comprador';
}

export function isValidCompanyRole(papel?: string | null): papel is EmpresaPapel {
  return (
    papel === 'administrador' ||
    papel === 'gestor_comercial' ||
    papel === 'gestor_loja' ||
    papel === 'funcionario'
  );
}

export function normalizeCompanyRole(papel?: string | null): EmpresaPapel {
  const val = String(papel || '').trim().toLowerCase();
  if (isValidCompanyRole(val)) return val;
  return 'funcionario';
}

export function canPerformCompanyAction(
  member: Pick<EmpresaMembro, 'papel' | 'ativo' | 'lojas_ids'> | null | undefined,
  action: CompanyAction,
  lojaId?: number | null
): boolean {
  if (!member || !member.ativo) return false;
  const role = member.papel;
  if (role === 'administrador') return true;

  if (role === 'gestor_comercial') {
    return action !== 'manage_members';
  }

  if (role === 'gestor_loja') {
    if (action === 'view_company') return true;
    if (action === 'manage_store_stock' || action === 'manage_orders') {
      if (lojaId == null) {
        return Array.isArray(member.lojas_ids) && member.lojas_ids.length > 0;
      }
      return Array.isArray(member.lojas_ids) && member.lojas_ids.includes(Number(lojaId));
    }
    return false;
  }

  // funcionario
  return action === 'view_company';
}

export function normalizeProductStoreStocks(
  rawList: unknown,
  validStoreIds: number[],
  fallbackPrice: number
): ProdutoLojaStock[] {
  if (!Array.isArray(rawList)) return [];
  const allowed = new Set(validStoreIds.map((id) => Number(id)));
  const seen = new Set<number>();
  const out: ProdutoLojaStock[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const lojaId = Number(rec.loja_id);
    if (!Number.isFinite(lojaId) || !allowed.has(lojaId) || seen.has(lojaId)) continue;
    seen.add(lojaId);
    const disponivel = rec.disponivel !== false;
    const stockRaw = Number(rec.stock ?? 0);
    const stock = disponivel && Number.isFinite(stockRaw) ? Math.max(0, Math.round(stockRaw)) : 0;
    const precoRaw =
      rec.preco_loja !== undefined && rec.preco_loja !== null && rec.preco_loja !== ''
        ? Number(rec.preco_loja)
        : null;
    const preco_loja =
      precoRaw !== null && Number.isFinite(precoRaw) && precoRaw > 0
        ? precoRaw
        : fallbackPrice > 0
          ? null
          : null;

    out.push({
      loja_id: lojaId,
      disponivel,
      stock,
      preco_loja,
    });
  }
  return out;
}

export function computeTotalProductStock(
  lojasStock: ProdutoLojaStock[] | null | undefined,
  fallbackStock: number
): number {
  if (Array.isArray(lojasStock) && lojasStock.length > 0) {
    return lojasStock.reduce(
      (sum, entry) => sum + (entry.disponivel && entry.stock > 0 ? Math.round(entry.stock) : 0),
      0
    );
  }
  return Math.max(0, Math.round(Number(fallbackStock || 0)));
}

export function resolveProductStoreBranches(
  produto: Pick<Produto, 'preco' | 'preco_promocional' | 'stock' | 'lojas_stock'>,
  companyStores: LojaEmpresa[],
  buyerLat?: number | null,
  buyerLon?: number | null
): ProductBranchesResolution {
  const activeStores = companyStores.filter((s) => s.ativo);
  const basePrice = Number(
    produto.preco_promocional && produto.preco_promocional > 0
      ? produto.preco_promocional
      : produto.preco
  );
  const hasBuyerCoords =
    buyerLat !== null &&
    buyerLat !== undefined &&
    buyerLon !== null &&
    buyerLon !== undefined &&
    Number.isFinite(Number(buyerLat)) &&
    Number.isFinite(Number(buyerLon));

  const stockMap = new Map<number, ProdutoLojaStock>();
  if (Array.isArray(produto.lojas_stock)) {
    for (const entry of produto.lojas_stock) {
      stockMap.set(Number(entry.loja_id), entry);
    }
  }

  const hasExplicitStoreStocks = stockMap.size > 0;

  const branches: ResolvedProductBranch[] = activeStores.map((loja, idx) => {
    const entry = stockMap.get(loja.id);
    const disponivel = hasExplicitStoreStocks
      ? Boolean(entry && entry.disponivel && entry.stock > 0)
      : Number(produto.stock || 0) > 0;
    const stock = hasExplicitStoreStocks
      ? entry && entry.disponivel
        ? Math.max(0, Math.round(Number(entry.stock || 0)))
        : 0
      : idx === 0
        ? Math.max(0, Math.round(Number(produto.stock || 0)))
        : 0;
    const preco =
      entry?.preco_loja != null && Number(entry.preco_loja) > 0
        ? Number(entry.preco_loja)
        : basePrice;

    const km =
      hasBuyerCoords && loja.latitude != null && loja.longitude != null
        ? calculateHaversineKm(buyerLat, buyerLon, loja.latitude, loja.longitude)
        : null;
    const meters = km !== null ? Math.round(km * 1000) : null;
    const dentroAlcance =
      meters !== null ? meters >= MIN_RADIUS_METERS && meters <= MAX_RADIUS_METERS : false;

    const endereco =
      loja.endereco_completo ||
      [loja.bairro, loja.municipio, loja.provincia].filter(Boolean).join(', ') ||
      'Angola';

    return {
      loja_id: loja.id,
      nome_loja: loja.nome,
      endereco,
      provincia: loja.provincia ?? null,
      municipio: loja.municipio ?? null,
      bairro: loja.bairro ?? null,
      latitude: loja.latitude ?? null,
      longitude: loja.longitude ?? null,
      horario_funcionamento: loja.horario_funcionamento ?? null,
      telefone: loja.telefone ?? null,
      whatsapp: loja.whatsapp ?? null,
      disponivel: disponivel && stock > 0,
      stock,
      preco,
      distancia_km: km !== null ? Number(km.toFixed(3)) : null,
      distancia_metros: meters,
      dentro_alcance_rota: dentroAlcance,
    };
  });

  const sortedBranches = [...branches].sort((a, b) => {
    if (a.disponivel !== b.disponivel) return a.disponivel ? -1 : 1;
    if (a.distancia_metros !== null && b.distancia_metros !== null) {
      return a.distancia_metros - b.distancia_metros;
    }
    if (a.distancia_metros !== null) return -1;
    if (b.distancia_metros !== null) return 1;
    return a.loja_id - b.loja_id;
  });

  const inStockBranches = sortedBranches.filter((b) => b.disponivel && b.stock > 0);
  const primaryBranch = inStockBranches[0] || sortedBranches[0] || null;
  const totalStock = hasExplicitStoreStocks
    ? branches.reduce((s, b) => s + (b.disponivel ? b.stock : 0), 0)
    : Math.max(0, Math.round(Number(produto.stock || 0)));

  return {
    isMultiStore: activeStores.length > 0,
    totalStock,
    branches: sortedBranches,
    inStockBranches,
    primaryBranch,
  };
}

export function normalizeImovelOwnership(
  proprietarioTipo?: string | null,
  autorizacaoInfo?: string | null
): {
  proprietario_tipo: 'proprio' | 'terceiro';
  autorizacao_terceiro_info: string | null;
} {
  const isTerceiro = String(proprietarioTipo || '').trim().toLowerCase() === 'terceiro';
  const info = isTerceiro ? String(autorizacaoInfo || '').trim() || null : null;
  return {
    proprietario_tipo: isTerceiro ? 'terceiro' : 'proprio',
    autorizacao_terceiro_info: info,
  };
}
