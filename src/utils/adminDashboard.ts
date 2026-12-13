import type {
  Avaliacao,
  Endereco,
  Imovel,
  LojaEmpresa,
  Notificacao,
  PerfilVendedor,
  Produto,
  Servico,
  Utilizador,
} from '../store.js';
import { ANGOLA_REFERENCE_POINTS, normalizeProvinciaName } from './angolaGeo.js';
import { ANGOLA_PROVINCIAS } from '../data/angolaDivisao.js';

export type AdminChartPeriod = '7d' | '30d' | '90d' | '1y';

export interface AdminSummaryInput {
  utilizadores: Utilizador[];
  perfisVendedor: PerfilVendedor[];
  enderecos: Endereco[];
  produtos: Produto[];
  servicos: Servico[];
  imoveis: Imovel[];
  avaliacoes: Avaliacao[];
  notificacoes: Notificacao[];
  lojasEmpresa?: LojaEmpresa[];
  periodo?: AdminChartPeriod;
  now?: Date;
}

export interface AdminProvinciaStat {
  nome: string;
  total: number;
  lojasIndividuais: number;
  empresas: number;
  percent: number;
  lat: number;
  lon: number;
}

export interface AdminStoreMapPoint {
  perfilId: number;
  utilizadorId: number;
  nome_loja: string;
  tipo_vendedor: 'individual' | 'empresa';
  tipo_loja: string;
  verificado: boolean;
  ativo: boolean;
  provincia: string;
  municipio: string;
  bairro: string | null;
  endereco_completo: string | null;
  lat: number;
  lon: number;
}

export interface AdminEntityRatingItem {
  id: number;
  categoria: 'empresa' | 'loja' | 'produto' | 'servico' | 'imovel';
  nome: string;
  proprietario: string;
  nota_media: number;
  total_avaliacoes: number;
}

export interface AdminReviewCommentItem {
  id: number;
  avaliador_nome: string;
  alvo_nome: string;
  alvo_categoria: 'produto' | 'servico' | 'loja';
  nota: number;
  comentario: string;
  criado_em: string;
}

export interface AdminUserDirectoryItem {
  id: number;
  nome_completo: string;
  nome_utilizador: string;
  email: string;
  numero_telefone: string;
  foto_perfil_url: string | null;
  tipo_utilizador: string;
  conta_categoria: 'cliente' | 'vendedor' | 'empresa' | 'admin';
  empresas_count?: number;
  ativo: boolean;
  email_verificado: boolean;
  telefone_verificado: boolean;
  criado_em: string;
  ultimo_login: string | null;
  perfil_vendedor: {
    id: number;
    nome_loja: string;
    tipo_vendedor: string;
    tipo_loja: string;
    verificado: boolean;
    ativo: boolean;
    numero_bi: string | null;
    foto_rosto_url: string | null;
    certidao_comercial_url: string | null;
    whatsapp: string | null;
    avaliacao_media: number;
    total_vendas: number;
  } | null;
  endereco: {
    provincia: string;
    municipio: string;
    bairro: string | null;
    endereco_completo: string | null;
    latitude: number | null;
    longitude: number | null;
    nif: string | null;
  } | null;
}

const KNOWN_PROVINCE_NAMES = Object.keys(ANGOLA_PROVINCIAS);

function parseDateMs(iso?: string | null, fallbackMs = Date.now()): number {
  if (!iso) return fallbackMs;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : fallbackMs;
}

function stripKey(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .toLowerCase()
    .trim();
}

