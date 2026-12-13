export type CondicaoProduto = 'novo' | 'usado';
export type EstadoDisponibilidadeProduto = 'disponivel' | 'sob_consulta' | 'esgotado';
export type CenarioAquisicao = 'A' | 'B' | 'C';
export type TipoSolicitacaoContacto = 'entrega' | 'recolha' | 'mensagem';

export interface CondicoesAquisicaoProduto {
  condicao: CondicaoProduto;
  estado_disponibilidade: EstadoDisponibilidadeProduto;
  entrega_disponivel: boolean;
  entrega_gratuita: boolean;
  taxa_entrega: number | null;
  zonas_entrega: string | null;
  aceita_estafeta: boolean;
  recolha_disponivel: boolean;
  zona_preferencial: string | null;
  ponto_encontro_fixo: string | null;
  localizacao_publica: string | null;
}

export interface ProductAcquisitionInput {
  condicao?: unknown;
  estado_disponibilidade?: unknown;
  entrega_disponivel?: unknown;
  entrega_gratuita?: unknown;
  taxa_entrega?: unknown;
  zonas_entrega?: unknown;
  aceita_estafeta?: unknown;
  recolha_disponivel?: unknown;
  zona_preferencial?: unknown;
  ponto_encontro_fixo?: unknown;
  localizacao_publica?: unknown;
  stock?: unknown;
}

export interface ProductAcquisitionDefaults {
  isEmpresa?: boolean;
  defaultZone?: string | null;
}

function parseBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (v === 'true' || v === '1' || v === 'sim') return true;
    if (v === 'false' || v === '0' || v === 'nao' || v === 'não') return false;
  }
  return fallback;
}

function cleanText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeCondicaoProduto(raw: unknown): CondicaoProduto {
  const v = String(raw || '').trim().toLowerCase();
  return v === 'usado' ? 'usado' : 'novo';
}

export function normalizeEstadoDisponibilidade(
  raw: unknown,
  stock?: unknown
): EstadoDisponibilidadeProduto {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'esgotado') return 'esgotado';
  if (v === 'sob_consulta') return 'sob_consulta';
  if (v === 'disponivel') return 'disponivel';
  if (stock !== undefined && stock !== null && Number.isFinite(Number(stock)) && Number(stock) <= 0) {
    return 'sob_consulta';
  }
  return 'disponivel';
}

export function normalizeProductAcquisition(
  input: ProductAcquisitionInput = {},
  defaults: ProductAcquisitionDefaults = {}
): CondicoesAquisicaoProduto {
  const condicao = normalizeCondicaoProduto(input.condicao);
  const estado_disponibilidade = normalizeEstadoDisponibilidade(
    input.estado_disponibilidade,
    input.stock
  );

  const hasEntregaFlag = input.entrega_disponivel !== undefined;
  const hasRecolhaFlag = input.recolha_disponivel !== undefined;

  // When legacy records do not specify flags yet, default responsibly:
  // both individual sellers and companies start with pickup enabled unless explicitly disabled.
  const entrega_disponivel = parseBool(
    input.entrega_disponivel,
    hasEntregaFlag ? false : Boolean(defaults.isEmpresa)
  );
  const recolha_disponivel = parseBool(
    input.recolha_disponivel,
    hasRecolhaFlag ? false : true
  );

  const entrega_gratuita = entrega_disponivel
    ? parseBool(input.entrega_gratuita, false)
    : false;

  let taxa_entrega: number | null = null;
  if (entrega_disponivel) {
    if (entrega_gratuita) {
      taxa_entrega = 0;
    } else if (
      input.taxa_entrega !== undefined &&
      input.taxa_entrega !== null &&
      String(input.taxa_entrega).trim() !== ''
    ) {
      const parsed = Number(input.taxa_entrega);
      taxa_entrega = Number.isFinite(parsed) ? Math.round(parsed) : null;
    }
  }

  const zonas_entrega = entrega_disponivel ? cleanText(input.zonas_entrega) : null;
  const aceita_estafeta = entrega_disponivel ? parseBool(input.aceita_estafeta, false) : false;

  const zona_preferencial = recolha_disponivel
    ? cleanText(input.zona_preferencial) || cleanText(defaults.defaultZone)
    : null;
  const ponto_encontro_fixo = recolha_disponivel ? cleanText(input.ponto_encontro_fixo) : null;
  const localizacao_publica = cleanText(input.localizacao_publica);

  return {
    condicao,
    estado_disponibilidade,
    entrega_disponivel,
    entrega_gratuita,
    taxa_entrega,
    zonas_entrega,
    aceita_estafeta,
    recolha_disponivel,
    zona_preferencial,
    ponto_encontro_fixo,
    localizacao_publica,
  };
}

