import './env.js';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ANGOLA_PROVINCIAS } from './data/angolaDivisao.js';
import { ensureAdminInMemoryStore } from './db/adminSeed.js';

export { ANGOLA_PROVINCIAS };

export type TipoUtilizador = 'comprador' | 'vendedor' | 'admin';
export type TipoVendedor = 'individual' | 'empresa';
export type TipoLoja = 'produtos' | 'servicos' | 'imobiliaria' | 'ambos';
export type EmpresaPapel = 'administrador' | 'gestor_comercial' | 'gestor_loja' | 'funcionario';
export type StatusPedido =
  | 'pendente'
  | 'confirmado'
  | 'em_processamento'
  | 'enviado'
  | 'entregue'
  | 'cancelado'
  | 'reembolsado';
export type StatusPagamento = 'pendente' | 'pago' | 'falhou' | 'reembolsado';

export interface Provincia {
  id: number;
  nome: string;
}

export interface Municipio {
  id: number;
  provincia_id: number;
  nome: string;
}

export interface Endereco {
  id: number;
  utilizador_id: number;
  provincia: string;
  municipio: string;
  bairro?: string | null;
  endereco_completo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  nif?: string | null;
  criado_em: string;
}

export interface Utilizador {
  id: number;
  uid?: string | null;
  nome_completo: string;
  nome_utilizador: string;
  email: string;
  numero_telefone: string;
  senha_hash: string;
  data_nascimento?: string | null;
  genero?: string | null;
  foto_perfil_url?: string | null;
  tipo_utilizador: TipoUtilizador;
  ativo: boolean;
  email_verificado: boolean;
  telefone_verificado: boolean;
  criado_em: string;
  ultimo_login?: string | null;
}

export interface PerfilVendedor {
  id: number;
  utilizador_id: number;
  nome_loja: string;
  descricao_loja?: string | null;
  logo_loja_url?: string | null;
  tipo_vendedor: TipoVendedor;
  tipo_loja: TipoLoja;
  whatsapp?: string | null;
  telefone_comercial?: string | null;
  email_comercial?: string | null;
  nif?: string | null;
  provincia?: string | null;
  municipio?: string | null;
  bairro?: string | null;
  endereco_completo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  numero_bi?: string | null;
  foto_rosto_url?: string | null;
  certidao_comercial_url?: string | null;
  aceitou_termos?: boolean;
  verificado: boolean;
  ativo: boolean;
  avaliacao_media: number;
  total_vendas: number;
  iban?: string | null;
  criado_em: string;
}

export interface LojaEmpresa {
  id: number;
  empresa_id: number;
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
  imagem_url?: string | null;
  ativo: boolean;
  principal: boolean;
  criado_em: string;
}

export interface ProdutoLojaStock {
  loja_id: number;
  disponivel: boolean;
  stock: number;
  preco_loja?: number | null;
}

export interface FuncionarioEmpresa {
  id: number;
  empresa_id: number;
  nome: string;
  cargo: string;
  especialidade?: string | null;
  telefone?: string | null;
  email?: string | null;
  ativo: boolean;
  criado_em: string;
}

export interface EmpresaMembro {
  id: number;
  empresa_id: number;
  utilizador_id: number;
  papel: EmpresaPapel;
  lojas_ids: number[];
  ativo: boolean;
  criado_em: string;
}

export interface Categoria {
  id: number;
  nome: string;
  descricao?: string | null;
  icone_url?: string | null;
  tipo: 'produto' | 'servico';
  categoria_pai_id?: number | null;
  status: 'ativo' | 'inativo';
  ordem: number;
}

export interface ImagemItem {
  id: number;
  url: string;
  principal: boolean;
  ordem?: number;
}

export interface Produto {
  id: number;
  vendedor_id: number;
  categoria_id?: number | null;
  nome: string;
  descricao?: string | null;
  preco: number;
  preco_promocional?: number | null;
  stock: number;
  sku?: string | null;
  ativo: boolean;
  destaque: boolean;
  avaliacao_media: number;
  total_avaliacoes: number;
  criado_em: string;
  imagens: ImagemItem[];
  lojas_stock?: ProdutoLojaStock[] | null;
}

export interface LocalPrestacao {
  provincia: string;
  municipio?: string | null;
}

export interface Servico {
  id: number;
  vendedor_id: number;
  categoria_id?: number | null;
  nome: string;
  descricao?: string | null;
  preco_base: number;
  duracao_estimada?: string | null;
  raio_atuacao_km?: number | null;
  locais_prestacao?: LocalPrestacao[] | null;
  disponivel_online: boolean;
  disponivel_presencial: boolean;
  ativo: boolean;
  destaque: boolean;
  avaliacao_media: number;
  total_avaliacoes: number;
  criado_em: string;
  imagens: ImagemItem[];
  funcionarios_ids?: number[] | null;
}

