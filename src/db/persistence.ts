import { eq } from 'drizzle-orm';
import { db, hasSqlConfig, createPool } from './index.js';
import { ensureAdminInPostgres, promoteExtraAdminsInPostgres } from './adminSeed.js';
import { decidirRateLimit } from '../utils/authOtp.js';
import {
  avaliacoes,
  categorias,
  codigosPreRegisto,
  codigosVerificacao,
  conversasChat,
  empresaMembros,
  enderecos,
  funcionariosEmpresa,
  imoveis,
  lojasEmpresa,
  mensagensChat,
  municipios,
  notificacoes,
  pedidos,
  rateLimitEventos,
  pedidosPromocao,
  pedidosServico,
  perfisVendedor,
  produtos,
  propostasImovel,
  provincias,
  servicos,
  utilizadores,
} from './schema.js';
import type {
  Avaliacao,
  Categoria,
  CodigoPreRegisto,
  CodigoVerificacao,
  ConversaChat,
  EmpresaMembro,
  EmpresaPapel,
  Endereco,
  FuncionarioEmpresa,
  Imovel,
  LojaEmpresa,
  MensagemChat,
  Notificacao,
  PagamentoInfo,
  Pedido,
  PedidoPromocao,
  PedidoServico,
  PerfilVendedor,
  Produto,
  PropostaImovel,
  Servico,
  StatusPagamento,
  StatusPedido,
  TipoLoja,
  TipoUtilizador,
  TipoVendedor,
  Utilizador,
  store as StoreInstance,
} from '../store.js';

let initPromise: Promise<void> | null = null;
let initialized = false;

export function isDbPersistenceEnabled(): boolean {
  return hasSqlConfig();
}

export async function dbRateLimitCheckAndRecord(key: string, now: number, limit: number, windowMs: number, minimumMs = 0): Promise<{ timestamps: number[]; waitSeconds: number }> {
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
    const since = now - windowMs;
    const result = await client.query<{ criado_em: string }>('SELECT criado_em FROM rate_limit_eventos WHERE chave = $1 AND criado_em >= $2 ORDER BY criado_em', [key, since]);
    const timestamps = result.rows.map(row => Number(row.criado_em));
    const decision = decidirRateLimit(timestamps, now, limit, windowMs, minimumMs);
    if (!decision.waitSeconds) await client.query('INSERT INTO rate_limit_eventos (chave, criado_em) VALUES ($1, $2)', [key, now]);
    await client.query('COMMIT');
    return { timestamps: decision.timestamps, waitSeconds: decision.waitSeconds };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function dbCleanupAuthRecords(now = Date.now()): Promise<void> {
  if (!hasSqlConfig()) return;
  const cutoff = now - 24 * 60 * 60 * 1000;
  await createPool().query('DELETE FROM codigos_pre_registo WHERE (usado = TRUE OR expira_em <= $1) AND expira_em <= $2', [now, cutoff]);
  await createPool().query('DELETE FROM codigos_verificacao WHERE (usado = TRUE OR expira_em <= $1) AND expira_em <= $2', [now, cutoff]);
  await createPool().query('DELETE FROM rate_limit_eventos WHERE criado_em < $1', [now - 2 * 60 * 60 * 1000]);
}

export async function dbDeleteOwnAccount(userId: number): Promise<void> {
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const seller = await client.query<{ id: number }>('SELECT id FROM perfis_vendedor WHERE utilizador_id = $1', [userId]);
    const sellerIds = seller.rows.map(row => row.id);
    if (sellerIds.length) {
      const serviceConflict = await client.query('SELECT 1 FROM pedidos_servico ps JOIN servicos s ON s.id = ps.servico_id WHERE s.vendedor_id = ANY($1::int[]) LIMIT 1', [sellerIds]);
      if (serviceConflict.rowCount) throw new Error('CONTA_COM_PEDIDOS_DE_TERCEIROS');
      const conflict = await client.query('SELECT 1 FROM pedidos p, jsonb_array_elements(p.itens) item WHERE EXISTS (SELECT 1 FROM unnest($1::int[]) sid WHERE sid = COALESCE((item->>\'vendedor_id\')::int, -1)) LIMIT 1', [sellerIds]);
      if (conflict.rowCount) throw new Error('CONTA_COM_PEDIDOS_DE_TERCEIROS');
    }
    await client.query('DELETE FROM utilizadores WHERE id = $1', [userId]);
    if (sellerIds.length) {
      await client.query('DELETE FROM perfis_vendedor WHERE id = ANY($1::int[])', [sellerIds]);
      await client.query('DELETE FROM conversas_chat WHERE vendedor_id = ANY($1::int[])', [sellerIds]);
      await client.query('DELETE FROM pedidos_promocao WHERE vendedor_id = ANY($1::int[])', [sellerIds]);
      await client.query('DELETE FROM avaliacoes WHERE vendedor_id = ANY($1::int[])', [sellerIds]);
    }
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error; }
  finally { client.release(); }
}

function mapUtilizadorRow(row: typeof utilizadores.$inferSelect): Utilizador {
  return {
    id: row.id,
    uid: row.uid ?? null,
    nome_completo: row.nome_completo,
    nome_utilizador: row.nome_utilizador,
    email: row.email,
    numero_telefone: row.numero_telefone,
    senha_hash: row.senha_hash,
    data_nascimento: row.data_nascimento ?? null,
    genero: row.genero ?? null,
    foto_perfil_url: row.foto_perfil_url ?? null,
    tipo_utilizador: row.tipo_utilizador as TipoUtilizador,
    ativo: row.ativo,
    email_verificado: row.email_verificado,
    telefone_verificado: row.telefone_verificado,
    criado_em: row.criado_em,
    ultimo_login: row.ultimo_login ?? null,
  };
}

function mapPerfilVendedorRow(row: typeof perfisVendedor.$inferSelect): PerfilVendedor {
  return {
    id: row.id,
    utilizador_id: row.utilizador_id,
    nome_loja: row.nome_loja,
    descricao_loja: row.descricao_loja ?? null,
    logo_loja_url: row.logo_loja_url ?? null,
    tipo_vendedor: row.tipo_vendedor as TipoVendedor,
    tipo_loja: row.tipo_loja as TipoLoja,
    whatsapp: row.whatsapp ?? null,
    telefone_comercial: row.telefone_comercial ?? null,
    email_comercial: row.email_comercial ?? null,
    nif: row.nif ?? null,
    provincia: row.provincia ?? null,
    municipio: row.municipio ?? null,
    bairro: row.bairro ?? null,
    endereco_completo: row.endereco_completo ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    numero_bi: row.numero_bi ?? null,
    foto_rosto_url: row.foto_rosto_url ?? null,
    certidao_comercial_url: row.certidao_comercial_url ?? null,
    aceitou_termos: row.aceitou_termos ?? true,
    verificado: row.verificado,
    ativo: row.ativo,
    avaliacao_media: row.avaliacao_media,
    total_vendas: row.total_vendas,
    iban: row.iban ?? null,
    criado_em: row.criado_em,
  };
}

function mapPagamento(p: typeof pedidos.$inferSelect.pagamento): PagamentoInfo | null {
  if (!p) return null;
  return {
    metodo: p.metodo,
    valor: p.valor,
    moeda: p.moeda,
    status: p.status as StatusPagamento,
    comprovativo_url: p.comprovativo_url ?? null,
  };
}

export function needsProvinciasSync(
  dbProvs: Array<{ id: number; nome: string }>,
  dbMuns: Array<{ id: number; provincia_id: number; nome: string }>,
  expectedProvs: Array<{ id: number; nome: string }>,
  expectedMuns: Array<{ id: number; provincia_id: number; nome: string }>
): boolean {
  if (dbProvs.length !== expectedProvs.length || dbMuns.length !== expectedMuns.length) {
    return true;
  }

  const dbProvNameById = new Map(dbProvs.map((p) => [p.id, p.nome]));
  const expectedProvNameById = new Map(expectedProvs.map((p) => [p.id, p.nome]));

  const buildPairSet = (
    muns: Array<{ provincia_id: number; nome: string }>,
    provMap: Map<number, string>
  ) => new Set(muns.map((m) => `${provMap.get(m.provincia_id) ?? ''}::${m.nome}`));

  const dbPairs = buildPairSet(dbMuns, dbProvNameById);
  const expectedPairs = buildPairSet(expectedMuns, expectedProvNameById);

  if (dbPairs.size !== expectedPairs.size) return true;
  for (const pair of expectedPairs) {
    if (!dbPairs.has(pair)) return true;
  }
  return false;
}

