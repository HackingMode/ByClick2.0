import { carregarEnv } from './src/env.js';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import {
  enviarCodigoSmsTwilio,
  isTwilioConfigurado,
  TwilioServiceError,
} from './src/services/twilioService.js';
import {
  store,
  JWT_SECRET,
  Utilizador,
  PerfilVendedor,
  EmpresaMembro,
  ConversaChat,
  MensagemChat,
  normalizarTelefoneAngola,
  pareceTelefone,
  variantesTelefoneAngola,
  saveBase64Image,
  saveBase64Pdf,
  StatusPedido,
} from './src/store.js';
import {
  canPerformCompanyAction,
  computeTotalProductStock,
  normalizeAccountRole,
  normalizeCompanyRole,
  normalizeImovelOwnership,
  normalizeProductStoreStocks,
  resolveProductStoreBranches,
  type CompanyAction,
} from './src/utils/companyArchitecture.js';
import { parseNominatimAddress } from './src/utils/angolaGeo.js';
import {
  clampRadiusMeters,
  evaluateOfferGeoAndPrivacy,
} from './src/utils/vitrineGeo.js';
import {
  buildFallbackRoadRoute,
  buildOsrmUpstreamUrls,
  evaluateRouteProximity,
  normalizeRouteMode,
  parseOsrmRoutePayload,
  validateRouteCoords,
  type RoadRouteResult,
} from './src/utils/roadRouting.js';
import { resolvePostLoginRedirect } from './src/utils/authRedirect.js';
import {
  buildAcquisitionRequestMessage,
  canShowTraceRoute,
  normalizeProductAcquisition,
  resolveAcquisitionScenario,
  validateProductAcquisition,
  type TipoSolicitacaoContacto,
} from './src/utils/productAcquisition.js';
import {
  buildAccountBlockedPayload,
  isAccountActive,
  isListingOwnerActive,
} from './src/utils/accountBlock.js';
import {
  buildAdminRatingsSummary,
  buildUserDirectory,
  computeAdminDashboardSummary,
  type AdminChartPeriod,
} from './src/utils/adminDashboard.js';
import {
  buildCardMetadataForProdutoContacto,
  gerarIniciaisContato,
  type CategoriaConversa,
  type MensagemCardMeta,
  type ModoWorkspace,
  type TipoMensagemChat,
} from './src/utils/messaging.js';
import {
  buildStoreProfileSummary,
  computeStoreCatalogCounts,
  type StoreOfferItem,
} from './src/utils/storeProfile.js';
import {
  ensureDbReady,
  dbRateLimitCheckAndRecord,
  dbCleanupAuthRecords,
  dbDeleteOwnAccount,
  dbCreateAvaliacao,
  dbCreateCategoria,
  dbCreateCodigoPreRegisto,
  dbCreateCodigoVerificacao,
  dbCreateConversaChat,
  dbCreateEmpresaMembro,
  dbCreateEndereco,
  dbCreateFuncionarioEmpresa,
  dbCreateImovel,
  dbCreateLojaEmpresa,
  dbCreateMensagemChat,
  dbCreateNotificacao,
  dbCreatePedido,
  dbCreatePedidoPromocao,
  dbCreatePedidoServico,
  dbCreatePerfilVendedor,
  dbCreateProduto,
  dbCreatePropostaImovel,
  dbCreateServico,
  dbCreateUtilizador,
  dbDeleteEmpresaMembro,
  dbDeleteFuncionarioEmpresa,
  dbDeleteLojaEmpresa,
  dbUpdateCodigoPreRegisto,
  dbUpdateCodigoVerificacao,
  dbUpdateConversaChat,
  dbUpdateEmpresaMembro,
  dbUpdateEndereco,
  dbUpdateFuncionarioEmpresa,
  dbUpdateImovel,
  dbUpdateLojaEmpresa,
  dbUpdateNotificacao,
  dbUpdatePedido,
  dbUpdatePedidoServico,
  dbUpdatePerfilVendedor,
  dbUpdateProduto,
  dbUpdateServico,
  dbUpdateUtilizador,
} from './src/db/persistence.js';
import { requireAuth, type FirebaseAuthRequest } from './src/middleware/auth.js';
import { hasSqlConfig } from './src/db/index.js';
import { getOrCreateUser } from './src/db/users.js';
import { compararOtpHash, decidirRateLimit, hashOtp, verificarOtpComTentativas } from './src/utils/authOtp.js';

const app = express();
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

const corsOptions: cors.CorsOptionsDelegate = (req, callback) => {
  if (process.env.NODE_ENV !== 'production') return callback(null, { origin: true });
  const origin = req.headers.origin;
  if (!origin) return callback(null, { origin: false });
  let sameOrigin = false;
  try { sameOrigin = new URL(origin).host === req.headers.host; } catch { /* origem inválida */ }
  const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
  callback(null, { origin: sameOrigin || allowedOrigins.includes(origin) });
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Static assets: images, attached assets, and frontend
const PUBLIC_DIR = path.resolve(process.cwd(), 'front-end', 'public');
const IMAGENS_DIR = path.resolve(process.cwd(), 'imagens');
const ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets');

app.use('/assets', express.static(ASSETS_DIR));
app.use('/imagens', express.static(IMAGENS_DIR));

// Redirecionar rota legada /explorar para /vitrine/ mantendo query params
app.use('/explorar', (req, res) => {
  const qs = req.originalUrl.includes('?')
    ? req.originalUrl.slice(req.originalUrl.indexOf('?'))
    : '';
  return res.redirect(302, `/vitrine/${qs}`);
});

app.use(express.static(PUBLIC_DIR));

interface AuthRequest extends Request {
  user?: Utilizador;
}

function createToken(payload: { sub: string; tipo: string }, expiresIn: jwt.SignOptions['expiresIn']) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ detail: 'Não autenticado' });
  }
  const token = auth.slice(7);
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { sub: string };
    const userId = Number(decoded.sub);
    const user = store.utilizadores.find((u) => u.id === userId);
    if (!user) {
      return res.status(401).json({ detail: 'Utilizador não encontrado' });
    }
    if (!isAccountActive(user)) {
      return res.status(403).json(buildAccountBlockedPayload(user.email));
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ detail: 'Token inválido ou expirado' });
  }
}

function getIndividualProfile(userId: number): PerfilVendedor | null {
  return (
    store.perfisVendedor.find(
      (v) => v.utilizador_id === userId && v.tipo_vendedor === 'individual'
    ) || null
  );
}

function getUserCompanyAccessList(
  userId: number
): Array<{ empresa: PerfilVendedor; member: EmpresaMembro }> {
  const result: Array<{ empresa: PerfilVendedor; member: EmpresaMembro }> = [];
  const seenEmpresaIds = new Set<number>();

  for (const empresa of store.perfisVendedor) {
    if (empresa.tipo_vendedor !== 'empresa') continue;
    if (empresa.utilizador_id === userId) {
      const existingMember = store.empresaMembros.find(
        (m) => m.empresa_id === empresa.id && m.utilizador_id === userId
      );
      seenEmpresaIds.add(empresa.id);
      result.push({
        empresa,
        member: existingMember || {
          id: 0,
          empresa_id: empresa.id,
          utilizador_id: userId,
          papel: 'administrador',
          lojas_ids: [],
          ativo: true,
          criado_em: empresa.criado_em,
        },
      });
    }
  }

  for (const m of store.empresaMembros) {
    if (m.utilizador_id !== userId || !m.ativo || seenEmpresaIds.has(m.empresa_id)) continue;
    const empresa = store.perfisVendedor.find(
      (v) => v.id === m.empresa_id && v.tipo_vendedor === 'empresa'
    );
    if (empresa) {
      seenEmpresaIds.add(empresa.id);
      result.push({ empresa, member: m });
    }
  }

  return result;
}

function resolveCompanyContext(
  userId: number,
  requestedEmpresaId?: number | null,
  action: CompanyAction = 'view_company',
  lojaId?: number | null
):
  | { ok: true; empresa: PerfilVendedor; member: EmpresaMembro }
  | { ok: false; status: number; detail: string } {
  const list = getUserCompanyAccessList(userId);
  if (list.length === 0) {
    return { ok: false, status: 403, detail: 'Não possui ou não pertence a nenhuma empresa registada.' };
  }
  const match =
    requestedEmpresaId && Number.isFinite(requestedEmpresaId)
      ? list.find((item) => item.empresa.id === Number(requestedEmpresaId))
      : list[0];
  if (!match) {
    return { ok: false, status: 403, detail: 'Sem acesso à empresa selecionada.' };
  }
  if (!canPerformCompanyAction(match.member, action, lojaId)) {
    return { ok: false, status: 403, detail: 'O seu perfil não tem permissão para esta operação nesta empresa.' };
  }
  return { ok: true, empresa: match.empresa, member: match.member };
}

function buildEmpresaPayload(empresa: PerfilVendedor, member: EmpresaMembro) {
  const lojas = store.lojasEmpresa.filter((l) => l.empresa_id === empresa.id);
  const funcionarios = store.funcionariosEmpresa.filter((f) => f.empresa_id === empresa.id && f.ativo);
  const membros = store.empresaMembros
    .filter((m) => m.empresa_id === empresa.id)
    .map((m) => {
      const u = store.utilizadores.find((usr) => usr.id === m.utilizador_id);
      return {
        ...m,
        nome_completo: u?.nome_completo || 'Utilizador',
        email: u?.email || '',
        numero_telefone: u?.numero_telefone || '',
        eh_proprietario: m.utilizador_id === empresa.utilizador_id,
      };
    });
  return {
    ...empresa,
    meu_papel: member.papel,
    lojas_permitidas: member.lojas_ids || [],
    lojas,
    funcionarios,
    membros,
  };
}

function serializeUser(u: Utilizador) {
  const end = store.enderecos.find((e) => e.utilizador_id === u.id) || null;
  const perfilIndividual = getIndividualProfile(u.id);
  const empresasList = getUserCompanyAccessList(u.id).map(({ empresa, member }) => ({
    id: empresa.id,
    nome_loja: empresa.nome_loja,
    tipo_loja: empresa.tipo_loja,
    verificado: empresa.verificado,
    ativo: empresa.ativo,
    logo_loja_url: empresa.logo_loja_url ?? null,
    nif: empresa.nif ?? null,
    provincia: empresa.provincia ?? null,
    municipio: empresa.municipio ?? null,
    meu_papel: member.papel,
    lojas_count: store.lojasEmpresa.filter((l) => l.empresa_id === empresa.id && l.ativo).length,
  }));
  const fallbackFirstCompany = empresasList.length > 0
    ? store.perfisVendedor.find((v) => v.id === empresasList[0].id) || null
    : null;
  const perfilPrincipal = perfilIndividual || fallbackFirstCompany || null;
  const papelConta = normalizeAccountRole(u.tipo_utilizador);

  return {
    id: u.id,
    nome_completo: u.nome_completo,
    nome_utilizador: u.nome_utilizador,
    email: u.email,
    numero_telefone: u.numero_telefone,
    tipo_utilizador: u.tipo_utilizador,
    papel_conta: papelConta,
    tipo_vendedor: perfilPrincipal ? perfilPrincipal.tipo_vendedor : null,
    foto_perfil_url: u.foto_perfil_url || null,
    email_verificado: u.email_verificado,
    telefone_verificado: u.telefone_verificado,
    ativo: u.ativo,
    criado_em: u.criado_em,
    endereco: end,
    perfil_vendedor: perfilPrincipal,
    perfil_individual: perfilIndividual,
    empresas: empresasList,
  };
}

function serializeProduto(
  p: (typeof store.produtos)[number],
  buyerLat?: number | null,
  buyerLon?: number | null
) {
  const loja = store.perfisVendedor.find((v) => v.id === p.vendedor_id);
  const dono = loja ? store.utilizadores.find((u) => u.id === loja.utilizador_id) : undefined;
  const end = dono ? store.enderecos.find((e) => e.utilizador_id === dono.id) : undefined;
  const cat = p.categoria_id ? store.categorias.find((c) => c.id === p.categoria_id) : undefined;
  const isEmpresa = loja?.tipo_vendedor === 'empresa';
  const companyStores = isEmpresa
    ? store.lojasEmpresa.filter((l) => l.empresa_id === loja!.id && l.ativo)
    : [];
  const branchRes = isEmpresa
    ? resolveProductStoreBranches(p, companyStores, buyerLat, buyerLon)
    : null;
  const primaryBranch = branchRes?.primaryBranch || null;

  const lat = isEmpresa
    ? (primaryBranch?.latitude ?? loja?.latitude ?? end?.latitude ?? null)
    : null;
  const lon = isEmpresa
    ? (primaryBranch?.longitude ?? loja?.longitude ?? end?.longitude ?? null)
    : null;
  const safeProv = isEmpresa
    ? (primaryBranch?.provincia ?? loja?.provincia ?? end?.provincia ?? null)
    : (end?.provincia ?? loja?.provincia ?? null);
  const safeMun = isEmpresa
    ? (primaryBranch?.municipio ?? loja?.municipio ?? end?.municipio ?? null)
    : (end?.municipio ?? loja?.municipio ?? null);
  const uniqueLocParts = (parts: Array<string | null | undefined>): string[] => {
    const out: string[] = [];
    for (const raw of parts) {
      const val = String(raw ?? '').trim();
      if (!val) continue;
      if (!out.some((existing) => existing.toLowerCase() === val.toLowerCase())) {
        out.push(val);
      }
    }
    return out;
  };
  const safeMunProv = uniqueLocParts([safeMun, safeProv]).join(', ');
  const zonaAtuacao = isEmpresa
    ? (primaryBranch
        ? `${primaryBranch.nome_loja} · ${safeMunProv || primaryBranch.endereco}`
        : safeMunProv || loja?.endereco_completo || 'Angola')
    : (uniqueLocParts([end?.bairro, safeMun, safeProv]).join(', ') || 'Luanda, Angola');

  const locResumo = isEmpresa
    ? zonaAtuacao
    : `Zona de atuação: ${zonaAtuacao} · Morada oculta`;

  const condicoes = normalizeProductAcquisition(p, {
    isEmpresa,
    defaultZone: isEmpresa ? zonaAtuacao : ([safeMun, safeProv].filter(Boolean).join(', ') || null),
  });
  const cenario = resolveAcquisitionScenario(condicoes);
  const podeTracarRota = canShowTraceRoute({
    isEmpresa,
    latitude: lat,
    longitude: lon,
    hasPublicCommercialPoint: false,
  });

  return {
    ...p,
    ...condicoes,
    cenario_aquisicao: cenario,
    pode_tracar_rota: podeTracarRota,
    stock: branchRes && branchRes.isMultiStore ? branchRes.totalStock : p.stock,
    categoria_nome: cat?.nome ?? null,
    vendedor_nome: loja?.nome_loja ?? null,
    vendedor_tipo: loja?.tipo_vendedor ?? 'individual',
    vendedor_verificado: Boolean(loja?.verificado),
    vendedor_avaliacao_media: loja?.avaliacao_media ?? 0,
    vendedor_total_vendas: loja?.total_vendas ?? 0,
    vendedor_descricao: loja?.descricao_loja ?? null,
    vendedor_foto_perfil_url: dono?.foto_perfil_url ?? null,
    vendedor_logo_url: loja?.logo_loja_url ?? null,
    vendedor_responsividade: isEmpresa ? 'Loja ativa · 08h–20h' : 'Responde em ~15 min',
    vendedor_total_lojas: companyStores.length,
    vendedor_telefone: primaryBranch?.whatsapp || primaryBranch?.telefone || loja?.whatsapp || dono?.numero_telefone || null,
    vendedor_latitude: lat,
    vendedor_longitude: lon,
    vendedor_provincia: safeProv,
    vendedor_municipio: safeMun,
    zona_atuacao: zonaAtuacao,
    vendedor_desde: dono?.criado_em ?? null,
    localizacao: locResumo,
    lojas_disponiveis: branchRes ? branchRes.branches : [],
    lojas_em_stock_count: branchRes ? branchRes.inStockBranches.length : 0,
    loja_principal_id: primaryBranch?.loja_id ?? null,
  };
}

function serializeServico(s: (typeof store.servicos)[number]) {
  const loja = store.perfisVendedor.find((v) => v.id === s.vendedor_id);
  const dono = donoByLoja(s.vendedor_id);
  const funcionarios =
    loja?.tipo_vendedor === 'empresa' && Array.isArray(s.funcionarios_ids)
      ? store.funcionariosEmpresa.filter(
          (f) => f.empresa_id === loja.id && f.ativo && s.funcionarios_ids!.includes(f.id)
        )
      : [];
  return {
    ...s,
    vendedor_nome: loja?.nome_loja ?? null,
    vendedor_tipo: loja?.tipo_vendedor ?? 'individual',
    vendedor_telefone: loja?.whatsapp || dono?.numero_telefone || null,
    vendedor_desde: dono?.criado_em ?? null,
    funcionarios_atribuidos: funcionarios.map((f) => ({
      id: f.id,
      nome: f.nome,
      cargo: f.cargo,
      especialidade: f.especialidade ?? null,
    })),
  };
}

function donoByLoja(vendedorId: number) {
  const loja = store.perfisVendedor.find((v) => v.id === vendedorId);
  return loja ? store.utilizadores.find((u) => u.id === loja.utilizador_id) : undefined;
}

function smsObrigatorio(): boolean {
  carregarEnv();
  return isTwilioConfigurado() || Boolean(process.env.SMS_API_URL?.trim() && process.env.SMS_API_KEY?.trim());
}

function gerarOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

async function enviarEmailOtpReal(destinatario: string, codigo: string, recuperacao = false): Promise<void> {
  carregarEnv();
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const from = process.env.EMAIL_FROM?.trim() || process.env.SMTP_FROM?.trim();
    if (!from) throw new Error('EMAIL_FROM ou SMTP_FROM é necessário para enviar e-mails pelo Resend.');
    const subject = recuperacao ? 'ByClick — Recuperação da palavra-passe' : 'ByClick — Código de verificação';
    const text = `O seu código ${recuperacao ? 'de recuperação da palavra-passe' : 'de verificação'} ByClick é: ${codigo}\n\nEste código é válido por ${recuperacao ? '30' : '15'} minutos. Não o partilhe com ninguém.`;
    const html = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px;"><h2 style="color:#A13303;margin:0 0 12px;">${recuperacao ? 'Recuperação da palavra-passe' : 'Verificação de segurança'} ByClick</h2><p style="color:#141B29;font-size:14px;line-height:1.5;">${recuperacao ? 'Use o código abaixo para definir uma nova palavra-passe:' : 'Use o código de 6 dígitos abaixo para confirmar o seu endereço de e-mail:'}</p><div style="margin:20px 0;padding:16px;background:#F8F9FB;border-radius:8px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#141B29;">${codigo}</div><p style="color:#4B5565;font-size:12px;">Este código expira em ${recuperacao ? '30' : '15'} minutos.</p></div>`;
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: destinatario, subject, html, text }),
    });
    if (!response.ok) throw new Error(`Falha ao enviar e-mail pelo Resend (HTTP ${response.status}).`);
    return;
  }
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!host || !user || !pass) {
    throw new Error('SMTP_NAO_CONFIGURADO');
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const from = process.env.SMTP_FROM?.trim() || user;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });

  await transporter.sendMail({
    from,
    to: destinatario,
    subject: recuperacao ? 'ByClick — Recuperação da palavra-passe' : 'ByClick — Código de verificação',
    text: `O seu código ${recuperacao ? 'de recuperação da palavra-passe' : 'de verificação'} ByClick é: ${codigo}\n\nEste código é válido por ${recuperacao ? '30' : '15'} minutos. Não o partilhe com ninguém.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px;">
      <h2 style="color:#A13303;margin:0 0 12px;">${recuperacao ? 'Recuperação da palavra-passe' : 'Verificação de segurança'} ByClick</h2>
      <p style="color:#141B29;font-size:14px;line-height:1.5;">${recuperacao ? 'Use o código abaixo para definir uma nova palavra-passe:' : 'Use o código de 6 dígitos abaixo para confirmar o seu endereço de e-mail:'}</p>
      <div style="margin:20px 0;padding:16px;background:#F8F9FB;border-radius:8px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#141B29;">${codigo}</div>
      <p style="color:#4B5565;font-size:12px;">Este código expira em ${recuperacao ? '30' : '15'} minutos.</p>
    </div>`,
  });
}

async function enviarEmailRecuperacaoSenha(destinatario: string, codigo: string): Promise<void> {
  return enviarEmailOtpReal(destinatario, codigo, true);
}

async function enviarSmsOtpReal(telefoneNormalizado: string, codigo: string): Promise<void> {
  carregarEnv();

  if (isTwilioConfigurado()) {
    await enviarCodigoSmsTwilio(telefoneNormalizado, codigo);
    return;
  }

  const smsApiUrl = process.env.SMS_API_URL?.trim();
  const smsApiKey = process.env.SMS_API_KEY?.trim();

  if (smsApiUrl && smsApiKey) {
    const destinoE164 = `+${telefoneNormalizado}`;
    const mensagem = `ByClick: O seu código de verificação é ${codigo}. Válido por 15 minutos.`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (smsApiKey) {
      headers.Authorization = `Bearer ${smsApiKey}`;
    }
    const resp = await fetch(smsApiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: destinoE164, telefone: telefoneNormalizado, message: mensagem, codigo }),
    });
    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`SMS_PROVIDER_ERROR:${errTxt}`);
    }
    return;
  }

  // Dispara erro padronizado da Twilio quando nenhum provedor está configurado
  await enviarCodigoSmsTwilio(telefoneNormalizado, codigo);
}

async function validarParCodigosPreRegisto(
  telefoneNormalizado: string,
  codigoSms: string,
  emailNormalizado: string,
  codigoEmail: string
): Promise<
  | {
      ok: true;
      smsEntry: (typeof store.codigosPreRegisto)[number];
      emailEntry: (typeof store.codigosPreRegisto)[number];
    }
  | { ok: false; status: number; campo: 'sms' | 'email'; detail: string }
> {
  const agora = Date.now();
  const smsEntry = [...store.codigosPreRegisto]
    .reverse()
    .find((c) => c.tipo === 'sms' && c.destino === telefoneNormalizado && !c.usado);

  if (!smsEntry || smsEntry.expira_em <= agora) {
    return {
      ok: false,
      status: 400,
      campo: 'sms',
      detail: 'Solicite o envio do código SMS para o seu telefone e tente novamente.',
    };
  }
  if (smsEntry.tentativas >= 5) {
    return {
      ok: false,
      status: 429,
      campo: 'sms',
      detail: 'Demasiadas tentativas no código SMS. Solicite um novo código.',
    };
  }
  if (!/^\d{6}$/.test(codigoSms) || !compararOtpHash(codigoSms, smsEntry.codigo_hash)) {
    smsEntry.tentativas += 1;
    await dbUpdateCodigoPreRegisto(smsEntry.id, { tentativas: smsEntry.tentativas });
    return {
      ok: false,
      status: 400,
      campo: 'sms',
      detail: 'O código SMS digitado não corresponde ao código enviado.',
    };
  }

  const emailEntry = [...store.codigosPreRegisto]
    .reverse()
    .find((c) => c.tipo === 'email' && c.destino === emailNormalizado && !c.usado);

  if (!emailEntry || emailEntry.expira_em <= agora) {
    return {
      ok: false,
      status: 400,
      campo: 'email',
      detail: 'Solicite o envio do código para o seu e-mail e tente novamente.',
    };
  }
  if (emailEntry.tentativas >= 5) {
    return {
      ok: false,
      status: 429,
      campo: 'email',
      detail: 'Demasiadas tentativas no código de e-mail. Solicite um novo código.',
    };
  }
  // E-mail já confirmado numa chamada anterior: o código deixa de ser exigido.
  if (!(emailEntry.verificado && !codigoEmail)) {
    if (!/^\d{6}$/.test(codigoEmail) || !compararOtpHash(codigoEmail, emailEntry.codigo_hash)) {
      emailEntry.tentativas += 1;
      await dbUpdateCodigoPreRegisto(emailEntry.id, { tentativas: emailEntry.tentativas });
      return {
        ok: false,
        status: 400,
        campo: 'email',
        detail: 'O código de e-mail digitado não corresponde ao código enviado.',
      };
    }
  }

  return { ok: true, smsEntry, emailEntry };
}

async function validarEmailPreRegisto(emailNormalizado: string, codigoEmail = '', verificarCodigo = false) {
  const entry = [...store.codigosPreRegisto].reverse().find(c => c.tipo === 'email' && c.destino === emailNormalizado && !c.usado);
  if (!entry || entry.expira_em <= Date.now()) return { ok: false as const, status: 400, detail: 'Solicite um novo código de verificação para o seu e-mail.' };
  if (entry.tentativas >= 5) return { ok: false as const, status: 429, detail: 'Demasiadas tentativas no código de e-mail. Solicite um novo código.' };
  if (verificarCodigo) {
    if (!/^\d{6}$/.test(codigoEmail) || !compararOtpHash(codigoEmail, entry.codigo_hash)) {
      entry.tentativas += 1;
      await dbUpdateCodigoPreRegisto(entry.id, { tentativas: entry.tentativas });
      return { ok: false as const, status: 400, detail: 'O código de e-mail digitado não corresponde ao código enviado.' };
    }
    return { ok: true as const, entry };
  }
  if (!entry.verificado) return { ok: false as const, status: 400, detail: 'Confirme o seu e-mail com o código de 6 dígitos antes de criar a conta.' };
  return { ok: true as const, entry };
}

const rateBuckets = new Map<string, number[]>();
async function rateLimitWait(key: string, limit: number, windowMs: number, minimumMs = 0): Promise<number> {
  const now = Date.now();
  if (hasSqlConfig()) {
    try {
      const dbDecision = await dbRateLimitCheckAndRecord(key, now, limit, windowMs, minimumMs);
      rateBuckets.set(key, dbDecision.timestamps);
      return dbDecision.waitSeconds;
    } catch { /* database unavailable: retain per-process protection */ }
  }
  const decision = decidirRateLimit(rateBuckets.get(key) || [], now, limit, windowMs, minimumMs);
  const active = decision.timestamps;
  if (decision.waitSeconds) { rateBuckets.set(key, active); return decision.waitSeconds; }
  active.push(now); rateBuckets.set(key, active);
  if (rateBuckets.size > 10000) for (const [k, times] of rateBuckets) if (!times.length || now - times[times.length - 1] > 3600000) rateBuckets.delete(k);
  return 0;
}