export function resolveAngolaCoordsForAddress(
  provincia?: string | null,
  municipio?: string | null,
  lat?: number | null,
  lon?: number | null
): { provincia: string; municipio: string; lat: number; lon: number } {
  const normProv = normalizeProvinciaName(provincia, KNOWN_PROVINCE_NAMES, 'Luanda');
  const munClean = String(municipio || '').trim();

  if (typeof lat === 'number' && Number.isFinite(lat) && typeof lon === 'number' && Number.isFinite(lon)) {
    return {
      provincia: normProv,
      municipio: munClean || normProv,
      lat,
      lon,
    };
  }

  const targetMun = stripKey(munClean);
  const targetProv = stripKey(normProv);

  const byMun = targetMun
    ? ANGOLA_REFERENCE_POINTS.find((pt) => stripKey(pt.municipio) === targetMun)
    : undefined;
  if (byMun) {
    return {
      provincia: normProv,
      municipio: munClean || byMun.municipio,
      lat: byMun.lat,
      lon: byMun.lon,
    };
  }

  const byProv = ANGOLA_REFERENCE_POINTS.find((pt) => stripKey(pt.provincia) === targetProv);
  if (byProv) {
    return {
      provincia: normProv,
      municipio: munClean || byProv.municipio,
      lat: byProv.lat,
      lon: byProv.lon,
    };
  }

  return {
    provincia: normProv || 'Luanda',
    municipio: munClean || 'Luanda',
    lat: -8.8383,
    lon: 13.2344,
  };
}

export function resolveAccountCategory(
  user: Pick<Utilizador, 'tipo_utilizador'>,
  perfil?: Pick<PerfilVendedor, 'tipo_vendedor'> | null
): 'cliente' | 'vendedor' | 'empresa' | 'admin' {
  if (user.tipo_utilizador === 'admin') return 'admin';
  if (user.tipo_utilizador === 'vendedor') {
    return perfil?.tipo_vendedor === 'empresa' ? 'empresa' : 'vendedor';
  }
  return 'cliente';
}

export function buildTimeSeriesForPeriod(
  utilizadores: Utilizador[],
  perfisVendedor: PerfilVendedor[],
  periodo: AdminChartPeriod,
  now = new Date()
): {
  periodo: AdminChartPeriod;
  labels: string[];
  clientes: number[];
  vendedores: number[];
  empresas: number[];
  novosClientes: number[];
  novosVendedores: number[];
  novosEmpresas: number[];
} {
  const nowMs = now.getTime();
  const perfilByUserId = new Map<number, PerfilVendedor>();
  for (const p of perfisVendedor) {
    const existing = perfilByUserId.get(p.utilizador_id);
    if (!existing || p.tipo_vendedor === 'empresa') {
      perfilByUserId.set(p.utilizador_id, p);
    }
  }

  // Definir pontos temporais reais (dias recentes ou meses recentes)
  const cutoffs: number[] = [];
  const labels: string[] = [];

  if (periodo === '7d') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(23, 59, 59, 999);
      d.setDate(d.getDate() - i);
      cutoffs.push(d.getTime());
      labels.push(d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' }));
    }
  } else if (periodo === '30d') {
    const steps = 6;
    const stepDays = 5;
    for (let i = steps - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(23, 59, 59, 999);
      d.setDate(d.getDate() - i * stepDays);
      cutoffs.push(d.getTime());
      labels.push(d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' }));
    }
  } else if (periodo === '90d') {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(23, 59, 59, 999);
      d.setDate(d.getDate() - i * 15);
      cutoffs.push(d.getTime());
      labels.push(d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' }));
    }
  } else {
    // 1y -> últimos 6 meses ou 12 meses (usamos 6 últimos meses para legibilidade no card)
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
      cutoffs.push(Math.min(d.getTime(), nowMs));
      const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      labels.push(mDate.toLocaleDateString('pt-AO', { month: 'short', year: '2-digit' }));
    }
  }

  const clientes: number[] = [];
  const vendedores: number[] = [];
  const empresas: number[] = [];
  const novosClientes: number[] = [];
  const novosVendedores: number[] = [];
  const novosEmpresas: number[] = [];

  for (let idx = 0; idx < cutoffs.length; idx++) {
    const endCutoff = cutoffs[idx];
    const prevCutoff = idx > 0 ? cutoffs[idx - 1] : -Infinity;

    let cCum = 0;
    let vCum = 0;
    let eCum = 0;
    let cNew = 0;
    let vNew = 0;
    let eNew = 0;

    for (const u of utilizadores) {
      const perfil = perfilByUserId.get(u.id);
      const cat = resolveAccountCategory(u, perfil);
      if (cat === 'admin') continue;

      const createdAt = parseDateMs(
        cat === 'cliente' ? u.criado_em : perfil?.criado_em || u.criado_em,
        nowMs
      );

      if (createdAt <= endCutoff) {
        if (cat === 'cliente') cCum++;
        else if (cat === 'vendedor') vCum++;
        else if (cat === 'empresa') eCum++;

        if (createdAt > prevCutoff) {
          if (cat === 'cliente') cNew++;
          else if (cat === 'vendedor') vNew++;
          else if (cat === 'empresa') eNew++;
        }
      }
    }

    clientes.push(cCum);
    vendedores.push(vCum);
    empresas.push(eCum);
    novosClientes.push(cNew);
    novosVendedores.push(vNew);
    novosEmpresas.push(eNew);
  }

  return {
    periodo,
    labels,
    clientes,
    vendedores,
    empresas,
    novosClientes,
    novosVendedores,
    novosEmpresas,
  };
}

