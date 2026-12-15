import { relations } from 'drizzle-orm';
import {
  boolean,
  bigint,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
} from 'drizzle-orm/pg-core';

export interface ImagemRow {
  id: number;
  url: string;
  principal: boolean;
  ordem?: number;
}

export interface LocalPrestacaoRow {
  provincia: string;
  municipio?: string | null;
}

export interface ItemPedidoRow {
  id: number;
  pedido_id: number;
  produto_id: number;
  vendedor_id: number;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

export interface PagamentoInfoRow {
  metodo: string;
  valor: number;
  moeda: string;
  status: string;
  comprovativo_url?: string | null;
}

export interface ProdutoLojaStockRow {
  loja_id: number;
  disponivel: boolean;
  stock: number;
  preco_loja?: number | null;
}

export interface MensagemCardMetaRow {
  badge?: string;
  badgeVariant?: 'primary' | 'tertiary' | 'success' | 'warning';
  titulo?: string;
  detalhes?: string;
  local?: string | null;
  data_hora?: string | null;
}

export const provincias = pgTable('provincias', {
  id: serial('id').primaryKey(),
  nome: text('nome').notNull().unique(),
});

export const municipios = pgTable('municipios', {
  id: serial('id').primaryKey(),
  provincia_id: integer('provincia_id')
    .references(() => provincias.id, { onDelete: 'cascade' })
    .notNull(),
  nome: text('nome').notNull(),
});

export const utilizadores = pgTable('utilizadores', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  nome_completo: text('nome_completo').notNull(),
  nome_utilizador: text('nome_utilizador').notNull(),
  email: text('email').notNull().unique(),
  numero_telefone: text('numero_telefone').notNull(),
  senha_hash: text('senha_hash').notNull(),
  data_nascimento: text('data_nascimento'),
  genero: text('genero'),
  foto_perfil_url: text('foto_perfil_url'),
  tipo_utilizador: text('tipo_utilizador').notNull().default('comprador'),
  ativo: boolean('ativo').notNull().default(true),
  email_verificado: boolean('email_verificado').notNull().default(false),
  telefone_verificado: boolean('telefone_verificado').notNull().default(false),
  criado_em: text('criado_em').notNull(),
  ultimo_login: text('ultimo_login'),
});