// ─────────────────────────── HEALTH ───────────────────────────

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/api/v1/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Garantir ligação preguiçosa e sincronização com PostgreSQL antes das rotas da API
app.use('/api/v1', async (_req, res, next) => {
  try {
    await ensureDbReady(store);
    return next();
  } catch (err) {
    console.error('Erro ao inicializar base de dados PostgreSQL:', err);
    return res.status(503).json({
      detail: 'Base de dados temporariamente indisponível. Tente novamente dentro de instantes.',
    });
  }
});

// ─────────────────────────── LOCALIDADES ───────────────────────────

app.get('/api/v1/localidades/provincias', (_req, res) => {
  const sorted = [...store.provincias].sort((a, b) => a.nome.localeCompare(b.nome));
  res.json(sorted);
});

app.get('/api/v1/localidades/provincias/:provinciaId/municipios', (req, res) => {
  const provId = Number(req.params.provinciaId);
  const prov = store.provincias.find((p) => p.id === provId);
  if (!prov) return res.status(404).json({ detail: 'Província não encontrada' });
  const muns = store.municipios
    .filter((m) => m.provincia_id === provId)
    .sort((a, b) => a.nome.localeCompare(b.nome));
  return res.json(muns);
});

app.get('/api/v1/localidades/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return res.status(422).json({ detail: 'Coordenadas inválidas' });
  }
  const knownProvincias = store.provincias.map((p) => p.nome);
  const municipiosByProvincia: Record<string, string[]> = {};
  for (const prov of store.provincias) {
    municipiosByProvincia[prov.nome] = store.municipios
      .filter((m) => m.provincia_id === prov.id)
      .map((m) => m.nome);
  }
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=pt&addressdetails=1`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'ByClick-Marketplace/1.0' },
      signal: AbortSignal.timeout(3000),
    });
    if (resp.ok) {
      const json = (await resp.json()) as {
        address?: Record<string, string | undefined>;
        display_name?: string;
      };
      return res.json(parseNominatimAddress(json, lat, lon, knownProvincias, municipiosByProvincia));
    }
  } catch {
    // Fallback determinístico em Angola quando offline/limitado
  }
  return res.json(parseNominatimAddress(null, lat, lon, knownProvincias, municipiosByProvincia));
});

const roadRouteCache = new Map<string, { expiresAt: number; result: RoadRouteResult }>();

app.get('/api/v1/rotas', async (req, res) => {
  const coords = validateRouteCoords(
    req.query.fromLat,
    req.query.fromLon,
    req.query.toLat,
    req.query.toLon
  );
  if (!coords) {
    return res.status(422).json({ detail: 'Coordenadas de origem e destino inválidas.' });
  }

  const proximity = evaluateRouteProximity(coords, req.query.radiusMeters);
  if (!proximity.allowed) {
    return res.status(422).json({
      ok: false,
      code: proximity.code,
      distanceMeters: proximity.distanceMeters,
      maxAllowedMeters: proximity.maxAllowedMeters,
      detail: proximity.detail,
    });
  }

  const mode = normalizeRouteMode(req.query.mode);
  const cacheKey = `${mode}:${coords.fromLat.toFixed(5)},${coords.fromLon.toFixed(5)}->${coords.toLat.toFixed(5)},${coords.toLon.toFixed(5)}`;
  const cached = roadRouteCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ ok: true, cached: true, ...cached.result });
  }

  const urls = buildOsrmUpstreamUrls(coords, mode);
  for (const upstreamUrl of urls) {
    try {
      const resp = await fetch(upstreamUrl, {
        headers: { 'User-Agent': 'ByClick-Marketplace/1.0' },
        signal: AbortSignal.timeout(5500),
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      const provider = upstreamUrl.includes('routing.openstreetmap.de')
        ? 'routing.openstreetmap.de'
        : 'router.project-osrm.org';
      const parsed = parseOsrmRoutePayload(json, mode, provider);
      if (parsed) {
        if (roadRouteCache.size >= 300) {
          const oldestKey = roadRouteCache.keys().next().value;
          if (oldestKey) roadRouteCache.delete(oldestKey);
        }
        roadRouteCache.set(cacheKey, {
          expiresAt: Date.now() + 10 * 60 * 1000,
          result: parsed,
        });
        return res.json({ ok: true, cached: false, ...parsed });
      }
    } catch {
      // Try next upstream provider or fallback
    }
  }

  const fallbackResult = buildFallbackRoadRoute(coords, mode);
  return res.json({ ok: true, cached: false, ...fallbackResult });
});

// ─────────────────────────── CATEGORIAS ───────────────────────────

app.get('/api/v1/categorias', (req, res) => {
  const tipo = req.query.tipo as string | undefined;
  let list = store.categorias.filter((c) => c.status === 'ativo');
  if (tipo) list = list.filter((c) => c.tipo === tipo);
  list.sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome));
  res.json(list);
});

app.get('/api/v1/categorias/:id', (req, res) => {
  const cat = store.categorias.find((c) => c.id === Number(req.params.id) && c.status === 'ativo');
  if (!cat) return res.status(404).json({ detail: 'Categoria não encontrada' });
  return res.json(cat);
});

app.post('/api/v1/categorias', authMiddleware, async (req: AuthRequest, res) => {
  const { nome, descricao, icone_url, tipo = 'produto', categoria_pai_id = null, ordem = 0 } = req.body || {};
  if (!nome) return res.status(422).json({ detail: 'Nome é obrigatório' });
  try {
    const cat = await dbCreateCategoria(
      {
        nome,
        descricao: descricao ?? null,
        icone_url: icone_url ?? null,
        tipo: tipo === 'servico' ? 'servico' : 'produto',
        categoria_pai_id,
        status: 'ativo',
        ordem,
      },
      store.genId('categoria')
    );
    store.categorias.push(cat);
    return res.status(201).json(cat);
  } catch (err) {
    console.error('Erro ao criar categoria:', err);
    return res.status(500).json({ detail: 'Erro ao guardar categoria na base de dados.' });
  }
});

// ─────────────────────────── AUTH ───────────────────────────

function validateUniqueUser(email: string, nomeUtilizador: string, telefone: string) {
  if (store.utilizadores.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return 'Este email ja esta registado';
  }
  if (store.utilizadores.some((u) => u.nome_utilizador.toLowerCase() === nomeUtilizador.toLowerCase())) {
    return 'Este nome de utilizador ja existe';
  }
  const variants = variantesTelefoneAngola(telefone);
  if (store.utilizadores.some((u) => variants.includes(u.numero_telefone))) {
    return 'Este numero de telefone ja esta registado';
  }
  return null;
}

const registerCompradorHandler = async (req: Request, res: Response) => {
  const d = req.body || {};
  if (!d.nome_completo || !d.nome_utilizador || !d.email || !d.numero_telefone || !d.senha) {
    return res.status(422).json({ detail: 'Campos obrigatórios em falta' });
  }
  if (String(d.senha).length < 8) {
    return res.status(422).json({ detail: 'A senha deve ter pelo menos 8 caracteres' });
  }
  if (d.confirmar_senha !== undefined && d.senha !== d.confirmar_senha) {
    return res.status(422).json({ detail: 'As senhas não coincidem' });
  }
  let telNorm = '';
  try {
    telNorm = normalizarTelefoneAngola(d.numero_telefone);
  } catch {
    return res.status(422).json({ detail: 'Número de telefone inválido' });
  }

  const email = String(d.email).trim().toLowerCase();
  const validacaoEmail = await validarEmailPreRegisto(email, String(d.codigo_email || '').trim());
  if (!validacaoEmail.ok) return res.status(validacaoEmail.status).json({ detail: validacaoEmail.detail, campo: 'email' });
  const validacaoSmsComprador = smsObrigatorio() ? await validarParCodigosPreRegisto(telNorm, String(d.codigo_sms || '').trim(), email, String(d.codigo_email || '').trim()) : null;
  if (validacaoSmsComprador && !validacaoSmsComprador.ok) return res.status(validacaoSmsComprador.status).json({ detail: validacaoSmsComprador.detail, campo: validacaoSmsComprador.campo });
  const uniqueErr = validateUniqueUser(email, d.nome_utilizador, telNorm);
  if (uniqueErr) return res.status(400).json({ detail: uniqueErr });

  try {
    const now = new Date().toISOString();
    const user = await dbCreateUtilizador(
      {
        nome_completo: d.nome_completo,
        nome_utilizador: d.nome_utilizador,
        email,
        numero_telefone: telNorm,
        senha_hash: bcrypt.hashSync(d.senha, 8),
        data_nascimento: d.data_nascimento || null,
        genero: d.genero || null,
        foto_perfil_url: d.foto_perfil ? await saveBase64Image(d.foto_perfil, 'comprador/perfis', 'perfil') : null,
        tipo_utilizador: 'comprador',
        ativo: true,
        email_verificado: true,
        telefone_verificado: false,
        criado_em: now,
      },
      store.genId('utilizador')
    );
    store.utilizadores.push(user);
    validacaoEmail.entry.usado = true;
    await dbUpdateCodigoPreRegisto(validacaoEmail.entry.id, { usado: true });
    if (validacaoSmsComprador) {
      validacaoSmsComprador.smsEntry.usado = true; validacaoSmsComprador.emailEntry.usado = true;
      await Promise.all([dbUpdateCodigoPreRegisto(validacaoSmsComprador.smsEntry.id, { usado: true }), dbUpdateCodigoPreRegisto(validacaoSmsComprador.emailEntry.id, { usado: true })]);
    }

    if (d.provincia || d.municipio) {
      const end = await dbCreateEndereco(
        {
          utilizador_id: user.id,
          provincia: d.provincia || 'Luanda',
          municipio: d.municipio || 'Luanda',
          bairro: d.bairro || null,
          endereco_completo: d.endereco_completo || null,
          latitude: d.latitude ?? null,
          longitude: d.longitude ?? null,
          nif: d.nif || null,
          criado_em: now,
        },
        store.genId('endereco')
      );
      store.enderecos.push(end);
    }

    const codigo = await dbCreateCodigoVerificacao(
      {
        utilizador_id: user.id,
        codigo: gerarOtp(),
        tipo: 'email',
        expira_em: Date.now() + 30 * 60 * 1000,
        usado: false,
        tentativas: 0,
      },
      store.genId('codigo')
    );
    store.codigosVerificacao.push(codigo);

    return res.status(201).json({
      mensagem: 'Registo efectuado com sucesso. Já pode iniciar sessão.',
      utilizador_id: user.id,
      tipo_utilizador: 'comprador',
      numero_telefone: telNorm,
      email_enviado: false,
    });
  } catch (err) {
    console.error('Erro ao registar comprador:', err);
    return res.status(500).json({ detail: 'Erro ao guardar registo na base de dados.' });
  }
};

app.post('/api/v1/auth/registar', registerCompradorHandler);
app.post('/api/v1/auth/registar-comprador', registerCompradorHandler);
app.post('/api/v1/auth/registar-cliente', registerCompradorHandler);

const registerVendedorHandler = async (req: Request, res: Response) => {
  const d = req.body || {};
  if (!d.nome_completo || !d.nome_utilizador || !d.email || !d.numero_telefone || !d.senha) {
    return res.status(422).json({ detail: 'Campos obrigatórios em falta' });
  }
  if (String(d.senha).length < 8) {
    return res.status(422).json({ detail: 'A senha deve ter pelo menos 8 caracteres' });
  }
  if (d.confirmar_senha !== undefined && d.senha !== d.confirmar_senha) {
    return res.status(422).json({ detail: 'As senhas não coincidem' });
  }
  let telNorm = '';
  try {
    telNorm = normalizarTelefoneAngola(d.numero_telefone);
  } catch {
    return res.status(422).json({ detail: 'Número de telefone inválido' });
  }
  let whatsappNorm: string | null = null;
  if (d.whatsapp) {
    try {
      whatsappNorm = normalizarTelefoneAngola(d.whatsapp);
    } catch {
      return res.status(422).json({ detail: 'Número do WhatsApp inválido' });
    }
  }
  const email = String(d.email).trim().toLowerCase();
  const uniqueErr = validateUniqueUser(email, d.nome_utilizador, telNorm);
  if (uniqueErr) return res.status(400).json({ detail: uniqueErr });

  const nomeLoja = d.nome_loja || d.nome_utilizador;
  if (store.perfisVendedor.some((v) => v.nome_loja.toLowerCase() === nomeLoja.toLowerCase())) {
    return res.status(400).json({ detail: 'Este nome de loja ja existe' });
  }

  const validacaoEmail = await validarEmailPreRegisto(email, String(d.codigo_email || '').trim());
  if (!validacaoEmail.ok) return res.status(validacaoEmail.status).json({ detail: validacaoEmail.detail, campo: 'email' });
  const validacaoCodigos = smsObrigatorio()
    ? await validarParCodigosPreRegisto(telNorm, String(d.codigo_sms || '').trim(), email, String(d.codigo_email || '').trim())
    : null;
  if (validacaoCodigos && !validacaoCodigos.ok) return res.status(validacaoCodigos.status).json({ detail: validacaoCodigos.detail, campo: validacaoCodigos.campo });

  const tipoLojaBruto = String(d.tipo_loja || 'ambos').toLowerCase();
  const tipoLojaNorm =
    tipoLojaBruto === 'imoveis' || tipoLojaBruto === 'imobiliaria'
      ? ('imobiliaria' as const)
      : tipoLojaBruto === 'servicos'
        ? ('servicos' as const)
        : tipoLojaBruto === 'ambos'
          ? ('ambos' as const)
          : ('produtos' as const);

  try {
    const now = new Date().toISOString();
    const user = await dbCreateUtilizador(
      {
        nome_completo: d.nome_completo,
        nome_utilizador: d.nome_utilizador,
        email,
        numero_telefone: telNorm,
        senha_hash: bcrypt.hashSync(d.senha, 8),
        data_nascimento: d.data_nascimento || null,
        genero: d.genero || null,
        foto_perfil_url: d.foto_perfil ? await saveBase64Image(d.foto_perfil, 'vendedor/perfis', 'perfil') : null,
        tipo_utilizador: 'vendedor',
        ativo: true,
        email_verificado: true,
        telefone_verificado: Boolean(validacaoCodigos),
        criado_em: now,
      },
      store.genId('utilizador')
    );
    store.utilizadores.push(user);

    validacaoEmail.entry.usado = true;
    await dbUpdateCodigoPreRegisto(validacaoEmail.entry.id, { usado: true });
    if (validacaoCodigos) {
      validacaoCodigos.smsEntry.usado = true;
      validacaoCodigos.emailEntry.usado = true;
      await Promise.all([
        dbUpdateCodigoPreRegisto(validacaoCodigos.smsEntry.id, { usado: true }),
        dbUpdateCodigoPreRegisto(validacaoCodigos.emailEntry.id, { usado: true }),
      ]);
    }

    if (d.provincia || d.municipio) {
      const end = await dbCreateEndereco(
        {
          utilizador_id: user.id,
          provincia: d.provincia || 'Luanda',
          municipio: d.municipio || 'Luanda',
          bairro: d.bairro || null,
          endereco_completo: d.endereco_completo || null,
          latitude: d.latitude ?? null,
          longitude: d.longitude ?? null,
          nif: d.nif || null,
          criado_em: now,
        },
        store.genId('endereco')
      );
      store.enderecos.push(end);
    }

    const fotoRostoUrl = d.foto_rosto ? await saveBase64Image(d.foto_rosto, 'vendedor/rosto', 'rosto') : null;

    const perfil = await dbCreatePerfilVendedor(
      {
        utilizador_id: user.id,
        nome_loja: nomeLoja,
        descricao_loja: d.descricao_loja || null,
        tipo_vendedor: 'individual',
        tipo_loja: tipoLojaNorm,
        whatsapp: whatsappNorm,
        numero_bi: d.numero_bi || null,
        foto_rosto_url: fotoRostoUrl,
        aceitou_termos: d.aceitou_termos !== false,
        verificado: false,
        ativo: true,
        avaliacao_media: 0,
        total_vendas: 0,
        criado_em: now,
      },
      store.genId('vendedor')
    );
    store.perfisVendedor.push(perfil);

    const tokenPayload = { sub: String(user.id), tipo: user.tipo_utilizador };
    const serialized = serializeUser(user);
    return res.status(201).json({
      mensagem: 'Registo efectuado com sucesso! A redirecionar para o painel de Anunciante.',
      utilizador_id: user.id,
      tipo_utilizador: 'vendedor',
      papel_conta: 'anunciante',
      tipo_vendedor: 'individual',
      tipo_loja: tipoLojaNorm,
      numero_telefone: telNorm,
      nome_loja: nomeLoja,
      email_enviado: false,
      user: serialized,
      access_token: createToken(tokenPayload, '24h'),
      refresh_token: createToken(tokenPayload, '7d'),
      token_type: 'bearer',
    });
  } catch (err) {
    console.error('Erro ao registar vendedor:', err);
    return res.status(500).json({ detail: 'Erro ao guardar conta de anunciante na base de dados.' });
  }
};

app.post('/api/v1/auth/registar-vendedor', registerVendedorHandler);
app.post('/api/v1/auth/registar-anunciante', registerVendedorHandler);

app.post('/api/v1/auth/registar-empresa', async (req, res) => {
  const d = req.body || {};
  if (!d.nome_empresa || !d.email || !d.telefone || !d.senha) {
    return res.status(422).json({ detail: 'Campos obrigatórios em falta' });
  }
  if (String(d.senha).length < 8) {
    return res.status(422).json({ detail: 'A senha deve ter pelo menos 8 caracteres' });
  }
  if (d.confirmar_senha !== undefined && d.senha !== d.confirmar_senha) {
    return res.status(422).json({ detail: 'As senhas nao coincidem' });
  }
  let telNorm = '';
  try {
    telNorm = normalizarTelefoneAngola(d.telefone);
  } catch {
    return res.status(422).json({ detail: 'Número de telefone inválido' });
  }
  let whatsappNorm: string | null = null;
  if (d.whatsapp) {
    try {
      whatsappNorm = normalizarTelefoneAngola(d.whatsapp);
    } catch {
      return res.status(422).json({ detail: 'Número do WhatsApp inválido' });
    }
  }
  if (d.telefone_alternativo) {
    try {
      normalizarTelefoneAngola(d.telefone_alternativo);
    } catch {
      return res.status(422).json({ detail: 'Número de telefone alternativo inválido' });
    }
  }

  const email = String(d.email).trim().toLowerCase();
  const baseUser =
    d.nome_utilizador ||
    String(d.nome_empresa)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'empresa';
  let candidato = baseUser;
  let counter = 2;
  while (store.utilizadores.some((u) => u.nome_utilizador === candidato)) {
    candidato = `${baseUser}-${counter++}`;
  }

  const uniqueErr = validateUniqueUser(email, candidato, telNorm);
  if (uniqueErr) return res.status(400).json({ detail: uniqueErr });

  const validacaoEmail = await validarEmailPreRegisto(email, String(d.codigo_email || '').trim());
  if (!validacaoEmail.ok) return res.status(validacaoEmail.status).json({ detail: validacaoEmail.detail, campo: 'email' });
  const validacaoSmsEmpresa = smsObrigatorio()
    ? await validarParCodigosPreRegisto(telNorm, String(d.codigo_sms || '').trim(), email, String(d.codigo_email || '').trim())
    : null;
  if (validacaoSmsEmpresa && !validacaoSmsEmpresa.ok) return res.status(validacaoSmsEmpresa.status).json({ detail: validacaoSmsEmpresa.detail, campo: validacaoSmsEmpresa.campo });

  if (store.perfisVendedor.some((v) => v.nome_loja.toLowerCase() === String(d.nome_empresa).toLowerCase())) {
    return res.status(400).json({ detail: 'Este nome de loja ja existe' });
  }

  try {
    const now = new Date().toISOString();
    const user = await dbCreateUtilizador(
      {
        nome_completo: d.representante_nome || d.nome_empresa,
        nome_utilizador: candidato,
        email,
        numero_telefone: telNorm,
        senha_hash: bcrypt.hashSync(d.senha, 8),
        foto_perfil_url: d.foto_perfil ? await saveBase64Image(d.foto_perfil, 'empresa/perfis', 'perfil') : null,
        tipo_utilizador: 'vendedor',
        ativo: true,
        email_verificado: true,
        telefone_verificado: Boolean(validacaoSmsEmpresa),
        criado_em: now,
      },
      store.genId('utilizador')
    );
    store.utilizadores.push(user);
    validacaoEmail.entry.usado = true;
    await dbUpdateCodigoPreRegisto(validacaoEmail.entry.id, { usado: true });
    if (validacaoSmsEmpresa?.ok) {
      validacaoSmsEmpresa.smsEntry.usado = true;
      validacaoSmsEmpresa.emailEntry.usado = true;
      await Promise.all([dbUpdateCodigoPreRegisto(validacaoSmsEmpresa.smsEntry.id, { usado: true }), dbUpdateCodigoPreRegisto(validacaoSmsEmpresa.emailEntry.id, { usado: true })]);
    }

    const end = await dbCreateEndereco(
      {
        utilizador_id: user.id,
        provincia: d.provincia || 'Luanda',
        municipio: d.municipio || 'Luanda',
        bairro: d.bairro || null,
        endereco_completo: d.endereco_completo || null,
        latitude: d.latitude ?? null,
        longitude: d.longitude ?? null,
        nif: d.nif || null,
        criado_em: now,
      },
      store.genId('endereco')
    );
    store.enderecos.push(end);

    const certidaoUrl = d.certidao_comercial
      ? await saveBase64Pdf(d.certidao_comercial, 'empresa/certidoes', 'certidao')
      : null;

    const perfil = await dbCreatePerfilVendedor(
      {
        utilizador_id: user.id,
        nome_loja: d.nome_empresa,
        descricao_loja: d.descricao || null,
        tipo_vendedor: 'empresa',
        tipo_loja: d.tipo_loja || 'ambos',
        whatsapp: whatsappNorm,
        certidao_comercial_url: certidaoUrl,
        aceitou_termos: d.aceitou_termos !== false,
        verificado: false,
        ativo: true,
        avaliacao_media: 0,
        total_vendas: 0,
        iban: d.iban || null,
        criado_em: now,
      },
      store.genId('vendedor')
    );
    store.perfisVendedor.push(perfil);

    return res.status(201).json({
      mensagem: 'Registo efectuado com sucesso. Já pode iniciar sessão.',
      utilizador_id: user.id,
      tipo_utilizador: 'vendedor',
      numero_telefone: telNorm,
      nome_loja: d.nome_empresa,
      nome_utilizador: candidato,
      email_enviado: false,
    });
  } catch (err) {
    console.error('Erro ao registar empresa:', err);
    return res.status(500).json({ detail: 'Erro ao guardar empresa na base de dados.' });
  }
});

app.post('/api/v1/auth/login', async (req, res) => {
  const { identificador, senha } = req.body || {};
  if (!identificador || !senha) {
    return res.status(401).json({ detail: 'Credenciais invalidas' });
  }
  const ident = String(identificador).trim().toLowerCase();
  let telVariants: string[] = [];
  if (pareceTelefone(ident)) {
    try {
      telVariants = variantesTelefoneAngola(ident);
    } catch {
      telVariants = [];
    }
  }

  const user = store.utilizadores.find(
    (u) =>
      u.email.toLowerCase() === ident ||
      u.nome_utilizador.toLowerCase() === ident ||
      u.numero_telefone === String(identificador).trim() ||
      telVariants.includes(u.numero_telefone)
  );

  if (!user || !bcrypt.compareSync(senha, user.senha_hash)) {
    return res.status(401).json({ detail: 'Credenciais invalidas' });
  }
  if (!isAccountActive(user)) {
    return res.status(403).json(buildAccountBlockedPayload(user.email));
  }

  user.ultimo_login = new Date().toISOString();
  await dbUpdateUtilizador(user.id, { ultimo_login: user.ultimo_login });
  const payload = { sub: String(user.id), tipo: user.tipo_utilizador };
  const serializedUser = serializeUser(user);
  return res.json({
    access_token: createToken(payload, '24h'),
    refresh_token: createToken(payload, '7d'),
    token_type: 'bearer',
    user: serializedUser,
    redirect_path: resolvePostLoginRedirect(serializedUser),
  });
});

app.post('/api/v1/auth/firebase', requireAuth, async (req: FirebaseAuthRequest, res) => {
  const fbUser = req.firebaseUser;
  if (!fbUser || !fbUser.email) {
    return res.status(401).json({ detail: 'Token Firebase inválido' });
  }
  try {
    const dbUser = await getOrCreateUser(fbUser.uid, fbUser.email, fbUser.name);
    let localUser = store.utilizadores.find((u) => u.id === dbUser.id);
    if (!localUser) {
      localUser = {
        id: dbUser.id,
        uid: dbUser.uid ?? null,
        nome_completo: dbUser.nome_completo,
        nome_utilizador: dbUser.nome_utilizador,
        email: dbUser.email,
        numero_telefone: dbUser.numero_telefone,
        senha_hash: dbUser.senha_hash,
        data_nascimento: dbUser.data_nascimento ?? null,
        genero: dbUser.genero ?? null,
        foto_perfil_url: dbUser.foto_perfil_url ?? null,
        tipo_utilizador: dbUser.tipo_utilizador as Utilizador['tipo_utilizador'],
        ativo: dbUser.ativo,
        email_verificado: dbUser.email_verificado,
        telefone_verificado: dbUser.telefone_verificado,
        criado_em: dbUser.criado_em,
        ultimo_login: dbUser.ultimo_login ?? null,
      };
      store.utilizadores.push(localUser);
    } else {
      localUser.uid = dbUser.uid ?? localUser.uid;
      localUser.ativo = dbUser.ativo;
      localUser.ultimo_login = dbUser.ultimo_login ?? localUser.ultimo_login;
    }
    if (!isAccountActive(localUser)) {
      return res.status(403).json(buildAccountBlockedPayload(localUser.email));
    }
    const payload = { sub: String(localUser.id), tipo: localUser.tipo_utilizador };
    const serializedUser = serializeUser(localUser);
    return res.json({
      access_token: createToken(payload, '24h'),
      refresh_token: createToken(payload, '7d'),
      token_type: 'bearer',
      user: serializedUser,
      redirect_path: resolvePostLoginRedirect(serializedUser),
    });
  } catch (err) {
    console.error('Erro no login Firebase:', err);
    return res.status(500).json({ detail: 'Erro ao sincronizar utilizador com a base de dados.' });
  }
});

app.post('/api/v1/auth/enviar-codigo-registo', async (req, res) => {
  const { tipo, destino } = req.body || {};
  const canal = tipo === 'email' ? 'email' : tipo === 'sms' ? 'sms' : null;
  if (!canal) {
    return res.status(422).json({ detail: 'Tipo de verificação inválido (use sms ou email).' });
  }
  if (canal === 'sms' && !smsObrigatorio()) return res.status(400).json({ detail: 'A verificação por SMS é opcional e não está activa neste momento.' });

  let destinoNormalizado = '';
  if (canal === 'email') {
    const emailLimpo = String(destino || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
      return res.status(422).json({ detail: 'Endereço de e-mail inválido.' });
    }
    destinoNormalizado = emailLimpo;
  } else {
    try {
      destinoNormalizado = normalizarTelefoneAngola(String(destino || ''));
    } catch {
      return res.status(422).json({ detail: 'Número de telefone inválido.' });
    }
  }

  const ipWait = await rateLimitWait(`reg-ip:${req.ip}`, 20, 60 * 60 * 1000);
  const destWait = await rateLimitWait(`reg-dest:${canal}:${destinoNormalizado}`, 3, 10 * 60 * 1000, 60 * 1000);
  const waitSeconds = Math.max(ipWait, destWait);
  if (waitSeconds) {
    res.setHeader('Retry-After', String(waitSeconds));
    return res.status(429).json({ detail: `Muitas tentativas. Tente novamente dentro de ${waitSeconds} segundos.` });
  }

  const codigo = gerarOtp();

  try {
    if (canal === 'email') {
      await enviarEmailOtpReal(destinoNormalizado, codigo);
    } else {
      await enviarSmsOtpReal(destinoNormalizado, codigo);
    }
  } catch (err) {
    if (err instanceof TwilioServiceError) {
      return res.status(err.httpStatus).json({
        detail: err.message,
      });
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'SMTP_NAO_CONFIGURADO') {
      return res.status(503).json({
        detail: 'Serviço de envio de e-mail não configurado no servidor. Defina RESEND_API_KEY e EMAIL_FROM (ou SMTP_HOST, SMTP_USER e SMTP_PASS).',
      });
    }
    if (msg === 'SMS_NAO_CONFIGURADO') {
      return res.status(503).json({
        detail: 'Serviço de envio de SMS não configurado no servidor. A verificação por SMS é opcional; configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN e TWILIO_FROM ou SMS_API_URL e SMS_API_KEY para a activar.',
      });
    }
    console.error(`Erro ao enviar código ${canal} para ${destinoNormalizado}:`, err);
    return res.status(502).json({
      detail: `Não foi possível enviar o código por ${canal === 'email' ? 'e-mail' : 'SMS'}. Verifique o endereço informado e a ligação do provedor.`,
    });
  }

  // Invalidar códigos anteriores para o mesmo canal/destino antes de guardar o novo
  for (const c of store.codigosPreRegisto) {
    if (c.tipo === canal && c.destino === destinoNormalizado && !c.usado) {
      c.usado = true;
      await dbUpdateCodigoPreRegisto(c.id, { usado: true });
    }
  }

  const novoPreCodigo = await dbCreateCodigoPreRegisto(
    {
      tipo: canal,
      destino: destinoNormalizado,
      codigo_hash: hashOtp(codigo),
      expira_em: Date.now() + 15 * 60 * 1000,
      tentativas: 0,
      verificado: false,
      usado: false,
    },
    store.genId('preCodigo')
  );
  store.codigosPreRegisto.push(novoPreCodigo);

  return res.json({
    mensagem: canal === 'email'
      ? `Código de verificação enviado para ${destinoNormalizado}.`
      : `Código SMS enviado para +${destinoNormalizado}.`,
    tipo: canal,
  });
});

app.get('/api/v1/auth/config-verificacao', (_req, res) => res.json({ sms_obrigatorio: smsObrigatorio(), email_obrigatorio: true }));

app.post('/api/v1/auth/verificar-codigo-registo', async (req, res) => {
  const { telefone, codigo_sms, email, codigo_email } = req.body || {};

  const emailNorm = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
    return res.status(422).json({ campo: 'email', detail: 'Endereço de e-mail inválido.' });
  }

  let validacao;
  if (smsObrigatorio()) {
    let telNorm = '';
    try { telNorm = normalizarTelefoneAngola(String(telefone || '')); }
    catch { return res.status(422).json({ campo: 'sms', detail: 'Número de telefone inválido.' }); }
    validacao = await validarParCodigosPreRegisto(telNorm, String(codigo_sms || '').trim(), emailNorm, String(codigo_email || '').trim());
  } else {
    const emailResult = await validarEmailPreRegisto(emailNorm, String(codigo_email || '').trim(), true);
    if (!emailResult.ok) return res.status(emailResult.status).json({ campo: 'email', detail: emailResult.detail });
    validacao = { ok: true as const, emailEntry: emailResult.entry, smsEntry: null };
  }

  if (!validacao.ok) {
    return res.status(validacao.status).json({
      campo: validacao.campo,
      detail: validacao.detail,
    });
  }

  validacao.emailEntry.verificado = true;
  validacao.emailEntry.expira_em = Date.now() + 30 * 60 * 1000;
  const updates = [dbUpdateCodigoPreRegisto(validacao.emailEntry.id, { verificado: true, expira_em: validacao.emailEntry.expira_em })];
  if (validacao.smsEntry) { validacao.smsEntry.verificado = true; validacao.smsEntry.expira_em = validacao.emailEntry.expira_em; updates.push(dbUpdateCodigoPreRegisto(validacao.smsEntry.id, { verificado: true, expira_em: validacao.smsEntry.expira_em })); }
  await Promise.all(updates);

  return res.json({
    validado: true,
    mensagem: validacao.smsEntry ? 'Códigos de telefone e e-mail confirmados com sucesso.' : 'E-mail confirmado com sucesso.',
  });
});

app.post('/api/v1/auth/verificar-codigo', async (req, res) => {
  const { utilizador_id, codigo, tipo } = req.body || {};
  const entry = store.codigosVerificacao.find(
    (c) =>
      c.utilizador_id === Number(utilizador_id) &&
      c.codigo === String(codigo) &&
      c.tipo === tipo &&
      !c.usado &&
      c.expira_em > Date.now()
  );
  if (!entry) return res.status(400).json({ detail: 'Codigo invalido ou expirado' });
  entry.usado = true;
  await dbUpdateCodigoVerificacao(entry.id, { usado: true });
  const user = store.utilizadores.find((u) => u.id === Number(utilizador_id));
  if (user) {
    if (tipo === 'email') user.email_verificado = true;
    if (tipo === 'telefone') user.telefone_verificado = true;
    await dbUpdateUtilizador(user.id, {
      email_verificado: user.email_verificado,
      telefone_verificado: user.telefone_verificado,
    });
  }
  return res.json({ mensagem: 'Verificacao concluida com sucesso' });
});

app.get('/api/v1/auth/me', authMiddleware, (req: AuthRequest, res) => {
  return res.json(serializeUser(req.user!));
});

app.delete('/api/v1/auth/me', authMiddleware, async (req: AuthRequest, res) => {
  const user = req.user!;
  const senha = String(req.body?.senha || '');
  if (!bcrypt.compareSync(senha, user.senha_hash)) return res.status(400).json({ mensagem: 'A palavra-passe actual está incorrecta.' });
  if (user.tipo_utilizador === 'admin') return res.status(403).json({ mensagem: 'Contas de administrador não podem ser eliminadas por esta via.' });
  try {
    if (hasSqlConfig()) await dbDeleteOwnAccount(user.id);
    const sellerIds = new Set(store.perfisVendedor.filter(p => p.utilizador_id === user.id).map(p => p.id));
    const productIds = new Set(store.produtos.filter(p => sellerIds.has(p.vendedor_id)).map(p => p.id));
    const serviceIds = new Set(store.servicos.filter(p => sellerIds.has(p.vendedor_id)).map(p => p.id));
    const homeIds = new Set(store.imoveis.filter(p => sellerIds.has(p.vendedor_id)).map(p => p.id));
    store.utilizadores = store.utilizadores.filter(u => u.id !== user.id);
    store.enderecos = store.enderecos.filter(x => x.utilizador_id !== user.id);
    store.perfisVendedor = store.perfisVendedor.filter(x => !sellerIds.has(x.id));
    store.produtos = store.produtos.filter(x => !productIds.has(x.id));
    store.servicos = store.servicos.filter(x => !serviceIds.has(x.id));
    store.imoveis = store.imoveis.filter(x => !homeIds.has(x.id));
    store.pedidos = store.pedidos.filter(x => x.comprador_id !== user.id);
    store.pedidosServico = store.pedidosServico.filter(x => x.comprador_id !== user.id && !serviceIds.has(x.servico_id));
    store.avaliacoes = store.avaliacoes.filter(x => x.avaliador_id !== user.id && !sellerIds.has(x.vendedor_id));
    store.notificacoes = store.notificacoes.filter(x => x.utilizador_id !== user.id);
    store.pedidosPromocao = store.pedidosPromocao.filter(x => !sellerIds.has(x.vendedor_id));
    store.codigosVerificacao = store.codigosVerificacao.filter(x => x.utilizador_id !== user.id);
    store.propostasImovel = store.propostasImovel.filter(x => x.comprador_id !== user.id && !homeIds.has(x.imovel_id));
    store.lojasEmpresa = store.lojasEmpresa.filter(x => !sellerIds.has(x.empresa_id));
    store.funcionariosEmpresa = store.funcionariosEmpresa.filter(x => !sellerIds.has(x.empresa_id));
    store.empresaMembros = store.empresaMembros.filter(x => x.utilizador_id !== user.id && !sellerIds.has(x.empresa_id));
    const conversations = new Set(store.conversasChat.filter(x => x.comprador_id === user.id || sellerIds.has(x.vendedor_id)).map(x => x.id));
    store.conversasChat = store.conversasChat.filter(x => !conversations.has(x.id));
    store.mensagensChat = store.mensagensChat.filter(x => x.remetente_utilizador_id !== user.id && !conversations.has(x.conversa_id));
    return res.status(200).json({ mensagem: 'A conta foi eliminada com sucesso.' });
  } catch (error) {
    if (error instanceof Error && error.message === 'CONTA_COM_PEDIDOS_DE_TERCEIROS') return res.status(409).json({ mensagem: 'A conta não pode ser eliminada porque existem pedidos de compradores associados aos seus anúncios.' });
    console.error('Falha ao eliminar conta do utilizador.');
    return res.status(500).json({ mensagem: 'Não foi possível eliminar a conta neste momento.' });
  }
});

const recoveryGeneric = { mensagem: 'Se a conta existir, foi enviado um código de recuperação.' };
app.post('/api/v1/auth/recuperar-senha', async (req, res) => {
  const { identificador } = req.body || {};
  const started = Date.now();
  const ipWait = await rateLimitWait(`reset-ip:${req.ip}`, 20, 60 * 60 * 1000);
  if (ipWait) { res.setHeader('Retry-After', String(ipWait)); return res.status(429).json({ detail: `Muitas tentativas. Tente novamente dentro de ${ipWait} segundos.` }); }
  const ident = String(identificador || '').trim().toLowerCase();
  const destWait = ident ? await rateLimitWait(`reset-dest:${ident}`, 3, 10 * 60 * 1000, 60 * 1000) : 0;
  if (!destWait) {
    try {
      const user = store.utilizadores.find((u) => u.email.toLowerCase() === ident || u.numero_telefone === ident);
      if (user) {
        for (const c of store.codigosVerificacao) if (c.utilizador_id === user.id && c.tipo === 'reset_senha' && !c.usado) { c.usado = true; await dbUpdateCodigoVerificacao(c.id, { usado: true }); }
        const codigo = gerarOtp();
        const novoCodigo = await dbCreateCodigoVerificacao({ utilizador_id: user.id, codigo: hashOtp(codigo), tipo: 'reset_senha', expira_em: Date.now() + 30 * 60 * 1000, usado: false, tentativas: 0 }, store.genId('codigo'));
        store.codigosVerificacao.push(novoCodigo);
        try { await enviarEmailRecuperacaoSenha(user.email, codigo); }
        catch (err) { novoCodigo.usado = true; await dbUpdateCodigoVerificacao(novoCodigo.id, { usado: true }); console.error('Falha no envio do email de recuperação de senha.'); }
      }
    } catch { console.error('Falha ao processar pedido de recuperação de senha.'); }
  }
  const remaining = 300 - (Date.now() - started);
  if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
  return res.json(recoveryGeneric);
});

app.post('/api/v1/auth/redefinir-senha', async (req, res) => {
  const { identificador, codigo, nova_senha, confirmar_senha } = req.body || {};
  if (!nova_senha || String(nova_senha).length < 8) {
    return res.status(422).json({ detail: 'A senha deve ter pelo menos 8 caracteres' });
  }
  if (confirmar_senha !== undefined && nova_senha !== confirmar_senha) {
    return res.status(422).json({ detail: 'As senhas nao coincidem' });
  }
  const ident = String(identificador || '').trim().toLowerCase();
  const user = store.utilizadores.find((u) => u.email.toLowerCase() === ident || u.numero_telefone === ident);
  if (!user) return res.status(400).json({ detail: 'Código inválido ou expirado' });
  if (!isAccountActive(user)) {
    return res.status(403).json(buildAccountBlockedPayload(user.email));
  }
  const entry = [...store.codigosVerificacao].reverse().find(
    (c) =>
      c.utilizador_id === user.id &&
      c.tipo === 'reset_senha' &&
      !c.usado &&
      c.expira_em > Date.now()
  );
  if (!entry) return res.status(400).json({ detail: 'Código inválido ou expirado' });

  const resultadoOtp = verificarOtpComTentativas(String(codigo || ''), entry.codigo, entry.tentativas || 0);
  if (!resultadoOtp.valido) {
    entry.tentativas = resultadoOtp.tentativas;
    if (resultadoOtp.bloqueado) entry.usado = true;
    await dbUpdateCodigoVerificacao(entry.id, { tentativas: entry.tentativas, ...(resultadoOtp.bloqueado ? { usado: true } : {}) });
    return res.status(400).json({ detail: 'Código inválido ou expirado' });
  }

  user.senha_hash = bcrypt.hashSync(nova_senha, 8);
  entry.usado = true;
  await Promise.all([
    dbUpdateUtilizador(user.id, { senha_hash: user.senha_hash }),
    dbUpdateCodigoVerificacao(entry.id, { usado: true }),
  ]);
  return res.json({ mensagem: 'Palavra-passe alterada com sucesso!' });
});

app.put('/api/v1/auth/mudar-senha', authMiddleware, async (req: AuthRequest, res) => {
  const { senha_atual, nova_senha } = req.body || {};
  if (!bcrypt.compareSync(String(senha_atual || ''), req.user!.senha_hash)) {
    return res.status(400).json({ detail: 'A palavra-passe atual está incorreta' });
  }
  if (!nova_senha || String(nova_senha).length < 8) {
    return res.status(422).json({ detail: 'A nova senha deve ter pelo menos 8 caracteres' });
  }
  req.user!.senha_hash = bcrypt.hashSync(nova_senha, 8);
  await dbUpdateUtilizador(req.user!.id, { senha_hash: req.user!.senha_hash });
  return res.json({ mensagem: 'Palavra-passe alterada com sucesso!' });
});

// ─────────────────────────── VITRINE / EXPLORAR ───────────────────────────

function normalizarTipoFiltro(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (v === 'produtos' || v === 'produto') return 'produto';
  if (v === 'servicos' || v === 'serviços' || v === 'servico' || v === 'serviço') return 'servico';
  if (v === 'imoveis' || v === 'imóveis' || v === 'imovel' || v === 'imóvel') return 'imovel';
  if (v === 'todos' || v === 'all') return '';
  return v;
}

function pesquisarVitrineHandler(req: Request, res: Response) {
  const q = String(req.query.q || '').trim().toLowerCase();
  const tipo = normalizarTipoFiltro(String(req.query.tipo || ''));
  const latRaw = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
  const lonRaw = req.query.lon !== undefined && req.query.lon !== '' ? Number(req.query.lon) : null;
  const lat = latRaw !== null && Number.isFinite(latRaw) ? latRaw : null;
  const lon = lonRaw !== null && Number.isFinite(lonRaw) ? lonRaw : null;
  const buyerProvincia = req.query.buyer_provincia ? String(req.query.buyer_provincia).trim() : null;
  const buyerMunicipio = req.query.buyer_municipio ? String(req.query.buyer_municipio).trim() : null;
  const minPreco =
    req.query.min_preco !== undefined && req.query.min_preco !== ''
      ? Number(req.query.min_preco)
      : null;
  const maxPreco =
    req.query.max_preco !== undefined && req.query.max_preco !== ''
      ? Number(req.query.max_preco)
      : null;
  const raioMeters = clampRadiusMeters(req.query.raio_m as string | undefined);
  const limit = req.query.limit ? Math.min(200, Math.max(1, Number(req.query.limit))) : 100;

  const resultados: Array<{
    id: number;
    tipo: 'produto' | 'servico' | 'imovel';
    nome: string;
    descricao: string | null;
    preco: number;
    avaliacao_media: number;
    vendedor_id: number;
    vendedor_nome: string | null;
    tipo_vendedor: 'individual' | 'empresa';
    vendedor_municipio: string | null;
    vendedor_provincia: string | null;
    imagem_url: string | null;
    categoria: string | null;
    duracao_estimada?: string | null;
    disponivel_online?: boolean;
    disponivel_presencial?: boolean;
    raio_atuacao_km?: number | null;
    em_area_atendimento?: boolean;
    finalidade?: 'venda' | 'aluguer' | null;
    area_m2?: number | null;
    quartos?: number | null;
    tipologia?: string | null;
    endereco_completo?: string | null;
    ocultar_localizacao: boolean;
    pode_exibir_no_mapa: boolean;
    latitude: number | null;
    longitude: number | null;
    localizacao_resumo: string;
    distancia_km: number | null;
    distancia_m: number | null;
  }> = [];

  if (!tipo || tipo === 'produto') {
    for (const p of store.produtos) {
      if (!p.ativo) continue;
      const loja = store.perfisVendedor.find((v) => v.id === p.vendedor_id);
      const tipoVendedor = loja?.tipo_vendedor === 'empresa' ? 'empresa' : 'individual';
      const dono = donoByLoja(p.vendedor_id);
      if (!isListingOwnerActive(loja, dono)) continue;
      const end = dono ? store.enderecos.find((e) => e.utilizador_id === dono.id) : undefined;
      const cat = store.categorias.find((c) => c.id === p.categoria_id);

      const companyStores =
        tipoVendedor === 'empresa'
          ? store.lojasEmpresa.filter((l) => l.empresa_id === loja!.id && l.ativo)
          : [];
      const branchRes =
        tipoVendedor === 'empresa' && companyStores.length > 0
          ? resolveProductStoreBranches(p, companyStores, lat, lon)
          : null;

      // Escolher a filial em stock mais próxima (dentro do raio ativo quando aplicável)
      let chosenBranch = branchRes?.primaryBranch || null;
      if (branchRes && branchRes.inStockBranches.length > 0 && raioMeters !== null && lat !== null && lon !== null) {
        const insideBranch = branchRes.inStockBranches.find(
          (b) => b.distancia_metros !== null && b.distancia_metros <= raioMeters
        );
        if (insideBranch) chosenBranch = insideBranch;
      }

      const branchGeoTokens = companyStores.flatMap((b) => [b.nome, b.municipio, b.provincia, b.bairro]);
      const textoBusca = [
        p.nome,
        p.descricao,
        cat?.nome,
        loja?.nome_loja,
        tipoVendedor === 'empresa' ? loja?.municipio || end?.municipio : null,
        tipoVendedor === 'empresa' ? loja?.provincia || end?.provincia : null,
        tipoVendedor === 'empresa' ? loja?.bairro || end?.bairro : null,
        ...branchGeoTokens,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (q && !textoBusca.includes(q)) continue;

      const effectivePrice = chosenBranch ? chosenBranch.preco : p.preco;
      if (minPreco !== null && !Number.isNaN(minPreco) && effectivePrice < minPreco) continue;
      if (maxPreco !== null && !Number.isNaN(maxPreco) && effectivePrice > maxPreco) continue;
      if (branchRes && branchRes.isMultiStore && branchRes.totalStock <= 0) continue;

      const itemLat = chosenBranch?.latitude ?? loja?.latitude ?? end?.latitude ?? null;
      const itemLon = chosenBranch?.longitude ?? loja?.longitude ?? end?.longitude ?? null;
      const itemProv = chosenBranch?.provincia ?? loja?.provincia ?? end?.provincia ?? null;
      const itemMun = chosenBranch?.municipio ?? loja?.municipio ?? end?.municipio ?? null;
      const itemBairro = chosenBranch?.bairro ?? loja?.bairro ?? end?.bairro ?? null;
      const itemEndereco = chosenBranch?.endereco ?? loja?.endereco_completo ?? end?.endereco_completo ?? null;

      const geo = evaluateOfferGeoAndPrivacy({
        tipo: 'produto',
        tipoVendedor,
        buyerLat: lat,
        buyerLon: lon,
        buyerProvincia,
        buyerMunicipio,
        searchRadiusMeters: raioMeters,
        itemLat,
        itemLon,
        itemProvincia: itemProv,
        itemMunicipio: itemMun,
        itemBairro,
        itemEndereco,
      });

      if (!geo.included) continue;

      resultados.push({
        id: p.id,
        tipo: 'produto',
        nome: p.nome,
        descricao: p.descricao ?? null,
        preco: effectivePrice,
        avaliacao_media: p.avaliacao_media,
        vendedor_id: p.vendedor_id,
        vendedor_nome: chosenBranch ? `${loja?.nome_loja} · ${chosenBranch.nome_loja}` : (loja?.nome_loja ?? null),
        tipo_vendedor: tipoVendedor,
        vendedor_municipio: geo.publicMunicipio,
        vendedor_provincia: geo.publicProvincia,
        imagem_url: p.imagens[0]?.url ?? null,
        categoria: cat?.nome ?? null,
        disponivel_presencial: tipoVendedor === 'empresa',
        disponivel_online: true,
        ocultar_localizacao: geo.ocultarLocalizacao,
        pode_exibir_no_mapa: geo.podeExibirNoMapa,
        latitude: geo.publicLatitude,
        longitude: geo.publicLongitude,
        endereco_completo: geo.publicEndereco,
        localizacao_resumo:
          tipoVendedor === 'empresa' && branchRes && branchRes.inStockBranches.length > 1
            ? `${chosenBranch?.nome_loja || geo.localizacaoResumo} (+${branchRes.inStockBranches.length - 1} lojas)`
            : geo.localizacaoResumo,
        distancia_km: geo.distanciaKm,
        distancia_m: geo.distanciaMetros,
      });
    }
  }

  if (!tipo || tipo === 'servico') {
    for (const s of store.servicos) {
      if (!s.ativo) continue;
      const loja = store.perfisVendedor.find((v) => v.id === s.vendedor_id);
      const tipoVendedor = loja?.tipo_vendedor === 'empresa' ? 'empresa' : 'individual';
      const dono = donoByLoja(s.vendedor_id);
      if (!isListingOwnerActive(loja, dono)) continue;
      const end = dono ? store.enderecos.find((e) => e.utilizador_id === dono.id) : undefined;
      const cat = store.categorias.find((c) => c.id === s.categoria_id);
      const locaisTexto = Array.isArray(s.locais_prestacao)
        ? s.locais_prestacao.flatMap((l) => [l.provincia, l.municipio]).filter(Boolean).join(' ')
        : '';
      const textoBusca = [
        s.nome,
        s.descricao,
        cat?.nome,
        loja?.nome_loja,
        tipoVendedor === 'empresa' ? end?.municipio : null,
        tipoVendedor === 'empresa' ? end?.provincia : null,
        locaisTexto,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (q && !textoBusca.includes(q)) continue;
      if (minPreco !== null && !Number.isNaN(minPreco) && s.preco_base < minPreco) continue;
      if (maxPreco !== null && !Number.isNaN(maxPreco) && s.preco_base > maxPreco) continue;

      const geo = evaluateOfferGeoAndPrivacy({
        tipo: 'servico',
        tipoVendedor,
        buyerLat: lat,
        buyerLon: lon,
        buyerProvincia,
        buyerMunicipio,
        searchRadiusMeters: raioMeters,
        itemLat: end?.latitude ?? null,
        itemLon: end?.longitude ?? null,
        itemProvincia: end?.provincia ?? null,
        itemMunicipio: end?.municipio ?? null,
        itemBairro: end?.bairro ?? null,
        itemEndereco: end?.endereco_completo ?? null,
        serviceRaioAtuacaoKm: s.raio_atuacao_km ?? null,
        serviceLocaisPrestacao: s.locais_prestacao ?? null,
      });

      if (!geo.included) continue;

      resultados.push({
        id: s.id,
        tipo: 'servico',
        nome: s.nome,
        descricao: s.descricao ?? null,
        preco: s.preco_base,
        avaliacao_media: s.avaliacao_media,
        vendedor_id: s.vendedor_id,
        vendedor_nome: loja?.nome_loja ?? null,
        tipo_vendedor: tipoVendedor,
        vendedor_municipio: geo.publicMunicipio,
        vendedor_provincia: geo.publicProvincia,
        imagem_url: s.imagens[0]?.url ?? null,
        categoria: cat?.nome ?? null,
        duracao_estimada: s.duracao_estimada ?? null,
        disponivel_online: s.disponivel_online,
        disponivel_presencial: s.disponivel_presencial,
        raio_atuacao_km: s.raio_atuacao_km ?? null,
        em_area_atendimento: geo.emAreaAtendimento,
        ocultar_localizacao: geo.ocultarLocalizacao,
        pode_exibir_no_mapa: geo.podeExibirNoMapa,
        latitude: geo.publicLatitude,
        longitude: geo.publicLongitude,
        endereco_completo: geo.publicEndereco,
        localizacao_resumo: geo.localizacaoResumo,
        distancia_km: geo.distanciaKm,
        distancia_m: geo.distanciaMetros,
      });
    }
  }

  if (!tipo || tipo === 'imovel') {
    for (const im of store.imoveis) {
      if (!im.ativo) continue;
      const loja = store.perfisVendedor.find((v) => v.id === im.vendedor_id);
      const tipoVendedor = loja?.tipo_vendedor === 'empresa' ? 'empresa' : 'individual';
      const dono = donoByLoja(im.vendedor_id);
      if (!isListingOwnerActive(loja, dono)) continue;
      const end = dono ? store.enderecos.find((e) => e.utilizador_id === dono.id) : undefined;
      const textoBusca = [
        im.titulo,
        im.descricao,
        im.tipo_imovel,
        im.finalidade,
        im.tipologia,
        im.municipio,
        im.provincia,
        im.bairro,
        im.endereco_completo,
        loja?.nome_loja,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (q && !textoBusca.includes(q)) continue;
      if (minPreco !== null && !Number.isNaN(minPreco) && im.preco < minPreco) continue;
      if (maxPreco !== null && !Number.isNaN(maxPreco) && im.preco > maxPreco) continue;

      const geo = evaluateOfferGeoAndPrivacy({
        tipo: 'imovel',
        tipoVendedor,
        buyerLat: lat,
        buyerLon: lon,
        buyerProvincia,
        buyerMunicipio,
        searchRadiusMeters: raioMeters,
        itemLat: im.latitude ?? end?.latitude ?? null,
        itemLon: im.longitude ?? end?.longitude ?? null,
        itemProvincia: im.provincia ?? end?.provincia ?? null,
        itemMunicipio: im.municipio ?? end?.municipio ?? null,
        itemBairro: im.bairro ?? end?.bairro ?? null,
        itemEndereco: im.endereco_completo ?? null,
      });

      if (!geo.included) continue;

      resultados.push({
        id: im.id,
        tipo: 'imovel',
        nome: im.titulo,
        descricao: im.descricao ?? null,
        preco: im.preco,
        avaliacao_media: im.avaliacao_media,
        vendedor_id: im.vendedor_id,
        vendedor_nome: loja?.nome_loja ?? null,
        tipo_vendedor: tipoVendedor,
        vendedor_municipio: geo.publicMunicipio,
        vendedor_provincia: geo.publicProvincia,
        imagem_url: im.imagens[0]?.url ?? null,
        categoria: im.tipo_imovel || 'Imóvel',
        finalidade: im.finalidade,
        area_m2: im.area_m2 ?? null,
        quartos: im.quartos ?? null,
        tipologia: im.tipologia ?? null,
        disponivel_presencial: true,
        disponivel_online: false,
        ocultar_localizacao: false,
        pode_exibir_no_mapa: geo.podeExibirNoMapa,
        latitude: geo.publicLatitude,
        longitude: geo.publicLongitude,
        endereco_completo: geo.publicEndereco,
        localizacao_resumo: geo.localizacaoResumo,
        distancia_km: geo.distanciaKm,
        distancia_m: geo.distanciaMetros,
      });
    }
  }

  resultados.sort((a, b) => {
    const da = a.distancia_km ?? Number.POSITIVE_INFINITY;
    const db = b.distancia_km ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return b.avaliacao_media - a.avaliacao_media;
  });

  res.json(resultados.slice(0, limit));
}

app.get('/api/v1/vitrine/pesquisa', pesquisarVitrineHandler);
app.get('/api/v1/explorar/pesquisa', pesquisarVitrineHandler);

// ─────────────────────────── PRODUTOS ───────────────────────────

app.get('/api/v1/produtos', (req, res) => {
  const skip = Number(req.query.skip || 0);
  const limit = Number(req.query.limit || 20);
  const categoriaId = req.query.categoria_id ? Number(req.query.categoria_id) : null;
  const vendedorId = req.query.vendedor_id ? Number(req.query.vendedor_id) : null;
  const q = String(req.query.q || '').trim().toLowerCase();
  const ordenar = String(req.query.ordenar || '');

  let list = store.produtos.filter((p) => {
    if (!p.ativo) return false;
    const loja = store.perfisVendedor.find((v) => v.id === p.vendedor_id);
    const dono = donoByLoja(p.vendedor_id);
    return isListingOwnerActive(loja, dono);
  });
  if (categoriaId) list = list.filter((p) => p.categoria_id === categoriaId);
  if (vendedorId) list = list.filter((p) => p.vendedor_id === vendedorId);
  if (q) {
    list = list.filter(
      (p) => p.nome.toLowerCase().includes(q) || (p.descricao || '').toLowerCase().includes(q)
    );
  }
  if (ordenar === 'preco_asc') list.sort((a, b) => a.preco - b.preco);
  else if (ordenar === 'preco_desc') list.sort((a, b) => b.preco - a.preco);
  else if (ordenar === 'avaliacao') list.sort((a, b) => b.avaliacao_media - a.avaliacao_media);
  else list.sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  res.json(list.slice(skip, skip + limit).map((p) => serializeProduto(p)));
});

app.get('/api/v1/produtos/:id', (req, res) => {
  const p = store.produtos.find((item) => item.id === Number(req.params.id) && item.ativo);
  if (!p) return res.status(404).json({ detail: 'Produto não encontrado' });
  const latRaw = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
  const lonRaw = req.query.lon !== undefined && req.query.lon !== '' ? Number(req.query.lon) : null;
  const buyerLat = latRaw !== null && Number.isFinite(latRaw) ? latRaw : null;
  const buyerLon = lonRaw !== null && Number.isFinite(lonRaw) ? lonRaw : null;
  return res.json(serializeProduto(p, buyerLat, buyerLon));
});

app.post('/api/v1/produtos/:id/contacto', async (req, res) => {
  const p = store.produtos.find((item) => item.id === Number(req.params.id) && item.ativo);
  if (!p) return res.status(404).json({ detail: 'Produto não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === p.vendedor_id);
  const dono = loja ? store.utilizadores.find((u) => u.id === loja.utilizador_id) : undefined;
  if (!loja || !dono) return res.status(404).json({ detail: 'Vendedor não encontrado' });

  let senderName = String(req.body?.nome || '').trim();
  let senderPhone = String(req.body?.telefone || '').trim();
  let authUser: Utilizador | undefined;
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.slice(7), JWT_SECRET) as { sub: string };
      const u = store.utilizadores.find((item) => item.id === Number(decoded.sub) && item.ativo);
      if (u) {
        authUser = u;
        if (!senderName) senderName = u.nome_completo;
        if (!senderPhone) senderPhone = u.numero_telefone;
      }
    } catch {
      // ignore invalid optional token
    }
  }

  const rawTipo = String(req.body?.tipo_solicitacao || 'mensagem').trim().toLowerCase();
  const tipoSolicitacao: TipoSolicitacaoContacto =
    rawTipo === 'entrega' ? 'entrega' : rawTipo === 'recolha' ? 'recolha' : 'mensagem';
  const lojaSelecionadaId = req.body?.loja_id ? Number(req.body.loja_id) : null;
  const lojaSelecionada =
    lojaSelecionadaId && loja.tipo_vendedor === 'empresa'
      ? store.lojasEmpresa.find((l) => l.id === lojaSelecionadaId && l.empresa_id === loja.id)
      : undefined;

  const built = buildAcquisitionRequestMessage({
    tipo_solicitacao: tipoSolicitacao,
    produtoNome: p.nome,
    endereco_entrega: req.body?.endereco_entrega ?? null,
    ponto_referencia: req.body?.ponto_referencia ?? null,
    ponto_encontro: req.body?.ponto_encontro ?? null,
    data_hora_sugerida: req.body?.data_hora_sugerida ?? null,
    loja_nome: lojaSelecionada?.nome ?? null,
    mensagem: req.body?.mensagem ?? null,
  });
  const remetenteLabel = [senderName || 'Cliente ByClick', senderPhone].filter(Boolean).join(' · ');
  const notifTipo =
    tipoSolicitacao === 'entrega'
      ? 'solicitacao_entrega'
      : tipoSolicitacao === 'recolha'
        ? 'ponto_encontro'
        : 'contacto_produto';

  const now = new Date().toISOString();
  const notif = await dbCreateNotificacao(
    {
      utilizador_id: dono.id,
      titulo: built.titulo,
      mensagem: `${remetenteLabel}: ${built.corpo}`,
      lida: false,
      tipo: notifTipo,
      criado_em: now,
    },
    store.genId('notificacao')
  );
  store.notificacoes.push(notif);

  let conversaId: number | null = null;
  if (authUser) {
    const modalidadeResumo =
      tipoSolicitacao === 'entrega'
        ? `Entrega ao domicílio • ${loja.municipio || loja.provincia || 'Luanda'}`
        : tipoSolicitacao === 'recolha'
          ? `${lojaSelecionada ? `Recolha em loja • ${lojaSelecionada.nome}` : 'Ponto de Encontro'}`
          : `${loja.nome_loja}`;

    let conv = store.conversasChat.find(
      (c) =>
        c.comprador_id === authUser!.id &&
        c.vendedor_id === loja.id &&
        c.categoria === 'produto' &&
        c.anuncio_id === p.id
    );

    const cardPayload = buildCardMetadataForProdutoContacto({
      tipo_solicitacao: tipoSolicitacao,
      endereco_entrega: req.body?.endereco_entrega ?? null,
      ponto_referencia: req.body?.ponto_referencia ?? null,
      ponto_encontro: req.body?.ponto_encontro ?? null,
      data_hora_sugerida: req.body?.data_hora_sugerida ?? null,
      loja_nome: lojaSelecionada?.nome ?? null,
      mensagem: req.body?.mensagem ?? null,
    });

    if (!conv) {
      const precoEfetivo = p.preco_promocional ?? p.preco;
      conv = await dbCreateConversaChat(
        {
          comprador_id: authUser.id,
          vendedor_id: loja.id,
          categoria: 'produto',
          anuncio_id: p.id,
          titulo_anuncio: p.nome,
          preco_resumo: `Kz ${Math.round(precoEfetivo).toLocaleString('pt-AO')}`,
          modalidade_resumo: modalidadeResumo,
          imagem_anuncio_url: p.imagens?.[0]?.url || '/imagens/demo/phone.jpg',
          ultima_mensagem: cardPayload.texto,
          ultima_mensagem_em: now,
          nao_lidas_comprador: 0,
          nao_lidas_vendedor: 1,
          criado_em: now,
        },
        store.genId('conversaChat')
      );
      store.conversasChat.push(conv);
    } else {
      conv.ultima_mensagem = cardPayload.texto;
      conv.ultima_mensagem_em = now;
      conv.nao_lidas_vendedor += 1;
      await dbUpdateConversaChat(conv.id, {
        ultima_mensagem: conv.ultima_mensagem,
        ultima_mensagem_em: conv.ultima_mensagem_em,
        nao_lidas_vendedor: conv.nao_lidas_vendedor,
      });
    }

    const msg = await dbCreateMensagemChat(
      {
        conversa_id: conv.id,
        remetente_utilizador_id: authUser.id,
        remetente_papel: 'comprador',
        tipo_mensagem: cardPayload.tipo_mensagem,
        texto: cardPayload.texto,
        card_meta: cardPayload.card_meta,
        criado_em: now,
      },
      store.genId('mensagemChat')
    );
    store.mensagensChat.push(msg);
    conversaId = conv.id;
  }

  return res.status(201).json({
    id: notif.id,
    conversa_id: conversaId,
    tipo_solicitacao: tipoSolicitacao,
    vendedor_nome: loja.nome_loja,
    loja_nome: lojaSelecionada?.nome ?? null,
    mensagem:
      tipoSolicitacao === 'entrega'
        ? `Pedido de entrega enviado! ${loja.nome_loja} recebeu o seu endereço e entrará em contacto.`
        : tipoSolicitacao === 'recolha'
          ? `Proposta de ponto de encontro enviada! ${loja.nome_loja} recebeu a sua sugestão.`
          : `Mensagem enviada! ${loja.nome_loja} recebeu a sua solicitação.`,
  });
});

function resolveCatalogWriteProfile(
  req: AuthRequest,
  requestedEmpresaId?: number | null
):
  | { ok: true; perfil: PerfilVendedor; isCompany: boolean }
  | { ok: false; status: number; detail: string } {
  if (requestedEmpresaId && Number.isFinite(Number(requestedEmpresaId))) {
    const ctx = resolveCompanyContext(req.user!.id, Number(requestedEmpresaId), 'manage_catalog');
    if (!ctx.ok) return ctx;
    return { ok: true, perfil: ctx.empresa, isCompany: true };
  }
  const indiv = getIndividualProfile(req.user!.id);
  if (indiv) return { ok: true, perfil: indiv, isCompany: false };
  const companies = getUserCompanyAccessList(req.user!.id);
  if (companies.length > 0 && req.body?.contexto !== 'individual') {
    const ctx = resolveCompanyContext(req.user!.id, companies[0].empresa.id, 'manage_catalog');
    if (!ctx.ok) return ctx;
    return { ok: true, perfil: ctx.empresa, isCompany: true };
  }
  return { ok: false, status: 403, detail: 'Precisa de ter uma conta de anunciante ativa para publicar anúncios.' };
}

app.post('/api/v1/produtos', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const resolved = resolveCatalogWriteProfile(req, d.empresa_id ? Number(d.empresa_id) : null);
  if (!resolved.ok) return res.status(resolved.status).json({ detail: resolved.detail });
  const loja = resolved.perfil;

  if (!d.nome || !(Number(d.preco) > 0)) {
    return res.status(422).json({ detail: 'Nome e preço positivo são obrigatórios' });
  }

  const isEmpresa = loja.tipo_vendedor === 'empresa';
  const condicoes = normalizeProductAcquisition(d, {
    isEmpresa,
    defaultZone: [loja.municipio, loja.provincia].filter(Boolean).join(', ') || null,
  });
  const condValidation = validateProductAcquisition(condicoes, true);
  if (!condValidation.ok) {
    return res.status(422).json({ detail: condValidation.detail });
  }

  let lojasStock = null;
  let totalStock = d.stock !== undefined ? Math.max(0, Math.round(Number(d.stock))) : 0;
  if (isEmpresa && Array.isArray(d.lojas_stock)) {
    const validIds = store.lojasEmpresa.filter((l) => l.empresa_id === loja.id && l.ativo).map((l) => l.id);
    lojasStock = normalizeProductStoreStocks(d.lojas_stock, validIds, Number(d.preco));
    totalStock = computeTotalProductStock(lojasStock, totalStock);
  }

  try {
    const produto = await dbCreateProduto(
      {
        vendedor_id: loja.id,
        categoria_id: d.categoria_id ? Number(d.categoria_id) : null,
        nome: d.nome,
        descricao: d.descricao ?? null,
        preco: Number(d.preco),
        preco_promocional: d.preco_promocional ? Number(d.preco_promocional) : null,
        stock: totalStock,
        sku: d.sku ?? null,
        ativo: true,
        destaque: false,
        avaliacao_media: 0,
        total_avaliacoes: 0,
        criado_em: new Date().toISOString(),
        imagens: d.imagem
          ? [{ id: store.genId('imagem'), url: await saveBase64Image(d.imagem, `produtos/${loja.id}`, 'capa'), principal: true, ordem: 0 }]
          : [],
        lojas_stock: lojasStock,
        ...condicoes,
      },
      store.genId('produto')
    );
    store.produtos.push(produto);
    return res.status(201).json(serializeProduto(produto));
  } catch (err) {
    console.error('Erro ao criar produto:', err);
    return res.status(500).json({ detail: 'Erro ao guardar produto na base de dados.' });
  }
});

app.put('/api/v1/produtos/:id', authMiddleware, async (req: AuthRequest, res) => {
  const produto = store.produtos.find((p) => p.id === Number(req.params.id) && p.ativo);
  if (!produto) return res.status(404).json({ detail: 'Produto não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === produto.vendedor_id);
  if (!loja) return res.status(404).json({ detail: 'Loja associada não encontrada' });

  let canFullEdit = loja.utilizador_id === req.user!.id;
  let companyMember: EmpresaMembro | null = null;
  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'view_company');
    if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
    companyMember = ctx.member;
    canFullEdit = canPerformCompanyAction(ctx.member, 'manage_catalog');
  }

  const d = req.body || {};
  if (!canFullEdit && loja.tipo_vendedor === 'empresa' && companyMember) {
    if (!Array.isArray(d.lojas_stock)) {
      return res.status(403).json({ detail: 'Apenas pode atualizar o stock das suas lojas atribuídas.' });
    }
    const existing = Array.isArray(produto.lojas_stock) ? [...produto.lojas_stock] : [];
    const allowedIds = companyMember.lojas_ids || [];
    for (const item of d.lojas_stock) {
      const lid = Number(item?.loja_id);
      if (!canPerformCompanyAction(companyMember, 'manage_store_stock', lid)) {
        return res.status(403).json({ detail: 'Sem permissão para alterar o stock de uma das lojas indicadas.' });
      }
      if (!allowedIds.includes(lid)) continue;
      const idx = existing.findIndex((x) => x.loja_id === lid);
      const updated = {
        loja_id: lid,
        disponivel: item.disponivel !== false,
        stock: Math.max(0, Math.round(Number(item.stock || 0))),
        preco_loja: item.preco_loja ? Number(item.preco_loja) : null,
      };
      if (idx >= 0) existing[idx] = updated;
      else existing.push(updated);
    }
    produto.lojas_stock = existing;
    produto.stock = computeTotalProductStock(existing, produto.stock);
    await dbUpdateProduto(produto.id, { lojas_stock: produto.lojas_stock, stock: produto.stock });
    return res.json(serializeProduto(produto));
  }

  if (!canFullEdit) return res.status(403).json({ detail: 'Sem permissão para editar este produto' });

  if (d.nome !== undefined) produto.nome = d.nome;
  if (d.descricao !== undefined) produto.descricao = d.descricao;
  if (d.preco !== undefined) produto.preco = Number(d.preco);
  if (d.preco_promocional !== undefined) produto.preco_promocional = d.preco_promocional ? Number(d.preco_promocional) : null;
  if (d.stock !== undefined) produto.stock = Number(d.stock);
  if (d.categoria_id !== undefined) produto.categoria_id = d.categoria_id ? Number(d.categoria_id) : null;

  const isEmpresa = loja.tipo_vendedor === 'empresa';
  const mergedAcquisition = normalizeProductAcquisition(
    {
      condicao: d.condicao ?? produto.condicao,
      estado_disponibilidade: d.estado_disponibilidade ?? produto.estado_disponibilidade,
      entrega_disponivel: d.entrega_disponivel ?? produto.entrega_disponivel,
      entrega_gratuita: d.entrega_gratuita ?? produto.entrega_gratuita,
      taxa_entrega: d.taxa_entrega !== undefined ? d.taxa_entrega : produto.taxa_entrega,
      zonas_entrega: d.zonas_entrega !== undefined ? d.zonas_entrega : produto.zonas_entrega,
      aceita_estafeta: d.aceita_estafeta ?? produto.aceita_estafeta,
      recolha_disponivel: d.recolha_disponivel ?? produto.recolha_disponivel,
      zona_preferencial: d.zona_preferencial !== undefined ? d.zona_preferencial : produto.zona_preferencial,
      ponto_encontro_fixo: d.ponto_encontro_fixo !== undefined ? d.ponto_encontro_fixo : produto.ponto_encontro_fixo,
      localizacao_publica: d.localizacao_publica !== undefined ? d.localizacao_publica : produto.localizacao_publica,
      stock: produto.stock,
    },
    {
      isEmpresa,
      defaultZone: [loja.municipio, loja.provincia].filter(Boolean).join(', ') || null,
    }
  );
  const condValidation = validateProductAcquisition(mergedAcquisition, true);
  if (!condValidation.ok) {
    return res.status(422).json({ detail: condValidation.detail });
  }
  Object.assign(produto, mergedAcquisition);

  if (isEmpresa && Array.isArray(d.lojas_stock)) {
    const validIds = store.lojasEmpresa.filter((l) => l.empresa_id === loja.id && l.ativo).map((l) => l.id);
    produto.lojas_stock = normalizeProductStoreStocks(d.lojas_stock, validIds, produto.preco);
    produto.stock = computeTotalProductStock(produto.lojas_stock, produto.stock);
  }
  if (d.imagem) {
    produto.imagens = [
      { id: store.genId('imagem'), url: await saveBase64Image(d.imagem, `produtos/${loja.id}`, 'capa'), principal: true, ordem: 0 },
    ];
  }
  await dbUpdateProduto(produto.id, {
    nome: produto.nome,
    descricao: produto.descricao,
    preco: produto.preco,
    preco_promocional: produto.preco_promocional,
    stock: produto.stock,
    categoria_id: produto.categoria_id,
    imagens: produto.imagens,
    lojas_stock: produto.lojas_stock ?? null,
    ...mergedAcquisition,
  });
  return res.json(serializeProduto(produto));
});

app.delete('/api/v1/produtos/:id', authMiddleware, async (req: AuthRequest, res) => {
  const produto = store.produtos.find((p) => p.id === Number(req.params.id));
  if (!produto) return res.status(404).json({ detail: 'Produto não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === produto.vendedor_id);
  if (!loja) return res.status(404).json({ detail: 'Loja não encontrada' });
  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'manage_catalog');
    if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  } else if (loja.utilizador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Sem permissão para apagar este produto' });
  }
  produto.ativo = false;
  await dbUpdateProduto(produto.id, { ativo: false });
  return res.status(204).send();
});

// ─────────────────────────── SERVIÇOS ───────────────────────────

app.get('/api/v1/servicos', (req, res) => {
  const skip = Number(req.query.skip || 0);
  const limit = Number(req.query.limit || 20);
  const categoriaId = req.query.categoria_id ? Number(req.query.categoria_id) : null;
  const q = String(req.query.q || '').trim().toLowerCase();
  const ordenar = String(req.query.ordenar || '');

  let list = store.servicos.filter((s) => {
    if (!s.ativo) return false;
    const loja = store.perfisVendedor.find((v) => v.id === s.vendedor_id);
    const dono = donoByLoja(s.vendedor_id);
    return isListingOwnerActive(loja, dono);
  });
  if (categoriaId) list = list.filter((s) => s.categoria_id === categoriaId);
  if (q) {
    list = list.filter(
      (s) => s.nome.toLowerCase().includes(q) || (s.descricao || '').toLowerCase().includes(q)
    );
  }
  if (ordenar === 'preco_asc') list.sort((a, b) => a.preco_base - b.preco_base);
  else if (ordenar === 'preco_desc') list.sort((a, b) => b.preco_base - a.preco_base);
  else if (ordenar === 'avaliacao') list.sort((a, b) => b.avaliacao_media - a.avaliacao_media);
  else list.sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  res.json(list.slice(skip, skip + limit).map(serializeServico));
});

app.get('/api/v1/servicos/:id', (req, res) => {
  const s = store.servicos.find((item) => item.id === Number(req.params.id) && item.ativo);
  if (!s) return res.status(404).json({ detail: 'Serviço não encontrado' });
  return res.json(serializeServico(s));
});

app.post('/api/v1/servicos', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const resolved = resolveCatalogWriteProfile(req, d.empresa_id ? Number(d.empresa_id) : null);
  if (!resolved.ok) return res.status(resolved.status).json({ detail: resolved.detail });
  const loja = resolved.perfil;

  if (loja.tipo_loja === 'produtos') {
    return res.status(403).json({ detail: 'O perfil está configurado apenas para produtos.' });
  }
  if (!d.nome || !(Number(d.preco_base) > 0)) {
    return res.status(422).json({ detail: 'Nome e preço base positivo são obrigatórios' });
  }
  const locaisPrestacao = Array.isArray(d.locais_prestacao)
    ? d.locais_prestacao
        .filter((l: { provincia?: string }) => l && l.provincia)
        .map((l: { provincia: string; municipio?: string | null }) => ({
          provincia: String(l.provincia).trim(),
          municipio: l.municipio ? String(l.municipio).trim() : null,
        }))
    : null;

  const validFuncs = loja.tipo_vendedor === 'empresa'
    ? new Set(store.funcionariosEmpresa.filter((f) => f.empresa_id === loja.id && f.ativo).map((f) => f.id))
    : new Set<number>();
  const funcionariosIds = Array.isArray(d.funcionarios_ids)
    ? d.funcionarios_ids.map(Number).filter((fid: number) => validFuncs.has(fid))
    : null;

  try {
    const servico = await dbCreateServico(
      {
        vendedor_id: loja.id,
        categoria_id: d.categoria_id ? Number(d.categoria_id) : null,
        nome: d.nome,
        descricao: d.descricao ?? null,
        preco_base: Number(d.preco_base),
        duracao_estimada: d.duracao_estimada ?? null,
        raio_atuacao_km: d.raio_atuacao_km ? Number(d.raio_atuacao_km) : null,
        locais_prestacao: locaisPrestacao && locaisPrestacao.length > 0 ? locaisPrestacao : null,
        disponivel_online: Boolean(d.disponivel_online),
        disponivel_presencial: d.disponivel_presencial !== false,
        ativo: true,
        destaque: false,
        avaliacao_media: 0,
        total_avaliacoes: 0,
        criado_em: new Date().toISOString(),
        imagens: d.imagem
          ? [{ id: store.genId('imagem'), url: await saveBase64Image(d.imagem, `servicos/${loja.id}`, 'capa'), principal: true }]
          : [],
        funcionarios_ids: funcionariosIds && funcionariosIds.length > 0 ? funcionariosIds : null,
      },
      store.genId('servico')
    );
    store.servicos.push(servico);
    return res.status(201).json(serializeServico(servico));
  } catch (err) {
    console.error('Erro ao criar serviço:', err);
    return res.status(500).json({ detail: 'Erro ao guardar serviço na base de dados.' });
  }
});

app.put('/api/v1/servicos/:id', authMiddleware, async (req: AuthRequest, res) => {
  const servico = store.servicos.find((s) => s.id === Number(req.params.id) && s.ativo);
  if (!servico) return res.status(404).json({ detail: 'Serviço não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === servico.vendedor_id);
  if (!loja) return res.status(404).json({ detail: 'Perfil associado não encontrado' });

  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'manage_catalog');
    if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  } else if (loja.utilizador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Sem permissão para editar este serviço' });
  }

  const d = req.body || {};
  if (d.nome !== undefined) servico.nome = d.nome;
  if (d.descricao !== undefined) servico.descricao = d.descricao;
  if (d.preco_base !== undefined) servico.preco_base = Number(d.preco_base);
  if (d.duracao_estimada !== undefined) servico.duracao_estimada = d.duracao_estimada;
  if (d.raio_atuacao_km !== undefined) {
    servico.raio_atuacao_km = d.raio_atuacao_km ? Number(d.raio_atuacao_km) : null;
  }
  if (d.locais_prestacao !== undefined) {
    servico.locais_prestacao = Array.isArray(d.locais_prestacao) ? d.locais_prestacao : null;
  }
  if (d.disponivel_online !== undefined) servico.disponivel_online = Boolean(d.disponivel_online);
  if (d.disponivel_presencial !== undefined) servico.disponivel_presencial = Boolean(d.disponivel_presencial);
  if (d.categoria_id !== undefined) servico.categoria_id = d.categoria_id ? Number(d.categoria_id) : null;
  if (loja.tipo_vendedor === 'empresa' && d.funcionarios_ids !== undefined) {
    const validFuncs = new Set(
      store.funcionariosEmpresa.filter((f) => f.empresa_id === loja.id && f.ativo).map((f) => f.id)
    );
    servico.funcionarios_ids = Array.isArray(d.funcionarios_ids)
      ? d.funcionarios_ids.map(Number).filter((fid: number) => validFuncs.has(fid))
      : null;
  }
  if (d.imagem) {
    servico.imagens = [
      { id: store.genId('imagem'), url: await saveBase64Image(d.imagem, `servicos/${loja.id}`, 'capa'), principal: true },
    ];
  }
  await dbUpdateServico(servico.id, {
    nome: servico.nome,
    descricao: servico.descricao,
    preco_base: servico.preco_base,
    duracao_estimada: servico.duracao_estimada,
    raio_atuacao_km: servico.raio_atuacao_km,
    locais_prestacao: servico.locais_prestacao,
    disponivel_online: servico.disponivel_online,
    disponivel_presencial: servico.disponivel_presencial,
    categoria_id: servico.categoria_id,
    imagens: servico.imagens,
    funcionarios_ids: servico.funcionarios_ids ?? null,
  });
  return res.json(serializeServico(servico));
});

app.delete('/api/v1/servicos/:id', authMiddleware, async (req: AuthRequest, res) => {
  const servico = store.servicos.find((s) => s.id === Number(req.params.id));
  if (!servico) return res.status(404).json({ detail: 'Serviço não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === servico.vendedor_id);
  if (!loja) return res.status(404).json({ detail: 'Perfil associado não encontrado' });
  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'manage_catalog');
    if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  } else if (loja.utilizador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Sem permissão para apagar este serviço' });
  }
  servico.ativo = false;
  await dbUpdateServico(servico.id, { ativo: false });
  return res.status(204).send();
});

// ─────────────────────────── VENDEDOR & EMPRESA ───────────────────────────

function buildDashboardStats(vendedorId: number, avaliacaoMedia: number) {
  const prods = store.produtos.filter((p) => p.vendedor_id === vendedorId && p.ativo);
  const servs = store.servicos.filter((s) => s.vendedor_id === vendedorId && s.ativo);
  const imoveis = store.imoveis.filter((i) => i.vendedor_id === vendedorId && i.ativo);

  const catMap = new Map<string, number>();
  for (const p of prods) {
    const c = store.categorias.find((cat) => cat.id === p.categoria_id)?.nome || 'Geral';
    catMap.set(c, (catMap.get(c) || 0) + 1);
  }
  for (const s of servs) {
    const c = store.categorias.find((cat) => cat.id === s.categoria_id)?.nome || 'Serviços';
    catMap.set(c, (catMap.get(c) || 0) + 1);
  }
  if (imoveis.length > 0) {
    catMap.set('Imóveis', (catMap.get('Imóveis') || 0) + imoveis.length);
  }

  const pedidosProd = store.pedidos.filter((p) => p.itens.some((i) => i.vendedor_id === vendedorId));
  const pedidosServ = store.pedidosServico.filter((ps) => {
    const s = store.servicos.find((srv) => srv.id === ps.servico_id);
    return s?.vendedor_id === vendedorId;
  });
  const imovelIds = new Set(imoveis.map((i) => i.id));
  const propostasImov = store.propostasImovel.filter((pr) => imovelIds.has(pr.imovel_id));
  const avaliacoesCount = store.avaliacoes.filter((a) => a.vendedor_id === vendedorId).length;

  const receitaMes =
    pedidosProd
      .filter((p) => p.status_pagamento === 'pago')
      .reduce(
        (acc, p) =>
          acc + p.itens.filter((i) => i.vendedor_id === vendedorId).reduce((a, b) => a + b.subtotal, 0),
        0
      ) +
    pedidosServ.filter((ps) => ps.status_pagamento === 'pago').reduce((acc, ps) => acc + ps.valor_acordado, 0);

  const catLabels = Array.from(catMap.keys());
  const catData = Array.from(catMap.values());
  const totalSolicitacoes = pedidosProd.length + pedidosServ.length + propostasImov.length;

  return {
    produtos_count: prods.length,
    servicos_count: servs.length,
    imoveis_count: imoveis.length,
    anuncios_count: prods.length + servs.length + imoveis.length,
    propostas_imoveis_count: propostasImov.length,
    solicitacoes_count: totalSolicitacoes,
    avaliacoes_count: avaliacoesCount,
    pedidos_mes: pedidosProd.length + pedidosServ.length,
    receita_mes: receitaMes,
    avaliacao_media: avaliacaoMedia || 0,
    total_vendas:
      pedidosProd.filter((p) => p.status === 'entregue').length +
      pedidosServ.filter((ps) => ps.status === 'entregue').length,
    grafico_vendas: [0, 0, 0, 0, 0, 0, 0, 0, receitaMes],
    grafico_pedidos: [0, 0, 0, 0, 0, 0, totalSolicitacoes],
    grafico_categorias: {
      labels: catLabels.length ? catLabels : ['Sem categorias'],
      data: catData.length ? catData : [0],
    },
  };
}

function getVendedorOrders(vendedorId: number, limit = 10, statusFilter?: string) {
  const res: any[] = [];
  for (const p of store.pedidos) {
    if (statusFilter && p.status !== statusFilter) continue;
    const myItems = p.itens.filter((i) => i.vendedor_id === vendedorId);
    if (!myItems.length) continue;
    const comp = store.utilizadores.find((u) => u.id === p.comprador_id);
    res.push({
      id: p.id,
      tipo: 'produto',
      numero_pedido: p.numero_pedido,
      cliente_nome: comp?.nome_completo || 'Cliente',
      valor_total: p.valor_total,
      status: p.status,
      criado_em: p.criado_em,
      atualizado_em: p.atualizado_em,
      itens: myItems.map((item) => {
        const prod = store.produtos.find((pr) => pr.id === item.produto_id);
        return {
          nome_produto: prod?.nome || 'Produto',
          quantidade_comprada: item.quantidade,
          stock_atual: prod?.stock ?? 0,
        };
      }),
    });
  }
  for (const ps of store.pedidosServico) {
    if (statusFilter && ps.status !== statusFilter) continue;
    const serv = store.servicos.find((s) => s.id === ps.servico_id);
    if (!serv || serv.vendedor_id !== vendedorId) continue;
    const comp = store.utilizadores.find((u) => u.id === ps.comprador_id);
    res.push({
      id: ps.id,
      tipo: 'servico',
      numero_pedido: ps.numero_pedido,
      cliente_nome: comp?.nome_completo || 'Cliente',
      valor_total: ps.valor_acordado,
      status: ps.status,
      criado_em: ps.criado_em,
      atualizado_em: ps.atualizado_em,
    });
  }
  res.sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.slice(0, limit);
}

app.get('/api/v1/vendedor/lojas/:vendedorId', (req, res) => {
  const loja = store.perfisVendedor.find((v) => v.id === Number(req.params.vendedorId) && v.ativo);
  if (!loja) return res.status(404).json({ detail: 'Loja não encontrada' });
  const dono = store.utilizadores.find((u) => u.id === loja.utilizador_id);
  const end = store.enderecos.find((e) => e.utilizador_id === loja.utilizador_id);

  const latRaw = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
  const lonRaw = req.query.lon !== undefined && req.query.lon !== '' ? Number(req.query.lon) : null;
  const buyerCoords =
    latRaw !== null && lonRaw !== null && Number.isFinite(latRaw) && Number.isFinite(lonRaw)
      ? { lat: latRaw, lon: lonRaw }
      : null;

  const branches =
    loja.tipo_vendedor === 'empresa'
      ? store.lojasEmpresa
          .filter((l) => l.empresa_id === loja.id && l.ativo)
          .map((l) => ({
            id: l.id,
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
            principal: l.principal,
          }))
      : [];

  const summary = buildStoreProfileSummary(
    {
      id: loja.id,
      nome_loja: loja.nome_loja,
      descricao_loja: loja.descricao_loja ?? null,
      logo_loja_url: loja.logo_loja_url ?? null,
      foto_perfil_url: dono?.foto_perfil_url ?? null,
      tipo_vendedor: loja.tipo_vendedor,
      tipo_loja: loja.tipo_loja,
      verificado: Boolean(loja.verificado),
      avaliacao_media: Number(loja.avaliacao_media || 0),
      total_vendas: Number(loja.total_vendas || 0),
      whatsapp: loja.whatsapp || dono?.numero_telefone || null,
      telefone: loja.telefone_comercial || dono?.numero_telefone || null,
      provincia: loja.provincia ?? end?.provincia ?? null,
      municipio: loja.municipio ?? end?.municipio ?? null,
      bairro: loja.bairro ?? end?.bairro ?? null,
      endereco_completo: loja.endereco_completo ?? null,
      latitude: loja.latitude ?? null,
      longitude: loja.longitude ?? null,
      branches,
    },
    buyerCoords
  );

  const prodIds = new Set(store.produtos.filter((p) => p.vendedor_id === loja.id).map((p) => p.id));
  const servIds = new Set(store.servicos.filter((s) => s.vendedor_id === loja.id).map((s) => s.id));
  const totalAvaliacoes = store.avaliacoes.filter(
    (a) =>
      (a.produto_id && prodIds.has(a.produto_id)) ||
      (a.servico_id && servIds.has(a.servico_id))
  ).length;

  const produtosOffers: StoreOfferItem[] = store.produtos
    .filter((p) => p.vendedor_id === loja.id && p.ativo)
    .map((p) => {
      const conds = normalizeProductAcquisition(p, { isEmpresa: summary.isEmpresa });
      const mod =
        conds.entrega_disponivel && conds.recolha_disponivel
          ? summary.isEmpresa
            ? 'Entrega ou recolha na loja'
            : 'Entrega ou ponto de encontro'
          : conds.entrega_disponivel
            ? 'Entrega ao domicílio'
            : summary.isEmpresa
              ? 'Recolha na loja'
              : 'Ponto de encontro';
      return {
        id: p.id,
        tipo: 'produto',
        nome: p.nome,
        preco: p.preco_promocional ?? p.preco,
        condicao: conds.condicao === 'usado' ? 'Usado' : 'Novo',
        modalidade_resumo: mod,
        imagem_url: p.imagens?.[0]?.url ?? null,
      };
    });

  const servicosOffers: StoreOfferItem[] = store.servicos
    .filter((s) => s.vendedor_id === loja.id && s.ativo)
    .map((s) => ({
      id: s.id,
      tipo: 'servico',
      nome: s.nome,
      preco: s.preco_base,
      condicao: null,
      modalidade_resumo:
        s.disponivel_online && s.disponivel_presencial
          ? 'Online ou presencial'
          : s.disponivel_online
            ? 'Atendimento online'
            : `Presencial em ${summary.safeRegion}`,
      imagem_url: s.imagens?.[0]?.url ?? null,
    }));

  const imoveisOffers: StoreOfferItem[] = store.imoveis
    .filter((im) => im.vendedor_id === loja.id && im.ativo)
    .map((im) => ({
      id: im.id,
      tipo: 'imovel',
      nome: im.titulo,
      preco: im.preco,
      condicao: im.finalidade === 'aluguer' ? 'Arrendamento' : 'Venda',
      finalidade: im.finalidade,
      modalidade_resumo: [im.municipio || im.provincia, 'Visita presencial'].filter(Boolean).join(' • '),
      imagem_url: im.imagens?.[0]?.url ?? null,
    }));

  const ofertas: StoreOfferItem[] = [...produtosOffers, ...servicosOffers, ...imoveisOffers];
  const counts = computeStoreCatalogCounts(ofertas);

  return res.json({
    id: loja.id,
    nome: loja.nome_loja,
    descricao: loja.descricao_loja ?? null,
    logo_url: loja.logo_loja_url ?? null,
    foto_perfil_url: dono?.foto_perfil_url ?? null,
    tipo_vendedor: loja.tipo_vendedor,
    tipo_loja: loja.tipo_loja,
    verificado: Boolean(loja.verificado),
    avaliacao_media: Number(loja.avaliacao_media || 0),
    total_avaliacoes: totalAvaliacoes,
    total_vendas: Number(loja.total_vendas || 0),
    localizacao: summary.safeRegion,
    endereco_completo: summary.addressText,
    horario_funcionamento: summary.horario,
    latitude: summary.latitude,
    longitude: summary.longitude,
    pode_tracar_rota: summary.pode_tracar_rota,
    distancia_m: summary.distancia_m,
    distancia_label: summary.distanceLabel,
    whatsapp_url: summary.whatsappUrl,
    privacidade_nota: summary.privacidadeNota,
    filiais: summary.isEmpresa ? branches : [],
    filial_principal: summary.activeBranch,
    contagens: counts,
    ofertas,
  });
});

app.post('/api/v1/vendedor/lojas/:vendedorId/contacto', async (req, res) => {
  const loja = store.perfisVendedor.find((v) => v.id === Number(req.params.vendedorId) && v.ativo);
  if (!loja) return res.status(404).json({ detail: 'Loja não encontrada.' });
  const dono = store.utilizadores.find((u) => u.id === loja.utilizador_id);
  if (!dono) return res.status(404).json({ detail: 'Responsável da loja não encontrado.' });

  const mensagemTexto = String(req.body?.mensagem || '').trim();
  if (!mensagemTexto) {
    return res.status(422).json({ detail: 'Escreva uma mensagem antes de enviar.' });
  }

  let senderName = String(req.body?.nome || '').trim();
  let senderPhone = String(req.body?.telefone || '').trim();
  let authUser: Utilizador | undefined;
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.slice(7), JWT_SECRET) as { sub: string };
      const u = store.utilizadores.find((item) => item.id === Number(decoded.sub) && item.ativo);
      if (u) {
        authUser = u;
        if (!senderName) senderName = u.nome_completo;
        if (!senderPhone) senderPhone = u.numero_telefone;
      }
    } catch {
      // ignore optional invalid token
    }
  }

  const now = new Date().toISOString();
  const remetenteLabel = [senderName || 'Cliente ByClick', senderPhone].filter(Boolean).join(' · ');

  const notif = await dbCreateNotificacao(
    {
      utilizador_id: dono.id,
      titulo: `Mensagem direta para ${loja.nome_loja}`,
      mensagem: `${remetenteLabel}: ${mensagemTexto}`,
      lida: false,
      tipo: 'contacto_loja',
      criado_em: now,
    },
    store.genId('notificacao')
  );
  store.notificacoes.push(notif);

  let conversaId: number | null = null;
  if (authUser) {
    const firstProd = store.produtos.find((p) => p.vendedor_id === loja.id && p.ativo);
    const firstServ = !firstProd ? store.servicos.find((s) => s.vendedor_id === loja.id && s.ativo) : undefined;
    const firstImovel = !firstProd && !firstServ ? store.imoveis.find((im) => im.vendedor_id === loja.id && im.ativo) : undefined;

    const categoria: CategoriaConversa = firstProd ? 'produto' : firstServ ? 'servico' : firstImovel ? 'imovel' : 'produto';
    const anuncioId = firstProd?.id ?? firstServ?.id ?? firstImovel?.id ?? loja.id;
    const tituloAnuncio = firstProd?.nome ?? firstServ?.nome ?? firstImovel?.titulo ?? `Atendimento — ${loja.nome_loja}`;
    const precoResumo = firstProd
      ? `Kz ${Math.round(firstProd.preco_promocional ?? firstProd.preco).toLocaleString('pt-AO')}`
      : firstServ
        ? `Kz ${Math.round(firstServ.preco_base).toLocaleString('pt-AO')}`
        : firstImovel
          ? `Kz ${Math.round(firstImovel.preco).toLocaleString('pt-AO')}`
          : 'Contacto direto';
    const imgUrl =
      firstProd?.imagens?.[0]?.url ||
      firstServ?.imagens?.[0]?.url ||
      firstImovel?.imagens?.[0]?.url ||
      loja.logo_loja_url ||
      '/imagens/demo/phone.jpg';

    let conv = store.conversasChat.find(
      (c) => c.comprador_id === authUser!.id && c.vendedor_id === loja.id
    );

    if (!conv) {
      conv = await dbCreateConversaChat(
        {
          comprador_id: authUser.id,
          vendedor_id: loja.id,
          categoria,
          anuncio_id: anuncioId,
          titulo_anuncio: tituloAnuncio,
          preco_resumo: precoResumo,
          modalidade_resumo: `Perfil da Loja • ${loja.nome_loja}`,
          imagem_anuncio_url: imgUrl,
          ultima_mensagem: mensagemTexto,
          ultima_mensagem_em: now,
          nao_lidas_comprador: 0,
          nao_lidas_vendedor: 1,
          criado_em: now,
        },
        store.genId('conversaChat')
      );
      store.conversasChat.push(conv);
    } else {
      conv.ultima_mensagem = mensagemTexto;
      conv.ultima_mensagem_em = now;
      conv.nao_lidas_vendedor += 1;
      await dbUpdateConversaChat(conv.id, {
        ultima_mensagem: conv.ultima_mensagem,
        ultima_mensagem_em: conv.ultima_mensagem_em,
        nao_lidas_vendedor: conv.nao_lidas_vendedor,
      });
    }

    const msg = await dbCreateMensagemChat(
      {
        conversa_id: conv.id,
        remetente_utilizador_id: authUser.id,
        remetente_papel: 'comprador',
        tipo_mensagem: 'texto',
        texto: mensagemTexto,
        card_meta: null,
        criado_em: now,
      },
      store.genId('mensagemChat')
    );
    store.mensagensChat.push(msg);
    conversaId = conv.id;
  }

  return res.status(201).json({
    id: notif.id,
    conversa_id: conversaId,
    vendedor_nome: loja.nome_loja,
    mensagem: `Mensagem enviada! ${loja.nome_loja} recebeu o seu contacto na ByClick.`,
  });
});

app.post('/api/v1/vendedor/registar-loja', authMiddleware, async (req: AuthRequest, res) => {
  if (store.perfisVendedor.some((v) => v.utilizador_id === req.user!.id)) {
    return res.status(400).json({ detail: 'Já tem uma loja criada' });
  }
  const d = req.body || {};
  if (!d.nome_loja) return res.status(422).json({ detail: 'Nome da loja é obrigatório' });
  if (store.perfisVendedor.some((v) => v.nome_loja === d.nome_loja)) {
    return res.status(400).json({ detail: 'Este nome de loja já existe' });
  }
  try {
    const perfil = await dbCreatePerfilVendedor(
      {
        utilizador_id: req.user!.id,
        nome_loja: d.nome_loja,
        descricao_loja: d.descricao_loja || null,
        tipo_vendedor: d.tipo_vendedor || 'individual',
        tipo_loja: d.tipo_loja || 'produtos',
        verificado: false,
        ativo: true,
        avaliacao_media: 0,
        total_vendas: 0,
        criado_em: new Date().toISOString(),
      },
      store.genId('vendedor')
    );
    store.perfisVendedor.push(perfil);
    req.user!.tipo_utilizador = 'vendedor';
    await dbUpdateUtilizador(req.user!.id, { tipo_utilizador: 'vendedor' });
    return res.status(201).json(perfil);
  } catch (err) {
    console.error('Erro ao registar loja:', err);
    return res.status(500).json({ detail: 'Erro ao registar loja na base de dados.' });
  }
});

async function ensureOrGetIndividualProfile(user: Utilizador): Promise<PerfilVendedor | null> {
  const existing = getIndividualProfile(user.id);
  if (existing) return existing;
  if (user.tipo_utilizador !== 'vendedor') return null;
  const perfil = await dbCreatePerfilVendedor(
    {
      utilizador_id: user.id,
      nome_loja: user.nome_completo || user.nome_utilizador,
      descricao_loja: 'Conta individual de Anunciante na ByClick.',
      tipo_vendedor: 'individual',
      tipo_loja: 'ambos',
      whatsapp: user.numero_telefone || null,
      verificado: false,
      ativo: true,
      avaliacao_media: 0,
      total_vendas: 0,
      criado_em: new Date().toISOString(),
    },
    store.genId('vendedor')
  );
  store.perfisVendedor.push(perfil);
  return perfil;
}

app.get('/api/v1/vendedor/minha-loja', authMiddleware, async (req: AuthRequest, res) => {
  const loja = await ensureOrGetIndividualProfile(req.user!);
  if (!loja) return res.status(404).json({ detail: 'Sem conta de anunciante registada' });
  return res.json(loja);
});

app.get('/api/v1/vendedor/meus-produtos', authMiddleware, (req: AuthRequest, res) => {
  const loja = getIndividualProfile(req.user!.id);
  if (!loja) return res.json([]);
  const list = store.produtos
    .filter((p) => p.vendedor_id === loja.id && p.ativo)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .map((p) => serializeProduto(p));
  return res.json(list);
});

app.get('/api/v1/vendedor/meus-servicos', authMiddleware, (req: AuthRequest, res) => {
  const loja = getIndividualProfile(req.user!.id);
  if (!loja) return res.json([]);
  const list = store.servicos
    .filter((s) => s.vendedor_id === loja.id && s.ativo)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .map(serializeServico);
  return res.json(list);
});

app.get('/api/v1/vendedor/meus-imoveis', authMiddleware, (req: AuthRequest, res) => {
  const loja = getIndividualProfile(req.user!.id);
  if (!loja) return res.json([]);
  const list = store.imoveis
    .filter((i) => i.vendedor_id === loja.id && i.ativo)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.json(list);
});

app.get('/api/v1/vendedor/minhas-estatisticas/dashboard', authMiddleware, async (req: AuthRequest, res) => {
  const loja = await ensureOrGetIndividualProfile(req.user!);
  if (!loja) return res.status(404).json({ detail: 'Sem conta de anunciante registada' });
  return res.json(buildDashboardStats(loja.id, loja.avaliacao_media));
});

app.get('/api/v1/vendedor/meus-pedidos/recentes', authMiddleware, (req: AuthRequest, res) => {
  const loja = getIndividualProfile(req.user!.id);
  if (!loja) return res.json([]);
  const limit = Number(req.query.limit || 10);
  const status = req.query.status as string | undefined;
  return res.json(getVendedorOrders(loja.id, limit, status));
});

app.put('/api/v1/vendedor/meus-dados', authMiddleware, async (req: AuthRequest, res) => {
  const loja = await ensureOrGetIndividualProfile(req.user!);
  if (!loja) return res.status(404).json({ detail: 'Sem conta de anunciante registada' });
  const d = req.body || {};
  if (d.nome_loja) loja.nome_loja = d.nome_loja;
  if (d.descricao_loja !== undefined) loja.descricao_loja = d.descricao_loja;
  if (d.iban !== undefined) loja.iban = d.iban;
  await dbUpdatePerfilVendedor(loja.id, {
    nome_loja: loja.nome_loja,
    descricao_loja: loja.descricao_loja,
    iban: loja.iban,
  });
  return res.json(loja);
});

app.put('/api/v1/vendedor/meu-perfil', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  if (d.nome_completo) req.user!.nome_completo = d.nome_completo;
  if (d.numero_telefone) req.user!.numero_telefone = d.numero_telefone;
  if (d.foto_perfil) {
    req.user!.foto_perfil_url = await saveBase64Image(d.foto_perfil, `vendedor/${req.user!.id}`, 'perfil');
  }
  await dbUpdateUtilizador(req.user!.id, {
    nome_completo: req.user!.nome_completo,
    numero_telefone: req.user!.numero_telefone,
    foto_perfil_url: req.user!.foto_perfil_url,
  });
  return res.json({ mensagem: 'Perfil pessoal atualizado com sucesso' });
});

app.post('/api/v1/vendedor/inscricao', authMiddleware, async (req: AuthRequest, res) => {
  const loja = await ensureOrGetIndividualProfile(req.user!);
  if (!loja) return res.status(404).json({ detail: 'Sem conta de anunciante registada' });
  if (loja.verificado) return res.status(400).json({ detail: 'Conta já verificada' });
  const notif = await dbCreateNotificacao(
    {
      utilizador_id: req.user!.id,
      titulo: 'Pedido de Verificação Recebido',
      mensagem: 'Recebemos o seu pedido de verificação de anunciante. A nossa equipa analisará em breve.',
      lida: false,
      tipo: 'sistema',
      criado_em: new Date().toISOString(),
    },
    store.genId('notificacao')
  );
  store.notificacoes.push(notif);
  return res.json({ success: true, message: 'Pedido de verificação enviado com sucesso.' });
});

app.post('/api/v1/vendedor/promocao', authMiddleware, async (req: AuthRequest, res) => {
  const loja = await ensureOrGetIndividualProfile(req.user!);
  if (!loja) return res.status(404).json({ detail: 'Sem conta de anunciante registada' });
  const existing = store.pedidosPromocao.find(
    (pp) => pp.vendedor_id === loja.id && (pp.status === 'pendente' || pp.status === 'aprovado')
  );
  if (existing) {
    return res.status(400).json({ detail: 'Já possui um pedido de promoção pendente ou ativo.' });
  }
  const now = new Date().toISOString();
  const novo = await dbCreatePedidoPromocao(
    {
      vendedor_id: loja.id,
      mensagem_solicitacao: req.body?.mensagem_solicitacao || null,
      status: 'pendente',
      observacoes_admin: null,
      criado_em: now,
      atualizado_em: now,
    },
    store.genId('promocao')
  );
  store.pedidosPromocao.push(novo);
  return res.json(novo);
});

app.get('/api/v1/vendedor/promocao/status', authMiddleware, (req: AuthRequest, res) => {
  const loja = getIndividualProfile(req.user!.id);
  if (!loja) return res.json({ pode_solicitar: false });
  const pedido = store.pedidosPromocao.find(
    (pp) => pp.vendedor_id === loja.id && (pp.status === 'pendente' || pp.status === 'aprovado')
  );
  if (pedido) {
    return res.json({
      pode_solicitar: false,
      status: pedido.status,
      mensagem: 'Promoção solicitada ou ativa.',
    });
  }
  return res.json({ pode_solicitar: true, status: 'nenhum' });
});

app.get('/api/v1/vendedor/:nomeLoja', (req, res) => {
  const loja = store.perfisVendedor.find((v) => v.nome_loja === req.params.nomeLoja && v.ativo);
  if (!loja) return res.status(404).json({ detail: 'Loja não encontrada' });
  return res.json(loja);
});

// ─────────────────────────── EMPRESAS, LOJAS, FUNCIONÁRIOS & RBAC ───────────────────────────

app.get('/api/v1/empresas/minhas', authMiddleware, (req: AuthRequest, res) => {
  const list = getUserCompanyAccessList(req.user!.id).map(({ empresa, member }) =>
    buildEmpresaPayload(empresa, member)
  );
  return res.json(list);
});

app.post('/api/v1/empresas', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const nomeEmpresa = String(d.nome_empresa || d.nome_loja || '').trim();
  if (!nomeEmpresa) {
    return res.status(422).json({ detail: 'O nome da empresa é obrigatório.' });
  }
  if (store.perfisVendedor.some((v) => v.nome_loja.toLowerCase() === nomeEmpresa.toLowerCase())) {
    return res.status(400).json({ detail: 'Já existe uma empresa ou loja registada com este nome.' });
  }

  let whatsappNorm: string | null = null;
  if (d.whatsapp) {
    try {
      whatsappNorm = normalizarTelefoneAngola(d.whatsapp);
    } catch {
      return res.status(422).json({ detail: 'Número de WhatsApp comercial inválido.' });
    }
  }
  let telComercialNorm: string | null = null;
  if (d.telefone_comercial || d.telefone) {
    try {
      telComercialNorm = normalizarTelefoneAngola(d.telefone_comercial || d.telefone);
    } catch {
      return res.status(422).json({ detail: 'Número de telefone comercial inválido.' });
    }
  }

  const tipoLojaRaw = String(d.tipo_loja || 'ambos').toLowerCase();
  const tipoLojaNorm =
    tipoLojaRaw === 'produtos' || tipoLojaRaw === 'servicos' || tipoLojaRaw === 'imobiliaria'
      ? tipoLojaRaw
      : 'ambos';

  const now = new Date().toISOString();
  try {
    // Garantir que o utilizador atua como anunciante e mantém a sua conta pessoal individual
    if (req.user!.tipo_utilizador !== 'vendedor' && req.user!.tipo_utilizador !== 'admin') {
      req.user!.tipo_utilizador = 'vendedor';
      await dbUpdateUtilizador(req.user!.id, { tipo_utilizador: 'vendedor' });
    }
    await ensureOrGetIndividualProfile(req.user!);

    const logoUrl = d.logo_loja ? await saveBase64Image(d.logo_loja, `empresa/${req.user!.id}`, 'logo') : null;
    const certidaoUrl = d.certidao_comercial
      ? await saveBase64Pdf(d.certidao_comercial, `empresa/${req.user!.id}`, 'certidao')
      : null;

    const latVal = d.latitude !== undefined && d.latitude !== null && d.latitude !== '' ? Number(d.latitude) : null;
    const lonVal = d.longitude !== undefined && d.longitude !== null && d.longitude !== '' ? Number(d.longitude) : null;

    const empresa = await dbCreatePerfilVendedor(
      {
        utilizador_id: req.user!.id,
        nome_loja: nomeEmpresa,
        descricao_loja: d.descricao_loja || d.descricao || null,
        logo_loja_url: logoUrl,
        tipo_vendedor: 'empresa',
        tipo_loja: tipoLojaNorm as any,
        whatsapp: whatsappNorm || telComercialNorm || req.user!.numero_telefone,
        telefone_comercial: telComercialNorm || req.user!.numero_telefone,
        email_comercial: d.email_comercial ? String(d.email_comercial).trim().toLowerCase() : req.user!.email,
        nif: d.nif ? String(d.nif).trim() : null,
        provincia: d.provincia || 'Luanda',
        municipio: d.municipio || 'Luanda',
        bairro: d.bairro || null,
        endereco_completo: d.endereco_completo || null,
        latitude: Number.isFinite(latVal as number) ? latVal : null,
        longitude: Number.isFinite(lonVal as number) ? lonVal : null,
        certidao_comercial_url: certidaoUrl,
        aceitou_termos: true,
        verificado: false,
        ativo: true,
        avaliacao_media: 0,
        total_vendas: 0,
        iban: d.iban || null,
        criado_em: now,
      },
      store.genId('vendedor')
    );
    store.perfisVendedor.push(empresa);

    // Criar loja sede automática com os dados de localização da empresa
    const lojaSede = await dbCreateLojaEmpresa(
      {
        empresa_id: empresa.id,
        nome: d.nome_loja_sede ? String(d.nome_loja_sede).trim() : `${nomeEmpresa} · Sede`,
        provincia: empresa.provincia || 'Luanda',
        municipio: empresa.municipio || 'Luanda',
        bairro: empresa.bairro || null,
        endereco_completo: empresa.endereco_completo || null,
        latitude: empresa.latitude ?? null,
        longitude: empresa.longitude ?? null,
        telefone: empresa.telefone_comercial || req.user!.numero_telefone,
        whatsapp: empresa.whatsapp || req.user!.numero_telefone,
        horario_funcionamento: d.horario_funcionamento || 'Seg-Sáb 08:00 - 18:00',
        imagem_url: logoUrl,
        ativo: true,
        principal: true,
        criado_em: now,
      },
      store.genId('lojaEmpresa')
    );
    store.lojasEmpresa.push(lojaSede);

    // Registar criador como administrador da empresa
    const member = await dbCreateEmpresaMembro(
      {
        empresa_id: empresa.id,
        utilizador_id: req.user!.id,
        papel: 'administrador',
        lojas_ids: [],
        ativo: true,
        criado_em: now,
      },
      store.genId('empresaMembro')
    );
    store.empresaMembros.push(member);

    return res.status(201).json({
      mensagem: 'Empresa criada com sucesso! Já pode gerir as lojas e o catálogo comercial.',
      empresa: buildEmpresaPayload(empresa, member),
      user: serializeUser(req.user!),
    });
  } catch (err) {
    console.error('Erro ao criar empresa:', err);
    return res.status(500).json({ detail: 'Erro ao criar empresa na base de dados.' });
  }
});

app.get('/api/v1/empresas/:empresaId/lojas', authMiddleware, (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const lojas = store.lojasEmpresa.filter((l) => l.empresa_id === ctx.empresa.id);
  return res.json(lojas);
});

app.post('/api/v1/empresas/:empresaId/lojas', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_stores');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const d = req.body || {};
  const nome = String(d.nome || '').trim();
  if (!nome) return res.status(422).json({ detail: 'O nome da loja é obrigatório.' });
  const latVal = d.latitude !== undefined && d.latitude !== null && d.latitude !== '' ? Number(d.latitude) : null;
  const lonVal = d.longitude !== undefined && d.longitude !== null && d.longitude !== '' ? Number(d.longitude) : null;
  const loja = await dbCreateLojaEmpresa(
    {
      empresa_id: ctx.empresa.id,
      nome,
      provincia: d.provincia || ctx.empresa.provincia || 'Luanda',
      municipio: d.municipio || ctx.empresa.municipio || 'Luanda',
      bairro: d.bairro || null,
      endereco_completo: d.endereco_completo || null,
      latitude: Number.isFinite(latVal as number) ? latVal : null,
      longitude: Number.isFinite(lonVal as number) ? lonVal : null,
      telefone: d.telefone || ctx.empresa.telefone_comercial || null,
      whatsapp: d.whatsapp || ctx.empresa.whatsapp || null,
      horario_funcionamento: d.horario_funcionamento || 'Seg-Sáb 08:00 - 18:00',
      imagem_url: d.imagem ? await saveBase64Image(d.imagem, `empresa/${ctx.empresa.id}/lojas`, 'loja') : null,
      ativo: d.ativo !== false,
      principal: Boolean(d.principal) || store.lojasEmpresa.filter((l) => l.empresa_id === ctx.empresa.id).length === 0,
      criado_em: new Date().toISOString(),
    },
    store.genId('lojaEmpresa')
  );
  store.lojasEmpresa.push(loja);
  return res.status(201).json(loja);
});

app.put('/api/v1/empresas/:empresaId/lojas/:lojaId', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_stores');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const loja = store.lojasEmpresa.find(
    (l) => l.id === Number(req.params.lojaId) && l.empresa_id === ctx.empresa.id
  );
  if (!loja) return res.status(404).json({ detail: 'Loja não encontrada.' });
  const d = req.body || {};
  if (d.nome !== undefined) loja.nome = String(d.nome).trim();
  if (d.provincia !== undefined) loja.provincia = d.provincia;
  if (d.municipio !== undefined) loja.municipio = d.municipio;
  if (d.bairro !== undefined) loja.bairro = d.bairro;
  if (d.endereco_completo !== undefined) loja.endereco_completo = d.endereco_completo;
  if (d.latitude !== undefined) loja.latitude = d.latitude !== null && d.latitude !== '' ? Number(d.latitude) : null;
  if (d.longitude !== undefined) loja.longitude = d.longitude !== null && d.longitude !== '' ? Number(d.longitude) : null;
  if (d.telefone !== undefined) loja.telefone = d.telefone;
  if (d.whatsapp !== undefined) loja.whatsapp = d.whatsapp;
  if (d.horario_funcionamento !== undefined) loja.horario_funcionamento = d.horario_funcionamento;
  if (d.ativo !== undefined) loja.ativo = Boolean(d.ativo);
  if (d.imagem) {
    loja.imagem_url = await saveBase64Image(d.imagem, `empresa/${ctx.empresa.id}/lojas`, 'loja');
  }
  await dbUpdateLojaEmpresa(loja.id, {
    nome: loja.nome,
    provincia: loja.provincia,
    municipio: loja.municipio,
    bairro: loja.bairro,
    endereco_completo: loja.endereco_completo,
    latitude: loja.latitude,
    longitude: loja.longitude,
    telefone: loja.telefone,
    whatsapp: loja.whatsapp,
    horario_funcionamento: loja.horario_funcionamento,
    imagem_url: loja.imagem_url,
    ativo: loja.ativo,
  });
  return res.json(loja);
});

app.delete('/api/v1/empresas/:empresaId/lojas/:lojaId', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_stores');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const idx = store.lojasEmpresa.findIndex(
    (l) => l.id === Number(req.params.lojaId) && l.empresa_id === ctx.empresa.id
  );
  if (idx < 0) return res.status(404).json({ detail: 'Loja não encontrada.' });
  const [removed] = store.lojasEmpresa.splice(idx, 1);
  await dbDeleteLojaEmpresa(removed.id);
  return res.status(204).send();
});

app.get('/api/v1/empresas/:empresaId/funcionarios', authMiddleware, (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  return res.json(store.funcionariosEmpresa.filter((f) => f.empresa_id === ctx.empresa.id && f.ativo));
});

app.post('/api/v1/empresas/:empresaId/funcionarios', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_employees');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const d = req.body || {};
  const nome = String(d.nome || '').trim();
  const cargo = String(d.cargo || '').trim();
  if (!nome || !cargo) return res.status(422).json({ detail: 'Nome e cargo do funcionário são obrigatórios.' });
  const func = await dbCreateFuncionarioEmpresa(
    {
      empresa_id: ctx.empresa.id,
      nome,
      cargo,
      especialidade: d.especialidade ? String(d.especialidade).trim() : null,
      telefone: d.telefone ? String(d.telefone).trim() : null,
      email: d.email ? String(d.email).trim().toLowerCase() : null,
      ativo: true,
      criado_em: new Date().toISOString(),
    },
    store.genId('funcionarioEmpresa')
  );
  store.funcionariosEmpresa.push(func);
  return res.status(201).json(func);
});

app.delete('/api/v1/empresas/:empresaId/funcionarios/:funcId', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_employees');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const idx = store.funcionariosEmpresa.findIndex(
    (f) => f.id === Number(req.params.funcId) && f.empresa_id === ctx.empresa.id
  );
  if (idx < 0) return res.status(404).json({ detail: 'Funcionário não encontrado.' });
  const [removed] = store.funcionariosEmpresa.splice(idx, 1);
  await dbDeleteFuncionarioEmpresa(removed.id);
  return res.status(204).send();
});

app.get('/api/v1/empresas/:empresaId/membros', authMiddleware, (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  return res.json(buildEmpresaPayload(ctx.empresa, ctx.member).membros);
});

app.post('/api/v1/empresas/:empresaId/membros', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_members');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const d = req.body || {};
  const emailTarget = String(d.email || '').trim().toLowerCase();
  if (!emailTarget) return res.status(422).json({ detail: 'Informe o e-mail do utilizador a associar.' });
  const targetUser = store.utilizadores.find((u) => u.email.toLowerCase() === emailTarget);
  if (!targetUser) {
    return res.status(404).json({ detail: 'Nenhuma conta ByClick encontrada com este e-mail.' });
  }
  const existing = store.empresaMembros.find(
    (m) => m.empresa_id === ctx.empresa.id && m.utilizador_id === targetUser.id
  );
  if (existing) {
    return res.status(400).json({ detail: 'Este utilizador já faz parte da empresa.' });
  }
  const papel = normalizeCompanyRole(d.papel);
  const validStoreIds = new Set(store.lojasEmpresa.filter((l) => l.empresa_id === ctx.empresa.id).map((l) => l.id));
  const lojasIds = Array.isArray(d.lojas_ids)
    ? d.lojas_ids.map(Number).filter((id: number) => validStoreIds.has(id))
    : [];

  const membro = await dbCreateEmpresaMembro(
    {
      empresa_id: ctx.empresa.id,
      utilizador_id: targetUser.id,
      papel,
      lojas_ids: lojasIds,
      ativo: true,
      criado_em: new Date().toISOString(),
    },
    store.genId('empresaMembro')
  );
  store.empresaMembros.push(membro);

  return res.status(201).json({
    ...membro,
    nome_completo: targetUser.nome_completo,
    email: targetUser.email,
    numero_telefone: targetUser.numero_telefone,
    eh_proprietario: targetUser.id === ctx.empresa.utilizador_id,
  });
});

app.patch('/api/v1/empresas/:empresaId/membros/:membroId', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_members');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const membro = store.empresaMembros.find(
    (m) => m.id === Number(req.params.membroId) && m.empresa_id === ctx.empresa.id
  );
  if (!membro) return res.status(404).json({ detail: 'Membro não encontrado.' });
  const d = req.body || {};
  if (d.papel !== undefined) membro.papel = normalizeCompanyRole(d.papel);
  if (Array.isArray(d.lojas_ids)) {
    const validStoreIds = new Set(store.lojasEmpresa.filter((l) => l.empresa_id === ctx.empresa.id).map((l) => l.id));
    membro.lojas_ids = d.lojas_ids.map(Number).filter((id: number) => validStoreIds.has(id));
  }
  if (d.ativo !== undefined && membro.utilizador_id !== ctx.empresa.utilizador_id) {
    membro.ativo = Boolean(d.ativo);
  }
  await dbUpdateEmpresaMembro(membro.id, {
    papel: membro.papel,
    lojas_ids: membro.lojas_ids,
    ativo: membro.ativo,
  });
  return res.json(membro);
});

app.delete('/api/v1/empresas/:empresaId/membros/:membroId', authMiddleware, async (req: AuthRequest, res) => {
  const ctx = resolveCompanyContext(req.user!.id, Number(req.params.empresaId), 'manage_members');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const idx = store.empresaMembros.findIndex(
    (m) => m.id === Number(req.params.membroId) && m.empresa_id === ctx.empresa.id
  );
  if (idx < 0) return res.status(404).json({ detail: 'Membro não encontrado.' });
  if (store.empresaMembros[idx].utilizador_id === ctx.empresa.utilizador_id) {
    return res.status(400).json({ detail: 'Não é possível remover o proprietário principal da empresa.' });
  }
  const [removed] = store.empresaMembros.splice(idx, 1);
  await dbDeleteEmpresaMembro(removed.id);
  return res.status(204).send();
});

// Compatibilidade e endpoints do Painel da Empresa (suporta ?empresa_id=)
app.get('/api/v1/empresa/minha-empresa', authMiddleware, (req: AuthRequest, res) => {
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  return res.json(buildEmpresaPayload(ctx.empresa, ctx.member));
});

app.put('/api/v1/empresa/meu-perfil', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const empresaId = d.empresa_id ? Number(d.empresa_id) : req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'manage_company_profile');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });

  if (d.nome_completo) req.user!.nome_completo = d.nome_completo;
  if (d.numero_telefone) req.user!.numero_telefone = d.numero_telefone;
  if (d.foto_perfil) {
    req.user!.foto_perfil_url = await saveBase64Image(d.foto_perfil, `empresa/${req.user!.id}`, 'perfil');
  }
  await dbUpdateUtilizador(req.user!.id, {
    nome_completo: req.user!.nome_completo,
    numero_telefone: req.user!.numero_telefone,
    foto_perfil_url: req.user!.foto_perfil_url,
  });

  if (d.nome_loja) ctx.empresa.nome_loja = String(d.nome_loja).trim();
  if (d.descricao_loja !== undefined) ctx.empresa.descricao_loja = d.descricao_loja;
  if (d.nif !== undefined) ctx.empresa.nif = d.nif;
  if (d.whatsapp !== undefined) ctx.empresa.whatsapp = d.whatsapp;
  if (d.iban !== undefined) ctx.empresa.iban = d.iban;
  if (d.logo_loja) {
    ctx.empresa.logo_loja_url = await saveBase64Image(d.logo_loja, `empresa/${ctx.empresa.id}`, 'logo');
  }
  await dbUpdatePerfilVendedor(ctx.empresa.id, {
    nome_loja: ctx.empresa.nome_loja,
    descricao_loja: ctx.empresa.descricao_loja,
    nif: ctx.empresa.nif,
    whatsapp: ctx.empresa.whatsapp,
    iban: ctx.empresa.iban,
    logo_loja_url: ctx.empresa.logo_loja_url,
  });

  return res.json({ mensagem: 'Dados da empresa e representante atualizados com sucesso', empresa: ctx.empresa });
});

app.get('/api/v1/empresa/minhas-estatisticas/dashboard', authMiddleware, (req: AuthRequest, res) => {
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const stats = buildDashboardStats(ctx.empresa.id, ctx.empresa.avaliacao_media);
  const lojasCount = store.lojasEmpresa.filter((l) => l.empresa_id === ctx.empresa.id && l.ativo).length;
  const funcionariosCount = store.funcionariosEmpresa.filter((f) => f.empresa_id === ctx.empresa.id && f.ativo).length;
  return res.json({ ...stats, lojas_count: lojasCount, funcionarios_count: funcionariosCount });
});

app.get('/api/v1/empresa/meus-pedidos/recentes', authMiddleware, (req: AuthRequest, res) => {
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const limit = Number(req.query.limit || 10);
  const status = req.query.status as string | undefined;
  return res.json(getVendedorOrders(ctx.empresa.id, limit, status));
});

app.get('/api/v1/empresa/meus-produtos', authMiddleware, (req: AuthRequest, res) => {
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const list = store.produtos
    .filter((p) => p.vendedor_id === ctx.empresa.id && p.ativo)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .map((p) => serializeProduto(p));
  return res.json(list);
});

app.get('/api/v1/empresa/meus-servicos', authMiddleware, (req: AuthRequest, res) => {
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const list = store.servicos
    .filter((s) => s.vendedor_id === ctx.empresa.id && s.ativo)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .map(serializeServico);
  return res.json(list);
});

app.get('/api/v1/empresa/meus-imoveis', authMiddleware, (req: AuthRequest, res) => {
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const ctx = resolveCompanyContext(req.user!.id, empresaId, 'view_company');
  if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  const list = store.imoveis
    .filter((i) => i.vendedor_id === ctx.empresa.id && i.ativo)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.json(list);
});

// ─────────────────────────── COMPRADOR ───────────────────────────

app.get('/api/v1/comprador/meu-perfil', authMiddleware, (req: AuthRequest, res) => {
  return res.json(serializeUser(req.user!));
});

app.put('/api/v1/comprador/meu-perfil', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const user = req.user!;
  if (d.nome_completo !== undefined) user.nome_completo = d.nome_completo;
  if (d.numero_telefone !== undefined) user.numero_telefone = d.numero_telefone;
  if (d.foto_perfil !== undefined) {
    user.foto_perfil_url = await saveBase64Image(d.foto_perfil, `comprador/${user.id}`, 'perfil');
  }
  await dbUpdateUtilizador(user.id, {
    nome_completo: user.nome_completo,
    numero_telefone: user.numero_telefone,
    foto_perfil_url: user.foto_perfil_url,
  });

  if (d.provincia || d.municipio || d.bairro) {
    const end = store.enderecos.find((e) => e.utilizador_id === user.id);
    if (!end) {
      const novoEnd = await dbCreateEndereco(
        {
          utilizador_id: user.id,
          provincia: d.provincia || '',
          municipio: d.municipio || '',
          bairro: d.bairro || null,
          endereco_completo: [d.bairro, d.municipio, d.provincia].filter(Boolean).join(', '),
          criado_em: new Date().toISOString(),
        },
        store.genId('endereco')
      );
      store.enderecos.push(novoEnd);
    } else {
      if (d.provincia !== undefined) end.provincia = d.provincia;
      if (d.municipio !== undefined) end.municipio = d.municipio;
      if (d.bairro !== undefined) end.bairro = d.bairro;
      end.endereco_completo = [end.bairro, end.municipio, end.provincia].filter(Boolean).join(', ');
      await dbUpdateEndereco(end.id, {
        provincia: end.provincia,
        municipio: end.municipio,
        bairro: end.bairro,
        endereco_completo: end.endereco_completo,
      });
    }
  }
  return res.json({ mensagem: 'Perfil atualizado com sucesso.' });
});

app.get('/api/v1/comprador/meus-pedidos', authMiddleware, (req: AuthRequest, res) => {
  const skip = Number(req.query.skip || 0);
  const limit = Number(req.query.limit || 20);
  const status = req.query.status as string | undefined;
  let list = store.pedidos.filter((p) => p.comprador_id === req.user!.id);
  if (status) list = list.filter((p) => p.status === status);
  list.sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.json(
    list.slice(skip, skip + limit).map((p) => ({
      id: p.id,
      numero_pedido: p.numero_pedido,
      status: p.status,
      status_pagamento: p.status_pagamento,
      valor_subtotal: p.valor_subtotal,
      valor_entrega: p.valor_entrega,
      valor_total: p.valor_total,
      endereco_entrega_provincia: p.endereco_entrega_provincia,
      notas: p.notas,
      criado_em: p.criado_em,
      itens_count: p.itens.length,
    }))
  );
});

app.get('/api/v1/comprador/meus-pedidos/servicos', authMiddleware, (req: AuthRequest, res) => {
  const skip = Number(req.query.skip || 0);
  const limit = Number(req.query.limit || 20);
  const list = store.pedidosServico
    .filter((ps) => ps.comprador_id === req.user!.id)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.json(
    list.slice(skip, skip + limit).map((ps) => ({
      id: ps.id,
      numero_pedido: ps.numero_pedido,
      status: ps.status,
      status_pagamento: ps.status_pagamento,
      valor_total: ps.valor_acordado,
      criado_em: ps.criado_em,
    }))
  );
});

// ─────────────────────────── PEDIDOS ───────────────────────────

app.get('/api/v1/pedidos/meus-pedidos', authMiddleware, (req: AuthRequest, res) => {
  const limit = Number(req.query.limit || 20);
  const skip = Number(req.query.skip || 0);

  const prods = store.pedidos
    .filter((p) => p.comprador_id === req.user!.id)
    .map((p) => ({
      tipo: 'produto',
      id: p.id,
      numero_pedido: p.numero_pedido,
      status: p.status,
      status_pagamento: p.status_pagamento,
      valor_total: p.valor_total,
      moeda: p.moeda,
      criado_em: p.criado_em,
      itens: p.itens.map((i) => ({
        produto_id: i.produto_id,
        nome: store.produtos.find((pr) => pr.id === i.produto_id)?.nome || '—',
        quantidade: i.quantidade,
        preco_unitario: i.preco_unitario,
        subtotal: i.subtotal,
      })),
    }));

  const servs = store.pedidosServico
    .filter((ps) => ps.comprador_id === req.user!.id)
    .map((ps) => ({
      tipo: 'servico',
      id: ps.id,
      numero_pedido: ps.numero_pedido,
      status: ps.status,
      status_pagamento: ps.status_pagamento,
      valor_total: ps.valor_acordado,
      moeda: ps.moeda,
      criado_em: ps.criado_em,
      servico_nome: store.servicos.find((s) => s.id === ps.servico_id)?.nome || '—',
    }));

  const combined = [...prods, ...servs].sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.json(combined.slice(skip, skip + limit));
});

app.post('/api/v1/pedidos/produtos', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const itensInput: Array<{ produto_id: number; quantidade: number }> = d.itens || [];
  if (!itensInput.length) {
    return res.status(400).json({ detail: 'O pedido deve ter pelo menos um item.' });
  }

  const now = new Date().toISOString();
  const itensPedido = [];
  const produtosAtualizados: Array<{ id: number; stock: number }> = [];
  let valorTotal = 0;

  for (const item of itensInput) {
    const prod = store.produtos.find((p) => p.id === Number(item.produto_id) && p.ativo);
    if (!prod) {
      return res.status(404).json({ detail: `Produto com ID ${item.produto_id} não encontrado.` });
    }
    const qty = Number(item.quantidade || 1);
    if (prod.stock < qty) {
      return res.status(400).json({ detail: `Stock insuficiente para o produto ${prod.nome}.` });
    }
    const preco = prod.preco_promocional ?? prod.preco;
    const subtotal = preco * qty;
    valorTotal += subtotal;
    prod.stock -= qty;
    produtosAtualizados.push({ id: prod.id, stock: prod.stock });
    itensPedido.push({
      id: store.genId('itemPedido'),
      pedido_id: 0,
      produto_id: prod.id,
      vendedor_id: prod.vendedor_id,
      quantidade: qty,
      preco_unitario: preco,
      subtotal,
    });
  }

  const numeroPedido = `P-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const novoPedido = await dbCreatePedido(
    {
      comprador_id: req.user!.id,
      numero_pedido: numeroPedido,
      status: 'pendente',
      status_pagamento: 'pendente',
      valor_subtotal: valorTotal,
      valor_entrega: 0,
      valor_total: valorTotal,
      moeda: 'AOA',
      endereco_entrega_provincia: d.endereco_entrega_provincia || null,
      endereco_entrega_municipio: d.endereco_entrega_municipio || null,
      endereco_entrega_bairro: d.endereco_entrega_bairro || null,
      notas: d.notas || null,
      criado_em: now,
      atualizado_em: now,
      itens: itensPedido,
      pagamento: {
        metodo: d.metodo_pagamento || 'multicaixa',
        valor: valorTotal,
        moeda: 'AOA',
        status: 'pendente',
        comprovativo_url: null,
      },
    },
    store.genId('pedido')
  );
  store.pedidos.push(novoPedido);
  await Promise.all(produtosAtualizados.map((pu) => dbUpdateProduto(pu.id, { stock: pu.stock })));

  const ibans = new Set<string>();
  for (const i of novoPedido.itens) {
    const loja = store.perfisVendedor.find((v) => v.id === i.vendedor_id);
    if (loja?.iban) ibans.add(`${loja.nome_loja}: ${loja.iban}`);
  }

  return res.status(201).json({
    mensagem: 'Pedido criado com sucesso',
    numero_pedido: numeroPedido,
    pedido_id: novoPedido.id,
    vendedores_ibans: Array.from(ibans),
  });
});

