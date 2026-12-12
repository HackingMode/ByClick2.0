import type {
  Avaliacao,
  Endereco,
  Imovel,
  Notificacao,
  PerfilVendedor,
  Produto,
  Servico,
  Utilizador,
} from '../store.js';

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
  periodo?: AdminChartPeriod;
  now?: Date;
}

export interface AdminProvinciaStat {
  nome: string;
  total: number;
  percent: number;
  lat: number;
  lon: number;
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

const PROVINCE_COORDS: Record<string, { lat: number; lon: number }> = {
  Luanda: { lat: -8.8383, lon: 13.2344 },
  Icolo_e_Bengo: { lat: -9.1167, lon: 13.65 },
  'Icolo e Bengo': { lat: -9.1167, lon: 13.65 },
  Bengo: { lat: -8.5786, lon: 13.6642 },
  Benguela: { lat: -12.5763, lon: 13.4055 },
  Huíla: { lat: -14.9172, lon: 13.4925 },
  Huambo: { lat: -12.7761, lon: 15.7392 },
  Cabinda: { lat: -5.55, lon: 12.2 },
  Huíla_Lubango: { lat: -14.9172, lon: 13.4925 },
  Namibe: { lat: -15.1961, lon: 12.1522 },
  Kwanza_Sul: { lat: -11.2061, lon: 13.8437 },
  'Cuanza Sul': { lat: -11.2061, lon: 13.8437 },
  'Kwanza Sul': { lat: -11.2061, lon: 13.8437 },
  'Cuanza Norte': { lat: -9.2978, lon: 14.9116 },
  Malanje: { lat: -9.5402, lon: 16.341 },
  Uíge: { lat: -7.6087, lon: 15.0613 },
  Zaire: { lat: -6.2697, lon: 14.2401 },
  Bié: { lat: -12.3829, lon: 16.9438 },
  Moxico: { lat: -11.7833, lon: 19.9167 },
  'Lunda Norte': { lat: -7.35, lon: 20.8333 },
  'Lunda Sul': { lat: -9.65, lon: 20.3833 },
  Cunene: { lat: -17.0667, lon: 15.7333 },
  Cubango: { lat: -14.6611, lon: 17.6908 },
};

function parseDateMs(iso?: string | null, fallbackMs = Date.now()): number {
  if (!iso) return fallbackMs;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : fallbackMs;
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
  utilizadores: number[];
  lojas: number[];
  empresas: number[];
} {
  const nowMs = now.getTime();
  const bucketCount = 6;
  const spanDays =
    periodo === '7d' ? 7 : periodo === '90d' ? 90 : periodo === '1y' ? 365 : 30;
  const stepMs = (spanDays * 24 * 60 * 60 * 1000) / (bucketCount - 1);

  const perfilByUserId = new Map<number, PerfilVendedor>();
  for (const p of perfisVendedor) {
    perfilByUserId.set(p.utilizador_id, p);
  }

  const labels: string[] = [];
  const seriesUsers: number[] = [];
  const seriesLojas: number[] = [];
  const seriesEmpresas: number[] = [];

  for (let i = 0; i < bucketCount; i++) {
    const cutoff = nowMs - (bucketCount - 1 - i) * stepMs;
    const d = new Date(cutoff);
    const label =
      periodo === '1y'
        ? d.toLocaleDateString('pt-AO', { month: 'short', year: '2-digit' })
        : d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' });
    labels.push(label);

    let uCount = 0;
    let lCount = 0;
    let eCount = 0;

    for (const u of utilizadores) {
      if (parseDateMs(u.criado_em, nowMs) <= cutoff + 1000) {
        uCount++;
      }
    }

    for (const p of perfisVendedor) {
      const owner = utilizadores.find((u) => u.id === p.utilizador_id);
      const createdAt = parseDateMs(p.criado_em || owner?.criado_em, nowMs);
      if (createdAt <= cutoff + 1000) {
        if (p.ativo) lCount++;
        if (p.tipo_vendedor === 'empresa') eCount++;
      }
    }

    seriesUsers.push(uCount);
    seriesLojas.push(lCount);
    seriesEmpresas.push(eCount);
  }

  return {
    periodo,
    labels,
    utilizadores: seriesUsers,
    lojas: seriesLojas,
    empresas: seriesEmpresas,
  };
}

export function computeAdminDashboardSummary(input: AdminSummaryInput) {
  const now = input.now ?? new Date();
  const periodo: AdminChartPeriod = input.periodo ?? '30d';
  const perfilByUserId = new Map<number, PerfilVendedor>();
  for (const p of input.perfisVendedor) {
    perfilByUserId.set(p.utilizador_id, p);
  }

  const endByUserId = new Map<number, Endereco>();
  for (const e of input.enderecos) {
    if (!endByUserId.has(e.utilizador_id)) {
      endByUserId.set(e.utilizador_id, e);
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

  const avaliacoesValidas = input.avaliacoes.filter((a) => Number.isFinite(a.nota));
  const avgFromRatings =
    avaliacoesValidas.length > 0
      ? avaliacoesValidas.reduce((acc, a) => acc + a.nota, 0) / avaliacoesValidas.length
      : null;
  const perfRatings = input.perfisVendedor.filter((p) => p.avaliacao_media > 0);
  const avgFromSellers =
    perfRatings.length > 0
      ? perfRatings.reduce((acc, p) => acc + p.avaliacao_media, 0) / perfRatings.length
      : 4.8;
  const avaliacaoMedia = Number((avgFromRatings ?? avgFromSellers).toFixed(1));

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

  // Provincias atividade (enderecos + imoveis fallback)
  const provCountMap = new Map<string, number>();
  for (const u of input.utilizadores) {
    if (u.tipo_utilizador === 'admin') continue;
    const end = endByUserId.get(u.id);
    const prov = String(end?.provincia || '').trim() || 'Luanda';
    provCountMap.set(prov, (provCountMap.get(prov) || 0) + 1);
  }
  const totalGeo = Array.from(provCountMap.values()).reduce((a, b) => a + b, 0) || 1;
  const sortedProvs: AdminProvinciaStat[] = Array.from(provCountMap.entries())
    .map(([nome, total]) => {
      const coords = PROVINCE_COORDS[nome] ?? { lat: -11.2027, lon: 17.8739 };
      return {
        nome,
        total,
        percent: Math.round((total / totalGeo) * 100),
        lat: coords.lat,
        lon: coords.lon,
      };
    })
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));

  return {
    kpis: {
      totalUtilizadores: input.utilizadores.length,
      lojasAtivas,
      empresasCadastradas,
      registrosPendentes,
      avaliacaoMedia,
      totalAvaliacoes: Math.max(
        avaliacoesValidas.length,
        input.produtos.reduce((s, p) => s + (p.total_avaliacoes || 0), 0)
      ),
      produtosAtivos: input.produtos.filter((p) => p.ativo).length,
      servicosAtivos: input.servicos.filter((s) => s.ativo).length,
      imoveisAtivos: input.imoveis.filter((i) => i.ativo).length,
      crescimentoUtilizadoresPct,
    },
    distribuicaoContas: {
      clientes,
      vendedores,
      empresas,
      total: input.utilizadores.length,
      clientesPct: Number(((clientes / totalContasDist) * 100).toFixed(1)),
      vendedoresPct: Number(((vendedores / totalContasDist) * 100).toFixed(1)),
      empresasPct: Number(((empresas / totalContasDist) * 100).toFixed(1)),
    },
    series: buildTimeSeriesForPeriod(input.utilizadores, input.perfisVendedor, periodo, now),
    provinciasAtividade: sortedProvs,
  };
}

export function buildUserDirectory(
  utilizadores: Utilizador[],
  perfisVendedor: PerfilVendedor[],
  enderecos: Endereco[]
): AdminUserDirectoryItem[] {
  const perfilByUserId = new Map<number, PerfilVendedor>();
  for (const p of perfisVendedor) perfilByUserId.set(p.utilizador_id, p);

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