export function validateProductAcquisition(
  condicoes: CondicoesAquisicaoProduto,
  requireAtLeastOne = true
): { ok: true } | { ok: false; detail: string } {
  if (requireAtLeastOne && !condicoes.entrega_disponivel && !condicoes.recolha_disponivel) {
    return {
      ok: false,
      detail: 'Selecione pelo menos uma modalidade de aquisição: entrega ao domicílio ou recolha.',
    };
  }

  if (
    condicoes.entrega_disponivel &&
    !condicoes.entrega_gratuita &&
    condicoes.taxa_entrega !== null &&
    condicoes.taxa_entrega < 0
  ) {
    return {
      ok: false,
      detail: 'A taxa de entrega não pode ser negativa.',
    };
  }

  if (
    condicoes.entrega_disponivel &&
    !condicoes.entrega_gratuita &&
    condicoes.taxa_entrega !== null &&
    condicoes.taxa_entrega === 0
  ) {
    return {
      ok: false,
      detail: 'Para entrega gratuita, marque a opção "Entrega gratuita" ou informe uma taxa positiva.',
    };
  }

  return { ok: true };
}

export function resolveAcquisitionScenario(
  condicoes: Pick<CondicoesAquisicaoProduto, 'entrega_disponivel' | 'recolha_disponivel'>
): CenarioAquisicao {
  if (condicoes.entrega_disponivel && condicoes.recolha_disponivel) return 'C';
  if (condicoes.entrega_disponivel) return 'A';
  return 'B';
}

export function canShowTraceRoute(params: {
  isEmpresa: boolean;
  latitude?: number | null;
  longitude?: number | null;
  hasPublicCommercialPoint?: boolean;
}): boolean {
  const hasCoords =
    params.latitude !== null &&
    params.latitude !== undefined &&
    params.longitude !== null &&
    params.longitude !== undefined &&
    Number.isFinite(Number(params.latitude)) &&
    Number.isFinite(Number(params.longitude));

  if (!hasCoords) return false;
  if (params.isEmpresa) return true;
  return Boolean(params.hasPublicCommercialPoint);
}

export function buildAcquisitionRequestMessage(params: {
  tipo_solicitacao: TipoSolicitacaoContacto;
  produtoNome: string;
  endereco_entrega?: string | null;
  ponto_referencia?: string | null;
  ponto_encontro?: string | null;
  data_hora_sugerida?: string | null;
  loja_nome?: string | null;
  mensagem?: string | null;
}): { titulo: string; corpo: string } {
  const prod = params.produtoNome || 'Produto';
  const extraMsg = cleanText(params.mensagem);
  const lojaSuffix = cleanText(params.loja_nome) ? ` (Loja: ${cleanText(params.loja_nome)})` : '';

  if (params.tipo_solicitacao === 'entrega') {
    const parts = [
      `Solicitação de entrega ao domicílio para "${prod}"${lojaSuffix}.`,
      cleanText(params.endereco_entrega) ? `Local: ${cleanText(params.endereco_entrega)}.` : null,
      cleanText(params.ponto_referencia)
        ? `Referência: ${cleanText(params.ponto_referencia)}.`
        : null,
      extraMsg ? `Obs.: ${extraMsg}` : null,
    ].filter(Boolean);
    return {
      titulo: `Pedido de entrega sobre "${prod}"`,
      corpo: parts.join(' '),
    };
  }

  if (params.tipo_solicitacao === 'recolha') {
    const parts = [
      `Proposta de recolha / ponto de encontro para "${prod}"${lojaSuffix}.`,
      cleanText(params.ponto_encontro) ? `Local: ${cleanText(params.ponto_encontro)}.` : null,
      cleanText(params.data_hora_sugerida)
        ? `Data/Hora sugerida: ${cleanText(params.data_hora_sugerida)}.`
        : null,
      extraMsg ? `Obs.: ${extraMsg}` : null,
    ].filter(Boolean);
    return {
      titulo: `Ponto de encontro sobre "${prod}"`,
      corpo: parts.join(' '),
    };
  }

  return {
    titulo: `Nova mensagem sobre "${prod}"`,
    corpo: `${lojaSuffix ? `Loja ${cleanText(params.loja_nome)}: ` : ''}${
      extraMsg || `Tenho interesse no produto "${prod}" anunciado na ByClick.`
    }`,
  };
}