app.post('/api/v1/pedidos/servicos', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const serv = store.servicos.find((s) => s.id === Number(d.servico_id) && s.ativo);
  if (!serv) return res.status(404).json({ detail: 'Serviço não encontrado.' });

  const now = new Date().toISOString();
  const numeroPedido = `S-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const novo = await dbCreatePedidoServico(
    {
      comprador_id: req.user!.id,
      servico_id: serv.id,
      numero_pedido: numeroPedido,
      status: 'pendente',
      status_pagamento: 'pendente',
      data_agendada: d.data_agendada || null,
      descricao_necessidade: d.descricao_necessidade || null,
      valor_acordado: serv.preco_base,
      moeda: 'AOA',
      criado_em: now,
      atualizado_em: now,
      pagamento: {
        metodo: d.metodo_pagamento || 'multicaixa',
        valor: serv.preco_base,
        moeda: 'AOA',
        status: 'pendente',
        comprovativo_url: null,
      },
    },
    store.genId('pedidoServico')
  );
  store.pedidosServico.push(novo);

  const loja = store.perfisVendedor.find((v) => v.id === serv.vendedor_id);
  return res.status(201).json({
    mensagem: 'Serviço solicitado com sucesso',
    numero_pedido: numeroPedido,
    pedido_id: novo.id,
    vendedores_ibans: loja?.iban ? [`${loja.nome_loja}: ${loja.iban}`] : [],
  });
});

const VALID_STATUSES: StatusPedido[] = [
  'pendente',
  'confirmado',
  'em_processamento',
  'enviado',
  'entregue',
  'cancelado',
  'reembolsado',
];

app.put('/api/v1/pedidos/produtos/:pedidoId/status', authMiddleware, async (req: AuthRequest, res) => {
  const pedido = store.pedidos.find((p) => p.id === Number(req.params.pedidoId));
  if (!pedido) return res.status(404).json({ detail: 'Pedido não encontrado.' });
  const loja = store.perfisVendedor.find((v) => v.utilizador_id === req.user!.id);
  const isSeller = Boolean(loja && pedido.itens.some((i) => i.vendedor_id === loja.id));
  if (!isSeller && req.user!.tipo_utilizador !== 'admin') {
    return res.status(403).json({ detail: 'Não tem permissões para atualizar este pedido.' });
  }
  const st = String(req.body?.status || '').toLowerCase() as StatusPedido;
  if (!VALID_STATUSES.includes(st)) return res.status(400).json({ detail: 'Status inválido.' });
  pedido.status = st;
  pedido.atualizado_em = new Date().toISOString();
  await dbUpdatePedido(pedido.id, { status: pedido.status, atualizado_em: pedido.atualizado_em });
  return res.json({ mensagem: `Status do pedido atualizado para ${st}.` });
});

app.put('/api/v1/pedidos/servicos/:pedidoId/status', authMiddleware, async (req: AuthRequest, res) => {
  const pedido = store.pedidosServico.find((ps) => ps.id === Number(req.params.pedidoId));
  if (!pedido) return res.status(404).json({ detail: 'Pedido não encontrado.' });
  const serv = store.servicos.find((s) => s.id === pedido.servico_id);
  const loja = store.perfisVendedor.find((v) => v.utilizador_id === req.user!.id);
  if ((!loja || serv?.vendedor_id !== loja.id) && req.user!.tipo_utilizador !== 'admin') {
    return res.status(403).json({ detail: 'Não tem permissões para atualizar este pedido.' });
  }
  const st = String(req.body?.status || '').toLowerCase() as StatusPedido;
  if (!VALID_STATUSES.includes(st)) return res.status(400).json({ detail: 'Status inválido.' });
  pedido.status = st;
  pedido.atualizado_em = new Date().toISOString();
  await dbUpdatePedidoServico(pedido.id, { status: pedido.status, atualizado_em: pedido.atualizado_em });
  return res.json({ mensagem: `Status do serviço atualizado para ${st}.` });
});

app.post('/api/v1/pedidos/:pedidoId/comprovativo', authMiddleware, async (req: AuthRequest, res) => {
  const pedido = store.pedidos.find((p) => p.id === Number(req.params.pedidoId));
  if (!pedido) return res.status(404).json({ detail: 'Pedido não encontrado.' });
  if (pedido.comprador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Não tem permissões para este pedido.' });
  }
  if (!pedido.pagamento) {
    return res.status(400).json({ detail: 'O pedido não possui um pagamento registado.' });
  }
  const url = await saveBase64Image(req.body?.imagem_base64 || '', `pagamentos/${pedido.id}`, 'comprovativo');
  pedido.pagamento.comprovativo_url = url;
  await dbUpdatePedido(pedido.id, { pagamento: pedido.pagamento });
  return res.json({ mensagem: 'Comprovativo recebido com sucesso', url });
});

app.post('/api/v1/pedidos/servicos/:pedidoId/comprovativo', authMiddleware, async (req: AuthRequest, res) => {
  const pedido = store.pedidosServico.find((ps) => ps.id === Number(req.params.pedidoId));
  if (!pedido) return res.status(404).json({ detail: 'Pedido não encontrado.' });
  if (pedido.comprador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Não tem permissões para este pedido.' });
  }
  if (!pedido.pagamento) {
    return res.status(400).json({ detail: 'O pedido não possui um pagamento registado.' });
  }
  const url = await saveBase64Image(req.body?.imagem_base64 || '', `pagamentos/serv_${pedido.id}`, 'comprovativo');
  pedido.pagamento.comprovativo_url = url;
  await dbUpdatePedidoServico(pedido.id, { pagamento: pedido.pagamento });
  return res.json({ mensagem: 'Comprovativo recebido com sucesso', url });
});

// ─────────────────────────── AVALIAÇÕES ───────────────────────────

app.get('/api/v1/avaliacoes', (req, res) => {
  const vendedorId = req.query.vendedor_id ? Number(req.query.vendedor_id) : null;
  const produtoId = req.query.produto_id ? Number(req.query.produto_id) : null;
  const servicoId = req.query.servico_id ? Number(req.query.servico_id) : null;
  const limit = Number(req.query.limit || 20);
  const skip = Number(req.query.skip || 0);

  let list = [...store.avaliacoes];
  if (vendedorId) list = list.filter((a) => a.vendedor_id === vendedorId);
  if (produtoId) list = list.filter((a) => a.produto_id === produtoId);
  if (servicoId) list = list.filter((a) => a.servico_id === servicoId);
  list.sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  return res.json(
    list.slice(skip, skip + limit).map((a) => ({
      id: a.id,
      avaliador_id: a.avaliador_id,
      avaliador_nome: store.utilizadores.find((u) => u.id === a.avaliador_id)?.nome_completo || 'Anónimo',
      vendedor_id: a.vendedor_id,
      produto_id: a.produto_id,
      servico_id: a.servico_id,
      nota: a.nota,
      comentario: a.comentario,
      criado_em: a.criado_em,
    }))
  );
});

app.post('/api/v1/avaliacoes', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const nota = Number(d.nota);
  if (nota < 1 || nota > 5) return res.status(400).json({ detail: 'A nota deve ser entre 1 e 5.' });
  const vendedor = store.perfisVendedor.find((v) => v.id === Number(d.vendedor_id));
  if (!vendedor) return res.status(404).json({ detail: 'Vendedor não encontrado.' });
  if (vendedor.utilizador_id === req.user!.id) {
    return res.status(400).json({ detail: 'Não pode avaliar a si próprio.' });
  }

  const novaAvaliacao = await dbCreateAvaliacao(
    {
      avaliador_id: req.user!.id,
      vendedor_id: vendedor.id,
      produto_id: d.produto_id ?? null,
      servico_id: d.servico_id ?? null,
      nota,
      comentario: d.comentario ?? null,
      criado_em: new Date().toISOString(),
    },
    store.genId('avaliacao')
  );
  store.avaliacoes.push(novaAvaliacao);
  const all = store.avaliacoes.filter((a) => a.vendedor_id === vendedor.id);
  vendedor.avaliacao_media = Number((all.reduce((s, r) => s + r.nota, 0) / all.length).toFixed(2));
  await dbUpdatePerfilVendedor(vendedor.id, { avaliacao_media: vendedor.avaliacao_media });
  return res.status(201).json({ mensagem: 'Avaliação criada com sucesso', id: novaAvaliacao.id });
});

// ─────────────────────────── NOTIFICAÇÕES ───────────────────────────

app.get('/api/v1/notificacoes', authMiddleware, (req: AuthRequest, res) => {
  const list = store.notificacoes
    .filter((n) => n.utilizador_id === req.user!.id)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  return res.json(list);
});

app.put('/api/v1/notificacoes/:id/ler', authMiddleware, async (req: AuthRequest, res) => {
  const notif = store.notificacoes.find(
    (n) => n.id === Number(req.params.id) && n.utilizador_id === req.user!.id
  );
  if (!notif) return res.status(404).json({ detail: 'Notificação não encontrada.' });
  notif.lida = true;
  await dbUpdateNotificacao(notif.id, { lida: true });
  return res.json(notif);
});

// ─────────────────────────── MENSAGENS (CHAT INTERMEDIADO) ───────────────────────────

function isUserAllowedForVendorProfile(userId: number, perfil: PerfilVendedor): boolean {
  if (perfil.utilizador_id === userId) return true;
  if (perfil.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(userId, perfil.id, 'view_company');
    return ctx.ok;
  }
  return false;
}

function getManagedVendorProfileIds(userId: number, modo?: string | null, empresaId?: number | null): number[] {
  if (modo === 'empresa') {
    if (empresaId && Number.isFinite(empresaId)) {
      const ctx = resolveCompanyContext(userId, empresaId, 'view_company');
      return ctx.ok ? [ctx.empresa.id] : [];
    }
    return getUserCompanyAccessList(userId).map((item) => item.empresa.id);
  }
  if (modo === 'vendedor') {
    const indiv = getIndividualProfile(userId);
    return indiv ? [indiv.id] : [];
  }
  const ids = new Set<number>();
  const indiv = getIndividualProfile(userId);
  if (indiv) ids.add(indiv.id);
  getUserCompanyAccessList(userId).forEach((item) => ids.add(item.empresa.id));
  store.perfisVendedor
    .filter((p) => p.utilizador_id === userId)
    .forEach((p) => ids.add(p.id));
  return Array.from(ids);
}

function resolveChatCallerRole(
  conv: ConversaChat,
  userId: number,
  requestedModo?: string | null
): 'comprador' | 'vendedor' | null {
  const perfil = store.perfisVendedor.find((v) => v.id === conv.vendedor_id);
  const canSell = perfil ? isUserAllowedForVendorProfile(userId, perfil) : false;
  const isBuyer = conv.comprador_id === userId;

  if (requestedModo === 'comprador' && isBuyer) return 'comprador';
  if ((requestedModo === 'vendedor' || requestedModo === 'empresa') && canSell) return 'vendedor';
  if (canSell && !isBuyer) return 'vendedor';
  if (isBuyer) return 'comprador';
  if (canSell) return 'vendedor';
  return null;
}

function buildAnuncioUrl(categoria: CategoriaConversa, anuncioId: number): string {
  if (categoria === 'servico') return `../../servico/?id=${anuncioId}`;
  if (categoria === 'imovel') return `../../imovel/?id=${anuncioId}`;
  return `../../produto/?id=${anuncioId}`;
}

function serializeConversaChat(conv: ConversaChat, viewerRole: 'comprador' | 'vendedor') {
  const buyer = store.utilizadores.find((u) => u.id === conv.comprador_id);
  const perfil = store.perfisVendedor.find((v) => v.id === conv.vendedor_id);
  const owner = perfil ? store.utilizadores.find((u) => u.id === perfil.utilizador_id) : undefined;

  const contraparteNome =
    viewerRole === 'comprador'
      ? (perfil?.nome_loja || owner?.nome_completo || 'Anunciante ByClick')
      : (buyer?.nome_completo || buyer?.nome_utilizador || 'Cliente ByClick');

  const contraparteVerificada =
    viewerRole === 'comprador'
      ? Boolean(perfil?.verificado)
      : Boolean(buyer?.email_verificado || buyer?.telefone_verificado);

  const contraparteTelefone =
    viewerRole === 'comprador'
      ? (perfil?.whatsapp || perfil?.telefone_comercial || owner?.numero_telefone || '')
      : (buyer?.numero_telefone || '');

  const buyerEnd = store.enderecos.find((e) => e.utilizador_id === conv.comprador_id);
  const contraparteLocal =
    viewerRole === 'comprador'
      ? ([perfil?.municipio, perfil?.provincia].filter(Boolean).join(', ') || 'Luanda, Angola')
      : ([buyerEnd?.municipio, buyerEnd?.provincia].filter(Boolean).join(', ') || 'Luanda, Angola');

  const phoneDigits = String(contraparteTelefone || '').replace(/\D/g, '');
  const whatsappUrl = phoneDigits ? `https://wa.me/${phoneDigits}` : '';

  return {
    id: conv.id,
    comprador_id: conv.comprador_id,
    vendedor_id: conv.vendedor_id,
    categoria: conv.categoria,
    anuncio_id: conv.anuncio_id,
    titulo_anuncio: conv.titulo_anuncio,
    preco_resumo: conv.preco_resumo || '',
    modalidade_resumo: conv.modalidade_resumo || '',
    imagem_anuncio_url: conv.imagem_anuncio_url || '/imagens/demo/phone.jpg',
    anuncio_url: buildAnuncioUrl(conv.categoria, conv.anuncio_id),
    ultima_mensagem: conv.ultima_mensagem || '',
    ultima_mensagem_em: conv.ultima_mensagem_em,
    nao_lidas: viewerRole === 'comprador' ? conv.nao_lidas_comprador : conv.nao_lidas_vendedor,
    viewer_role: viewerRole,
    contraparte_nome: contraparteNome,
    contraparte_iniciais: gerarIniciaisContato(contraparteNome),
    contraparte_verificada: contraparteVerificada,
    contraparte_tipo: viewerRole === 'comprador' ? (perfil?.tipo_vendedor || 'individual') : 'comprador',
    contraparte_local: contraparteLocal,
    contraparte_meta:
      viewerRole === 'comprador'
        ? `${perfil?.tipo_vendedor === 'empresa' ? 'Loja Empresarial' : 'Anunciante Particular'} • ${contraparteLocal}`
        : `Costuma responder rápido • ${contraparteLocal}`,
    whatsapp_url: whatsappUrl,
    criado_em: conv.criado_em,
  };
}