async function seedIfEmpty(store: typeof StoreInstance): Promise<void> {
  const existingProvs = await db.select().from(provincias);
  const existingMuns = await db.select().from(municipios);
  if (
    store.provincias.length > 0 &&
    needsProvinciasSync(existingProvs, existingMuns, store.provincias, store.municipios)
  ) {
    await db.transaction(async (tx) => {
      await tx.delete(municipios);
      await tx.delete(provincias);

      const provMap = new Map<number, number>();
      const insertedProvs = await tx
        .insert(provincias)
        .values(store.provincias.map((p) => ({ nome: p.nome })))
        .returning();
      store.provincias.forEach((p, idx) => {
        if (insertedProvs[idx]) provMap.set(p.id, insertedProvs[idx].id);
      });

      if (store.municipios.length > 0) {
        await tx.insert(municipios).values(
          store.municipios.map((m) => ({
            provincia_id: provMap.get(m.provincia_id) ?? m.provincia_id,
            nome: m.nome,
          }))
        );
      }
    });
  }

  const catMap = new Map<number, number>();
  const existingCats = await db.select().from(categorias);
  if (existingCats.length === 0 && store.categorias.length > 0) {
    const insertedCats = await db
      .insert(categorias)
      .values(
        store.categorias.map((c) => ({
          nome: c.nome,
          descricao: c.descricao ?? null,
          icone_url: c.icone_url ?? null,
          tipo: c.tipo,
          categoria_pai_id: c.categoria_pai_id ?? null,
          status: c.status,
          ordem: c.ordem,
        }))
      )
      .returning();
    store.categorias.forEach((c, idx) => {
      if (insertedCats[idx]) catMap.set(c.id, insertedCats[idx].id);
    });
  } else {
    for (const sc of store.categorias) {
      const match = existingCats.find((ec) => ec.nome === sc.nome && ec.tipo === sc.tipo);
      if (match) catMap.set(sc.id, match.id);
    }
  }

  const existingUsers = await db.select().from(utilizadores);
  if (existingUsers.length > 0) {
    await ensureAdminInPostgres();
    await promoteExtraAdminsInPostgres();
    await seedChatIfEmptyInExistingDb();
    return;
  }

  const userMap = new Map<number, number>();
  if (store.utilizadores.length > 0) {
    const insertedUsers = await db
      .insert(utilizadores)
      .values(
        store.utilizadores.map((u) => ({
          uid: u.uid ?? null,
          nome_completo: u.nome_completo,
          nome_utilizador: u.nome_utilizador,
          email: u.email,
          numero_telefone: u.numero_telefone,
          senha_hash: u.senha_hash,
          data_nascimento: u.data_nascimento ?? null,
          genero: u.genero ?? null,
          foto_perfil_url: u.foto_perfil_url ?? null,
          tipo_utilizador: u.tipo_utilizador,
          ativo: u.ativo,
          email_verificado: u.email_verificado,
          telefone_verificado: u.telefone_verificado,
          criado_em: u.criado_em,
          ultimo_login: u.ultimo_login ?? null,
        }))
      )
      .returning();
    store.utilizadores.forEach((u, idx) => {
      if (insertedUsers[idx]) userMap.set(u.id, insertedUsers[idx].id);
    });
  }

  if (store.enderecos.length > 0) {
    await db.insert(enderecos).values(
      store.enderecos.map((e) => ({
        utilizador_id: userMap.get(e.utilizador_id) ?? e.utilizador_id,
        provincia: e.provincia,
        municipio: e.municipio,
        bairro: e.bairro ?? null,
        endereco_completo: e.endereco_completo ?? null,
        latitude: e.latitude ?? null,
        longitude: e.longitude ?? null,
        nif: e.nif ?? null,
        criado_em: e.criado_em,
      }))
    );
  }

  const vendedorMap = new Map<number, number>();
  if (store.perfisVendedor.length > 0) {
    const insertedVends = await db
      .insert(perfisVendedor)
      .values(
        store.perfisVendedor.map((v) => ({
          utilizador_id: userMap.get(v.utilizador_id) ?? v.utilizador_id,
          nome_loja: v.nome_loja,
          descricao_loja: v.descricao_loja ?? null,
          logo_loja_url: v.logo_loja_url ?? null,
          tipo_vendedor: v.tipo_vendedor,
          tipo_loja: v.tipo_loja,
          whatsapp: v.whatsapp ?? null,
          telefone_comercial: v.telefone_comercial ?? null,
          email_comercial: v.email_comercial ?? null,
          nif: v.nif ?? null,
          provincia: v.provincia ?? null,
          municipio: v.municipio ?? null,
          bairro: v.bairro ?? null,
          endereco_completo: v.endereco_completo ?? null,
          latitude: v.latitude ?? null,
          longitude: v.longitude ?? null,
          numero_bi: v.numero_bi ?? null,
          foto_rosto_url: v.foto_rosto_url ?? null,
          certidao_comercial_url: v.certidao_comercial_url ?? null,
          aceitou_termos: v.aceitou_termos ?? true,
          verificado: v.verificado,
          ativo: v.ativo,
          avaliacao_media: v.avaliacao_media,
          total_vendas: v.total_vendas,
          iban: v.iban ?? null,
          criado_em: v.criado_em,
        }))
      )
      .returning();
    store.perfisVendedor.forEach((v, idx) => {
      if (insertedVends[idx]) vendedorMap.set(v.id, insertedVends[idx].id);
    });
  }

  const lojaMap = new Map<number, number>();
  if (store.lojasEmpresa.length > 0) {
    const insertedLojas = await db
      .insert(lojasEmpresa)
      .values(
        store.lojasEmpresa.map((l) => ({
          empresa_id: vendedorMap.get(l.empresa_id) ?? l.empresa_id,
          nome: l.nome,
          provincia: l.provincia ?? null,
          municipio: l.municipio ?? null,
          bairro: l.bairro ?? null,
          endereco_completo: l.endereco_completo ?? null,
          latitude: l.latitude ?? null,
          longitude: l.longitude ?? null,
          telefone: l.telefone ?? null,
          whatsapp: l.whatsapp ?? null,
          horario_funcionamento: l.horario_funcionamento ?? null,
          imagem_url: l.imagem_url ?? null,
          ativo: l.ativo,
          principal: l.principal,
          criado_em: l.criado_em,
        }))
      )
      .returning();
    store.lojasEmpresa.forEach((l, idx) => {
      if (insertedLojas[idx]) lojaMap.set(l.id, insertedLojas[idx].id);
    });
  }

  const funcMap = new Map<number, number>();
  if (store.funcionariosEmpresa.length > 0) {
    const insertedFuncs = await db
      .insert(funcionariosEmpresa)
      .values(
        store.funcionariosEmpresa.map((f) => ({
          empresa_id: vendedorMap.get(f.empresa_id) ?? f.empresa_id,
          nome: f.nome,
          cargo: f.cargo,
          especialidade: f.especialidade ?? null,
          telefone: f.telefone ?? null,
          email: f.email ?? null,
          ativo: f.ativo,
          criado_em: f.criado_em,
        }))
      )
      .returning();
    store.funcionariosEmpresa.forEach((f, idx) => {
      if (insertedFuncs[idx]) funcMap.set(f.id, insertedFuncs[idx].id);
    });
  }

  if (store.empresaMembros.length > 0) {
    await db.insert(empresaMembros).values(
      store.empresaMembros.map((m) => ({
        empresa_id: vendedorMap.get(m.empresa_id) ?? m.empresa_id,
        utilizador_id: userMap.get(m.utilizador_id) ?? m.utilizador_id,
        papel: m.papel,
        lojas_ids: (m.lojas_ids || []).map((id) => lojaMap.get(id) ?? id),
        ativo: m.ativo,
        criado_em: m.criado_em,
      }))
    );
  }

  const prodMap = new Map<number, number>();
  if (store.produtos.length > 0) {
    const insertedProds = await db
      .insert(produtos)
      .values(
        store.produtos.map((p) => ({
          vendedor_id: vendedorMap.get(p.vendedor_id) ?? p.vendedor_id,
          categoria_id: p.categoria_id ? (catMap.get(p.categoria_id) ?? p.categoria_id) : null,
          nome: p.nome,
          descricao: p.descricao ?? null,
          preco: p.preco,
          preco_promocional: p.preco_promocional ?? null,
          stock: p.stock,
          sku: p.sku ?? null,
          ativo: p.ativo,
          destaque: p.destaque,
          avaliacao_media: p.avaliacao_media,
          total_avaliacoes: p.total_avaliacoes,
          criado_em: p.criado_em,
          imagens: p.imagens,
          lojas_stock: Array.isArray(p.lojas_stock)
            ? p.lojas_stock.map((ls) => ({
                ...ls,
                loja_id: lojaMap.get(ls.loja_id) ?? ls.loja_id,
              }))
            : null,
          condicao: p.condicao ?? 'novo',
          estado_disponibilidade: p.estado_disponibilidade ?? 'disponivel',
          entrega_disponivel: Boolean(p.entrega_disponivel),
          entrega_gratuita: Boolean(p.entrega_gratuita),
          taxa_entrega: p.taxa_entrega ?? null,
          zonas_entrega: p.zonas_entrega ?? null,
          aceita_estafeta: Boolean(p.aceita_estafeta),
          recolha_disponivel: p.recolha_disponivel !== false,
          zona_preferencial: p.zona_preferencial ?? null,
          ponto_encontro_fixo: p.ponto_encontro_fixo ?? null,
          localizacao_publica: p.localizacao_publica ?? null,
        }))
      )
      .returning();
    store.produtos.forEach((p, idx) => {
      if (insertedProds[idx]) prodMap.set(p.id, insertedProds[idx].id);
    });
  }

  const servMap = new Map<number, number>();
  if (store.servicos.length > 0) {
    const insertedServs = await db
      .insert(servicos)
      .values(
        store.servicos.map((s) => ({
          vendedor_id: vendedorMap.get(s.vendedor_id) ?? s.vendedor_id,
          categoria_id: s.categoria_id ? (catMap.get(s.categoria_id) ?? s.categoria_id) : null,
          nome: s.nome,
          descricao: s.descricao ?? null,
          preco_base: s.preco_base,
          duracao_estimada: s.duracao_estimada ?? null,
          raio_atuacao_km: s.raio_atuacao_km ?? null,
          locais_prestacao: s.locais_prestacao ?? null,
          disponivel_online: s.disponivel_online,
          disponivel_presencial: s.disponivel_presencial,
          ativo: s.ativo,
          destaque: s.destaque,
          avaliacao_media: s.avaliacao_media,
          total_avaliacoes: s.total_avaliacoes,
          criado_em: s.criado_em,
          imagens: s.imagens,
          funcionarios_ids: Array.isArray(s.funcionarios_ids)
            ? s.funcionarios_ids.map((fid) => funcMap.get(fid) ?? fid)
            : null,
        }))
      )
      .returning();
    store.servicos.forEach((s, idx) => {
      if (insertedServs[idx]) servMap.set(s.id, insertedServs[idx].id);
    });
  }

  if (store.imoveis.length > 0) {
    await db.insert(imoveis).values(
      store.imoveis.map((im) => ({
        vendedor_id: vendedorMap.get(im.vendedor_id) ?? im.vendedor_id,
        titulo: im.titulo,
        descricao: im.descricao ?? null,
        preco: im.preco,
        moeda: im.moeda,
        finalidade: im.finalidade,
        tipo_imovel: im.tipo_imovel,
        tipologia: im.tipologia ?? null,
        quartos: im.quartos ?? null,
        casas_de_banho: im.casas_de_banho ?? null,
        area_m2: im.area_m2 ?? null,
        provincia: im.provincia ?? null,
        municipio: im.municipio ?? null,
        bairro: im.bairro ?? null,
        endereco_completo: im.endereco_completo ?? null,
        latitude: im.latitude ?? null,
        longitude: im.longitude ?? null,
        ativo: im.ativo,
        destaque: im.destaque,
        avaliacao_media: im.avaliacao_media,
        total_avaliacoes: im.total_avaliacoes,
        criado_em: im.criado_em,
        atualizado_em: im.atualizado_em,
        imagens: im.imagens,
        proprietario_tipo: im.proprietario_tipo ?? 'proprio',
        autorizacao_terceiro_info: im.autorizacao_terceiro_info ?? null,
      }))
    );
  }

  if (store.notificacoes.length > 0) {
    await db.insert(notificacoes).values(
      store.notificacoes.map((n) => ({
        utilizador_id: userMap.get(n.utilizador_id) ?? n.utilizador_id,
        titulo: n.titulo,
        mensagem: n.mensagem,
        lida: n.lida,
        tipo: n.tipo,
        criado_em: n.criado_em,
      }))
    );
  }

  if (store.avaliacoes.length > 0) {
    await db.insert(avaliacoes).values(
      store.avaliacoes.map((a) => ({
        avaliador_id: userMap.get(a.avaliador_id) ?? a.avaliador_id,
        vendedor_id: vendedorMap.get(a.vendedor_id) ?? a.vendedor_id,
        produto_id: a.produto_id ? (prodMap.get(a.produto_id) ?? a.produto_id) : null,
        servico_id: a.servico_id ? (servMap.get(a.servico_id) ?? a.servico_id) : null,
        nota: a.nota,
        comentario: a.comentario ?? null,
        criado_em: a.criado_em,
      }))
    );
  }

  const convMap = new Map<number, number>();
  if (store.conversasChat.length > 0) {
    const insertedConvs = await db
      .insert(conversasChat)
      .values(
        store.conversasChat.map((c) => ({
          comprador_id: userMap.get(c.comprador_id) ?? c.comprador_id,
          vendedor_id: vendedorMap.get(c.vendedor_id) ?? c.vendedor_id,
          categoria: c.categoria,
          anuncio_id:
            c.categoria === 'produto'
              ? (prodMap.get(c.anuncio_id) ?? c.anuncio_id)
              : c.categoria === 'servico'
                ? (servMap.get(c.anuncio_id) ?? c.anuncio_id)
                : c.anuncio_id,
          titulo_anuncio: c.titulo_anuncio,
          preco_resumo: c.preco_resumo ?? null,
          modalidade_resumo: c.modalidade_resumo ?? null,
          imagem_anuncio_url: c.imagem_anuncio_url ?? null,
          ultima_mensagem: c.ultima_mensagem ?? null,
          ultima_mensagem_em: c.ultima_mensagem_em,
          nao_lidas_comprador: c.nao_lidas_comprador,
          nao_lidas_vendedor: c.nao_lidas_vendedor,
          criado_em: c.criado_em,
        }))
      )
      .returning();
    store.conversasChat.forEach((c, idx) => {
      if (insertedConvs[idx]) convMap.set(c.id, insertedConvs[idx].id);
    });
  }

  if (store.mensagensChat.length > 0) {
    await db.insert(mensagensChat).values(
      store.mensagensChat.map((m) => ({
        conversa_id: convMap.get(m.conversa_id) ?? m.conversa_id,
        remetente_utilizador_id: userMap.get(m.remetente_utilizador_id) ?? m.remetente_utilizador_id,
        remetente_papel: m.remetente_papel,
        tipo_mensagem: m.tipo_mensagem,
        texto: m.texto,
        card_meta: m.card_meta ?? null,
        criado_em: m.criado_em,
      }))
    );
  }
}

