export type CategoriaConversa = 'produto' | 'servico' | 'imovel';
export type ModoWorkspace = 'comprador' | 'vendedor' | 'empresa';
export type FiltroConversas = 'all' | 'unread' | CategoriaConversa;
export type TipoMensagemChat = 'texto' | 'card_entrega' | 'card_recolha' | 'card_servico' | 'card_imovel';

export interface ConversaResumoInput {
  id: number;
  categoria: CategoriaConversa;
  titulo_anuncio: string;
  contraparte_nome: string;
  ultima_mensagem?: string | null;
  nao_lidas?: number;
}

export interface MensagemCardMeta {
  badge?: string;
  badgeVariant?: 'primary' | 'tertiary' | 'success' | 'warning';
  titulo?: string;
  detalhes?: string;
  local?: string | null;
  data_hora?: string | null;
}

export interface QuickReplyPreset {
  id: string;
  label: string;
  text: string;
}

export function gerarIniciaisContato(nome: string | null | undefined): string {
  const clean = String(nome || '').trim();
  if (!clean) return 'BC';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function formatarHoraMensagem(isoDate: string | null | undefined, nowMs = Date.now()): string {
  if (!isoDate) return '';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '';

  const now = new Date(nowMs);
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();

  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  if (sameDay) {
    return `${hh}:${mm}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `Ontem, ${hh}:${mm}`;
  }

  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return `${String(dt.getDate()).padStart(2, '0')} ${months[dt.getMonth()]} ${hh}:${mm}`;
}

export function filtrarConversasChat<T extends ConversaResumoInput>(
  conversas: T[],
  filtro: FiltroConversas,
  query = ''
): T[] {
  const q = String(query || '').trim().toLowerCase();
  return conversas.filter((conv) => {
    const matchesFilter =
      filtro === 'all' ||
      (filtro === 'unread' && Number(conv.nao_lidas || 0) > 0) ||
      conv.categoria === filtro;
    if (!matchesFilter) return false;
    if (!q) return true;
    const haystack = [
      conv.contraparte_nome,
      conv.titulo_anuncio,
      conv.ultima_mensagem || '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function contarConversasPorFiltro(conversas: ConversaResumoInput[]): {
  all: number;
  unread: number;
  produto: number;
  servico: number;
  imovel: number;
} {
  let unread = 0;
  let produto = 0;
  let servico = 0;
  let imovel = 0;

  for (const c of conversas) {
    if (Number(c.nao_lidas || 0) > 0) unread++;
    if (c.categoria === 'produto') produto++;
    else if (c.categoria === 'servico') servico++;
    else if (c.categoria === 'imovel') imovel++;
  }

  return {
    all: conversas.length,
    unread,
    produto,
    servico,
    imovel,
  };
}

export function obterRespostasRapidas(
  modo: ModoWorkspace,
  categoria: CategoriaConversa = 'produto'
): QuickReplyPreset[] {
  if (modo === 'comprador') {
    if (categoria === 'imovel') {
      return [
        {
          id: 'visit',
          label: 'Agendar visita',
          text: 'Gostaria de agendar uma visita presencial ao imóvel. Qual o melhor horário?',
        },
        {
          id: 'docs',
          label: 'Confirmar condições',
          text: 'Pode confirmar as condições de pagamento e disponibilidade do imóvel?',
        },
        {
          id: 'route',
          label: 'Confirmar localização',
          text: 'Pode partilhar o ponto de referência para chegar ao imóvel?',
        },
      ];
    }
    if (categoria === 'servico') {
      return [
        {
          id: 'schedule',
          label: 'Confirmar horário',
          text: 'Tenho disponibilidade amanhã entre as 09h00 e as 12h00.',
        },
        {
          id: 'quote',
          label: 'Pedir orçamento',
          text: 'Pode confirmar o valor total do serviço e os materiais incluídos?',
        },
        {
          id: 'address',
          label: 'Enviar zona',
          text: 'Estou localizado em Luanda e gostaria de confirmar se há deslocação.',
        },
      ];
    }
    return [
      {
        id: 'delivery',
        label: 'Solicitar entrega',
        text: 'Gostaria de confirmar a entrega ao domicílio para hoje ou amanhã.',
      },
      {
        id: 'meetup',
        label: 'Ponto de encontro',
        text: 'Podemos combinar um ponto de encontro público para a recolha?',
      },
      {
        id: 'stock',
        label: 'Confirmar stock',
        text: 'O produto ainda está disponível para levantamento imediato?',
      },
    ];
  }

  // Vendedor ou Empresa
  if (categoria === 'imovel') {
    return [
      {
        id: 'confirm-visit',
        label: 'Confirmar visita',
        text: 'Visita presencial confirmada! Estaremos à sua espera na portaria no horário combinado.',
      },
      {
        id: 'send-hours',
        label: 'Enviar horários',
        text: 'Temos disponibilidade para visita de segunda a sábado entre 09h00 e 17h00.',
      },
      {
        id: 'share-docs',
        label: 'Condições do imóvel',
        text: 'O imóvel está disponível de imediato. Posso esclarecer qualquer dúvida antes da visita.',
      },
    ];
  }
  if (categoria === 'servico') {
    return [
      {
        id: 'tech-time',
        label: 'Confirmar técnico',
        text: 'Temos técnico disponível amanhã entre 09h00 e 12h00 para realizar o atendimento.',
      },
      {
        id: 'confirm-service',
        label: 'Confirmar orçamento',
        text: 'Valor base confirmado conforme o anúncio. Pagamento direto após conclusão do serviço.',
      },
      {
        id: 'online-option',
        label: 'Atendimento imediato',
        text: 'Podemos avançar hoje mesmo. Confirme por favor o seu endereço ou contacto.',
      },
    ];
  }

  return [
    {
      id: 'confirm-delivery',
      label: 'Confirmar entrega',
      text: 'Temos stock disponível e podemos confirmar a entrega para hoje às 15h00.',
    },
    {
      id: 'suggest-meetup',
      label: 'Sugerir ponto de encontro',
      text: 'Sugiro ponto de encontro em local público seguro hoje às 16h30.',
    },
    {
      id: 'send-slot',
      label: 'Enviar horário',
      text: 'Tenho disponibilidade amanhã entre as 09h00 e as 12h00.',
    },
  ];
}

export function buildCardMetadataForProdutoContacto(params: {
  tipo_solicitacao: 'entrega' | 'recolha' | 'mensagem';
  endereco_entrega?: string | null;
  ponto_referencia?: string | null;
  ponto_encontro?: string | null;
  data_hora_sugerida?: string | null;
  loja_nome?: string | null;
  mensagem?: string | null;
}): { tipo_mensagem: TipoMensagemChat; card_meta: MensagemCardMeta | null; texto: string } {
  if (params.tipo_solicitacao === 'entrega') {
    const detalhesPartes = [
      params.endereco_entrega ? `Endereço: ${params.endereco_entrega}` : null,
      params.ponto_referencia ? `Ref.: ${params.ponto_referencia}` : null,
      params.loja_nome ? `Loja: ${params.loja_nome}` : null,
    ].filter(Boolean);
    return {
      tipo_mensagem: 'card_entrega',
      card_meta: {
        badge: 'Pedido de Entrega • Produto',
        badgeVariant: 'primary',
        titulo: 'Endereço sugerido pelo cliente',
        detalhes: detalhesPartes.join(' • ') || 'Entrega ao domicílio solicitada.',
      },
      texto: params.endereco_entrega
        ? `Olá! Gostaria de solicitar entrega ao domicílio em: ${params.endereco_entrega}.`
        : 'Olá! Gostaria de solicitar entrega ao domicílio para este produto.',
    };
  }

  if (params.tipo_solicitacao === 'recolha') {
    const detalhesPartes = [
      params.ponto_encontro ? `Local: ${params.ponto_encontro}` : null,
      params.data_hora_sugerida ? `Horário: ${params.data_hora_sugerida}` : null,
      params.loja_nome ? `Filial: ${params.loja_nome}` : null,
    ].filter(Boolean);
    return {
      tipo_mensagem: 'card_recolha',
      card_meta: {
        badge: params.loja_nome ? 'Recolha na Loja' : 'Ponto de Encontro Público',
        badgeVariant: 'warning',
        titulo: params.loja_nome ? 'Levantamento agendado em loja física' : 'Local seguro sugerido',
        detalhes: detalhesPartes.join(' • ') || 'Local e horário a confirmar pelo chat.',
      },
      texto: `Olá! Gostaria de combinar recolha${params.ponto_encontro ? ` em ${params.ponto_encontro}` : ''}${params.data_hora_sugerida ? ` (${params.data_hora_sugerida})` : ''}.`,
    };
  }

  return {
    tipo_mensagem: 'texto',
    card_meta: null,
    texto: String(params.mensagem || '').trim() || 'Olá! Tenho interesse neste produto.',
  };
}