function serializeMensagemChat(msg: MensagemChat, viewerRole: 'comprador' | 'vendedor') {
  const isCard = msg.tipo_mensagem !== 'texto' && Boolean(msg.card_meta);
  const sender = isCard ? 'card' : msg.remetente_papel === viewerRole ? 'me' : 'them';
  return {
    id: msg.id,
    conversa_id: msg.conversa_id,
    remetente_papel: msg.remetente_papel,
    sender,
    tipo_mensagem: msg.tipo_mensagem,
    texto: msg.texto,
    card_meta: msg.card_meta ?? null,
    criado_em: msg.criado_em,
  };
}

app.get('/api/v1/mensagens/conversas', authMiddleware, (req: AuthRequest, res) => {
  const modo = req.query.modo ? String(req.query.modo).trim().toLowerCase() : null;
  const empresaId = req.query.empresa_id ? Number(req.query.empresa_id) : null;
  const userId = req.user!.id;

  let list: Array<{ conv: ConversaChat; role: 'comprador' | 'vendedor' }> = [];

  if (modo === 'comprador') {
    list = store.conversasChat
      .filter((c) => c.comprador_id === userId)
      .map((conv) => ({ conv, role: 'comprador' as const }));
  } else if (modo === 'vendedor' || modo === 'empresa') {
    const profileIds = new Set(getManagedVendorProfileIds(userId, modo, empresaId));
    list = store.conversasChat
      .filter((c) => profileIds.has(c.vendedor_id))
      .map((conv) => ({ conv, role: 'vendedor' as const }));
  } else {
    const profileIds = new Set(getManagedVendorProfileIds(userId, null, empresaId));
    list = store.conversasChat
      .filter((c) => c.comprador_id === userId || profileIds.has(c.vendedor_id))
      .map((conv) => ({
        conv,
        role: profileIds.has(conv.vendedor_id) && conv.comprador_id !== userId ? ('vendedor' as const) : ('comprador' as const),
      }));
  }

  list.sort((a, b) => String(b.conv.ultima_mensagem_em || '').localeCompare(String(a.conv.ultima_mensagem_em || '')));
  const conversas = list.map((item) => serializeConversaChat(item.conv, item.role));
  const totalNaoLidas = conversas.reduce((acc, item) => acc + Number(item.nao_lidas || 0), 0);

  return res.json({
    conversas,
    total_nao_lidas: totalNaoLidas,
  });
});