export const enderecos = pgTable('enderecos', {
  id: serial('id').primaryKey(),
  utilizador_id: integer('utilizador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  provincia: text('provincia').notNull(),
  municipio: text('municipio').notNull(),
  bairro: text('bairro'),
  endereco_completo: text('endereco_completo'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  nif: text('nif'),
  criado_em: text('criado_em').notNull(),
});

export const perfisVendedor = pgTable('perfis_vendedor', {
  id: serial('id').primaryKey(),
  utilizador_id: integer('utilizador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  nome_loja: text('nome_loja').notNull(),
  descricao_loja: text('descricao_loja'),
  logo_loja_url: text('logo_loja_url'),
  tipo_vendedor: text('tipo_vendedor').notNull().default('individual'),
  tipo_loja: text('tipo_loja').notNull().default('ambos'),
  whatsapp: text('whatsapp'),
  telefone_comercial: text('telefone_comercial'),
  email_comercial: text('email_comercial'),
  nif: text('nif'),
  provincia: text('provincia'),
  municipio: text('municipio'),
  bairro: text('bairro'),
  endereco_completo: text('endereco_completo'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  numero_bi: text('numero_bi'),
  foto_rosto_url: text('foto_rosto_url'),
  certidao_comercial_url: text('certidao_comercial_url'),
  aceitou_termos: boolean('aceitou_termos').default(true),
  verificado: boolean('verificado').notNull().default(false),
  ativo: boolean('ativo').notNull().default(true),
  avaliacao_media: doublePrecision('avaliacao_media').notNull().default(0),
  total_vendas: integer('total_vendas').notNull().default(0),
  iban: text('iban'),
  criado_em: text('criado_em').notNull(),
});

export const lojasEmpresa = pgTable('lojas_empresa', {
  id: serial('id').primaryKey(),
  empresa_id: integer('empresa_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  nome: text('nome').notNull(),
  provincia: text('provincia'),
  municipio: text('municipio'),
  bairro: text('bairro'),
  endereco_completo: text('endereco_completo'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  telefone: text('telefone'),
  whatsapp: text('whatsapp'),
  horario_funcionamento: text('horario_funcionamento'),
  imagem_url: text('imagem_url'),
  ativo: boolean('ativo').notNull().default(true),
  principal: boolean('principal').notNull().default(false),
  criado_em: text('criado_em').notNull(),
});

export const funcionariosEmpresa = pgTable('funcionarios_empresa', {
  id: serial('id').primaryKey(),
  empresa_id: integer('empresa_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  nome: text('nome').notNull(),
  cargo: text('cargo').notNull(),
  especialidade: text('especialidade'),
  telefone: text('telefone'),
  email: text('email'),
  ativo: boolean('ativo').notNull().default(true),
  criado_em: text('criado_em').notNull(),
});

export const empresaMembros = pgTable('empresa_membros', {
  id: serial('id').primaryKey(),
  empresa_id: integer('empresa_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  utilizador_id: integer('utilizador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  papel: text('papel').notNull().default('funcionario'),
  lojas_ids: jsonb('lojas_ids').$type<number[]>().notNull().default([]),
  ativo: boolean('ativo').notNull().default(true),
  criado_em: text('criado_em').notNull(),
});

export const categorias = pgTable('categorias', {
  id: serial('id').primaryKey(),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  icone_url: text('icone_url'),
  tipo: text('tipo').notNull().default('produto'),
  categoria_pai_id: integer('categoria_pai_id'),
  status: text('status').notNull().default('ativo'),
  ordem: integer('ordem').notNull().default(0),
});

export const produtos = pgTable('produtos', {
  id: serial('id').primaryKey(),
  vendedor_id: integer('vendedor_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  categoria_id: integer('categoria_id').references(() => categorias.id, {
    onDelete: 'set null',
  }),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  preco: doublePrecision('preco').notNull(),
  preco_promocional: doublePrecision('preco_promocional'),
  stock: integer('stock').notNull().default(0),
  sku: text('sku'),
  ativo: boolean('ativo').notNull().default(true),
  destaque: boolean('destaque').notNull().default(false),
  avaliacao_media: doublePrecision('avaliacao_media').notNull().default(0),
  total_avaliacoes: integer('total_avaliacoes').notNull().default(0),
  criado_em: text('criado_em').notNull(),
  imagens: jsonb('imagens').$type<ImagemRow[]>().notNull().default([]),
  lojas_stock: jsonb('lojas_stock').$type<ProdutoLojaStockRow[] | null>(),
  condicao: text('condicao').notNull().default('novo'),
  estado_disponibilidade: text('estado_disponibilidade').notNull().default('disponivel'),
  entrega_disponivel: boolean('entrega_disponivel').notNull().default(false),
  entrega_gratuita: boolean('entrega_gratuita').notNull().default(false),
  taxa_entrega: doublePrecision('taxa_entrega'),
  zonas_entrega: text('zonas_entrega'),
  aceita_estafeta: boolean('aceita_estafeta').notNull().default(false),
  recolha_disponivel: boolean('recolha_disponivel').notNull().default(true),
  zona_preferencial: text('zona_preferencial'),
  ponto_encontro_fixo: text('ponto_encontro_fixo'),
  localizacao_publica: text('localizacao_publica'),
});

export const servicos = pgTable('servicos', {
  id: serial('id').primaryKey(),
  vendedor_id: integer('vendedor_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  categoria_id: integer('categoria_id').references(() => categorias.id, {
    onDelete: 'set null',
  }),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  preco_base: doublePrecision('preco_base').notNull(),
  duracao_estimada: text('duracao_estimada'),
  raio_atuacao_km: doublePrecision('raio_atuacao_km'),
  locais_prestacao: jsonb('locais_prestacao').$type<LocalPrestacaoRow[] | null>(),
  disponivel_online: boolean('disponivel_online').notNull().default(false),
  disponivel_presencial: boolean('disponivel_presencial').notNull().default(true),
  ativo: boolean('ativo').notNull().default(true),
  destaque: boolean('destaque').notNull().default(false),
  avaliacao_media: doublePrecision('avaliacao_media').notNull().default(0),
  total_avaliacoes: integer('total_avaliacoes').notNull().default(0),
  criado_em: text('criado_em').notNull(),
  imagens: jsonb('imagens').$type<ImagemRow[]>().notNull().default([]),
  funcionarios_ids: jsonb('funcionarios_ids').$type<number[] | null>(),
});

export const imoveis = pgTable('imoveis', {
  id: serial('id').primaryKey(),
  vendedor_id: integer('vendedor_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  titulo: text('titulo').notNull(),
  descricao: text('descricao'),
  preco: doublePrecision('preco').notNull(),
  moeda: text('moeda').notNull().default('AOA'),
  finalidade: text('finalidade').notNull().default('venda'),
  tipo_imovel: text('tipo_imovel').notNull().default('apartamento'),
  tipologia: text('tipologia'),
  quartos: integer('quartos'),
  casas_de_banho: integer('casas_de_banho'),
  area_m2: doublePrecision('area_m2'),
  provincia: text('provincia'),
  municipio: text('municipio'),
  bairro: text('bairro'),
  endereco_completo: text('endereco_completo'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  ativo: boolean('ativo').notNull().default(true),
  destaque: boolean('destaque').notNull().default(false),
  avaliacao_media: doublePrecision('avaliacao_media').notNull().default(0),
  total_avaliacoes: integer('total_avaliacoes').notNull().default(0),
  criado_em: text('criado_em').notNull(),
  atualizado_em: text('atualizado_em').notNull(),
  imagens: jsonb('imagens').$type<ImagemRow[]>().notNull().default([]),
  proprietario_tipo: text('proprietario_tipo').notNull().default('proprio'),
  autorizacao_terceiro_info: text('autorizacao_terceiro_info'),
});

export const pedidos = pgTable('pedidos', {
  id: serial('id').primaryKey(),
  comprador_id: integer('comprador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  numero_pedido: text('numero_pedido').notNull(),
  status: text('status').notNull().default('pendente'),
  status_pagamento: text('status_pagamento').notNull().default('pendente'),
  valor_subtotal: doublePrecision('valor_subtotal').notNull().default(0),
  valor_entrega: doublePrecision('valor_entrega').notNull().default(0),
  valor_total: doublePrecision('valor_total').notNull().default(0),
  moeda: text('moeda').notNull().default('AOA'),
  endereco_entrega_provincia: text('endereco_entrega_provincia'),
  endereco_entrega_municipio: text('endereco_entrega_municipio'),
  endereco_entrega_bairro: text('endereco_entrega_bairro'),
  notas: text('notas'),
  criado_em: text('criado_em').notNull(),
  atualizado_em: text('atualizado_em').notNull(),
  itens: jsonb('itens').$type<ItemPedidoRow[]>().notNull().default([]),
  pagamento: jsonb('pagamento').$type<PagamentoInfoRow | null>(),
});

export const pedidosServico = pgTable('pedidos_servico', {
  id: serial('id').primaryKey(),
  comprador_id: integer('comprador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  servico_id: integer('servico_id')
    .references(() => servicos.id, { onDelete: 'cascade' })
    .notNull(),
  numero_pedido: text('numero_pedido').notNull(),
  status: text('status').notNull().default('pendente'),
  status_pagamento: text('status_pagamento').notNull().default('pendente'),
  data_agendada: text('data_agendada'),
  descricao_necessidade: text('descricao_necessidade'),
  valor_acordado: doublePrecision('valor_acordado').notNull().default(0),
  moeda: text('moeda').notNull().default('AOA'),
  criado_em: text('criado_em').notNull(),
  atualizado_em: text('atualizado_em').notNull(),
  pagamento: jsonb('pagamento').$type<PagamentoInfoRow | null>(),
});

export const avaliacoes = pgTable('avaliacoes', {
  id: serial('id').primaryKey(),
  avaliador_id: integer('avaliador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  vendedor_id: integer('vendedor_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  produto_id: integer('produto_id'),
  servico_id: integer('servico_id'),
  nota: integer('nota').notNull(),
  comentario: text('comentario'),
  criado_em: text('criado_em').notNull(),
});

export const notificacoes = pgTable('notificacoes', {
  id: serial('id').primaryKey(),
  utilizador_id: integer('utilizador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  titulo: text('titulo').notNull(),
  mensagem: text('mensagem').notNull(),
  lida: boolean('lida').notNull().default(false),
  tipo: text('tipo').notNull().default('sistema'),
  criado_em: text('criado_em').notNull(),
});

export const pedidosPromocao = pgTable('pedidos_promocao', {
  id: serial('id').primaryKey(),
  vendedor_id: integer('vendedor_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  mensagem_solicitacao: text('mensagem_solicitacao'),
  status: text('status').notNull().default('pendente'),
  observacoes_admin: text('observacoes_admin'),
  criado_em: text('criado_em').notNull(),
  atualizado_em: text('atualizado_em').notNull(),
});

export const codigosVerificacao = pgTable('codigos_verificacao', {
  id: serial('id').primaryKey(),
  utilizador_id: integer('utilizador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  codigo: text('codigo').notNull(),
  tipo: text('tipo').notNull(),
  expira_em: doublePrecision('expira_em').notNull(),
  usado: boolean('usado').notNull().default(false),
  tentativas: integer('tentativas').notNull().default(0),
});

export const rateLimitEventos = pgTable('rate_limit_eventos', {
  id: serial('id').primaryKey(),
  chave: text('chave').notNull(),
  criado_em: bigint('criado_em', { mode: 'number' }).notNull(),
});

export const codigosPreRegisto = pgTable('codigos_pre_registo', {
  id: serial('id').primaryKey(),
  tipo: text('tipo').notNull(),
  destino: text('destino').notNull(),
  codigo_hash: text('codigo_hash').notNull(),
  expira_em: doublePrecision('expira_em').notNull(),
  tentativas: integer('tentativas').notNull().default(0),
  verificado: boolean('verificado').notNull().default(false),
  usado: boolean('usado').notNull().default(false),
});

export const propostasImovel = pgTable('propostas_imovel', {
  id: serial('id').primaryKey(),
  imovel_id: integer('imovel_id')
    .references(() => imoveis.id, { onDelete: 'cascade' })
    .notNull(),
  comprador_id: integer('comprador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  mensagem: text('mensagem').notNull(),
  valor_proposto: doublePrecision('valor_proposto'),
  status: text('status').notNull().default('pendente'),
  criado_em: text('criado_em').notNull(),
  atualizado_em: text('atualizado_em').notNull(),
});

export const conversasChat = pgTable('conversas_chat', {
  id: serial('id').primaryKey(),
  comprador_id: integer('comprador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  vendedor_id: integer('vendedor_id')
    .references(() => perfisVendedor.id, { onDelete: 'cascade' })
    .notNull(),
  categoria: text('categoria').notNull().default('produto'),
  anuncio_id: integer('anuncio_id').notNull(),
  titulo_anuncio: text('titulo_anuncio').notNull(),
  preco_resumo: text('preco_resumo'),
  modalidade_resumo: text('modalidade_resumo'),
  imagem_anuncio_url: text('imagem_anuncio_url'),
  ultima_mensagem: text('ultima_mensagem'),
  ultima_mensagem_em: text('ultima_mensagem_em').notNull(),
  nao_lidas_comprador: integer('nao_lidas_comprador').notNull().default(0),
  nao_lidas_vendedor: integer('nao_lidas_vendedor').notNull().default(0),
  criado_em: text('criado_em').notNull(),
});

export const mensagensChat = pgTable('mensagens_chat', {
  id: serial('id').primaryKey(),
  conversa_id: integer('conversa_id')
    .references(() => conversasChat.id, { onDelete: 'cascade' })
    .notNull(),
  remetente_utilizador_id: integer('remetente_utilizador_id')
    .references(() => utilizadores.id, { onDelete: 'cascade' })
    .notNull(),
  remetente_papel: text('remetente_papel').notNull().default('comprador'),
  tipo_mensagem: text('tipo_mensagem').notNull().default('texto'),
  texto: text('texto').notNull(),
  card_meta: jsonb('card_meta').$type<MensagemCardMetaRow | null>(),
  criado_em: text('criado_em').notNull(),
});

export const utilizadoresRelations = relations(utilizadores, ({ many }) => ({
  enderecos: many(enderecos),
  perfisVendedor: many(perfisVendedor),
  pedidos: many(pedidos),
  notificacoes: many(notificacoes),
}));

export const perfisVendedorRelations = relations(perfisVendedor, ({ one, many }) => ({
  utilizador: one(utilizadores, {
    fields: [perfisVendedor.utilizador_id],
    references: [utilizadores.id],
  }),
  produtos: many(produtos),
  servicos: many(servicos),
  imoveis: many(imoveis),
}));