async function seedChatIfEmptyInExistingDb(): Promise<void> {
  const existingConvs = await db.select().from(conversasChat);
  if (existingConvs.length > 0) return;

  const [dbUsers, dbVends, dbProds, dbServs, dbImovs] = await Promise.all([
    db.select().from(utilizadores),
    db.select().from(perfisVendedor),
    db.select().from(produtos),
    db.select().from(servicos),
    db.select().from(imoveis),
  ]);

  const buyer =
    dbUsers.find((u) => u.email === 'comprador@demo.byclick') ||
    dbUsers.find((u) => u.tipo_utilizador === 'comprador');
  const indivVend = dbVends.find((v) => v.tipo_vendedor === 'individual');
  const companies = dbVends.filter((v) => v.tipo_vendedor === 'empresa');
  if (!buyer) return;

  const tAgo = (mins: number) => new Date(Date.now() - mins * 60 * 1000).toISOString();

  if (indivVend) {
    const p1 = dbProds.find((p) => p.vendedor_id === indivVend.id) || dbProds[0];
    const p2 = dbProds.filter((p) => p.vendedor_id === indivVend.id)[1] || p1;
    const s1 = dbServs.find((s) => s.vendedor_id === indivVend.id) || dbServs[0];
    const i1 = dbImovs.find((im) => im.vendedor_id === indivVend.id) || dbImovs[0];

    if (p1) {
      const [c1] = await db
        .insert(conversasChat)
        .values({
          comprador_id: buyer.id,
          vendedor_id: indivVend.id,
          categoria: 'produto',
          anuncio_id: p1.id,
          titulo_anuncio: p1.nome,
          preco_resumo: `Kz ${Math.round(p1.preco).toLocaleString('pt-AO')}`,
          modalidade_resumo: 'Entrega ao domicílio • Ingombota',
          imagem_anuncio_url: p1.imagens?.[0]?.url || '/imagens/demo/phone.jpg',
          ultima_mensagem: 'Confirmado para entrega hoje às 15h em Talatona.',
          ultima_mensagem_em: tAgo(12),
          nao_lidas_comprador: 1,
          nao_lidas_vendedor: 1,
          criado_em: tAgo(45),
        })
        .returning();
      await db.insert(mensagensChat).values([
        {
          conversa_id: c1.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'texto',
          texto: `Bom dia! Vi o anúncio de ${p1.nome} na ByClick e gostaria de solicitar entrega ao domicílio.`,
          card_meta: null,
          criado_em: tAgo(40),
        },
        {
          conversa_id: c1.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'card_entrega',
          texto: 'Pedido de entrega enviado.',
          card_meta: {
            badge: 'Pedido de Entrega • Produto',
            badgeVariant: 'primary',
            titulo: 'Endereço sugerido pelo cliente',
            detalhes: 'Condomínio Jardim de Rosas, Casa 14 — Talatona, Luanda.',
          },
          criado_em: tAgo(38),
        },
        {
          conversa_id: c1.id,
          remetente_utilizador_id: indivVend.utilizador_id,
          remetente_papel: 'vendedor',
          tipo_mensagem: 'texto',
          texto: 'Bom dia! Temos stock disponível e podemos enviar hoje às 15h00.',
          card_meta: null,
          criado_em: tAgo(20),
        },
        {
          conversa_id: c1.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'texto',
          texto: 'Confirmado para entrega hoje às 15h em Talatona.',
          card_meta: null,
          criado_em: tAgo(12),
        },
      ]);
    }

    if (s1) {
      const [c2] = await db
        .insert(conversasChat)
        .values({
          comprador_id: buyer.id,
          vendedor_id: indivVend.id,
          categoria: 'servico',
          anuncio_id: s1.id,
          titulo_anuncio: s1.nome,
          preco_resumo: `Kz ${Math.round(s1.preco_base).toLocaleString('pt-AO')}/visita`,
          modalidade_resumo: 'Serviço técnico • Domicílio',
          imagem_anuncio_url: s1.imagens?.[0]?.url || '/imagens/demo/service.jpg',
          ultima_mensagem: 'Pode enviar o técnico amanhã de manhã?',
          ultima_mensagem_em: tAgo(75),
          nao_lidas_comprador: 0,
          nao_lidas_vendedor: 1,
          criado_em: tAgo(120),
        })
        .returning();
      await db.insert(mensagensChat).values([
        {
          conversa_id: c2.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'card_servico',
          texto: 'Agendamento de visita técnica.',
          card_meta: {
            badge: 'Agendamento • Serviço',
            badgeVariant: 'tertiary',
            titulo: 'Solicitação de visita técnica',
            detalhes: 'Maianga, Luanda • Preferência: manhã (09h00–12h00).',
          },
          criado_em: tAgo(85),
        },
        {
          conversa_id: c2.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'texto',
          texto: 'Pode enviar o técnico amanhã de manhã?',
          card_meta: null,
          criado_em: tAgo(75),
        },
      ]);
    }

    if (i1) {
      const [c3] = await db
        .insert(conversasChat)
        .values({
          comprador_id: buyer.id,
          vendedor_id: indivVend.id,
          categoria: 'imovel',
          anuncio_id: i1.id,
          titulo_anuncio: i1.titulo,
          preco_resumo: `Kz ${Math.round(i1.preco).toLocaleString('pt-AO')}`,
          modalidade_resumo: `${i1.finalidade === 'aluguer' ? 'Arrendamento' : 'Venda'} • Visita presencial`,
          imagem_anuncio_url: i1.imagens?.[0]?.url || '/images/luanda-baia.jpg',
          ultima_mensagem: 'Visita presencial marcada para sábado às 10h00.',
          ultima_mensagem_em: tAgo(1440),
          nao_lidas_comprador: 1,
          nao_lidas_vendedor: 0,
          criado_em: tAgo(1600),
        })
        .returning();
      await db.insert(mensagensChat).values([
        {
          conversa_id: c3.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'card_imovel',
          texto: 'Solicitação de visita ao imóvel.',
          card_meta: {
            badge: 'Visita Presencial • Imóvel',
            badgeVariant: 'success',
            titulo: 'Horário proposto',
            detalhes: 'Sábado, 10h00 — Portaria Principal.',
          },
          criado_em: tAgo(1500),
        },
        {
          conversa_id: c3.id,
          remetente_utilizador_id: indivVend.utilizador_id,
          remetente_papel: 'vendedor',
          tipo_mensagem: 'texto',
          texto: 'Visita presencial marcada para sábado às 10h00. Estaremos na portaria.',
          card_meta: null,
          criado_em: tAgo(1440),
        },
      ]);
    }

    if (p2 && p2.id !== p1?.id) {
      const [c5] = await db
        .insert(conversasChat)
        .values({
          comprador_id: buyer.id,
          vendedor_id: indivVend.id,
          categoria: 'produto',
          anuncio_id: p2.id,
          titulo_anuncio: p2.nome,
          preco_resumo: `Kz ${Math.round(p2.preco).toLocaleString('pt-AO')}`,
          modalidade_resumo: 'Ponto de Encontro • Maianga',
          imagem_anuncio_url: p2.imagens?.[0]?.url || '/imagens/demo/laptop.jpg',
          ultima_mensagem: 'Podemos encontrar no Shopping Fortaleza às 16h30?',
          ultima_mensagem_em: tAgo(2880),
          nao_lidas_comprador: 0,
          nao_lidas_vendedor: 0,
          criado_em: tAgo(3000),
        })
        .returning();
      await db.insert(mensagensChat).values([
        {
          conversa_id: c5.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'card_recolha',
          texto: 'Sugestão de ponto de encontro público.',
          card_meta: {
            badge: 'Ponto de Encontro Público',
            badgeVariant: 'warning',
            titulo: 'Local seguro sugerido',
            detalhes: 'Shopping Fortaleza (Maianga) • Entre 16h00 e 18h00.',
          },
          criado_em: tAgo(2900),
        },
        {
          conversa_id: c5.id,
          remetente_utilizador_id: buyer.id,
          remetente_papel: 'comprador',
          tipo_mensagem: 'texto',
          texto: 'Podemos encontrar no Shopping Fortaleza às 16h30?',
          card_meta: null,
          criado_em: tAgo(2880),
        },
      ]);
    }
  }

  for (const emp of companies) {
    const empProd = dbProds.find((p) => p.vendedor_id === emp.id) || dbProds[0];
    if (!empProd) continue;
    const [ce] = await db
      .insert(conversasChat)
      .values({
        comprador_id: buyer.id,
        vendedor_id: emp.id,
        categoria: 'produto',
        anuncio_id: empProd.id,
        titulo_anuncio: empProd.nome,
        preco_resumo: `Kz ${Math.round(empProd.preco).toLocaleString('pt-AO')}`,
        modalidade_resumo: `Recolha em loja • ${emp.nome_loja}`,
        imagem_anuncio_url: empProd.imagens?.[0]?.url || '/imagens/demo/headphones.jpg',
        ultima_mensagem: 'Podemos levantar hoje na loja principal?',
        ultima_mensagem_em: tAgo(180),
        nao_lidas_comprador: 1,
        nao_lidas_vendedor: 1,
        criado_em: tAgo(220),
      })
      .returning();
    await db.insert(mensagensChat).values([
      {
        conversa_id: ce.id,
        remetente_utilizador_id: buyer.id,
        remetente_papel: 'comprador',
        tipo_mensagem: 'card_recolha',
        texto: `Interesse em levantamento na loja física ${emp.nome_loja}.`,
        card_meta: {
          badge: 'Recolha em Loja • Empresa',
          badgeVariant: 'warning',
          titulo: 'Levantamento selecionado',
          detalhes: `${emp.nome_loja} • Verificação de stock disponível.`,
        },
        criado_em: tAgo(200),
      },
      {
        conversa_id: ce.id,
        remetente_utilizador_id: buyer.id,
        remetente_papel: 'comprador',
        tipo_mensagem: 'texto',
        texto: 'Podemos levantar hoje na loja principal?',
        card_meta: null,
        criado_em: tAgo(180),
      },
    ]);
  }
}