app.get('/api/v1/mensagens/conversas/:id', authMiddleware, async (req: AuthRequest, res) => {
  const conv = store.conversasChat.find((c) => c.id === Number(req.params.id));
  if (!conv) return res.status(404).json({ detail: 'Conversa não encontrada.' });

  const modo = req.query.modo ? String(req.query.modo).trim().toLowerCase() : null;
  const callerRole = resolveChatCallerRole(conv, req.user!.id, modo);
  if (!callerRole) return res.status(403).json({ detail: 'Sem permissão para aceder a esta conversa.' });

  if (callerRole === 'comprador' && conv.nao_lidas_comprador > 0) {
    conv.nao_lidas_comprador = 0;
    await dbUpdateConversaChat(conv.id, { nao_lidas_comprador: 0 });
  } else if (callerRole === 'vendedor' && conv.nao_lidas_vendedor > 0) {
    conv.nao_lidas_vendedor = 0;
    await dbUpdateConversaChat(conv.id, { nao_lidas_vendedor: 0 });
  }

  const msgs = store.mensagensChat
    .filter((m) => m.conversa_id === conv.id)
    .sort((a, b) => String(a.criado_em).localeCompare(String(b.criado_em)) || a.id - b.id)
    .map((m) => serializeMensagemChat(m, callerRole));

  return res.json({
    conversa: serializeConversaChat(conv, callerRole),
    mensagens: msgs,
  });
});