export function buildStoreProvinceStatsAndPoints(
  perfisVendedor: PerfilVendedor[],
  enderecos: Endereco[],
  lojasEmpresa: LojaEmpresa[] = []
): {
  provinciasAtividade: AdminProvinciaStat[];
  mapPoints: AdminStoreMapPoint[];
} {
  const endByUserId = new Map<number, Endereco>();
  for (const e of enderecos) {
    if (!endByUserId.has(e.utilizador_id)) {
      endByUserId.set(e.utilizador_id, e);
    }
  }

  const branchesByEmpresaId = new Map<number, LojaEmpresa[]>();
  for (const l of lojasEmpresa) {
    if (!l.ativo) continue;
    const list = branchesByEmpresaId.get(l.empresa_id) || [];
    list.push(l);
    branchesByEmpresaId.set(l.empresa_id, list);
  }

  const provMap = new Map<
    string,
    { total: number; lojasIndividuais: number; empresas: number; lat: number; lon: number }
  >();
  const mapPoints: AdminStoreMapPoint[] = [];

  for (const p of perfisVendedor) {
    const branches = p.tipo_vendedor === 'empresa' ? branchesByEmpresaId.get(p.id) || [] : [];

    if (branches.length > 0) {
      for (const b of branches) {
        const resolved = resolveAngolaCoordsForAddress(
          b.provincia ?? p.provincia,
          b.municipio ?? p.municipio,
          b.latitude ?? p.latitude,
          b.longitude ?? p.longitude
        );

        const existing = provMap.get(resolved.provincia) ?? {
          total: 0,
          lojasIndividuais: 0,
          empresas: 0,
          lat: resolved.lat,
          lon: resolved.lon,
        };
        existing.total += 1;
        existing.empresas += 1;
        provMap.set(resolved.provincia, existing);

        mapPoints.push({
          perfilId: p.id,
          utilizadorId: p.utilizador_id,
          nome_loja: `${p.nome_loja} — ${b.nome}`,
          tipo_vendedor: 'empresa',
          tipo_loja: p.tipo_loja,
          verificado: p.verificado,
          ativo: p.ativo && b.ativo,
          provincia: resolved.provincia,
          municipio: resolved.municipio,
          bairro: b.bairro ?? null,
          endereco_completo: b.endereco_completo ?? null,
          lat: resolved.lat,
          lon: resolved.lon,
        });
      }
      continue;
    }

    const end = endByUserId.get(p.utilizador_id);
    const resolved = resolveAngolaCoordsForAddress(
      p.provincia ?? end?.provincia,
      p.municipio ?? end?.municipio,
      p.latitude ?? end?.latitude,
      p.longitude ?? end?.longitude
    );

    const existing = provMap.get(resolved.provincia) ?? {
      total: 0,
      lojasIndividuais: 0,
      empresas: 0,
      lat: resolved.lat,
      lon: resolved.lon,
    };

    existing.total += 1;
    if (p.tipo_vendedor === 'empresa') existing.empresas += 1;
    else existing.lojasIndividuais += 1;

    provMap.set(resolved.provincia, existing);

    mapPoints.push({
      perfilId: p.id,
      utilizadorId: p.utilizador_id,
      nome_loja: p.nome_loja,
      tipo_vendedor: p.tipo_vendedor,
      tipo_loja: p.tipo_loja,
      verificado: p.verificado,
      ativo: p.ativo,
      provincia: resolved.provincia,
      municipio: resolved.municipio,
      bairro: p.bairro ?? end?.bairro ?? null,
      endereco_completo: p.endereco_completo ?? end?.endereco_completo ?? null,
      lat: resolved.lat,
      lon: resolved.lon,
    });
  }

  const totalPoints = Math.max(1, mapPoints.length);
  const provinciasAtividade: AdminProvinciaStat[] = Array.from(provMap.entries())
    .map(([nome, info]) => ({
      nome,
      total: info.total,
      lojasIndividuais: info.lojasIndividuais,
      empresas: info.empresas,
      percent: Math.round((info.total / totalPoints) * 100),
      lat: info.lat,
      lon: info.lon,
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));

  return { provinciasAtividade, mapPoints };
}

export function buildAdminRatingsSummary(input: {
  utilizadores: Utilizador[];
  perfisVendedor: PerfilVendedor[];
  produtos: Produto[];
  servicos: Servico[];
  imoveis: Imovel[];
  avaliacoes: Avaliacao[];
}): {
  empresas: AdminEntityRatingItem[];
  lojas: AdminEntityRatingItem[];
  produtos: AdminEntityRatingItem[];
  servicos: AdminEntityRatingItem[];
  imoveis: AdminEntityRatingItem[];
  comentarios: AdminReviewCommentItem[];
} {
  const userById = new Map(input.utilizadores.map((u) => [u.id, u]));
  const perfilById = new Map(input.perfisVendedor.map((p) => [p.id, p]));
  const prodById = new Map(input.produtos.map((p) => [p.id, p]));
  const servById = new Map(input.servicos.map((s) => [s.id, s]));

  const empresas: AdminEntityRatingItem[] = [];
  const lojas: AdminEntityRatingItem[] = [];

  for (const p of input.perfisVendedor) {
    const reviewsForSeller = input.avaliacoes.filter((a) => a.vendedor_id === p.id);
    const avg =
      reviewsForSeller.length > 0
        ? Number(
            (
              reviewsForSeller.reduce((s, r) => s + r.nota, 0) / reviewsForSeller.length
            ).toFixed(1)
          )
        : Number((p.avaliacao_media || 0).toFixed(1));
    const item: AdminEntityRatingItem = {
      id: p.id,
      categoria: p.tipo_vendedor === 'empresa' ? 'empresa' : 'loja',
      nome: p.nome_loja,
      proprietario: userById.get(p.utilizador_id)?.nome_completo || p.nome_loja,
      nota_media: avg,
      total_avaliacoes: Math.max(reviewsForSeller.length, p.total_vendas || 0),
    };
    if (p.tipo_vendedor === 'empresa') empresas.push(item);
    else lojas.push(item);
  }

  const produtos: AdminEntityRatingItem[] = input.produtos.map((pr) => ({
    id: pr.id,
    categoria: 'produto',
    nome: pr.nome,
    proprietario: perfilById.get(pr.vendedor_id)?.nome_loja || 'Loja',
    nota_media: Number((pr.avaliacao_media || 0).toFixed(1)),
    total_avaliacoes: pr.total_avaliacoes || 0,
  }));

  const servicos: AdminEntityRatingItem[] = input.servicos.map((sv) => ({
    id: sv.id,
    categoria: 'servico',
    nome: sv.nome,
    proprietario: perfilById.get(sv.vendedor_id)?.nome_loja || 'Prestador',
    nota_media: Number((sv.avaliacao_media || 0).toFixed(1)),
    total_avaliacoes: sv.total_avaliacoes || 0,
  }));

  const imoveis: AdminEntityRatingItem[] = input.imoveis.map((im) => ({
    id: im.id,
    categoria: 'imovel',
    nome: im.titulo,
    proprietario: perfilById.get(im.vendedor_id)?.nome_loja || 'Anunciante',
    nota_media: Number((im.avaliacao_media || 0).toFixed(1)),
    total_avaliacoes: im.total_avaliacoes || 0,
  }));

  const comentarios: AdminReviewCommentItem[] = input.avaliacoes
    .map((av) => {
      const avaliador = userById.get(av.avaliador_id)?.nome_completo || 'Cliente ByClick';
      let alvoNome = perfilById.get(av.vendedor_id)?.nome_loja || 'Loja';
      let alvoCat: AdminReviewCommentItem['alvo_categoria'] = 'loja';
      if (av.produto_id && prodById.has(av.produto_id)) {
        alvoNome = prodById.get(av.produto_id)!.nome;
        alvoCat = 'produto';
      } else if (av.servico_id && servById.has(av.servico_id)) {
        alvoNome = servById.get(av.servico_id)!.nome;
        alvoCat = 'servico';
      }
      return {
        id: av.id,
        avaliador_nome: avaliador,
        alvo_nome: alvoNome,
        alvo_categoria: alvoCat,
        nota: av.nota,
        comentario: av.comentario || 'Sem comentário escrito.',
        criado_em: av.criado_em,
      };
    })
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  return { empresas, lojas, produtos, servicos, imoveis, comentarios };
}

export function computeAdminDashboardSummary(input: AdminSummaryInput) {
  const now = input.now ?? new Date();
  const periodo: AdminChartPeriod = input.periodo ?? '30d';
  const perfilByUserId = new Map<number, PerfilVendedor>();
  for (const p of input.perfisVendedor) {
    const existing = perfilByUserId.get(p.utilizador_id);
    if (!existing || p.tipo_vendedor === 'empresa') {
      perfilByUserId.set(p.utilizador_id, p);
    }
  }

  let clientes = 0;
  let vendedores = 0;
  let empresas = 0;
  for (const u of input.utilizadores) {
    const cat = resolveAccountCategory(u, perfilByUserId.get(u.id));
    if (cat === 'cliente') clientes++;
    else if (cat === 'vendedor') vendedores++;
    else if (cat === 'empresa') empresas++;
  }

  const totalContasDist = Math.max(1, clientes + vendedores + empresas);
  const lojasAtivas = input.perfisVendedor.filter((p) => p.ativo).length;
  const empresasCadastradas = input.perfisVendedor.filter(
    (p) => p.tipo_vendedor === 'empresa'
  ).length;
  const registrosPendentes = input.perfisVendedor.filter((p) => !p.verificado).length;

  // Crescimento 30 dias
  const cutoff30d = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  const prevUsers = input.utilizadores.filter(
    (u) => parseDateMs(u.criado_em, now.getTime()) < cutoff30d
  ).length;
  const crescimentoUtilizadoresPct =
    prevUsers > 0
      ? Math.round(((input.utilizadores.length - prevUsers) / prevUsers) * 100)
      : input.utilizadores.length > 0
        ? 100
        : 0;

  const { provinciasAtividade, mapPoints } = buildStoreProvinceStatsAndPoints(
    input.perfisVendedor,
    input.enderecos,
    input.lojasEmpresa || []
  );

  return {
    kpis: {
      totalUtilizadores: input.utilizadores.length,
      lojasAtivas,
      empresasCadastradas,
      registrosPendentes,
      produtosAtivos: input.produtos.filter((p) => p.ativo).length,
      servicosAtivos: input.servicos.filter((s) => s.ativo).length,
      imoveisAtivos: input.imoveis.filter((i) => i.ativo).length,
      crescimentoUtilizadoresPct,
    },
    distribuicaoContas: {
      clientes,
      vendedores,
      empresas,
      total: clientes + vendedores + empresas,
      clientesPct: Number(((clientes / totalContasDist) * 100).toFixed(1)),
      vendedoresPct: Number(((vendedores / totalContasDist) * 100).toFixed(1)),
      empresasPct: Number(((empresas / totalContasDist) * 100).toFixed(1)),
    },
    series: buildTimeSeriesForPeriod(input.utilizadores, input.perfisVendedor, periodo, now),
    provinciasAtividade,
    mapPoints,
  };
}

export function buildUserDirectory(
  utilizadores: Utilizador[],
  perfisVendedor: PerfilVendedor[],
  enderecos: Endereco[]
): AdminUserDirectoryItem[] {
  const perfilByUserId = new Map<number, PerfilVendedor>();
  const empresasCountByUserId = new Map<number, number>();
  for (const p of perfisVendedor) {
    if (p.tipo_vendedor === 'empresa') {
      empresasCountByUserId.set(p.utilizador_id, (empresasCountByUserId.get(p.utilizador_id) || 0) + 1);
    }
    const existing = perfilByUserId.get(p.utilizador_id);
    if (!existing || p.tipo_vendedor === 'empresa') {
      perfilByUserId.set(p.utilizador_id, p);
    }
  }

  const endByUserId = new Map<number, Endereco>();
  for (const e of enderecos) {
    if (!endByUserId.has(e.utilizador_id)) endByUserId.set(e.utilizador_id, e);
  }

  return utilizadores
    .map((u) => {
      const p = perfilByUserId.get(u.id) || null;
      const e = endByUserId.get(u.id) || null;
      return {
        id: u.id,
        nome_completo: u.nome_completo,
        nome_utilizador: u.nome_utilizador,
        email: u.email,
        numero_telefone: u.numero_telefone,
        foto_perfil_url: u.foto_perfil_url ?? null,
        tipo_utilizador: u.tipo_utilizador,
        conta_categoria: resolveAccountCategory(u, p),
        empresas_count: empresasCountByUserId.get(u.id) || 0,
        ativo: u.ativo,
        email_verificado: u.email_verificado,
        telefone_verificado: u.telefone_verificado,
        criado_em: u.criado_em,
        ultimo_login: u.ultimo_login ?? null,
        perfil_vendedor: p
          ? {
              id: p.id,
              nome_loja: p.nome_loja,
              tipo_vendedor: p.tipo_vendedor,
              tipo_loja: p.tipo_loja,
              verificado: p.verificado,
              ativo: p.ativo,
              numero_bi: p.numero_bi ?? null,
              foto_rosto_url: p.foto_rosto_url ?? null,
              certidao_comercial_url: p.certidao_comercial_url ?? null,
              whatsapp: p.whatsapp ?? null,
              avaliacao_media: p.avaliacao_media,
              total_vendas: p.total_vendas,
            }
          : null,
        endereco: e
          ? {
              provincia: e.provincia,
              municipio: e.municipio,
              bairro: e.bairro ?? null,
              endereco_completo: e.endereco_completo ?? null,
              latitude: e.latitude ?? null,
              longitude: e.longitude ?? null,
              nif: e.nif ?? null,
            }
          : null,
      };
    })
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em) || b.id - a.id);
}