export async function loadAllFromPostgres(store: typeof StoreInstance): Promise<void> {
  const [
    provRows,
    munRows,
    userRows,
    endRows,
    vendRows,
    catRows,
    prodRows,
    servRows,
    pedRows,
    pedServRows,
    avalRows,
    notifRows,
    promoRows,
    codVerRows,
    codPreRows,
    imovRows,
    propImovRows,
    lojaRows,
    funcRows,
    membroRows,
    conversaRows,
    mensagemRows,
  ] = await Promise.all([
    db.select().from(provincias),
    db.select().from(municipios),
    db.select().from(utilizadores),
    db.select().from(enderecos),
    db.select().from(perfisVendedor),
    db.select().from(categorias),
    db.select().from(produtos),
    db.select().from(servicos),
    db.select().from(pedidos),
    db.select().from(pedidosServico),
    db.select().from(avaliacoes),
    db.select().from(notificacoes),
    db.select().from(pedidosPromocao),
    db.select().from(codigosVerificacao),
    db.select().from(codigosPreRegisto),
    db.select().from(imoveis),
    db.select().from(propostasImovel),
    db.select().from(lojasEmpresa),
    db.select().from(funcionariosEmpresa),
    db.select().from(empresaMembros),
    db.select().from(conversasChat),
    db.select().from(mensagensChat),
  ]);

  store.hydrate({
    provincias: provRows,
    municipios: munRows,
    utilizadores: userRows.map(mapUtilizadorRow),
    enderecos: endRows,
    perfisVendedor: vendRows.map(mapPerfilVendedorRow),
    categorias: catRows.map((c) => ({
      id: c.id,
      nome: c.nome,
      descricao: c.descricao ?? null,
      icone_url: c.icone_url ?? null,
      tipo: c.tipo === 'servico' ? 'servico' : 'produto',
      categoria_pai_id: c.categoria_pai_id ?? null,
      status: c.status === 'inativo' ? 'inativo' : 'ativo',
      ordem: c.ordem,
    })),
    produtos: prodRows.map((p) => ({
      ...p,
      imagens: p.imagens || [],
      lojas_stock: p.lojas_stock ?? null,
      condicao: p.condicao === 'usado' ? 'usado' : 'novo',
      estado_disponibilidade:
        p.estado_disponibilidade === 'esgotado'
          ? 'esgotado'
          : p.estado_disponibilidade === 'sob_consulta'
            ? 'sob_consulta'
            : 'disponivel',
      entrega_disponivel: Boolean(p.entrega_disponivel),
      entrega_gratuita: Boolean(p.entrega_gratuita),
      taxa_entrega: p.taxa_entrega ?? null,
      zonas_entrega: p.zonas_entrega ?? null,
      aceita_estafeta: Boolean(p.aceita_estafeta),
      recolha_disponivel: p.recolha_disponivel !== false,
      zona_preferencial: p.zona_preferencial ?? null,
      ponto_encontro_fixo: p.ponto_encontro_fixo ?? null,
      localizacao_publica: p.localizacao_publica ?? null,
    })),
    servicos: servRows.map((s) => ({
      ...s,
      imagens: s.imagens || [],
      funcionarios_ids: s.funcionarios_ids ?? null,
    })),
    pedidos: pedRows.map((p) => ({
      ...p,
      status: p.status as StatusPedido,
      status_pagamento: p.status_pagamento as StatusPagamento,
      itens: p.itens || [],
      pagamento: mapPagamento(p.pagamento),
    })),
    pedidosServico: pedServRows.map((ps) => ({
      ...ps,
      status: ps.status as StatusPedido,
      status_pagamento: ps.status_pagamento as StatusPagamento,
      pagamento: mapPagamento(ps.pagamento),
    })),
    avaliacoes: avalRows,
    notificacoes: notifRows,
    pedidosPromocao: promoRows.map((pp) => ({
      ...pp,
      status: pp.status as 'pendente' | 'aprovado' | 'rejeitado',
    })),
    codigosVerificacao: codVerRows.map((cv) => ({
      ...cv,
      tentativas: cv.tentativas ?? 0,
      tipo: cv.tipo as 'email' | 'telefone' | 'reset_senha',
    })),
    codigosPreRegisto: codPreRows.map((cp) => ({
      ...cp,
      tipo: cp.tipo as 'sms' | 'email',
    })),
    imoveis: imovRows.map((im) => ({
      ...im,
      finalidade: im.finalidade === 'aluguer' ? 'aluguer' : 'venda',
      imagens: im.imagens || [],
      proprietario_tipo: im.proprietario_tipo === 'terceiro' ? 'terceiro' : 'proprio',
      autorizacao_terceiro_info: im.autorizacao_terceiro_info ?? null,
    })),
    propostasImovel: propImovRows,
    lojasEmpresa: lojaRows,
    funcionariosEmpresa: funcRows,
    empresaMembros: membroRows.map((m) => ({
      ...m,
      papel: m.papel as EmpresaPapel,
      lojas_ids: m.lojas_ids || [],
    })),
    conversasChat: conversaRows.map((c) => ({
      ...c,
      categoria: c.categoria === 'servico' ? 'servico' : c.categoria === 'imovel' ? 'imovel' : 'produto',
    })),
    mensagensChat: mensagemRows.map((m) => ({
      ...m,
      remetente_papel: m.remetente_papel === 'vendedor' ? 'vendedor' : 'comprador',
      tipo_mensagem:
        m.tipo_mensagem === 'card_entrega' ||
        m.tipo_mensagem === 'card_recolha' ||
        m.tipo_mensagem === 'card_servico' ||
        m.tipo_mensagem === 'card_imovel'
          ? m.tipo_mensagem
          : 'texto',
      card_meta: m.card_meta ?? null,
    })),
  });
}