app.put('/api/v1/mensagens/conversas/:id/ler', authMiddleware, async (req: AuthRequest, res) => {
  const conv = store.conversasChat.find((c) => c.id === Number(req.params.id));
  if (!conv) return res.status(404).json({ detail: 'Conversa não encontrada.' });

  const modo = req.body?.modo ? String(req.body.modo).trim().toLowerCase() : null;
  const callerRole = resolveChatCallerRole(conv, req.user!.id, modo);
  if (!callerRole) return res.status(403).json({ detail: 'Sem permissão para atualizar esta conversa.' });

  if (callerRole === 'comprador') {
    conv.nao_lidas_comprador = 0;
    await dbUpdateConversaChat(conv.id, { nao_lidas_comprador: 0 });
  } else {
    conv.nao_lidas_vendedor = 0;
    await dbUpdateConversaChat(conv.id, { nao_lidas_vendedor: 0 });
  }

  return res.json({ ok: true, conversa: serializeConversaChat(conv, callerRole) });
});

app.post('/api/v1/mensagens/conversas', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const categoriaRaw = String(d.categoria || 'produto').trim().toLowerCase();
  const categoria: CategoriaConversa =
    categoriaRaw === 'servico' ? 'servico' : categoriaRaw === 'imovel' ? 'imovel' : 'produto';
  const anuncioId = Number(d.anuncio_id);
  const textoInicial = String(d.mensagem || '').trim();

  if (!Number.isFinite(anuncioId) || anuncioId <= 0) {
    return res.status(422).json({ detail: 'Identificador do anúncio inválido.' });
  }

  let vendedorId = 0;
  let titulo = '';
  let precoResumo = '';
  let modalidadeResumo = '';
  let imgUrl = '/imagens/demo/phone.jpg';

  if (categoria === 'produto') {
    const p = store.produtos.find((item) => item.id === anuncioId);
    if (!p) return res.status(404).json({ detail: 'Produto não encontrado.' });
    vendedorId = p.vendedor_id;
    titulo = p.nome;
    precoResumo = `Kz ${Math.round(p.preco_promocional ?? p.preco).toLocaleString('pt-AO')}`;
    modalidadeResumo = p.entrega_disponivel ? 'Entrega ao domicílio' : 'Recolha / Ponto de encontro';
    imgUrl = p.imagens?.[0]?.url || imgUrl;
  } else if (categoria === 'servico') {
    const s = store.servicos.find((item) => item.id === anuncioId);
    if (!s) return res.status(404).json({ detail: 'Serviço não encontrado.' });
    vendedorId = s.vendedor_id;
    titulo = s.nome;
    precoResumo = `Kz ${Math.round(s.preco_base).toLocaleString('pt-AO')}`;
    modalidadeResumo = s.disponivel_presencial ? 'Serviço presencial' : 'Serviço online';
    imgUrl = s.imagens?.[0]?.url || '/imagens/demo/service.jpg';
  } else {
    const im = store.imoveis.find((item) => item.id === anuncioId);
    if (!im) return res.status(404).json({ detail: 'Imóvel não encontrado.' });
    vendedorId = im.vendedor_id;
    titulo = im.titulo;
    precoResumo = `Kz ${Math.round(im.preco).toLocaleString('pt-AO')}`;
    modalidadeResumo = `${im.finalidade === 'aluguer' ? 'Arrendamento' : 'Venda'} • Visita presencial`;
    imgUrl = im.imagens?.[0]?.url || '/imagens/luanda-baia.jpg';
  }

  const now = new Date().toISOString();
  let conv = store.conversasChat.find(
    (c) =>
      c.comprador_id === req.user!.id &&
      c.vendedor_id === vendedorId &&
      c.categoria === categoria &&
      c.anuncio_id === anuncioId
  );

  if (!conv) {
    conv = await dbCreateConversaChat(
      {
        comprador_id: req.user!.id,
        vendedor_id: vendedorId,
        categoria,
        anuncio_id: anuncioId,
        titulo_anuncio: titulo,
        preco_resumo: precoResumo,
        modalidade_resumo: modalidadeResumo,
        imagem_anuncio_url: imgUrl,
        ultima_mensagem: textoInicial || `Contacto iniciado sobre ${titulo}.`,
        ultima_mensagem_em: now,
        nao_lidas_comprador: 0,
        nao_lidas_vendedor: textoInicial ? 1 : 0,
        criado_em: now,
      },
      store.genId('conversaChat')
    );
    store.conversasChat.push(conv);
  }

  if (textoInicial) {
    const msg = await dbCreateMensagemChat(
      {
        conversa_id: conv.id,
        remetente_utilizador_id: req.user!.id,
        remetente_papel: 'comprador',
        tipo_mensagem: 'texto',
        texto: textoInicial,
        card_meta: null,
        criado_em: now,
      },
      store.genId('mensagemChat')
    );
    store.mensagensChat.push(msg);
    conv.ultima_mensagem = textoInicial;
    conv.ultima_mensagem_em = now;
    conv.nao_lidas_vendedor += 1;
    await dbUpdateConversaChat(conv.id, {
      ultima_mensagem: conv.ultima_mensagem,
      ultima_mensagem_em: conv.ultima_mensagem_em,
      nao_lidas_vendedor: conv.nao_lidas_vendedor,
    });
  }

  return res.status(201).json({
    conversa: serializeConversaChat(conv, 'comprador'),
  });
});