export interface ItemPedido {
  id: number;
  pedido_id: number;
  produto_id: number;
  vendedor_id: number;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

export interface PagamentoInfo {
  metodo: string;
  valor: number;
  moeda: string;
  status: StatusPagamento;
  comprovativo_url?: string | null;
}

export interface Pedido {
  id: number;
  comprador_id: number;
  numero_pedido: string;
  status: StatusPedido;
  status_pagamento: StatusPagamento;
  valor_subtotal: number;
  valor_entrega: number;
  valor_total: number;
  moeda: string;
  endereco_entrega_provincia?: string | null;
  endereco_entrega_municipio?: string | null;
  endereco_entrega_bairro?: string | null;
  notas?: string | null;
  criado_em: string;
  atualizado_em: string;
  itens: ItemPedido[];
  pagamento?: PagamentoInfo | null;
}

export interface PedidoServico {
  id: number;
  comprador_id: number;
  servico_id: number;
  numero_pedido: string;
  status: StatusPedido;
  status_pagamento: StatusPagamento;
  data_agendada?: string | null;
  descricao_necessidade?: string | null;
  valor_acordado: number;
  moeda: string;
  criado_em: string;
  atualizado_em: string;
  pagamento?: PagamentoInfo | null;
}

export interface Avaliacao {
  id: number;
  avaliador_id: number;
  vendedor_id: number;
  produto_id?: number | null;
  servico_id?: number | null;
  nota: number;
  comentario?: string | null;
  criado_em: string;
}

export interface Notificacao {
  id: number;
  utilizador_id: number;
  titulo: string;
  mensagem: string;
  lida: boolean;
  tipo: string;
  criado_em: string;
}

export interface PedidoPromocao {
  id: number;
  vendedor_id: number;
  mensagem_solicitacao?: string | null;
  status: 'pendente' | 'aprovado' | 'rejeitado';
  observacoes_admin?: string | null;
  criado_em: string;
  atualizado_em: string;
}

export interface CodigoVerificacao {
  id: number;
  utilizador_id: number;
  codigo: string;
  tipo: 'email' | 'telefone' | 'reset_senha';
  expira_em: number;
  usado: boolean;
}

export interface CodigoPreRegisto {
  id: number;
  tipo: 'sms' | 'email';
  destino: string;
  codigo_hash: string;
  expira_em: number;
  tentativas: number;
  verificado: boolean;
  usado: boolean;
}

export interface Imovel {
  id: number;
  vendedor_id: number;
  titulo: string;
  descricao?: string | null;
  preco: number;
  moeda: string;
  finalidade: 'venda' | 'aluguer';
  tipo_imovel: string;
  tipologia?: string | null;
  quartos?: number | null;
  casas_de_banho?: number | null;
  area_m2?: number | null;
  provincia?: string | null;
  municipio?: string | null;
  bairro?: string | null;
  endereco_completo?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  ativo: boolean;
  destaque: boolean;
  avaliacao_media: number;
  total_avaliacoes: number;
  criado_em: string;
  atualizado_em: string;
  imagens: ImagemItem[];
  proprietario_tipo?: 'proprio' | 'terceiro';
  autorizacao_terceiro_info?: string | null;
}

export interface PropostaImovel {
  id: number;
  imovel_id: number;
  comprador_id: number;
  mensagem: string;
  valor_proposto?: number | null;
  status: string;
  criado_em: string;
  atualizado_em: string;
}

export function normalizarTelefoneAngola(telefone: string): string {
  const digitos = String(telefone || '').replace(/\D/g, '').replace(/^00/, '');
  if (digitos.length === 9) {
    return `244${digitos}`;
  }
  if (digitos.length === 12 && digitos.startsWith('244')) {
    return digitos;
  }
  throw new Error('Número de telefone inválido');
}

export function pareceTelefone(valor: string): boolean {
  const limpo = String(valor || '').trim();
  return /^[\d\s+\-()]+$/.test(limpo) && limpo.replace(/\D/g, '').length >= 9;
}

export function variantesTelefoneAngola(telefone: string): string[] {
  try {
    const norm = normalizarTelefoneAngola(telefone);
    const local = norm.slice(3);
    return [norm, `+${norm}`, local];
  } catch {
    return [telefone];
  }
}

export function calcularDistanciaKm(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null
): number | null {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dlat = toRad(lat2 - lat1);
  const dlon = toRad(lon2 - lon1);
  const a =
    Math.sin(dlat / 2) * Math.sin(dlat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dlon / 2) * Math.sin(dlon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function saveBase64Image(base64Str: string, subDir: string, prefix: string): string {
  if (!base64Str || !base64Str.startsWith('data:image/')) {
    return base64Str;
  }
  try {
    const matches = base64Str.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
    if (!matches) return base64Str;
    const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1].replace(/[^a-zA-Z0-9]/g, '') || 'png';
    const data = Buffer.from(matches[2], 'base64');
    const safeSubDir = subDir.replace(/[^a-zA-Z0-9/_-]/g, '');
    const targetDir = path.resolve(process.cwd(), 'imagens', safeSubDir);
    fs.mkdirSync(targetDir, { recursive: true });
    const filename = `${prefix}_${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(targetDir, filename), data);
    return `/imagens/${safeSubDir}/${filename}`;
  } catch {
    return base64Str;
  }
}

export function saveBase64Pdf(base64Str: string, subDir: string, prefix: string): string {
  if (!base64Str || !base64Str.startsWith('data:application/pdf')) {
    return base64Str;
  }
  try {
    const matches = base64Str.match(/^data:application\/pdf[^;]*;base64,(.+)$/);
    if (!matches) return base64Str;
    const data = Buffer.from(matches[1], 'base64');
    const safeSubDir = subDir.replace(/[^a-zA-Z0-9/_-]/g, '');
    const targetDir = path.resolve(process.cwd(), 'imagens', safeSubDir);
    fs.mkdirSync(targetDir, { recursive: true });
    const filename = `${prefix}_${Date.now()}.pdf`;
    fs.writeFileSync(path.join(targetDir, filename), data);
    return `/imagens/${safeSubDir}/${filename}`;
  } catch {
    return base64Str;
  }
}


class Store {
  provincias: Provincia[] = [];
  municipios: Municipio[] = [];
  utilizadores: Utilizador[] = [];
  enderecos: Endereco[] = [];
  perfisVendedor: PerfilVendedor[] = [];
  categorias: Categoria[] = [];
  produtos: Produto[] = [];
  servicos: Servico[] = [];
  pedidos: Pedido[] = [];
  pedidosServico: PedidoServico[] = [];
  avaliacoes: Avaliacao[] = [];
  notificacoes: Notificacao[] = [];
  pedidosPromocao: PedidoPromocao[] = [];
  codigosVerificacao: CodigoVerificacao[] = [];
  codigosPreRegisto: CodigoPreRegisto[] = [];
  imoveis: Imovel[] = [];
  propostasImovel: PropostaImovel[] = [];
  lojasEmpresa: LojaEmpresa[] = [];
  funcionariosEmpresa: FuncionarioEmpresa[] = [];
  empresaMembros: EmpresaMembro[] = [];

  private nextIds = {
    utilizador: 1,
    endereco: 1,
    vendedor: 1,
    categoria: 1,
    produto: 1,
    servico: 1,
    imagem: 1,
    pedido: 1,
    itemPedido: 1,
    pedidoServico: 1,
    avaliacao: 1,
    notificacao: 1,
    promocao: 1,
    codigo: 1,
    preCodigo: 1,
    imovel: 1,
    proposta: 1,
    lojaEmpresa: 1,
    funcionarioEmpresa: 1,
    empresaMembro: 1,
  };

  constructor() {
    this.seed();
  }

  genId(key: keyof typeof this.nextIds): number {
    return this.nextIds[key]++;
  }

  hydrate(data: {
    provincias: Provincia[];
    municipios: Municipio[];
    utilizadores: Utilizador[];
    enderecos: Endereco[];
    perfisVendedor: PerfilVendedor[];
    categorias: Categoria[];
    produtos: Produto[];
    servicos: Servico[];
    pedidos: Pedido[];
    pedidosServico: PedidoServico[];
    avaliacoes: Avaliacao[];
    notificacoes: Notificacao[];
    pedidosPromocao: PedidoPromocao[];
    codigosVerificacao: CodigoVerificacao[];
    codigosPreRegisto: CodigoPreRegisto[];
    imoveis: Imovel[];
    propostasImovel: PropostaImovel[];
    lojasEmpresa?: LojaEmpresa[];
    funcionariosEmpresa?: FuncionarioEmpresa[];
    empresaMembros?: EmpresaMembro[];
  }): void {
    this.provincias = data.provincias;
    this.municipios = data.municipios;
    this.utilizadores = data.utilizadores;
    this.enderecos = data.enderecos;
    this.perfisVendedor = data.perfisVendedor;
    this.categorias = data.categorias;
    this.produtos = data.produtos;
    this.servicos = data.servicos;
    this.pedidos = data.pedidos;
    this.pedidosServico = data.pedidosServico;
    this.avaliacoes = data.avaliacoes;
    this.notificacoes = data.notificacoes;
    this.pedidosPromocao = data.pedidosPromocao;
    this.codigosVerificacao = data.codigosVerificacao;
    this.codigosPreRegisto = data.codigosPreRegisto;
    this.imoveis = data.imoveis;
    this.propostasImovel = data.propostasImovel;
    this.lojasEmpresa = data.lojasEmpresa || [];
    this.funcionariosEmpresa = data.funcionariosEmpresa || [];
    this.empresaMembros = data.empresaMembros || [];

    const maxId = (items: Array<{ id: number }>) =>
      items.reduce((acc, item) => (item.id > acc ? item.id : acc), 0) + 1;

    const maxImgId =
      [
        ...data.produtos.flatMap((p) => p.imagens || []),
        ...data.servicos.flatMap((s) => s.imagens || []),
        ...data.imoveis.flatMap((i) => i.imagens || []),
      ].reduce((acc, img) => (img.id > acc ? img.id : acc), 0) + 1;

    const maxItemPedidoId =
      data.pedidos
        .flatMap((p) => p.itens || [])
        .reduce((acc, item) => (item.id > acc ? item.id : acc), 0) + 1;

    this.nextIds = {
      utilizador: maxId(data.utilizadores),
      endereco: maxId(data.enderecos),
      vendedor: maxId(data.perfisVendedor),
      categoria: maxId(data.categorias),
      produto: maxId(data.produtos),
      servico: maxId(data.servicos),
      imagem: maxImgId,
      pedido: maxId(data.pedidos),
      itemPedido: maxItemPedidoId,
      pedidoServico: maxId(data.pedidosServico),
      avaliacao: maxId(data.avaliacoes),
      notificacao: maxId(data.notificacoes),
      promocao: maxId(data.pedidosPromocao),
      codigo: maxId(data.codigosVerificacao),
      preCodigo: maxId(data.codigosPreRegisto),
      imovel: maxId(data.imoveis),
      proposta: maxId(data.propostasImovel),
      lojaEmpresa: maxId(this.lojasEmpresa),
      funcionarioEmpresa: maxId(this.funcionariosEmpresa),
      empresaMembro: maxId(this.empresaMembros),
    };
  }

  private seed() {
    const now = new Date().toISOString();

    // 1. Províncias e Municípios
    let provId = 1;
    let munId = 1;
    for (const [provNome, muns] of Object.entries(ANGOLA_PROVINCIAS)) {
      this.provincias.push({ id: provId, nome: provNome });
      for (const munNome of muns) {
        this.municipios.push({ id: munId++, provincia_id: provId, nome: munNome });
      }
      provId++;
    }

    // 2. Categorias (produtos e serviços)
    const catsDef: Array<{ nome: string; tipo: 'produto' | 'servico'; ordem: number }> = [
      { nome: 'Smartphones', tipo: 'produto', ordem: 1 },
      { nome: 'Informática', tipo: 'produto', ordem: 2 },
      { nome: 'Moda', tipo: 'produto', ordem: 3 },
      { nome: 'Casa', tipo: 'produto', ordem: 4 },
      { nome: 'Veículos', tipo: 'produto', ordem: 5 },
      { nome: 'Consolas', tipo: 'produto', ordem: 6 },
      { nome: 'Móveis', tipo: 'produto', ordem: 7 },
      { nome: 'Serviços', tipo: 'servico', ordem: 1 },
      { nome: 'Reparações', tipo: 'servico', ordem: 2 },
      { nome: 'Consultoria', tipo: 'servico', ordem: 3 },
    ];
    for (const c of catsDef) {
      this.categorias.push({
        id: this.genId('categoria'),
        nome: c.nome,
        descricao: c.nome,
        tipo: c.tipo,
        status: 'ativo',
        ordem: c.ordem,
      });
    }

    const findCatId = (nome: string, tipo: 'produto' | 'servico') =>
      this.categorias.find((c) => c.nome === nome && c.tipo === tipo)?.id ?? null;

    // 3. Utilizadores de demonstração
    const demoPassHash = bcrypt.hashSync('ByClick2026!', 8);
    const testPassHash = bcrypt.hashSync('password123', 8);

    const uCompradorDemo: Utilizador = {
      id: this.genId('utilizador'),
      nome_completo: 'Ana Manuel',
      nome_utilizador: 'ana.demo',
      email: 'comprador@demo.byclick',
      numero_telefone: '244923000001',
      senha_hash: demoPassHash,
      tipo_utilizador: 'comprador',
      ativo: true,
      email_verificado: true,
      telefone_verificado: true,
      criado_em: now,
    };

    const uVendedorDemo: Utilizador = {
      id: this.genId('utilizador'),
      nome_completo: 'Mário Costa',
      nome_utilizador: 'mario.demo',
      email: 'vendedor@demo.byclick',
      numero_telefone: '244923000002',
      senha_hash: demoPassHash,
      foto_perfil_url: '/imagens/vendedor/2/perfil.jpg',
      tipo_utilizador: 'vendedor',
      ativo: true,
      email_verificado: true,
      telefone_verificado: true,
      criado_em: now,
    };

    const uEmpresaTeste: Utilizador = {
      id: this.genId('utilizador'),
      nome_completo: 'José Gestor (KitandaTech)',
      nome_utilizador: 'kitandatech',
      email: 'empresa@teste.com',
      numero_telefone: '244930000003',
      senha_hash: testPassHash,
      tipo_utilizador: 'vendedor',
      ativo: true,
      email_verificado: true,
      telefone_verificado: true,
      criado_em: now,
    };

    const uAdminTeste: Utilizador = {
      id: this.genId('utilizador'),
      nome_completo: 'Administrador ByClick',
      nome_utilizador: 'admin_geral',
      email: 'admin@kitanda.com',
      numero_telefone: '244940000004',
      senha_hash: testPassHash,
      tipo_utilizador: 'admin',
      ativo: true,
      email_verificado: true,
      telefone_verificado: true,
      criado_em: now,
    };

    const uEmpresaLuanda: Utilizador = {
      id: this.genId('utilizador'),
      nome_completo: 'Helena Mateus (Kwanza Tech Lda)',
      nome_utilizador: 'kwanzatech.luanda',
      email: 'loja.maianga@demo.byclick',
      numero_telefone: '244923000005',
      senha_hash: demoPassHash,
      tipo_utilizador: 'vendedor',
      ativo: true,
      email_verificado: true,
      telefone_verificado: true,
      criado_em: now,
    };

    this.utilizadores.push(uCompradorDemo, uVendedorDemo, uEmpresaTeste, uAdminTeste, uEmpresaLuanda);
    ensureAdminInMemoryStore(this);

    this.enderecos.push(
      {
        id: this.genId('endereco'),
        utilizador_id: uCompradorDemo.id,
        provincia: 'Luanda',
        municipio: 'Talatona',
        bairro: 'Morro Bento',
        endereco_completo: 'Talatona, Luanda',
        latitude: -8.916,
        longitude: 13.186,
        criado_em: now,
      },
      {
        id: this.genId('endereco'),
        utilizador_id: uVendedorDemo.id,
        provincia: 'Luanda',
        municipio: 'Ingombota',
        bairro: 'Ingombota',
        endereco_completo: 'Ingombota, Luanda',
        latitude: -8.8147,
        longitude: 13.2302,
        criado_em: now,
      },
      {
        id: this.genId('endereco'),
        utilizador_id: uEmpresaTeste.id,
        provincia: 'Benguela',
        municipio: 'Lobito',
        bairro: 'Restinga',
        endereco_completo: 'Restinga, Lobito',
        latitude: -12.35,
        longitude: 13.5333,
        criado_em: now,
      },
      {
        id: this.genId('endereco'),
        utilizador_id: uEmpresaLuanda.id,
        provincia: 'Luanda',
        municipio: 'Maianga',
        bairro: 'Maianga',
        endereco_completo: 'Av. Revolução de Outubro, Maianga, Luanda',
        latitude: -8.8383,
        longitude: 13.2344,
        criado_em: now,
      }
    );

    // 4. Lojas / Perfis de vendedor
    const lojaLuanda: PerfilVendedor = {
      id: this.genId('vendedor'),
      utilizador_id: uVendedorDemo.id,
      nome_loja: 'Luanda Concept Store',
      descricao_loja: 'Produtos e serviços seleccionados em Luanda.',
      tipo_vendedor: 'individual',
      tipo_loja: 'ambos',
      verificado: true,
      ativo: true,
      avaliacao_media: 4.9,
      total_vendas: 38,
      iban: 'AO06000000000000000000000',
      criado_em: now,
    };

    const lojaEmpresa: PerfilVendedor = {
      id: this.genId('vendedor'),
      utilizador_id: uEmpresaTeste.id,
      nome_loja: 'Tech Angola Lda',
      descricao_loja: 'Tudo em informática, tecnologia e assistência técnica.',
      tipo_vendedor: 'empresa',
      tipo_loja: 'ambos',
      whatsapp: '244930000003',
      telefone_comercial: '244930000003',
      email_comercial: 'empresa@teste.com',
      nif: '5417098123',
      provincia: 'Benguela',
      municipio: 'Lobito',
      bairro: 'Restinga',
      endereco_completo: 'Av. da Restinga, Lobito, Benguela',
      latitude: -12.35,
      longitude: 13.5333,
      verificado: true,
      ativo: true,
      avaliacao_media: 4.8,
      total_vendas: 24,
      iban: 'AO06005500001234567890123',
      criado_em: now,
    };

    const lojaEmpresaLuanda: PerfilVendedor = {
      id: this.genId('vendedor'),
      utilizador_id: uEmpresaLuanda.id,
      nome_loja: 'Kwanza Tech & Casa Lda',
      descricao_loja: 'Loja física na Maianga e Talatona com electrónica, serviços técnicos e imóveis.',
      tipo_vendedor: 'empresa',
      tipo_loja: 'ambos',
      whatsapp: '244923000005',
      telefone_comercial: '244923000005',
      email_comercial: 'loja.maianga@demo.byclick',
      nif: '5417204491',
      provincia: 'Luanda',
      municipio: 'Maianga',
      bairro: 'Maianga',
      endereco_completo: 'Av. Revolução de Outubro, Maianga, Luanda',
      latitude: -8.8383,
      longitude: 13.2344,
      verificado: true,
      ativo: true,
      avaliacao_media: 4.9,
      total_vendas: 41,
      iban: 'AO06005500009988776655443',
      criado_em: now,
    };

    this.perfisVendedor.push(lojaLuanda, lojaEmpresa, lojaEmpresaLuanda);

    // 4b. Lojas Físicas das Empresas, Funcionários e Membros (RBAC)
    const branchLobito: LojaEmpresa = {
      id: this.genId('lojaEmpresa'),
      empresa_id: lojaEmpresa.id,
      nome: 'Tech Angola · Sede Lobito',
      provincia: 'Benguela',
      municipio: 'Lobito',
      bairro: 'Restinga',
      endereco_completo: 'Av. da Restinga nº 42, Lobito',
      latitude: -12.35,
      longitude: 13.5333,
      telefone: '244930000003',
      whatsapp: '244930000003',
      horario_funcionamento: 'Seg-Sáb 08:00 - 18:00',
      imagem_url: '/imagens/demo/laptop.jpg',
      ativo: true,
      principal: true,
      criado_em: now,
    };
    const branchBenguela: LojaEmpresa = {
      id: this.genId('lojaEmpresa'),
      empresa_id: lojaEmpresa.id,
      nome: 'Tech Angola · Filial Benguela Centro',
      provincia: 'Benguela',
      municipio: 'Benguela',
      bairro: 'Centro',
      endereco_completo: 'Rua 10 de Fevereiro, Benguela',
      latitude: -12.5763,
      longitude: 13.4055,
      telefone: '244930000013',
      whatsapp: '244930000003',
      horario_funcionamento: 'Seg-Sex 08:30 - 17:30',
      imagem_url: '/imagens/demo/camera.jpg',
      ativo: true,
      principal: false,
      criado_em: now,
    };
    const branchMaianga: LojaEmpresa = {
      id: this.genId('lojaEmpresa'),
      empresa_id: lojaEmpresaLuanda.id,
      nome: 'Kwanza Tech · Loja Maianga',
      provincia: 'Luanda',
      municipio: 'Maianga',
      bairro: 'Maianga',
      endereco_completo: 'Av. Revolução de Outubro, Maianga, Luanda',
      latitude: -8.8383,
      longitude: 13.2344,
      telefone: '244923000005',
      whatsapp: '244923000005',
      horario_funcionamento: 'Seg-Sáb 08:00 - 19:00',
      imagem_url: '/imagens/demo/watch.jpg',
      ativo: true,
      principal: true,
      criado_em: now,
    };
    const branchTalatona: LojaEmpresa = {
      id: this.genId('lojaEmpresa'),
      empresa_id: lojaEmpresaLuanda.id,
      nome: 'Kwanza Tech · Filial Talatona',
      provincia: 'Luanda',
      municipio: 'Talatona',
      bairro: 'Talatona Sul',
      endereco_completo: 'Via S8, Belas Business Park, Talatona',
      latitude: -8.918,
      longitude: 13.19,
      telefone: '244923000055',
      whatsapp: '244923000005',
      horario_funcionamento: 'Seg-Dom 09:00 - 20:00',
      imagem_url: '/imagens/demo/headphones.jpg',
      ativo: true,
      principal: false,
      criado_em: now,
    };
    this.lojasEmpresa.push(branchLobito, branchBenguela, branchMaianga, branchTalatona);

    const funcLuanda1: FuncionarioEmpresa = {
      id: this.genId('funcionarioEmpresa'),
      empresa_id: lojaEmpresaLuanda.id,
      nome: 'Eng. Paulo Neto',
      cargo: 'Técnico Sénior',
      especialidade: 'Climatização & Eléctrica',
      telefone: '244923110022',
      email: 'paulo.neto@kwanzatech.ao',
      ativo: true,
      criado_em: now,
    };
    const funcLuanda2: FuncionarioEmpresa = {
      id: this.genId('funcionarioEmpresa'),
      empresa_id: lojaEmpresaLuanda.id,
      nome: 'Carla Domingos',
      cargo: 'Consultora Imobiliária',
      especialidade: 'Gestão de Arrendamento Comercial',
      telefone: '244923110033',
      email: 'carla.domingos@kwanzatech.ao',
      ativo: true,
      criado_em: now,
    };
    this.funcionariosEmpresa.push(funcLuanda1, funcLuanda2);

    this.empresaMembros.push(
      {
        id: this.genId('empresaMembro'),
        empresa_id: lojaEmpresa.id,
        utilizador_id: uEmpresaTeste.id,
        papel: 'administrador',
        lojas_ids: [],
        ativo: true,
        criado_em: now,
      },
      {
        id: this.genId('empresaMembro'),
        empresa_id: lojaEmpresaLuanda.id,
        utilizador_id: uEmpresaLuanda.id,
        papel: 'administrador',
        lojas_ids: [],
        ativo: true,
        criado_em: now,
      }
    );

    // 5. Produtos de demonstração com as imagens locais preservadas em /imagens/demo/
    const produtosSeed: Array<{
      vendedorId: number;
      nome: string;
      desc: string;
      preco: number;
      cat: string;
      img: string;
      rating: number;
      destaque?: boolean;
    }> = [
      {
        vendedorId: lojaLuanda.id,
        nome: 'Smartphone premium',
        desc: 'Smartphone em excelente estado, pronto para o dia a dia.',
        preco: 285000,
        cat: 'Smartphones',
        img: '/imagens/demo/phone.jpg',
        rating: 4.9,
        destaque: true,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Portátil para trabalho',
        desc: 'Computador portátil para trabalho, estudo e criação.',
        preco: 420000,
        cat: 'Informática',
        img: '/imagens/demo/laptop.jpg',
        rating: 4.8,
        destaque: true,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Ténis urbano',
        desc: 'Ténis confortável para acompanhar o teu ritmo.',
        preco: 38500,
        cat: 'Moda',
        img: '/imagens/demo/shoes.jpg',
        rating: 4.7,
        destaque: true,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Candeeiro de mesa',
        desc: 'Uma peça elegante para iluminar o teu espaço.',
        preco: 27500,
        cat: 'Casa',
        img: '/imagens/demo/lamp.jpg',
        rating: 4.8,
        destaque: true,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Mala clássica',
        desc: 'Mala elegante para acompanhar o teu dia.',
        preco: 42000,
        cat: 'Moda',
        img: '/imagens/demo/bag.jpg',
        rating: 4.9,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Relógio minimalista',
        desc: 'Uma peça discreta para todas as ocasiões.',
        preco: 36500,
        cat: 'Moda',
        img: '/imagens/demo/watch.jpg',
        rating: 4.8,
      },
      {
        vendedorId: lojaEmpresa.id,
        nome: 'Auscultadores sem fios',
        desc: 'Som envolvente para trabalho ou lazer.',
        preco: 48500,
        cat: 'Informática',
        img: '/imagens/demo/headphones.jpg',
        rating: 4.9,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Cadeira de design',
        desc: 'Conforto e linhas simples para o teu espaço.',
        preco: 89000,
        cat: 'Móveis',
        img: '/imagens/demo/chair.jpg',
        rating: 4.7,
      },
      {
        vendedorId: lojaEmpresa.id,
        nome: 'Câmara fotográfica',
        desc: 'Captura os momentos que importam.',
        preco: 310000,
        cat: 'Informática',
        img: '/imagens/demo/camera.jpg',
        rating: 4.9,
      },
      {
        vendedorId: lojaLuanda.id,
        nome: 'Perfume elegante',
        desc: 'Uma fragrância marcante para o dia a dia.',
        preco: 52000,
        cat: 'Moda',
        img: '/imagens/demo/perfume.jpg',
        rating: 4.8,
      },
      {
        vendedorId: lojaEmpresaLuanda.id,
        nome: 'Smartwatch Desportivo Pro',
        desc: 'Disponível nas lojas físicas da Maianga e Talatona com levantamento no próprio dia.',
        preco: 68000,
        cat: 'Smartphones',
        img: '/imagens/demo/watch.jpg',
        rating: 4.9,
        destaque: true,
      },
      {
        vendedorId: lojaEmpresaLuanda.id,
        nome: 'Kit Áudio & Auscultadores Studio',
        desc: 'Stock imediato nas filiais Kwanza Tech & Casa em Luanda.',
        preco: 54000,
        cat: 'Informática',
        img: '/imagens/demo/headphones.jpg',
        rating: 4.8,
        destaque: true,
      },
    ];

    for (const p of produtosSeed) {
      const id = this.genId('produto');
      let lojasStock: ProdutoLojaStock[] | null = null;
      let totalStock = 10;
      if (p.vendedorId === lojaEmpresa.id) {
        lojasStock = [
          { loja_id: branchLobito.id, disponivel: true, stock: 7, preco_loja: null },
          { loja_id: branchBenguela.id, disponivel: true, stock: 5, preco_loja: null },
        ];
        totalStock = 12;
      } else if (p.vendedorId === lojaEmpresaLuanda.id) {
        lojasStock = [
          { loja_id: branchMaianga.id, disponivel: true, stock: 8, preco_loja: null },
          { loja_id: branchTalatona.id, disponivel: true, stock: 6, preco_loja: null },
        ];
        totalStock = 14;
      }
      this.produtos.push({
        id,
        vendedor_id: p.vendedorId,
        categoria_id: findCatId(p.cat, 'produto'),
        nome: p.nome,
        descricao: p.desc,
        preco: p.preco,
        stock: totalStock,
        ativo: true,
        destaque: !!p.destaque,
        avaliacao_media: p.rating,
        total_avaliacoes: 6,
        criado_em: now,
        imagens: [{ id: this.genId('imagem'), url: p.img, principal: true, ordem: 0 }],
        lojas_stock: lojasStock,
      });
    }

    // 6. Serviços
    const servId1 = this.genId('servico');
    this.servicos.push({
      id: servId1,
      vendedor_id: lojaLuanda.id,
      categoria_id: findCatId('Serviços', 'servico'),
      nome: 'Assistência informática',
      descricao: 'Diagnóstico e apoio para computadores e dispositivos ao domicílio.',
      preco_base: 15000,
      duracao_estimada: '1 hora',
      raio_atuacao_km: 15,
      locais_prestacao: [
        { provincia: 'Luanda', municipio: 'Ingombota' },
        { provincia: 'Luanda', municipio: 'Maianga' },
        { provincia: 'Luanda', municipio: 'Talatona' },
      ],
      disponivel_online: true,
      disponivel_presencial: true,
      ativo: true,
      destaque: true,
      avaliacao_media: 4.9,
      total_avaliacoes: 8,
      criado_em: now,
      imagens: [{ id: this.genId('imagem'), url: '/imagens/demo/service.jpg', principal: true }],
    });

    const servId2 = this.genId('servico');
    this.servicos.push({
      id: servId2,
      vendedor_id: lojaEmpresa.id,
      categoria_id: findCatId('Reparações', 'servico'),
      nome: 'Manutenção e Upgrade de Portáteis',
      descricao: 'Limpeza interna, troca de SSD, memória RAM e otimização de sistema.',
      preco_base: 22000,
      duracao_estimada: '2 horas',
      raio_atuacao_km: 20,
      locais_prestacao: [{ provincia: 'Benguela', municipio: 'Lobito' }],
      disponivel_online: false,
      disponivel_presencial: true,
      ativo: true,
      destaque: false,
      avaliacao_media: 4.8,
      total_avaliacoes: 5,
      criado_em: now,
      imagens: [{ id: this.genId('imagem'), url: '/imagens/demo/laptop.jpg', principal: true }],
    });

    const servId3 = this.genId('servico');
    this.servicos.push({
      id: servId3,
      vendedor_id: lojaEmpresaLuanda.id,
      categoria_id: findCatId('Reparações', 'servico'),
      nome: 'Instalação Eléctrica e Climatização',
      descricao: 'Equipa técnica certificada na Maianga com deslocação rápida em Luanda.',
      preco_base: 19500,
      duracao_estimada: '2 horas',
      raio_atuacao_km: 15,
      locais_prestacao: [
        { provincia: 'Luanda', municipio: 'Maianga' },
        { provincia: 'Luanda', municipio: 'Ingombota' },
        { provincia: 'Luanda', municipio: 'Luanda' },
      ],
      disponivel_online: false,
      disponivel_presencial: true,
      ativo: true,
      destaque: true,
      avaliacao_media: 4.9,
      total_avaliacoes: 11,
      criado_em: now,
      imagens: [{ id: this.genId('imagem'), url: '/images/landing/novidade_servico.jpg', principal: true }],
      funcionarios_ids: [funcLuanda1.id],
    });

    // 7. Imóveis de demonstração
    this.imoveis.push(
      {
        id: this.genId('imovel'),
        vendedor_id: lojaLuanda.id,
        titulo: 'Apartamento T3 em Talatona',
        descricao: 'Apartamento espaçoso com vista aberta, segurança 24h e estacionamento privativo.',
        preco: 85000000,
        moeda: 'AOA',
        finalidade: 'venda',
        tipo_imovel: 'apartamento',
        tipologia: 'T3',
        quartos: 3,
        casas_de_banho: 2,
        area_m2: 145,
        provincia: 'Luanda',
        municipio: 'Talatona',
        bairro: 'Talatona Sul',
        endereco_completo: 'Condomínio Horizonte, Talatona',
        latitude: -8.918,
        longitude: 13.19,
        ativo: true,
        destaque: true,
        avaliacao_media: 4.9,
        total_avaliacoes: 3,
        criado_em: now,
        atualizado_em: now,
        imagens: [{ id: this.genId('imagem'), url: '/images/luanda-baia.jpg', principal: true, ordem: 0 }],
        proprietario_tipo: 'proprio',
        autorizacao_terceiro_info: null,
      },
      {
        id: this.genId('imovel'),
        vendedor_id: lojaEmpresaLuanda.id,
        titulo: 'Escritório Moderno na Maianga',
        descricao: 'Espaço comercial pronto a usar, climatizado e próximo às principais avenidas.',
        preco: 450000,
        moeda: 'AOA',
        finalidade: 'aluguer',
        tipo_imovel: 'escritorio',
        tipologia: 'Open Space',
        quartos: 2,
        casas_de_banho: 1,
        area_m2: 78,
        provincia: 'Luanda',
        municipio: 'Maianga',
        bairro: 'Maianga',
        endereco_completo: 'Av. Revolução de Outubro, Maianga, Luanda',
        latitude: -8.8365,
        longitude: 13.2368,
        ativo: true,
        destaque: true,
        avaliacao_media: 4.8,
        total_avaliacoes: 4,
        criado_em: now,
        atualizado_em: now,
        imagens: [{ id: this.genId('imagem'), url: '/images/landing/novidade_imovel.jpg', principal: true, ordem: 0 }],
        proprietario_tipo: 'terceiro',
        autorizacao_terceiro_info: 'Mandato de gestão Imobiliária Kwanza Tech #KT-2026-04',
      }
    );

    // 8. Notificações iniciais
    this.notificacoes.push(
      {
        id: this.genId('notificacao'),
        utilizador_id: uVendedorDemo.id,
        titulo: 'Bem-vindo à ByClick',
        mensagem: 'A sua loja Luanda Concept Store está ativa e pronta para receber pedidos.',
        lida: false,
        tipo: 'sistema',
        criado_em: now,
      },
      {
        id: this.genId('notificacao'),
        utilizador_id: uCompradorDemo.id,
        titulo: 'Bem-vinda à ByClick',
        mensagem: 'Explore ofertas de produtos e serviços em toda Angola.',
        lida: false,
        tipo: 'sistema',
        criado_em: now,
      }
    );

    // 9. Avaliação inicial
    this.avaliacoes.push({
      id: this.genId('avaliacao'),
      avaliador_id: uCompradorDemo.id,
      vendedor_id: lojaLuanda.id,
      produto_id: 1,
      servico_id: null,
      nota: 5,
      comentario: 'Entrega rápida e produto em perfeitas condições!',
      criado_em: now,
    });
  }
}

export const store = new Store();
export const JWT_SECRET = process.env.SECRET_KEY || crypto.randomBytes(32).toString('hex');