export function filterAdminUsers(
  users: AdminUserDirectoryItem[],
  query = '',
  tipoFilter = '',
  estadoFilter = ''
): AdminUserDirectoryItem[] {
  const q = String(query || '').trim().toLowerCase();
  const tipo = String(tipoFilter || '').trim().toLowerCase();
  const estado = String(estadoFilter || '').trim().toLowerCase();

  return users.filter((u) => {
    if (q) {
      const hay = [
        u.nome_completo,
        u.email,
        u.numero_telefone,
        u.perfil_vendedor?.nome_loja || '',
        u.endereco?.provincia || '',
        u.endereco?.municipio || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (tipo && u.conta_categoria !== tipo) return false;

    if (estado === 'ativo' && !u.ativo) return false;
    if (estado === 'bloqueado' && u.ativo) return false;
    if (estado === 'pendente' && (!u.perfil_vendedor || u.perfil_vendedor.verificado)) return false;
    if (estado === 'verificado' && (!u.perfil_vendedor || !u.perfil_vendedor.verificado)) return false;

    return true;
  });
}

export function buildAdminCsvReport(users: AdminUserDirectoryItem[]): string {
  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = ['ID', 'Nome', 'Email', 'Telefone', 'Categoria', 'Loja', 'Provincia', 'Municipio', 'Estado', 'Verificado', 'CriadoEm'];
  const rows = users.map((u) => [
    u.id,
    u.nome_completo,
    u.email,
    u.numero_telefone,
    u.conta_categoria,
    u.perfil_vendedor?.nome_loja || '-',
    u.endereco?.provincia || '-',
    u.endereco?.municipio || '-',
    u.ativo ? 'Ativo' : 'Bloqueado',
    u.perfil_vendedor ? (u.perfil_vendedor.verificado ? 'Sim' : 'Pendente') : 'N/A',
    u.criado_em,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}