app.post('/api/v1/mensagens/conversas/:id/mensagens', authMiddleware, async (req: AuthRequest, res) => {
  const conv = store.conversasChat.find((c) => c.id === Number(req.params.id));
  if (!conv) return res.status(404).json({ detail: 'Conversa não encontrada.' });

  const modo = req.body?.modo ? String(req.body.modo).trim().toLowerCase() : null;
  const callerRole = resolveChatCallerRole(conv, req.user!.id, modo);
  if (!callerRole) return res.status(403).json({ detail: 'Sem permissão para enviar mensagem nesta conversa.' });

  const texto = String(req.body?.texto || '').trim();
  if (!texto) return res.status(422).json({ detail: 'Escreva uma mensagem antes de enviar.' });

  const rawTipo = String(req.body?.tipo_mensagem || 'texto').trim();
  const tipoMensagem: TipoMensagemChat =
    rawTipo === 'card_entrega' ||
    rawTipo === 'card_recolha' ||
    rawTipo === 'card_servico' ||
    rawTipo === 'card_imovel'
      ? rawTipo
      : 'texto';
  const cardMeta = (req.body?.card_meta ?? null) as MensagemCardMeta | null;

  const now = new Date().toISOString();
  const msg = await dbCreateMensagemChat(
    {
      conversa_id: conv.id,
      remetente_utilizador_id: req.user!.id,
      remetente_papel: callerRole,
      tipo_mensagem: tipoMensagem,
      texto,
      card_meta: cardMeta,
      criado_em: now,
    },
    store.genId('mensagemChat')
  );
  store.mensagensChat.push(msg);

  conv.ultima_mensagem = texto;
  conv.ultima_mensagem_em = now;
  if (callerRole === 'comprador') {
    conv.nao_lidas_vendedor += 1;
    conv.nao_lidas_comprador = 0;
  } else {
    conv.nao_lidas_comprador += 1;
    conv.nao_lidas_vendedor = 0;
  }

  await dbUpdateConversaChat(conv.id, {
    ultima_mensagem: conv.ultima_mensagem,
    ultima_mensagem_em: conv.ultima_mensagem_em,
    nao_lidas_comprador: conv.nao_lidas_comprador,
    nao_lidas_vendedor: conv.nao_lidas_vendedor,
  });

  return res.status(201).json({
    mensagem: serializeMensagemChat(msg, callerRole),
    conversa: serializeConversaChat(conv, callerRole),
  });
});