export async function ensureTablesExist(): Promise<void> {
  const pool = createPool();
  const queries = [
    `CREATE TABLE IF NOT EXISTS provincias (id SERIAL PRIMARY KEY, nome TEXT NOT NULL UNIQUE);`,
    `CREATE TABLE IF NOT EXISTS municipios (id SERIAL PRIMARY KEY, provincia_id INTEGER REFERENCES provincias(id) ON DELETE CASCADE NOT NULL, nome TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS utilizadores (id SERIAL PRIMARY KEY, uid TEXT UNIQUE, nome_completo TEXT NOT NULL, nome_utilizador TEXT NOT NULL, email TEXT NOT NULL UNIQUE, numero_telefone TEXT NOT NULL, senha_hash TEXT NOT NULL, data_nascimento TEXT, genero TEXT, foto_perfil_url TEXT, tipo_utilizador TEXT NOT NULL DEFAULT 'comprador', ativo BOOLEAN NOT NULL DEFAULT TRUE, email_verificado BOOLEAN NOT NULL DEFAULT FALSE, telefone_verificado BOOLEAN NOT NULL DEFAULT FALSE, criado_em TEXT NOT NULL, ultimo_login TEXT);`,
    `CREATE TABLE IF NOT EXISTS enderecos (id SERIAL PRIMARY KEY, utilizador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, provincia TEXT NOT NULL, municipio TEXT NOT NULL, bairro TEXT, endereco_completo TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, nif TEXT, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS perfis_vendedor (id SERIAL PRIMARY KEY, utilizador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, nome_loja TEXT NOT NULL, descricao_loja TEXT, logo_loja_url TEXT, tipo_vendedor TEXT NOT NULL DEFAULT 'individual', tipo_loja TEXT NOT NULL DEFAULT 'ambos', whatsapp TEXT, telefone_comercial TEXT, email_comercial TEXT, nif TEXT, provincia TEXT, municipio TEXT, bairro TEXT, endereco_completo TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, numero_bi TEXT, foto_rosto_url TEXT, certidao_comercial_url TEXT, aceitou_termos BOOLEAN DEFAULT TRUE, verificado BOOLEAN NOT NULL DEFAULT FALSE, ativo BOOLEAN NOT NULL DEFAULT TRUE, avaliacao_media DOUBLE PRECISION NOT NULL DEFAULT 0, total_vendas INTEGER NOT NULL DEFAULT 0, iban TEXT, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS lojas_empresa (id SERIAL PRIMARY KEY, empresa_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, nome TEXT NOT NULL, provincia TEXT, municipio TEXT, bairro TEXT, endereco_completo TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, telefone TEXT, whatsapp TEXT, horario_funcionamento TEXT, imagem_url TEXT, ativo BOOLEAN NOT NULL DEFAULT TRUE, principal BOOLEAN NOT NULL DEFAULT FALSE, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS funcionarios_empresa (id SERIAL PRIMARY KEY, empresa_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, nome TEXT NOT NULL, cargo TEXT NOT NULL, especialidade TEXT, telefone TEXT, email TEXT, ativo BOOLEAN NOT NULL DEFAULT TRUE, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS empresa_membros (id SERIAL PRIMARY KEY, empresa_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, utilizador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, papel TEXT NOT NULL DEFAULT 'funcionario', lojas_ids JSONB NOT NULL DEFAULT '[]', ativo BOOLEAN NOT NULL DEFAULT TRUE, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS categorias (id SERIAL PRIMARY KEY, nome TEXT NOT NULL, descricao TEXT, icone_url TEXT, tipo TEXT NOT NULL DEFAULT 'produto', categoria_pai_id INTEGER, status TEXT NOT NULL DEFAULT 'ativo', ordem INTEGER NOT NULL DEFAULT 0);`,
    `CREATE TABLE IF NOT EXISTS produtos (id SERIAL PRIMARY KEY, vendedor_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL, nome TEXT NOT NULL, descricao TEXT, preco DOUBLE PRECISION NOT NULL, preco_promocional DOUBLE PRECISION, stock INTEGER NOT NULL DEFAULT 0, sku TEXT, ativo BOOLEAN NOT NULL DEFAULT TRUE, destaque BOOLEAN NOT NULL DEFAULT FALSE, avaliacao_media DOUBLE PRECISION NOT NULL DEFAULT 0, total_avaliacoes INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, imagens JSONB NOT NULL DEFAULT '[]', lojas_stock JSONB, condicao TEXT NOT NULL DEFAULT 'novo', estado_disponibilidade TEXT NOT NULL DEFAULT 'disponivel', entrega_disponivel BOOLEAN NOT NULL DEFAULT FALSE, entrega_gratuita BOOLEAN NOT NULL DEFAULT FALSE, taxa_entrega DOUBLE PRECISION, zonas_entrega TEXT, aceita_estafeta BOOLEAN NOT NULL DEFAULT FALSE, recolha_disponivel BOOLEAN NOT NULL DEFAULT TRUE, zona_preferencial TEXT, ponto_encontro_fixo TEXT, localizacao_publica TEXT);`,
    `CREATE TABLE IF NOT EXISTS servicos (id SERIAL PRIMARY KEY, vendedor_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, categoria_id INTEGER REFERENCES categorias(id) ON DELETE SET NULL, nome TEXT NOT NULL, descricao TEXT, preco_base DOUBLE PRECISION NOT NULL, duracao_estimada TEXT, raio_atuacao_km DOUBLE PRECISION, locais_prestacao JSONB, disponivel_online BOOLEAN NOT NULL DEFAULT FALSE, disponivel_presencial BOOLEAN NOT NULL DEFAULT TRUE, ativo BOOLEAN NOT NULL DEFAULT TRUE, destaque BOOLEAN NOT NULL DEFAULT FALSE, avaliacao_media DOUBLE PRECISION NOT NULL DEFAULT 0, total_avaliacoes INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, imagens JSONB NOT NULL DEFAULT '[]', funcionarios_ids JSONB);`,
    `CREATE TABLE IF NOT EXISTS imoveis (id SERIAL PRIMARY KEY, vendedor_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, titulo TEXT NOT NULL, descricao TEXT, preco DOUBLE PRECISION NOT NULL, moeda TEXT NOT NULL DEFAULT 'AOA', finalidade TEXT NOT NULL DEFAULT 'venda', tipo_imovel TEXT NOT NULL DEFAULT 'apartamento', tipologia TEXT, quartos INTEGER, casas_de_banho INTEGER, area_m2 DOUBLE PRECISION, provincia TEXT, municipio TEXT, bairro TEXT, endereco_completo TEXT, latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, ativo BOOLEAN NOT NULL DEFAULT TRUE, destaque BOOLEAN NOT NULL DEFAULT FALSE, avaliacao_media DOUBLE PRECISION NOT NULL DEFAULT 0, total_avaliacoes INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, imagens JSONB NOT NULL DEFAULT '[]', proprietario_tipo TEXT NOT NULL DEFAULT 'proprio', autorizacao_terceiro_info TEXT);`,
    `CREATE TABLE IF NOT EXISTS pedidos (id SERIAL PRIMARY KEY, comprador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, numero_pedido TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente', status_pagamento TEXT NOT NULL DEFAULT 'pendente', valor_subtotal DOUBLE PRECISION NOT NULL DEFAULT 0, valor_entrega DOUBLE PRECISION NOT NULL DEFAULT 0, valor_total DOUBLE PRECISION NOT NULL DEFAULT 0, moeda TEXT NOT NULL DEFAULT 'AOA', endereco_entrega_provincia TEXT, endereco_entrega_municipio TEXT, endereco_entrega_bairro TEXT, notas TEXT, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, itens JSONB NOT NULL DEFAULT '[]', pagamento JSONB);`,
    `CREATE TABLE IF NOT EXISTS pedidos_servico (id SERIAL PRIMARY KEY, comprador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, servico_id INTEGER REFERENCES servicos(id) ON DELETE CASCADE NOT NULL, numero_pedido TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente', status_pagamento TEXT NOT NULL DEFAULT 'pendente', data_agendada TEXT, descricao_necessidade TEXT, valor_acordado DOUBLE PRECISION NOT NULL DEFAULT 0, moeda TEXT NOT NULL DEFAULT 'AOA', criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL, pagamento JSONB);`,
    `CREATE TABLE IF NOT EXISTS avaliacoes (id SERIAL PRIMARY KEY, avaliador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, vendedor_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, produto_id INTEGER, servico_id INTEGER, nota INTEGER NOT NULL, comentario TEXT, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS notificacoes (id SERIAL PRIMARY KEY, utilizador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, titulo TEXT NOT NULL, mensagem TEXT NOT NULL, lida BOOLEAN NOT NULL DEFAULT FALSE, tipo TEXT NOT NULL DEFAULT 'sistema', criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS pedidos_promocao (id SERIAL PRIMARY KEY, vendedor_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, mensagem_solicitacao TEXT, status TEXT NOT NULL DEFAULT 'pendente', observacoes_admin TEXT, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS codigos_verificacao (id SERIAL PRIMARY KEY, utilizador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, codigo TEXT NOT NULL, tipo TEXT NOT NULL, expira_em DOUBLE PRECISION NOT NULL, usado BOOLEAN NOT NULL DEFAULT FALSE);`,
    `ALTER TABLE codigos_verificacao ADD COLUMN IF NOT EXISTS tentativas INTEGER NOT NULL DEFAULT 0;`,
    `CREATE TABLE IF NOT EXISTS rate_limit_eventos (id SERIAL PRIMARY KEY, chave TEXT NOT NULL, criado_em BIGINT NOT NULL);`,
    `CREATE INDEX IF NOT EXISTS rate_limit_eventos_chave_criado_em_idx ON rate_limit_eventos (chave, criado_em);`,
    `CREATE TABLE IF NOT EXISTS codigos_pre_registo (id SERIAL PRIMARY KEY, tipo TEXT NOT NULL, destino TEXT NOT NULL, codigo_hash TEXT NOT NULL, expira_em DOUBLE PRECISION NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, verificado BOOLEAN NOT NULL DEFAULT FALSE, usado BOOLEAN NOT NULL DEFAULT FALSE);`,
    `CREATE TABLE IF NOT EXISTS propostas_imovel (id SERIAL PRIMARY KEY, imovel_id INTEGER REFERENCES imoveis(id) ON DELETE CASCADE NOT NULL, comprador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, mensagem TEXT NOT NULL, valor_proposto DOUBLE PRECISION, status TEXT NOT NULL DEFAULT 'pendente', criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS conversas_chat (id SERIAL PRIMARY KEY, comprador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, vendedor_id INTEGER REFERENCES perfis_vendedor(id) ON DELETE CASCADE NOT NULL, categoria TEXT NOT NULL DEFAULT 'produto', anuncio_id INTEGER NOT NULL, titulo_anuncio TEXT NOT NULL, preco_resumo TEXT, modalidade_resumo TEXT, imagem_anuncio_url TEXT, ultima_mensagem TEXT, ultima_mensagem_em TEXT NOT NULL, nao_lidas_comprador INTEGER NOT NULL DEFAULT 0, nao_lidas_vendedor INTEGER NOT NULL DEFAULT 0, criado_em TEXT NOT NULL);`,
    `CREATE TABLE IF NOT EXISTS mensagens_chat (id SERIAL PRIMARY KEY, conversa_id INTEGER REFERENCES conversas_chat(id) ON DELETE CASCADE NOT NULL, remetente_utilizador_id INTEGER REFERENCES utilizadores(id) ON DELETE CASCADE NOT NULL, remetente_papel TEXT NOT NULL DEFAULT 'comprador', tipo_mensagem TEXT NOT NULL DEFAULT 'texto', texto TEXT NOT NULL, card_meta JSONB, criado_em TEXT NOT NULL);`,
    
    // Auto-migrate columns for pre-existing tables
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS lojas_stock JSONB;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS condicao TEXT NOT NULL DEFAULT 'novo';`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS estado_disponibilidade TEXT NOT NULL DEFAULT 'disponivel';`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS entrega_disponivel BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS entrega_gratuita BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS taxa_entrega DOUBLE PRECISION;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS zonas_entrega TEXT;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS aceita_estafeta BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS recolha_disponivel BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS zona_preferencial TEXT;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS ponto_encontro_fixo TEXT;`,
    `ALTER TABLE produtos ADD COLUMN IF NOT EXISTS localizacao_publica TEXT;`,

    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS whatsapp TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS telefone_comercial TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS email_comercial TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS nif TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS provincia TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS municipio TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS bairro TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS endereco_completo TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS numero_bi TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS foto_rosto_url TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS certidao_comercial_url TEXT;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS aceitou_termos BOOLEAN DEFAULT TRUE;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS verificado BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS avaliacao_media DOUBLE PRECISION NOT NULL DEFAULT 0;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS total_vendas INTEGER NOT NULL DEFAULT 0;`,
    `ALTER TABLE perfis_vendedor ADD COLUMN IF NOT EXISTS iban TEXT;`,

    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS moeda TEXT NOT NULL DEFAULT 'AOA';`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS finalidade TEXT NOT NULL DEFAULT 'venda';`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS tipo_imovel TEXT NOT NULL DEFAULT 'apartamento';`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS tipologia TEXT;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS quartos INTEGER;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS casas_de_banho INTEGER;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS area_m2 DOUBLE PRECISION;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS provincia TEXT;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS municipio TEXT;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS bairro TEXT;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS endereco_completo TEXT;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS destaque BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS avaliacao_media DOUBLE PRECISION NOT NULL DEFAULT 0;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS total_avaliacoes INTEGER NOT NULL DEFAULT 0;`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS atualizado_em TEXT NOT NULL DEFAULT '';`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS imagens JSONB NOT NULL DEFAULT '[]';`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS proprietario_tipo TEXT NOT NULL DEFAULT 'proprio';`,
    `ALTER TABLE imoveis ADD COLUMN IF NOT EXISTS autorizacao_terceiro_info TEXT;`,

    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS duracao_estimada TEXT;`,
    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS raio_atuacao_km DOUBLE PRECISION;`,
    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS locais_prestacao JSONB;`,
    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS disponivel_online BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS disponivel_presencial BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS imagens JSONB NOT NULL DEFAULT '[]';`,
    `ALTER TABLE servicos ADD COLUMN IF NOT EXISTS funcionarios_ids JSONB;`,

    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS uid TEXT;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS data_nascimento TEXT;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS genero TEXT;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS foto_perfil_url TEXT;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS tipo_utilizador TEXT NOT NULL DEFAULT 'comprador';`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS email_verificado BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS telefone_verificado BOOLEAN NOT NULL DEFAULT FALSE;`,
    `ALTER TABLE utilizadores ADD COLUMN IF NOT EXISTS ultimo_login TEXT;`,
  ];
  for (const q of queries) {
    try {
      await pool.query(q);
    } catch {
      // Ignore column/table exists errors
    }
  }
}

export async function ensureDbReady(store: typeof StoreInstance): Promise<void> {
  if (!hasSqlConfig() || initialized) return;
  if (!initPromise) {
    initPromise = (async () => {
      let retries = 3;
      while (retries > 0) {
        try {
          await ensureTablesExist();
          await seedIfEmpty(store);
          await loadAllFromPostgres(store);
          initialized = true;
          return;
        } catch (error) {
          retries--;
          console.warn(`Database initialization attempt failed (${3 - retries}/3). Retrying...`, error);
          if (retries === 0) {
            initPromise = null;
            initialized = false;
            console.error('Failed to initialize PostgreSQL persistence after retries:', error);
            throw new Error('Database initialization failed. Please try again later.', { cause: error });
          }
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      }
    })();
  }
  await initPromise;
}

export async function dbCreateCategoria(data: Omit<Categoria, 'id'>, fallbackId: number): Promise<Categoria> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(categorias)
      .values({
        nome: data.nome,
        descricao: data.descricao ?? null,
        icone_url: data.icone_url ?? null,
        tipo: data.tipo,
        categoria_pai_id: data.categoria_pai_id ?? null,
        status: data.status,
        ordem: data.ordem,
      })
      .returning();
    return {
      ...row,
      tipo: row.tipo === 'servico' ? 'servico' : 'produto',
      status: row.status === 'inativo' ? 'inativo' : 'ativo',
    };
  } catch (error) {
    console.error('dbCreateCategoria failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbCreateUtilizador(data: Omit<Utilizador, 'id'>, fallbackId: number): Promise<Utilizador> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(utilizadores)
      .values({
        uid: data.uid ?? null,
        nome_completo: data.nome_completo,
        nome_utilizador: data.nome_utilizador,
        email: data.email,
        numero_telefone: data.numero_telefone,
        senha_hash: data.senha_hash,
        data_nascimento: data.data_nascimento ?? null,
        genero: data.genero ?? null,
        foto_perfil_url: data.foto_perfil_url ?? null,
        tipo_utilizador: data.tipo_utilizador,
        ativo: data.ativo,
        email_verificado: data.email_verificado,
        telefone_verificado: data.telefone_verificado,
        criado_em: data.criado_em,
        ultimo_login: data.ultimo_login ?? null,
      })
      .returning();
    return mapUtilizadorRow(row);
  } catch (error) {
    console.error('dbCreateUtilizador failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateUtilizador(
  id: number,
  patch: Partial<Omit<Utilizador, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(utilizadores).set(patch).where(eq(utilizadores.id, id));
  } catch (error) {
    console.error('dbUpdateUtilizador failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateEndereco(data: Omit<Endereco, 'id'>, fallbackId: number): Promise<Endereco> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(enderecos)
      .values({
        utilizador_id: data.utilizador_id,
        provincia: data.provincia,
        municipio: data.municipio,
        bairro: data.bairro ?? null,
        endereco_completo: data.endereco_completo ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        nif: data.nif ?? null,
        criado_em: data.criado_em,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('dbCreateEndereco failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateEndereco(id: number, patch: Partial<Omit<Endereco, 'id'>>): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(enderecos).set(patch).where(eq(enderecos.id, id));
  } catch (error) {
    console.error('dbUpdateEndereco failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreatePerfilVendedor(
  data: Omit<PerfilVendedor, 'id'>,
  fallbackId: number
): Promise<PerfilVendedor> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(perfisVendedor)
      .values({
        utilizador_id: data.utilizador_id,
        nome_loja: data.nome_loja,
        descricao_loja: data.descricao_loja ?? null,
        logo_loja_url: data.logo_loja_url ?? null,
        tipo_vendedor: data.tipo_vendedor,
        tipo_loja: data.tipo_loja,
        whatsapp: data.whatsapp ?? null,
        telefone_comercial: data.telefone_comercial ?? null,
        email_comercial: data.email_comercial ?? null,
        nif: data.nif ?? null,
        provincia: data.provincia ?? null,
        municipio: data.municipio ?? null,
        bairro: data.bairro ?? null,
        endereco_completo: data.endereco_completo ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        numero_bi: data.numero_bi ?? null,
        foto_rosto_url: data.foto_rosto_url ?? null,
        certidao_comercial_url: data.certidao_comercial_url ?? null,
        aceitou_termos: data.aceitou_termos ?? true,
        verificado: data.verificado,
        ativo: data.ativo,
        avaliacao_media: data.avaliacao_media,
        total_vendas: data.total_vendas,
        iban: data.iban ?? null,
        criado_em: data.criado_em,
      })
      .returning();
    return mapPerfilVendedorRow(row);
  } catch (error) {
    console.error('dbCreatePerfilVendedor failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdatePerfilVendedor(
  id: number,
  patch: Partial<Omit<PerfilVendedor, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(perfisVendedor).set(patch).where(eq(perfisVendedor.id, id));
  } catch (error) {
    console.error('dbUpdatePerfilVendedor failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateProduto(data: Omit<Produto, 'id'>, fallbackId: number): Promise<Produto> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(produtos)
      .values({
        vendedor_id: data.vendedor_id,
        categoria_id: data.categoria_id ?? null,
        nome: data.nome,
        descricao: data.descricao ?? null,
        preco: data.preco,
        preco_promocional: data.preco_promocional ?? null,
        stock: data.stock,
        sku: data.sku ?? null,
        ativo: data.ativo,
        destaque: data.destaque,
        avaliacao_media: data.avaliacao_media,
        total_avaliacoes: data.total_avaliacoes,
        criado_em: data.criado_em,
        imagens: data.imagens,
        lojas_stock: data.lojas_stock ?? null,
        condicao: data.condicao ?? 'novo',
        estado_disponibilidade: data.estado_disponibilidade ?? 'disponivel',
        entrega_disponivel: Boolean(data.entrega_disponivel),
        entrega_gratuita: Boolean(data.entrega_gratuita),
        taxa_entrega: data.taxa_entrega ?? null,
        zonas_entrega: data.zonas_entrega ?? null,
        aceita_estafeta: Boolean(data.aceita_estafeta),
        recolha_disponivel: data.recolha_disponivel !== false,
        zona_preferencial: data.zona_preferencial ?? null,
        ponto_encontro_fixo: data.ponto_encontro_fixo ?? null,
        localizacao_publica: data.localizacao_publica ?? null,
      })
      .returning();
    return {
      ...row,
      imagens: row.imagens || [],
      lojas_stock: row.lojas_stock ?? null,
      condicao: row.condicao === 'usado' ? 'usado' : 'novo',
      estado_disponibilidade:
        row.estado_disponibilidade === 'esgotado'
          ? 'esgotado'
          : row.estado_disponibilidade === 'sob_consulta'
            ? 'sob_consulta'
            : 'disponivel',
      entrega_disponivel: Boolean(row.entrega_disponivel),
      entrega_gratuita: Boolean(row.entrega_gratuita),
      taxa_entrega: row.taxa_entrega ?? null,
      zonas_entrega: row.zonas_entrega ?? null,
      aceita_estafeta: Boolean(row.aceita_estafeta),
      recolha_disponivel: row.recolha_disponivel !== false,
      zona_preferencial: row.zona_preferencial ?? null,
      ponto_encontro_fixo: row.ponto_encontro_fixo ?? null,
      localizacao_publica: row.localizacao_publica ?? null,
    };
  } catch (error) {
    console.error('dbCreateProduto failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateProduto(id: number, patch: Partial<Omit<Produto, 'id'>>): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(produtos).set(patch).where(eq(produtos.id, id));
  } catch (error) {
    console.error('dbUpdateProduto failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateServico(data: Omit<Servico, 'id'>, fallbackId: number): Promise<Servico> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(servicos)
      .values({
        vendedor_id: data.vendedor_id,
        categoria_id: data.categoria_id ?? null,
        nome: data.nome,
        descricao: data.descricao ?? null,
        preco_base: data.preco_base,
        duracao_estimada: data.duracao_estimada ?? null,
        raio_atuacao_km: data.raio_atuacao_km ?? null,
        locais_prestacao: data.locais_prestacao ?? null,
        disponivel_online: data.disponivel_online,
        disponivel_presencial: data.disponivel_presencial,
        ativo: data.ativo,
        destaque: data.destaque,
        avaliacao_media: data.avaliacao_media,
        total_avaliacoes: data.total_avaliacoes,
        criado_em: data.criado_em,
        imagens: data.imagens,
        funcionarios_ids: data.funcionarios_ids ?? null,
      })
      .returning();
    return { ...row, imagens: row.imagens || [], funcionarios_ids: row.funcionarios_ids ?? null };
  } catch (error) {
    console.error('dbCreateServico failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateServico(id: number, patch: Partial<Omit<Servico, 'id'>>): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(servicos).set(patch).where(eq(servicos.id, id));
  } catch (error) {
    console.error('dbUpdateServico failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateImovel(data: Omit<Imovel, 'id'>, fallbackId: number): Promise<Imovel> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(imoveis)
      .values({
        vendedor_id: data.vendedor_id,
        titulo: data.titulo,
        descricao: data.descricao ?? null,
        preco: data.preco,
        moeda: data.moeda,
        finalidade: data.finalidade,
        tipo_imovel: data.tipo_imovel,
        tipologia: data.tipologia ?? null,
        quartos: data.quartos ?? null,
        casas_de_banho: data.casas_de_banho ?? null,
        area_m2: data.area_m2 ?? null,
        provincia: data.provincia ?? null,
        municipio: data.municipio ?? null,
        bairro: data.bairro ?? null,
        endereco_completo: data.endereco_completo ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        ativo: data.ativo,
        destaque: data.destaque,
        avaliacao_media: data.avaliacao_media,
        total_avaliacoes: data.total_avaliacoes,
        criado_em: data.criado_em,
        atualizado_em: data.atualizado_em,
        imagens: data.imagens,
        proprietario_tipo: data.proprietario_tipo ?? 'proprio',
        autorizacao_terceiro_info: data.autorizacao_terceiro_info ?? null,
      })
      .returning();
    return {
      ...row,
      finalidade: row.finalidade === 'aluguer' ? 'aluguer' : 'venda',
      imagens: row.imagens || [],
      proprietario_tipo: row.proprietario_tipo === 'terceiro' ? 'terceiro' : 'proprio',
      autorizacao_terceiro_info: row.autorizacao_terceiro_info ?? null,
    };
  } catch (error) {
    console.error('dbCreateImovel failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateImovel(id: number, patch: Partial<Omit<Imovel, 'id'>>): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(imoveis).set(patch).where(eq(imoveis.id, id));
  } catch (error) {
    console.error('dbUpdateImovel failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreatePedido(data: Omit<Pedido, 'id'>, fallbackId: number): Promise<Pedido> {
  if (!hasSqlConfig()) {
    return {
      id: fallbackId,
      ...data,
      itens: data.itens.map((item) => ({ ...item, pedido_id: fallbackId })),
    };
  }
  try {
    const [row] = await db
      .insert(pedidos)
      .values({
        comprador_id: data.comprador_id,
        numero_pedido: data.numero_pedido,
        status: data.status,
        status_pagamento: data.status_pagamento,
        valor_subtotal: data.valor_subtotal,
        valor_entrega: data.valor_entrega,
        valor_total: data.valor_total,
        moeda: data.moeda,
        endereco_entrega_provincia: data.endereco_entrega_provincia ?? null,
        endereco_entrega_municipio: data.endereco_entrega_municipio ?? null,
        endereco_entrega_bairro: data.endereco_entrega_bairro ?? null,
        notas: data.notas ?? null,
        criado_em: data.criado_em,
        atualizado_em: data.atualizado_em,
        itens: data.itens,
        pagamento: data.pagamento ?? null,
      })
      .returning();

    const fixedItens = (row.itens || []).map((item) => ({ ...item, pedido_id: row.id }));
    if (fixedItens.length > 0) {
      await db.update(pedidos).set({ itens: fixedItens }).where(eq(pedidos.id, row.id));
    }

    return {
      ...row,
      status: row.status as StatusPedido,
      status_pagamento: row.status_pagamento as StatusPagamento,
      itens: fixedItens,
      pagamento: mapPagamento(row.pagamento),
    };
  } catch (error) {
    console.error('dbCreatePedido failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdatePedido(id: number, patch: Partial<Omit<Pedido, 'id'>>): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(pedidos).set(patch).where(eq(pedidos.id, id));
  } catch (error) {
    console.error('dbUpdatePedido failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreatePedidoServico(
  data: Omit<PedidoServico, 'id'>,
  fallbackId: number
): Promise<PedidoServico> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(pedidosServico)
      .values({
        comprador_id: data.comprador_id,
        servico_id: data.servico_id,
        numero_pedido: data.numero_pedido,
        status: data.status,
        status_pagamento: data.status_pagamento,
        data_agendada: data.data_agendada ?? null,
        descricao_necessidade: data.descricao_necessidade ?? null,
        valor_acordado: data.valor_acordado,
        moeda: data.moeda,
        criado_em: data.criado_em,
        atualizado_em: data.atualizado_em,
        pagamento: data.pagamento ?? null,
      })
      .returning();
    return {
      ...row,
      status: row.status as StatusPedido,
      status_pagamento: row.status_pagamento as StatusPagamento,
      pagamento: mapPagamento(row.pagamento),
    };
  } catch (error) {
    console.error('dbCreatePedidoServico failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdatePedidoServico(
  id: number,
  patch: Partial<Omit<PedidoServico, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(pedidosServico).set(patch).where(eq(pedidosServico.id, id));
  } catch (error) {
    console.error('dbUpdatePedidoServico failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateAvaliacao(data: Omit<Avaliacao, 'id'>, fallbackId: number): Promise<Avaliacao> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(avaliacoes)
      .values({
        avaliador_id: data.avaliador_id,
        vendedor_id: data.vendedor_id,
        produto_id: data.produto_id ?? null,
        servico_id: data.servico_id ?? null,
        nota: data.nota,
        comentario: data.comentario ?? null,
        criado_em: data.criado_em,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('dbCreateAvaliacao failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbCreateNotificacao(
  data: Omit<Notificacao, 'id'>,
  fallbackId: number
): Promise<Notificacao> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(notificacoes)
      .values({
        utilizador_id: data.utilizador_id,
        titulo: data.titulo,
        mensagem: data.mensagem,
        lida: data.lida,
        tipo: data.tipo,
        criado_em: data.criado_em,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('dbCreateNotificacao failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateNotificacao(id: number, patch: Partial<Omit<Notificacao, 'id'>>): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(notificacoes).set(patch).where(eq(notificacoes.id, id));
  } catch (error) {
    console.error('dbUpdateNotificacao failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreatePedidoPromocao(
  data: Omit<PedidoPromocao, 'id'>,
  fallbackId: number
): Promise<PedidoPromocao> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(pedidosPromocao)
      .values({
        vendedor_id: data.vendedor_id,
        mensagem_solicitacao: data.mensagem_solicitacao ?? null,
        status: data.status,
        observacoes_admin: data.observacoes_admin ?? null,
        criado_em: data.criado_em,
        atualizado_em: data.atualizado_em,
      })
      .returning();
    return {
      ...row,
      status: row.status as 'pendente' | 'aprovado' | 'rejeitado',
    };
  } catch (error) {
    console.error('dbCreatePedidoPromocao failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbCreateCodigoVerificacao(
  data: Omit<CodigoVerificacao, 'id'>,
  fallbackId: number
): Promise<CodigoVerificacao> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(codigosVerificacao)
      .values({
        utilizador_id: data.utilizador_id,
        codigo: data.codigo,
        tipo: data.tipo,
        expira_em: data.expira_em,
        usado: data.usado,
        tentativas: data.tentativas ?? 0,
      })
      .returning();
    return {
      ...row,
      tipo: row.tipo as 'email' | 'telefone' | 'reset_senha',
    };
  } catch (error) {
    console.error('dbCreateCodigoVerificacao failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateCodigoVerificacao(
  id: number,
  patch: Partial<Omit<CodigoVerificacao, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(codigosVerificacao).set(patch).where(eq(codigosVerificacao.id, id));
  } catch (error) {
    console.error('dbUpdateCodigoVerificacao failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateCodigoPreRegisto(
  data: Omit<CodigoPreRegisto, 'id'>,
  fallbackId: number
): Promise<CodigoPreRegisto> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(codigosPreRegisto)
      .values({
        tipo: data.tipo,
        destino: data.destino,
        codigo_hash: data.codigo_hash,
        expira_em: data.expira_em,
        tentativas: data.tentativas,
        verificado: data.verificado,
        usado: data.usado,
      })
      .returning();
    return {
      ...row,
      tipo: row.tipo as 'sms' | 'email',
    };
  } catch (error) {
    console.error('dbCreateCodigoPreRegisto failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateCodigoPreRegisto(
  id: number,
  patch: Partial<Omit<CodigoPreRegisto, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(codigosPreRegisto).set(patch).where(eq(codigosPreRegisto.id, id));
  } catch (error) {
    console.error('dbUpdateCodigoPreRegisto failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreatePropostaImovel(
  data: Omit<PropostaImovel, 'id'>,
  fallbackId: number
): Promise<PropostaImovel> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(propostasImovel)
      .values({
        imovel_id: data.imovel_id,
        comprador_id: data.comprador_id,
        mensagem: data.mensagem,
        valor_proposto: data.valor_proposto ?? null,
        status: data.status,
        criado_em: data.criado_em,
        atualizado_em: data.atualizado_em,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('dbCreatePropostaImovel failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbCreateLojaEmpresa(
  data: Omit<LojaEmpresa, 'id'>,
  fallbackId: number
): Promise<LojaEmpresa> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(lojasEmpresa)
      .values({
        empresa_id: data.empresa_id,
        nome: data.nome,
        provincia: data.provincia ?? null,
        municipio: data.municipio ?? null,
        bairro: data.bairro ?? null,
        endereco_completo: data.endereco_completo ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        telefone: data.telefone ?? null,
        whatsapp: data.whatsapp ?? null,
        horario_funcionamento: data.horario_funcionamento ?? null,
        imagem_url: data.imagem_url ?? null,
        ativo: data.ativo,
        principal: data.principal,
        criado_em: data.criado_em,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('dbCreateLojaEmpresa failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateLojaEmpresa(
  id: number,
  patch: Partial<Omit<LojaEmpresa, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(lojasEmpresa).set(patch).where(eq(lojasEmpresa.id, id));
  } catch (error) {
    console.error('dbUpdateLojaEmpresa failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbDeleteLojaEmpresa(id: number): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.delete(lojasEmpresa).where(eq(lojasEmpresa.id, id));
  } catch (error) {
    console.error('dbDeleteLojaEmpresa failed:', error);
    throw new Error('Database delete failed.', { cause: error });
  }
}

export async function dbCreateFuncionarioEmpresa(
  data: Omit<FuncionarioEmpresa, 'id'>,
  fallbackId: number
): Promise<FuncionarioEmpresa> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(funcionariosEmpresa)
      .values({
        empresa_id: data.empresa_id,
        nome: data.nome,
        cargo: data.cargo,
        especialidade: data.especialidade ?? null,
        telefone: data.telefone ?? null,
        email: data.email ?? null,
        ativo: data.ativo,
        criado_em: data.criado_em,
      })
      .returning();
    return row;
  } catch (error) {
    console.error('dbCreateFuncionarioEmpresa failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateFuncionarioEmpresa(
  id: number,
  patch: Partial<Omit<FuncionarioEmpresa, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(funcionariosEmpresa).set(patch).where(eq(funcionariosEmpresa.id, id));
  } catch (error) {
    console.error('dbUpdateFuncionarioEmpresa failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbDeleteFuncionarioEmpresa(id: number): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.delete(funcionariosEmpresa).where(eq(funcionariosEmpresa.id, id));
  } catch (error) {
    console.error('dbDeleteFuncionarioEmpresa failed:', error);
    throw new Error('Database delete failed.', { cause: error });
  }
}

export async function dbCreateEmpresaMembro(
  data: Omit<EmpresaMembro, 'id'>,
  fallbackId: number
): Promise<EmpresaMembro> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(empresaMembros)
      .values({
        empresa_id: data.empresa_id,
        utilizador_id: data.utilizador_id,
        papel: data.papel,
        lojas_ids: data.lojas_ids,
        ativo: data.ativo,
        criado_em: data.criado_em,
      })
      .returning();
    return {
      ...row,
      papel: row.papel as EmpresaPapel,
      lojas_ids: row.lojas_ids || [],
    };
  } catch (error) {
    console.error('dbCreateEmpresaMembro failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateEmpresaMembro(
  id: number,
  patch: Partial<Omit<EmpresaMembro, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(empresaMembros).set(patch).where(eq(empresaMembros.id, id));
  } catch (error) {
    console.error('dbUpdateEmpresaMembro failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbDeleteEmpresaMembro(id: number): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.delete(empresaMembros).where(eq(empresaMembros.id, id));
  } catch (error) {
    console.error('dbDeleteEmpresaMembro failed:', error);
    throw new Error('Database delete failed.', { cause: error });
  }
}

export async function dbCreateConversaChat(
  data: Omit<ConversaChat, 'id'>,
  fallbackId: number
): Promise<ConversaChat> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(conversasChat)
      .values({
        comprador_id: data.comprador_id,
        vendedor_id: data.vendedor_id,
        categoria: data.categoria,
        anuncio_id: data.anuncio_id,
        titulo_anuncio: data.titulo_anuncio,
        preco_resumo: data.preco_resumo ?? null,
        modalidade_resumo: data.modalidade_resumo ?? null,
        imagem_anuncio_url: data.imagem_anuncio_url ?? null,
        ultima_mensagem: data.ultima_mensagem ?? null,
        ultima_mensagem_em: data.ultima_mensagem_em,
        nao_lidas_comprador: data.nao_lidas_comprador,
        nao_lidas_vendedor: data.nao_lidas_vendedor,
        criado_em: data.criado_em,
      })
      .returning();
    return {
      ...row,
      categoria: row.categoria === 'servico' ? 'servico' : row.categoria === 'imovel' ? 'imovel' : 'produto',
    };
  } catch (error) {
    console.error('dbCreateConversaChat failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}

export async function dbUpdateConversaChat(
  id: number,
  patch: Partial<Omit<ConversaChat, 'id'>>
): Promise<void> {
  if (!hasSqlConfig()) return;
  try {
    await db.update(conversasChat).set(patch).where(eq(conversasChat.id, id));
  } catch (error) {
    console.error('dbUpdateConversaChat failed:', error);
    throw new Error('Database update failed.', { cause: error });
  }
}

export async function dbCreateMensagemChat(
  data: Omit<MensagemChat, 'id'>,
  fallbackId: number
): Promise<MensagemChat> {
  if (!hasSqlConfig()) return { id: fallbackId, ...data };
  try {
    const [row] = await db
      .insert(mensagensChat)
      .values({
        conversa_id: data.conversa_id,
        remetente_utilizador_id: data.remetente_utilizador_id,
        remetente_papel: data.remetente_papel,
        tipo_mensagem: data.tipo_mensagem,
        texto: data.texto,
        card_meta: data.card_meta ?? null,
        criado_em: data.criado_em,
      })
      .returning();
    return {
      ...row,
      remetente_papel: row.remetente_papel === 'vendedor' ? 'vendedor' : 'comprador',
      tipo_mensagem:
        row.tipo_mensagem === 'card_entrega' ||
        row.tipo_mensagem === 'card_recolha' ||
        row.tipo_mensagem === 'card_servico' ||
        row.tipo_mensagem === 'card_imovel'
          ? row.tipo_mensagem
          : 'texto',
      card_meta: row.card_meta ?? null,
    };
  } catch (error) {
    console.error('dbCreateMensagemChat failed:', error);
    throw new Error('Database write failed.', { cause: error });
  }
}