// ─────────────────────────── ADMIN ───────────────────────────

interface AdminDenunciaItem {
  id: number;
  alvo_nome: string;
  alvo_tipo: 'loja' | 'produto' | 'servico' | 'imovel' | 'utilizador';
  vendedor_id?: number | null;
  motivo: string;
  detalhes: string;
  autor_email: string;
  status: 'pendente' | 'em_analise' | 'resolvida' | 'arquivada';
  criado_em: string;
}

const adminDenunciasQueue: AdminDenunciaItem[] = [
  {
    id: 1,
    alvo_nome: 'Anúncio de Equipamento sem Comprovativo',
    alvo_tipo: 'produto',
    vendedor_id: null,
    motivo: 'Preço incompatível / suspeita de fraude',
    detalhes: 'Utilizador reportou pedido de pagamento antecipado fora da plataforma.',
    autor_email: 'comprador@teste.com',
    status: 'pendente',
    criado_em: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  },
];
let nextDenunciaId = 2;

function requireAdminUser(req: AuthRequest, res: Response): boolean {
  if (!req.user || req.user.tipo_utilizador !== 'admin') {
    res.status(403).json({ detail: 'Não tem permissões de administrador' });
    return false;
  }
  return true;
}

app.get('/api/v1/admin/dashboard', authMiddleware, (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const rawPeriodo = String(req.query.periodo || '30d');
  const periodo: AdminChartPeriod =
    rawPeriodo === '7d' || rawPeriodo === '90d' || rawPeriodo === '1y' ? rawPeriodo : '30d';

  const summary = computeAdminDashboardSummary({
    utilizadores: store.utilizadores,
    perfisVendedor: store.perfisVendedor,
    enderecos: store.enderecos,
    produtos: store.produtos,
    servicos: store.servicos,
    imoveis: store.imoveis,
    avaliacoes: store.avaliacoes,
    notificacoes: store.notificacoes,
    lojasEmpresa: store.lojasEmpresa,
    periodo,
  });

  const directory = buildUserDirectory(
    store.utilizadores,
    store.perfisVendedor,
    store.enderecos
  );

  const registrosRecentes = directory.filter((u) => u.conta_categoria !== 'admin').slice(0, 8);
  const lojasPendentes = directory.filter(
    (u) => u.perfil_vendedor && !u.perfil_vendedor.verificado
  );

  const adminNotifs = store.notificacoes
    .filter((n) => n.utilizador_id === req.user!.id)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .slice(0, 10);

  const alertas: Array<{
    id: string;
    tipo: 'warning' | 'info' | 'error' | 'success';
    mensagem: string;
    criado_em: string;
    lida?: boolean;
    targetView?: string;
  }> = [];

  for (const p of lojasPendentes.slice(0, 3)) {
    alertas.push({
      id: `pend-${p.id}`,
      tipo: 'warning',
      mensagem: `Registo de ${p.conta_categoria === 'empresa' ? 'empresa' : 'vendedor'} "${p.perfil_vendedor?.nome_loja || p.nome_completo}" aguardando aprovação.`,
      criado_em: p.criado_em,
      targetView: 'registros',
    });
  }

  for (const d of adminDenunciasQueue.filter((x) => x.status === 'pendente').slice(0, 2)) {
    alertas.push({
      id: `den-${d.id}`,
      tipo: 'error',
      mensagem: `Denúncia em "${d.alvo_nome}": ${d.motivo}.`,
      criado_em: d.criado_em,
      targetView: 'denuncias',
    });
  }

  for (const n of adminNotifs.slice(0, 4)) {
    alertas.push({
      id: `notif-${n.id}`,
      tipo: n.tipo === 'alerta' ? 'warning' : 'info',
      mensagem: `${n.titulo}: ${n.mensagem}`,
      criado_em: n.criado_em,
      lida: n.lida,
      targetView: 'configuracoes',
    });
  }

  const avaliacoesResumo = buildAdminRatingsSummary({
    utilizadores: store.utilizadores,
    perfisVendedor: store.perfisVendedor,
    produtos: store.produtos,
    servicos: store.servicos,
    imoveis: store.imoveis,
    avaliacoes: store.avaliacoes,
  });

  return res.json({
    summary,
    registrosRecentes,
    lojasPendentes,
    alertas: alertas.slice(0, 6),
    denuncias: adminDenunciasQueue,
    mapPoints: summary.mapPoints,
    avaliacoesResumo,
  });
});

app.get('/api/v1/admin/utilizadores', authMiddleware, (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const directory = buildUserDirectory(
    store.utilizadores,
    store.perfisVendedor,
    store.enderecos
  );
  return res.json(directory);
});

app.patch('/api/v1/admin/utilizadores/:id/estado', authMiddleware, async (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const targetId = Number(req.params.id);
  const target = store.utilizadores.find((u) => u.id === targetId);
  if (!target) {
    return res.status(404).json({ detail: 'Utilizador não encontrado' });
  }
  if (target.id === req.user!.id) {
    return res.status(400).json({ detail: 'Não pode bloquear a sua própria conta de administrador' });
  }
  if (target.tipo_utilizador === 'admin' && !req.body?.ativo) {
    return res.status(400).json({ detail: 'Não é permitido bloquear contas de administrador' });
  }
  const ativo = Boolean(req.body?.ativo);
  target.ativo = ativo;
  await dbUpdateUtilizador(target.id, { ativo });

  const perfil = store.perfisVendedor.find((p) => p.utilizador_id === target.id);
  if (perfil) {
    perfil.ativo = ativo;
    await dbUpdatePerfilVendedor(perfil.id, { ativo });
  }

  return res.json({
    mensagem: ativo ? 'Utilizador ativado com sucesso' : 'Utilizador bloqueado com sucesso',
    id: target.id,
    ativo: target.ativo,
  });
});

app.patch('/api/v1/admin/vendedores/:id/verificacao', authMiddleware, async (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const perfilId = Number(req.params.id);
  const perfil = store.perfisVendedor.find((p) => p.id === perfilId || p.utilizador_id === perfilId);
  if (!perfil) {
    return res.status(404).json({ detail: 'Perfil de vendedor/empresa não encontrado' });
  }

  const dono = store.utilizadores.find((u) => u.id === perfil.utilizador_id);
  const aprovado = req.body?.verificado !== false;
  perfil.verificado = aprovado;
  if (aprovado && (!dono || isAccountActive(dono))) perfil.ativo = true;

  await dbUpdatePerfilVendedor(perfil.id, {
    verificado: perfil.verificado,
    ativo: perfil.ativo,
  });

  const notif = await dbCreateNotificacao(
    {
      utilizador_id: perfil.utilizador_id,
      titulo: aprovado ? 'Conta verificada pela ByClick' : 'Verificação pendente de revisão',
      mensagem: aprovado
        ? `A loja/empresa "${perfil.nome_loja}" foi verificada pela equipa de administração.`
        : `A verificação da loja "${perfil.nome_loja}" precisa de revisão nos documentos enviados.`,
      lida: false,
      tipo: aprovado ? 'sistema' : 'alerta',
      criado_em: new Date().toISOString(),
    },
    store.genId('notificacao')
  );
  store.notificacoes.push(notif);

  return res.json({
    mensagem: aprovado ? 'Loja/empresa aprovada com sucesso' : 'Verificação colocada em revisão',
    perfil,
  });
});

app.post('/api/v1/admin/avisos', authMiddleware, async (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const titulo = String(req.body?.titulo || '').trim();
  const mensagem = String(req.body?.mensagem || '').trim();
  const publico = String(req.body?.publico || 'todos').trim();

  if (!titulo || !mensagem) {
    return res.status(400).json({ detail: 'Título e mensagem do aviso são obrigatórios' });
  }

  const perfilByUser = new Map(store.perfisVendedor.map((p) => [p.utilizador_id, p]));
  const destinos = store.utilizadores.filter((u) => {
    if (!u.ativo || u.tipo_utilizador === 'admin') return false;
    if (publico === 'comprador') return u.tipo_utilizador === 'comprador';
    if (publico === 'vendedor') return u.tipo_utilizador === 'vendedor';
    if (publico === 'empresa') {
      return u.tipo_utilizador === 'vendedor' && perfilByUser.get(u.id)?.tipo_vendedor === 'empresa';
    }
    return true;
  });

  const now = new Date().toISOString();
  let enviados = 0;
  for (const dest of destinos) {
    const n = await dbCreateNotificacao(
      {
        utilizador_id: dest.id,
        titulo,
        mensagem,
        lida: false,
        tipo: 'aviso',
        criado_em: now,
      },
      store.genId('notificacao')
    );
    store.notificacoes.push(n);
    enviados++;
  }

  // Registar também para o próprio administrador para histórico
  const adminCopy = await dbCreateNotificacao(
    {
      utilizador_id: req.user!.id,
      titulo: `Aviso enviado (${enviados} destinatários)`,
      mensagem: `${titulo} — ${mensagem}`,
      lida: true,
      tipo: 'sistema',
      criado_em: now,
    },
    store.genId('notificacao')
  );
  store.notificacoes.push(adminCopy);

  return res.status(201).json({
    mensagem: `Aviso enviado para ${enviados} utilizador(es).`,
    enviados,
  });
});

app.get('/api/v1/admin/denuncias', authMiddleware, (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  return res.json(adminDenunciasQueue);
});

app.post('/api/v1/denuncias', (req, res) => {
  const alvoNome = String(req.body?.alvo_nome || '').trim();
  const motivo = String(req.body?.motivo || '').trim();
  const detalhes = String(req.body?.detalhes || '').trim();
  if (!alvoNome || !motivo) {
    return res.status(400).json({ detail: 'Indique o alvo e o motivo da denúncia' });
  }
  const item: AdminDenunciaItem = {
    id: nextDenunciaId++,
    alvo_nome: alvoNome,
    alvo_tipo: (req.body?.alvo_tipo || 'loja') as AdminDenunciaItem['alvo_tipo'],
    vendedor_id: req.body?.vendedor_id ? Number(req.body.vendedor_id) : null,
    motivo,
    detalhes: detalhes || 'Sem detalhes adicionais.',
    autor_email: String(req.body?.autor_email || 'anonimo@byclick.ao'),
    status: 'pendente',
    criado_em: new Date().toISOString(),
  };
  adminDenunciasQueue.unshift(item);
  return res.status(201).json(item);
});

app.patch('/api/v1/admin/denuncias/:id', authMiddleware, (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const item = adminDenunciasQueue.find((d) => d.id === Number(req.params.id));
  if (!item) {
    return res.status(404).json({ detail: 'Denúncia não encontrada' });
  }
  const status = req.body?.status;
  if (status === 'pendente' || status === 'em_analise' || status === 'resolvida' || status === 'arquivada') {
    item.status = status;
  }
  return res.json(item);
});

app.put('/api/v1/admin/meu-perfil', authMiddleware, async (req: AuthRequest, res) => {
  if (!requireAdminUser(req, res)) return;
  const d = req.body || {};
  if (d.nome_completo) req.user!.nome_completo = d.nome_completo;
  if (d.numero_telefone) req.user!.numero_telefone = d.numero_telefone;
  if (d.foto_perfil) {
    req.user!.foto_perfil_url = await saveBase64Image(d.foto_perfil, `admin/${req.user!.id}`, 'perfil');
  }
  await dbUpdateUtilizador(req.user!.id, {
    nome_completo: req.user!.nome_completo,
    numero_telefone: req.user!.numero_telefone,
    foto_perfil_url: req.user!.foto_perfil_url,
  });
  return res.json({ mensagem: 'Perfil atualizado com sucesso' });
});

// ─────────────────────────── IMÓVEIS ───────────────────────────

app.get('/api/v1/imoveis', (req, res) => {
  const vendedorId = req.query.vendedor_id ? Number(req.query.vendedor_id) : null;
  const tipoNegocio = req.query.tipo_negocio as string | undefined;
  const tipoImovel = req.query.tipo_imovel as string | undefined;
  const limit = Number(req.query.limit || 50);
  const skip = Number(req.query.skip || 0);

  let list = store.imoveis.filter((i) => {
    if (!i.ativo) return false;
    const loja = store.perfisVendedor.find((v) => v.id === i.vendedor_id);
    const dono = donoByLoja(i.vendedor_id);
    return isListingOwnerActive(loja, dono);
  });
  if (vendedorId) list = list.filter((i) => i.vendedor_id === vendedorId);
  if (tipoNegocio) list = list.filter((i) => i.finalidade === tipoNegocio);
  if (tipoImovel) list = list.filter((i) => i.tipo_imovel === tipoImovel);

  return res.json(
    list.slice(skip, skip + limit).map((i) => {
      const loja = store.perfisVendedor.find((v) => v.id === i.vendedor_id);
      const dono = donoByLoja(i.vendedor_id);
      const end = dono ? store.enderecos.find((e) => e.utilizador_id === dono.id) : undefined;
      return {
        ...i,
        vendedor_nome: loja?.nome_loja ?? null,
        vendedor_telefone: dono?.numero_telefone ?? null,
        vendedor_latitude: end?.latitude ?? null,
        vendedor_longitude: end?.longitude ?? null,
      };
    })
  );
});

app.get('/api/v1/imoveis/:id', (req, res) => {
  const i = store.imoveis.find((im) => im.id === Number(req.params.id) && im.ativo);
  if (!i) return res.status(404).json({ detail: 'Imóvel não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === i.vendedor_id);
  const dono = donoByLoja(i.vendedor_id);
  const end = dono ? store.enderecos.find((e) => e.utilizador_id === dono.id) : undefined;
  return res.json({
    ...i,
    vendedor_nome: loja?.nome_loja ?? null,
    vendedor_telefone: dono?.numero_telefone ?? null,
    vendedor_latitude: end?.latitude ?? null,
    vendedor_longitude: end?.longitude ?? null,
  });
});

app.post('/api/v1/imoveis', authMiddleware, async (req: AuthRequest, res) => {
  const d = req.body || {};
  const resolved = resolveCatalogWriteProfile(req, d.empresa_id ? Number(d.empresa_id) : null);
  if (!resolved.ok) return res.status(resolved.status).json({ detail: resolved.detail });
  const loja = resolved.perfil;

  if (!d.titulo || !(Number(d.preco) > 0)) {
    return res.status(422).json({ detail: 'Título e preço positivo são obrigatórios' });
  }
  const finalidadeRaw = String(d.finalidade || 'venda').toLowerCase();
  const finalidadeNorm: 'venda' | 'aluguer' =
    finalidadeRaw === 'arrendamento' || finalidadeRaw === 'aluguer' ? 'aluguer' : 'venda';
  const ownership = normalizeImovelOwnership(d.proprietario_tipo, d.autorizacao_terceiro_info);
  const now = new Date().toISOString();
  try {
    const imovel = await dbCreateImovel(
      {
        vendedor_id: loja.id,
        titulo: String(d.titulo).trim(),
        descricao: d.descricao ?? null,
        preco: Number(d.preco),
        moeda: d.moeda || 'AOA',
        finalidade: finalidadeNorm,
        tipo_imovel: d.tipo_imovel || 'apartamento',
        tipologia: d.tipologia ?? null,
        quartos: d.quartos ?? null,
        casas_de_banho: d.casas_de_banho ?? null,
        area_m2: d.area_m2 !== undefined && d.area_m2 !== null && d.area_m2 !== '' ? Number(d.area_m2) : null,
        provincia: d.provincia ?? null,
        municipio: d.municipio ?? null,
        bairro: d.bairro ?? null,
        endereco_completo: d.endereco_completo ?? null,
        latitude: d.latitude !== undefined && d.latitude !== null && d.latitude !== '' ? Number(d.latitude) : null,
        longitude: d.longitude !== undefined && d.longitude !== null && d.longitude !== '' ? Number(d.longitude) : null,
        ativo: true,
        destaque: false,
        avaliacao_media: 0,
        total_avaliacoes: 0,
        criado_em: now,
        atualizado_em: now,
        imagens: d.imagem
          ? [{ id: store.genId('imagem'), url: await saveBase64Image(d.imagem, `imoveis/${loja.id}`, 'capa'), principal: true }]
          : [],
        proprietario_tipo: ownership.proprietario_tipo,
        autorizacao_terceiro_info: ownership.autorizacao_terceiro_info,
      },
      store.genId('imovel')
    );
    store.imoveis.push(imovel);
    return res.status(201).json(imovel);
  } catch (err) {
    console.error('Erro ao criar imóvel:', err);
    return res.status(500).json({ detail: 'Erro ao guardar imóvel na base de dados.' });
  }
});

app.put('/api/v1/imoveis/:id', authMiddleware, async (req: AuthRequest, res) => {
  const imovel = store.imoveis.find((im) => im.id === Number(req.params.id) && im.ativo);
  if (!imovel) return res.status(404).json({ detail: 'Imóvel não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === imovel.vendedor_id);
  if (!loja) return res.status(404).json({ detail: 'Perfil associado não encontrado' });

  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'manage_catalog');
    if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  } else if (loja.utilizador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Sem permissão para editar este imóvel' });
  }

  const d = req.body || {};
  if (d.titulo !== undefined) imovel.titulo = String(d.titulo).trim();
  if (d.descricao !== undefined) imovel.descricao = d.descricao;
  if (d.preco !== undefined) imovel.preco = Number(d.preco);
  if (d.finalidade !== undefined) {
    const finalidadeRaw = String(d.finalidade).toLowerCase();
    imovel.finalidade = finalidadeRaw === 'arrendamento' || finalidadeRaw === 'aluguer' ? 'aluguer' : 'venda';
  }
  if (d.tipo_imovel !== undefined) imovel.tipo_imovel = d.tipo_imovel;
  if (d.tipologia !== undefined) imovel.tipologia = d.tipologia;
  if (d.area_m2 !== undefined) imovel.area_m2 = d.area_m2 ? Number(d.area_m2) : null;
  if (d.provincia !== undefined) imovel.provincia = d.provincia;
  if (d.municipio !== undefined) imovel.municipio = d.municipio;
  if (d.bairro !== undefined) imovel.bairro = d.bairro;
  if (d.endereco_completo !== undefined) imovel.endereco_completo = d.endereco_completo;
  if (d.latitude !== undefined) imovel.latitude = d.latitude ? Number(d.latitude) : null;
  if (d.longitude !== undefined) imovel.longitude = d.longitude ? Number(d.longitude) : null;
  if (d.proprietario_tipo !== undefined || d.autorizacao_terceiro_info !== undefined) {
    const ownership = normalizeImovelOwnership(
      d.proprietario_tipo ?? imovel.proprietario_tipo,
      d.autorizacao_terceiro_info ?? imovel.autorizacao_terceiro_info
    );
    imovel.proprietario_tipo = ownership.proprietario_tipo;
    imovel.autorizacao_terceiro_info = ownership.autorizacao_terceiro_info;
  }
  if (d.imagem) {
    imovel.imagens = [
      { id: store.genId('imagem'), url: await saveBase64Image(d.imagem, `imoveis/${loja.id}`, 'capa'), principal: true },
    ];
  }
  imovel.atualizado_em = new Date().toISOString();
  await dbUpdateImovel(imovel.id, {
    titulo: imovel.titulo,
    descricao: imovel.descricao,
    preco: imovel.preco,
    finalidade: imovel.finalidade,
    tipo_imovel: imovel.tipo_imovel,
    tipologia: imovel.tipologia,
    area_m2: imovel.area_m2,
    provincia: imovel.provincia,
    municipio: imovel.municipio,
    bairro: imovel.bairro,
    endereco_completo: imovel.endereco_completo,
    latitude: imovel.latitude,
    longitude: imovel.longitude,
    imagens: imovel.imagens,
    atualizado_em: imovel.atualizado_em,
    proprietario_tipo: imovel.proprietario_tipo ?? 'proprio',
    autorizacao_terceiro_info: imovel.autorizacao_terceiro_info ?? null,
  });
  return res.json(imovel);
});

app.delete('/api/v1/imoveis/:id', authMiddleware, async (req: AuthRequest, res) => {
  const imovel = store.imoveis.find((im) => im.id === Number(req.params.id));
  if (!imovel) return res.status(404).json({ detail: 'Imóvel não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === imovel.vendedor_id);
  if (!loja) return res.status(404).json({ detail: 'Perfil associado não encontrado' });
  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'manage_catalog');
    if (!ctx.ok) return res.status(ctx.status).json({ detail: ctx.detail });
  } else if (loja.utilizador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Sem permissão para apagar este imóvel' });
  }
  imovel.ativo = false;
  await dbUpdateImovel(imovel.id, { ativo: false });
  return res.status(204).send();
});

app.post('/api/v1/imoveis/:id/propostas', authMiddleware, async (req: AuthRequest, res) => {
  const imovel = store.imoveis.find((im) => im.id === Number(req.params.id) && im.ativo);
  if (!imovel) return res.status(404).json({ detail: 'Imóvel não encontrado' });
  const now = new Date().toISOString();
  const proposta = await dbCreatePropostaImovel(
    {
      imovel_id: imovel.id,
      comprador_id: req.user!.id,
      mensagem: req.body?.mensagem || '',
      valor_proposto: req.body?.valor_proposto ? Number(req.body.valor_proposto) : null,
      status: 'pendente',
      criado_em: now,
      atualizado_em: now,
    },
    store.genId('proposta')
  );
  store.propostasImovel.push(proposta);

  let conv = store.conversasChat.find(
    (c) =>
      c.comprador_id === req.user!.id &&
      c.vendedor_id === imovel.vendedor_id &&
      c.categoria === 'imovel' &&
      c.anuncio_id === imovel.id
  );
  const textoProp = String(req.body?.mensagem || '').trim() || `Proposta de visita/negociação para ${imovel.titulo}.`;
  if (!conv) {
    conv = await dbCreateConversaChat(
      {
        comprador_id: req.user!.id,
        vendedor_id: imovel.vendedor_id,
        categoria: 'imovel',
        anuncio_id: imovel.id,
        titulo_anuncio: imovel.titulo,
        preco_resumo: `Kz ${Math.round(imovel.preco).toLocaleString('pt-AO')}`,
        modalidade_resumo: `${imovel.finalidade === 'aluguer' ? 'Arrendamento' : 'Venda'} • Visita presencial`,
        imagem_anuncio_url: imovel.imagens?.[0]?.url || '/images/luanda-baia.jpg',
        ultima_mensagem: textoProp,
        ultima_mensagem_em: now,
        nao_lidas_comprador: 0,
        nao_lidas_vendedor: 1,
        criado_em: now,
      },
      store.genId('conversaChat')
    );
    store.conversasChat.push(conv);
  } else {
    conv.ultima_mensagem = textoProp;
    conv.ultima_mensagem_em = now;
    conv.nao_lidas_vendedor += 1;
    await dbUpdateConversaChat(conv.id, {
      ultima_mensagem: conv.ultima_mensagem,
      ultima_mensagem_em: conv.ultima_mensagem_em,
      nao_lidas_vendedor: conv.nao_lidas_vendedor,
    });
  }

  const chatMsg = await dbCreateMensagemChat(
    {
      conversa_id: conv.id,
      remetente_utilizador_id: req.user!.id,
      remetente_papel: 'comprador',
      tipo_mensagem: 'card_imovel',
      texto: textoProp,
      card_meta: {
        badge: 'Visita / Proposta • Imóvel',
        badgeVariant: 'success',
        titulo: req.body?.valor_proposto
          ? `Proposta: Kz ${Math.round(Number(req.body.valor_proposto)).toLocaleString('pt-AO')}`
          : 'Solicitação de visita ao imóvel',
        detalhes: textoProp,
      },
      criado_em: now,
    },
    store.genId('mensagemChat')
  );
  store.mensagensChat.push(chatMsg);

  return res.json({
    ...proposta,
    conversa_id: conv.id,
    comprador_nome: req.user!.nome_completo,
    comprador_telefone: req.user!.numero_telefone,
  });
});

app.get('/api/v1/imoveis/:id/propostas', authMiddleware, (req: AuthRequest, res) => {
  const imovel = store.imoveis.find((im) => im.id === Number(req.params.id));
  if (!imovel) return res.status(404).json({ detail: 'Imóvel não encontrado' });
  const loja = store.perfisVendedor.find((v) => v.id === imovel.vendedor_id);
  if (!loja) return res.status(403).json({ detail: 'Não tem permissão para ver estas propostas' });
  if (loja.tipo_vendedor === 'empresa') {
    const ctx = resolveCompanyContext(req.user!.id, loja.id, 'view_company');
    if (!ctx.ok) return res.status(403).json({ detail: 'Não tem permissão para ver estas propostas' });
  } else if (loja.utilizador_id !== req.user!.id) {
    return res.status(403).json({ detail: 'Não tem permissão para ver estas propostas' });
  }
  const props = store.propostasImovel
    .filter((p) => p.imovel_id === imovel.id)
    .map((p) => {
      const comp = store.utilizadores.find((u) => u.id === p.comprador_id);
      return {
        ...p,
        comprador_nome: comp?.nome_completo || 'Cliente',
        comprador_telefone: comp?.numero_telefone || '',
      };
    });
  return res.json(props);
});

// Fallback for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ detail: 'Endpoint não encontrado' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`ByClick Marketplace running on http://localhost:${PORT}`);
  const cleanupAuthRecords = () => {
    const now = Date.now();
    store.codigosPreRegisto = store.codigosPreRegisto.filter(c => !((c.usado || c.expira_em <= now) && c.expira_em <= now - 24 * 60 * 60 * 1000));
    store.codigosVerificacao = store.codigosVerificacao.filter(c => !((c.usado || c.expira_em <= now) && c.expira_em <= now - 24 * 60 * 60 * 1000));
    void dbCleanupAuthRecords(now).catch(() => undefined);
  };
  cleanupAuthRecords();
  const cleanupTimer = setInterval(cleanupAuthRecords, 60 * 60 * 1000);
  cleanupTimer.unref();
});
