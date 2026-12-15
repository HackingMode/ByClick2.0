/**
 * API Client para ByClick.
 */

// O servidor Node local serve simultaneamente o frontend e a API (por defeito na porta 3000).
// Caso os ficheiros sejam abertos via Live Server (5500/5501) ou file://, aponta para o servidor Node local.
const isStandaloneStatic =
  window.location.protocol === 'file:' ||
  ['5500', '5501'].includes(window.location.port);
const hostname = (window.location.hostname || '').toLowerCase();
const isLocalOrPrivateHost = hostname === 'localhost' || hostname.endsWith('.localhost') ||
  hostname === '127.0.0.1' || hostname === '::1' ||
  /^10\./.test(hostname) || /^192\.168\./.test(hostname) ||
  /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) || /^169\.254\./.test(hostname);
const isProductionHost = !isLocalOrPrivateHost && window.location.protocol !== 'file:';
const DEFAULT_API_BASE_URL = isProductionHost
  ? '/api/v1'
  : `${isStandaloneStatic ? `http://${window.location.hostname || '127.0.0.1'}:3000` : window.location.origin}/api/v1`;
const API_BASE_URL = window.BYCLICK_API_BASE_URL || DEFAULT_API_BASE_URL;

function avatarByClick(nome) {
  const initials = String(nome || 'Utilizador').trim().split(/\s+/).slice(0, 2).map(p => Array.from(p)[0] || '').join('').replace(/[^\p{L}\p{N}]/gu, '').toUpperCase() || 'U';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="#e8d4c9"/><text x="60" y="70" text-anchor="middle" font-family="Arial,sans-serif" font-size="38" font-weight="600" fill="#843c28">${initials}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function normalizarTelefone(telefone) {
  const digitos = String(telefone || '').replace(/\D/g, '').replace(/^00/, '');

  if (digitos.length === 9) {
    return `244${digitos}`;
  }

  if (digitos.length === 12 && digitos.startsWith('244')) {
    return digitos;
  }

  throw new Error('Numero de telefone invalido');
}

function extrairMensagemErro(error) {
  if (Array.isArray(error.data?.detail)) {
    return error.data.detail
      .map(item => item.msg || item.message || JSON.stringify(item))
      .join('\n');
  }

  if (error.data?.detail) {
    return error.data.detail;
  }

  if (typeof error.data === 'string') {
    return error.data;
  }

  return error.message;
}

function respostaErro(error) {
  return {
    success: false,
    error: extrairMensagemErro(error),
    code: error.data?.code || null,
    support_whatsapp: error.data?.support_whatsapp || null,
    support_whatsapp_display: error.data?.support_whatsapp_display || null,
    support_whatsapp_url: error.data?.support_whatsapp_url || null,
    details: error.data,
    status: error.status
  };
}

function resolveLoginRedirectUrl() {
  const path = window.location.pathname;
  if (path.includes('/paineis/')) return '../../login/?blocked=1';
  if (
    path.includes('/vitrine/') ||
    path.includes('/explorar/') ||
    path.includes('/produto/') ||
    path.includes('/servico/') ||
    path.includes('/imovel/') ||
    path.includes('/checkout/')
  ) {
    return '../login/?blocked=1';
  }
  return '/login/?blocked=1';
}

async function apiCall(method, endpoint, data = null) {
  const url = `${API_BASE_URL}${endpoint}`;
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
  };

  const token = localStorage.getItem('access_token');
  if (token) {
    options.headers.Authorization = `Bearer ${token}`;
  }

  if (data) {
    options.body = JSON.stringify(data);
  }

  try {
    const response = await fetch(url, options);
    const body = await response.text();
    let result = null;
    if (body) {
      try { result = JSON.parse(body); }
      catch (_) {
        throw { status: response.status, message: response.ok ? 'Resposta inválida do servidor' : `Erro do servidor (${response.status}). Tente novamente.` };
      }
    }

    if (!response.ok) {
      if (
        response.status === 403 &&
        result?.code === 'ACCOUNT_BLOCKED' &&
        !endpoint.startsWith('/auth/login') &&
        !endpoint.startsWith('/auth/firebase')
      ) {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('token_type');
        localStorage.removeItem('login_timestamp');
        localStorage.removeItem('usuario');
        try {
          sessionStorage.setItem('byclick_blocked_notice', JSON.stringify(result));
        } catch (_) {
          // ignore storage quota errors
        }
        if (!window.location.pathname.includes('/login')) {
          window.location.href = resolveLoginRedirectUrl();
        }
      }
      throw {
        status: response.status,
        message: result?.detail || `Erro na requisição (${response.status})`,
        data: result
      };
    }

    return result;
  } catch (error) {
    if (error.status !== undefined) {
      throw error;
    }

    throw {
      status: 0,
      message: 'Erro de conexao com o servidor',
      error: error.message
    };
  }
}

async function postComToleranciaSchema(endpoint, payload) {
  try {
    return await apiCall('POST', endpoint, payload);
  } catch (error) {
    if (error.status === 422 && Array.isArray(error.data?.detail)) {
      const camposExtras = error.data.detail
        .filter(item => item?.type === 'extra_forbidden' && Array.isArray(item.loc))
        .map(item => item.loc[item.loc.length - 1])
        .filter(Boolean);

      if (camposExtras.length > 0) {
        const payloadLimpo = { ...payload };
        camposExtras.forEach(campo => {
          delete payloadLimpo[campo];
        });
        return await apiCall('POST', endpoint, payloadLimpo);
      }
    }
    throw error;
  }
}

async function registarCliente(dados) {
  return registarComprador(dados);
}

async function registarComprador(dados) {
  try {
    const payload = {
      nome_completo: dados.nome_completo,
      nome_utilizador: dados.nome_utilizador,
      email: dados.email,
      numero_telefone: normalizarTelefone(dados.numero_telefone),
      senha: dados.senha,
      confirmar_senha: dados.confirmar_senha,
      codigo_email: dados.codigo_email || null,
      codigo_sms: dados.codigo_sms || null,
      data_nascimento: dados.data_nascimento || null,
      genero: dados.genero?.toLowerCase() || null,
      provincia: dados.provincia || null,
      municipio: dados.municipio || null,
      bairro: dados.bairro || null,
      endereco_completo: dados.endereco_completo || null,
      nif: dados.nif || null,
    };
    if (dados.foto_perfil) {
      payload.foto_perfil = dados.foto_perfil;
    }

    const response = await postComToleranciaSchema('/auth/registar-cliente', payload);

    return {
      success: true,
      data: response,
      utilizador_id: response.utilizador_id,
      mensagem: response.mensagem
    };
  } catch (error) {
    return respostaErro(error);
  }
}

async function registarAnunciante(dados) {
  return registarVendedor(dados);
}

async function registarVendedor(dados) {
  try {
    const payload = {
      nome_completo: dados.nome_completo,
      nome_utilizador: dados.nome_utilizador,
      email: dados.email,
      numero_telefone: normalizarTelefone(dados.numero_telefone),
      senha: dados.senha,
      confirmar_senha: dados.confirmar_senha,
      data_nascimento: dados.data_nascimento || null,
      genero: dados.genero?.toLowerCase() || null,
      provincia: dados.provincia || null,
      municipio: dados.municipio || null,
      bairro: dados.bairro || null,
      endereco_completo: dados.endereco_completo || null,
      numero_bi: dados.numero_bi,
      nome_loja: dados.nome_loja || dados.nome_utilizador,
      descricao_loja: dados.descricao_loja || null,
      tipo_loja: dados.tipo_loja || 'produtos'
    };
    if (dados.whatsapp) {
      payload.whatsapp = normalizarTelefone(dados.whatsapp);
    }
    if (dados.nif) {
      payload.nif = dados.nif;
    }
    if (dados.data_emissao) {
      payload.data_emissao = dados.data_emissao;
    }
    if (dados.data_validade) {
      payload.data_validade = dados.data_validade;
    }
    if (dados.latitude !== undefined && dados.latitude !== null) {
      payload.latitude = dados.latitude;
    }
    if (dados.longitude !== undefined && dados.longitude !== null) {
      payload.longitude = dados.longitude;
    }
    if (dados.foto_perfil) {
      payload.foto_perfil = dados.foto_perfil;
    }
    if (dados.foto_rosto) {
      payload.foto_rosto = dados.foto_rosto;
    }
    if (dados.codigo_sms) {
      payload.codigo_sms = dados.codigo_sms;
    }
    if (dados.codigo_email) {
      payload.codigo_email = dados.codigo_email;
    }
    if (dados.aceitou_termos !== undefined) {
      payload.aceitou_termos = Boolean(dados.aceitou_termos);
    }

    const response = await postComToleranciaSchema('/auth/registar-anunciante', payload);

    return {
      success: true,
      data: response,
      utilizador_id: response.utilizador_id,
      mensagem: response.mensagem
    };
  } catch (error) {
    return respostaErro(error);
  }
}

async function registarEmpresa(dados) {
  try {
    const payload = {
      nome_empresa: dados.nome_empresa,
      nif: dados.nif,
      tipo_empresa: dados.tipo_empresa || null,
      categoria_principal: dados.categoria_principal || null,
      data_criacao: dados.data_criacao || null,
      provincia: dados.provincia,
      municipio: dados.municipio,
      telefone: normalizarTelefone(dados.telefone),
      email: dados.email,
      descricao: valorOuNull(dados.descricao),
      senha: dados.senha,
      confirmar_senha: dados.confirmar_senha,
      nome_utilizador: dados.nome_utilizador || null,
      tipo_loja: dados.tipo_loja || 'ambos'
    };
    if (dados.codigo_email) payload.codigo_email = dados.codigo_email;
    if (dados.codigo_sms) payload.codigo_sms = dados.codigo_sms;

    if (dados.whatsapp) {
      payload.whatsapp = normalizarTelefone(dados.whatsapp);
    }
    if (dados.telefone_alternativo) {
      payload.telefone_alternativo = normalizarTelefone(dados.telefone_alternativo);
    }
    if (dados.ano_fundacao !== undefined && dados.ano_fundacao !== null) {
      payload.ano_fundacao = dados.ano_fundacao;
    }
    if (dados.bairro) {
      payload.bairro = dados.bairro;
    }
    if (dados.endereco_completo) {
      payload.endereco_completo = dados.endereco_completo;
    }
    if (dados.numero_edificio) {
      payload.numero_edificio = dados.numero_edificio;
    }
    if (dados.latitude !== undefined && dados.latitude !== null) {
      payload.latitude = dados.latitude;
    }
    if (dados.longitude !== undefined && dados.longitude !== null) {
      payload.longitude = dados.longitude;
    }
    if (dados.website) {
      payload.website = dados.website;
    }
    if (dados.foto_perfil) {
      payload.foto_perfil = dados.foto_perfil;
    }
    if (dados.certidao_comercial) {
      payload.certidao_comercial = dados.certidao_comercial;
    }
    if (dados.aceitou_termos !== undefined) {
      payload.aceitou_termos = Boolean(dados.aceitou_termos);
    }
    if (dados.representante_nome) payload.representante_nome = dados.representante_nome;
    if (dados.representante_cargo) payload.representante_cargo = dados.representante_cargo;
    if (dados.representante_bi) payload.representante_bi = dados.representante_bi;
    if (dados.representante_nif) payload.representante_nif = dados.representante_nif;
    if (dados.representante_telefone) {
      payload.representante_telefone = normalizarTelefone(dados.representante_telefone);
    }
    if (dados.representante_email) payload.representante_email = dados.representante_email;
    if (dados.iban) payload.iban = dados.iban;
    if (dados.titular_conta) payload.titular_conta = dados.titular_conta;
    if (dados.numero_express) payload.numero_express = dados.numero_express;
    if (dados.paypay_entidade) payload.paypay_entidade = dados.paypay_entidade;
    if (dados.paypay_referencia) payload.paypay_referencia = dados.paypay_referencia;

    const response = await postComToleranciaSchema('/auth/registar-empresa', payload);

    return {
      success: true,
      data: response,
      utilizador_id: response.utilizador_id,
      mensagem: response.mensagem
    };
  } catch (error) {
    return respostaErro(error);
  }
}

function valorOuNull(val) {
  return val || null;
}


async function login(identificador, senha) {
  try {
    let identificadorNormalizado = identificador.trim();
    if (validarEmail(identificadorNormalizado)) {
      identificadorNormalizado = identificadorNormalizado.toLowerCase();
    } else {
      // Se tiver apenas digitos e '+' entao tenta normalizar como telefone
      if (/^[\+\d\s]+$/.test(identificadorNormalizado)) {
        try {
          identificadorNormalizado = normalizarTelefone(identificadorNormalizado);
        } catch (e) {
          // Ignora erro e envia como nome de utilizador
        }
      }
    }

    const response = await apiCall('POST', '/auth/login', {
      identificador: identificadorNormalizado,
      senha
    });

    if (response.access_token) {
      localStorage.setItem('access_token', response.access_token);
      localStorage.setItem('refresh_token', response.refresh_token);
      localStorage.setItem('token_type', response.token_type);
      localStorage.setItem('login_timestamp', new Date().getTime());
    }

    return {
      success: true,
      data: response
    };
  } catch (error) {
    return respostaErro(error);
  }
}

async function verificarCodigo(utilizadorId, codigo, tipo) {
  try {
    const response = await apiCall('POST', '/auth/verificar-codigo', {
      utilizador_id: utilizadorId,
      codigo,
      tipo
    });

    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterMeuPerfil() {
  try {
    const response = await apiCall('GET', '/auth/me');
    return {
      success: true,
      data: response
    };
  } catch (error) {
    if (error.status === 401) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
    }

    return {
      success: false,
      error: error.message
    };
  }
}

async function obterDadosVendedor() {
  try {
    const response = await apiCall('GET', '/vendedor/minha-loja');
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterDadosEmpresa(empresaId = null) {
  try {
    const qs = empresaId ? `?empresa_id=${encodeURIComponent(empresaId)}` : '';
    const response = await apiCall('GET', `/empresa/minha-empresa${qs}`);
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterMinhasEmpresas() {
  try {
    const response = await apiCall('GET', '/empresas/minhas');
    return {
      success: true,
      data: Array.isArray(response) ? response : []
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function criarEmpresa(dados) {
  try {
    const response = await apiCall('POST', '/empresas', dados);
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return respostaErro(error);
  }
}

async function obterProdutos(filtros = {}) {
  try {
    let endpoint = '/produtos?';
    if (filtros.vendedor_id) endpoint += `vendedor_id=${filtros.vendedor_id}&`;
    if (filtros.categoria_id) endpoint += `categoria_id=${filtros.categoria_id}&`;
    if (filtros.limit) endpoint += `limit=${filtros.limit}&`;

    const response = await apiCall('GET', endpoint.slice(0, -1));
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterPedidos(filtros = {}) {
  try {
    let endpoint = '/pedidos?';
    if (filtros.vendedor_id) endpoint += `vendedor_id=${filtros.vendedor_id}&`;
    if (filtros.status) endpoint += `status=${filtros.status}&`;
    if (filtros.limit) endpoint += `limit=${filtros.limit}&`;

    const response = await apiCall('GET', endpoint.slice(0, -1));
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterEstatisticas(tipo = 'vendedor', empresaId = null) {
  try {
    let endpoint = tipo === 'empresa'
      ? '/empresa/minhas-estatisticas/dashboard'
      : '/vendedor/minhas-estatisticas/dashboard';
    if (tipo === 'empresa' && empresaId) {
      endpoint += `?empresa_id=${encodeURIComponent(empresaId)}`;
    }

    const response = await apiCall('GET', endpoint);
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterMeusPedidos(tipo = 'vendedor', limit = 10, empresaId = null) {
  try {
    let endpoint = tipo === 'empresa'
      ? `/empresa/meus-pedidos/recentes?limit=${limit}`
      : `/vendedor/meus-pedidos/recentes?limit=${limit}`;
    if (tipo === 'empresa' && empresaId) {
      endpoint += `&empresa_id=${encodeURIComponent(empresaId)}`;
    }

    const response = await apiCall('GET', endpoint);
    return {
      success: true,
      data: response
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

async function obterMeusProdutosEmpresa(empresaId = null) {
  const qs = empresaId ? `?empresa_id=${encodeURIComponent(empresaId)}` : '';
  return apiCall('GET', `/empresa/meus-produtos${qs}`);
}

async function obterMeusServicosEmpresa(empresaId = null) {
  const qs = empresaId ? `?empresa_id=${encodeURIComponent(empresaId)}` : '';
  return apiCall('GET', `/empresa/meus-servicos${qs}`);
}

async function obterMeusImoveisVendedor() {
  return apiCall('GET', '/vendedor/meus-imoveis');
}

async function obterMeusImoveisEmpresa(empresaId = null) {
  const qs = empresaId ? `?empresa_id=${encodeURIComponent(empresaId)}` : '';
  return apiCall('GET', `/empresa/meus-imoveis${qs}`);
}

async function listarLojasEmpresa(empresaId) {
  return apiCall('GET', `/empresas/${encodeURIComponent(empresaId)}/lojas`);
}

async function criarLojaEmpresa(empresaId, dados) {
  return apiCall('POST', `/empresas/${encodeURIComponent(empresaId)}/lojas`, dados);
}

async function atualizarLojaEmpresa(empresaId, lojaId, dados) {
  return apiCall('PUT', `/empresas/${encodeURIComponent(empresaId)}/lojas/${encodeURIComponent(lojaId)}`, dados);
}

async function removerLojaEmpresa(empresaId, lojaId) {
  return apiCall('DELETE', `/empresas/${encodeURIComponent(empresaId)}/lojas/${encodeURIComponent(lojaId)}`);
}

async function listarFuncionariosEmpresa(empresaId) {
  return apiCall('GET', `/empresas/${encodeURIComponent(empresaId)}/funcionarios`);
}

async function criarFuncionarioEmpresa(empresaId, dados) {
  return apiCall('POST', `/empresas/${encodeURIComponent(empresaId)}/funcionarios`, dados);
}

async function removerFuncionarioEmpresa(empresaId, funcId) {
  return apiCall('DELETE', `/empresas/${encodeURIComponent(empresaId)}/funcionarios/${encodeURIComponent(funcId)}`);
}

async function listarMembrosEmpresa(empresaId) {
  return apiCall('GET', `/empresas/${encodeURIComponent(empresaId)}/membros`);
}

async function adicionarMembroEmpresa(empresaId, dados) {
  return apiCall('POST', `/empresas/${encodeURIComponent(empresaId)}/membros`, dados);
}

async function atualizarMembroEmpresa(empresaId, membroId, dados) {
  return apiCall('PATCH', `/empresas/${encodeURIComponent(empresaId)}/membros/${encodeURIComponent(membroId)}`, dados);
}

async function removerMembroEmpresa(empresaId, membroId) {
  return apiCall('DELETE', `/empresas/${encodeURIComponent(empresaId)}/membros/${encodeURIComponent(membroId)}`);
}

function logout() {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('token_type');
  localStorage.removeItem('login_timestamp');
  localStorage.removeItem('usuario');
  const path = window.location.pathname;
  if (path.includes('/paineis/')) {
    window.location.href = '../../login/';
  } else if (path.includes('/vitrine/') || path.includes('/explorar/') || path.includes('/produto/') || path.includes('/servico/') || path.includes('/imovel/')) {
    window.location.href = '../login/';
  } else {
    window.location.href = '/login/';
  }
}

function estaAutenticado() {
  return !!localStorage.getItem('access_token');
}

function obterToken() {
  return localStorage.getItem('access_token');
}

function isContaEmpresa(userData) {
  if (!userData || typeof userData !== 'object') return false;
  if (userData.perfil_individual && userData.perfil_individual.id) {
    return false;
  }
  return (
    userData.tipo_utilizador === 'empresa' ||
    userData.tipo_vendedor === 'empresa' ||
    userData.perfil_vendedor?.tipo_vendedor === 'empresa' ||
    (Array.isArray(userData.empresas) && userData.empresas.length > 0 && !userData.perfil_individual)
  );
}

function isContaAnunciante(userData) {
  if (!userData || typeof userData !== 'object') return false;
  return (
    userData.tipo_utilizador === 'vendedor' ||
    userData.tipo_utilizador === 'anunciante' ||
    userData.papel_conta === 'anunciante' ||
    Boolean(userData.perfil_individual) ||
    (Array.isArray(userData.empresas) && userData.empresas.length > 0)
  );
}

function resolverUrlPainelUsuario(userData, prefixoPaineis = '../paineis/') {
  if (isContaEmpresa(userData)) {
    return `${prefixoPaineis}painel_empresa/painel_empresa.html`;
  }
  if (userData?.tipo_utilizador === 'admin' || userData?.papel_conta === 'admin') {
    return `${prefixoPaineis}painel_admin/painel_admin.html`;
  }
  if (isContaAnunciante(userData)) {
    return `${prefixoPaineis}painel_vendedor/painel_vendedor.html`;
  }
  return `${prefixoPaineis}painel_comprador/painel_comprador.html`;
}

function resolverDestinoPosLogin(userData, requestedRedirect = null) {
  if (requestedRedirect === '../checkout/' && !isContaEmpresa(userData)) {
    return '../checkout/';
  }
  if (isContaEmpresa(userData)) {
    return '../paineis/painel_empresa/painel_empresa.html';
  }
  if (userData?.tipo_utilizador === 'admin' || userData?.papel_conta === 'admin') {
    return '../paineis/painel_admin/painel_admin.html';
  }
  if (isContaAnunciante(userData)) {
    return '../paineis/painel_vendedor/painel_vendedor.html';
  }
  return '../vitrine/';
}

function validarEmail(email) {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(String(email || '').trim());
}

function validarTelefone(telefone) {
  try {
    normalizarTelefone(telefone);
    return true;
  } catch (error) {
    return false;
  }
}

function validarIdentificador(identificador) {
  return validarEmail(identificador) || validarTelefone(identificador);
}


// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ CATEGORIAS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function obterCategorias(tipo = null) {
  try {
    let endpoint = '/categorias';
    if (tipo) endpoint += `?tipo=${tipo}`;
    const response = await apiCall('GET', endpoint);
    return { success: true, data: response };
  } catch (error) {
    return { success: false, error: error.message };
  }
}


// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ PEDIDOS COMPRADOR â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function obterMeusPedidosComprador(limit = 20) {
  try {
    const response = await apiCall('GET', `/pedidos/meus-pedidos?limit=${limit}`);
    return { success: true, data: response };
  } catch (error) {
    return { success: false, error: error.message };
  }
}


// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ AVALIAÃ‡Ã•ES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function criarAvaliacao(dados) {
  try {
    const response = await apiCall('POST', '/avaliacoes', dados);
    return { success: true, data: response };
  } catch (error) {
    return respostaErro(error);
  }
}

async function obterAvaliacoes(filtros = {}) {
  try {
    let endpoint = '/avaliacoes?';
    if (filtros.vendedor_id) endpoint += `vendedor_id=${filtros.vendedor_id}&`;
    if (filtros.produto_id) endpoint += `produto_id=${filtros.produto_id}&`;
    if (filtros.servico_id) endpoint += `servico_id=${filtros.servico_id}&`;
    if (filtros.limit) endpoint += `limit=${filtros.limit}&`;

    const response = await apiCall('GET', endpoint.slice(0, -1));
    return { success: true, data: response };
  } catch (error) {
    return { success: false, error: error.message };
  }
}


// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ CRIAR/EDITAR PRODUTOS E SERVIÃ‡OS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function criarProduto(dados) {
  try {
    const response = await apiCall('POST', '/produtos/', dados);
    return { success: true, data: response };
  } catch (error) {
    return respostaErro(error);
  }
}

async function editarProduto(produtoId, dados) {
  try {
    const response = await apiCall('PUT', `/produtos/${produtoId}`, dados);
    return { success: true, data: response };
  } catch (error) {
    return respostaErro(error);
  }
}

async function eliminarProduto(produtoId) {
  try {
    await apiCall('DELETE', `/produtos/${produtoId}`);
    return { success: true };
  } catch (error) {
    return respostaErro(error);
  }
}

async function criarServico(dados) {
  try {
    const response = await apiCall('POST', '/servicos/', dados);
    return { success: true, data: response };
  } catch (error) {
    return respostaErro(error);
  }
}

async function editarServico(servicoId, dados) {
  try {
    const response = await apiCall('PUT', `/servicos/${servicoId}`, dados);
    return { success: true, data: response };
  } catch (error) {
    return respostaErro(error);
  }
}

async function eliminarServico(servicoId) {
  try {
    await apiCall('DELETE', `/servicos/${servicoId}`);
    return { success: true };
  } catch (error) {
    return respostaErro(error);
  }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ UI UTILS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function showConfirmModal(title, message, onConfirm, btnText = 'Confirmar', iconClass = 'fa-solid fa-arrow-right-from-bracket') {
  const overlay = document.createElement('div');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.4)';
  overlay.style.backdropFilter = 'blur(4px)';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.zIndex = '99999';
  overlay.style.opacity = '0';
  overlay.style.transition = 'opacity 0.25s ease';

  const modal = document.createElement('div');
  modal.style.backgroundColor = '#fff';
  modal.style.borderRadius = '24px';
  modal.style.padding = '32px';
  modal.style.width = '90%';
  modal.style.maxWidth = '420px';
  modal.style.boxShadow = '0 20px 40px rgba(0,0,0,0.12)';
  modal.style.transform = 'scale(0.95) translateY(10px)';
  modal.style.transition = 'transform 0.25s ease';
  modal.style.fontFamily = "'Plus Jakarta Sans', sans-serif";
  modal.style.color = '#1A1208';
  modal.style.textAlign = 'center';

  const iconContainer = document.createElement('div');
  iconContainer.style.width = '64px';
  iconContainer.style.height = '64px';
  iconContainer.style.borderRadius = '50%';
  iconContainer.style.backgroundColor = '#fff0ea';
  iconContainer.style.color = '#C84B1F';
  iconContainer.style.display = 'flex';
  iconContainer.style.alignItems = 'center';
  iconContainer.style.justifyContent = 'center';
  iconContainer.style.margin = '0 auto 20px';
  iconContainer.style.fontSize = '24px';
  iconContainer.innerHTML = `<i class="${iconClass}"></i>`;

  const titleEl = document.createElement('h3');
  titleEl.innerText = title;
  titleEl.style.margin = '0 0 12px 0';
  titleEl.style.fontSize = '1.35rem';
  titleEl.style.fontWeight = '700';
  
  const msgEl = document.createElement('p');
  msgEl.innerText = message;
  msgEl.style.margin = '0 0 28px 0';
  msgEl.style.color = '#5C4E3A';
  msgEl.style.lineHeight = '1.6';
  msgEl.style.fontSize = '0.95rem';

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '12px';
  actions.style.justifyContent = 'center';

  const btnCancel = document.createElement('button');
  btnCancel.innerText = 'Cancelar';
  btnCancel.style.padding = '14px 24px';
  btnCancel.style.border = 'none';
  btnCancel.style.borderRadius = '999px';
  btnCancel.style.backgroundColor = '#f4f4f5';
  btnCancel.style.color = '#1A1208';
  btnCancel.style.fontWeight = '600';
  btnCancel.style.cursor = 'pointer';
  btnCancel.style.transition = 'background 0.2s';
  btnCancel.style.flex = '1';
  btnCancel.onmouseover = () => btnCancel.style.backgroundColor = '#e4e4e7';
  btnCancel.onmouseout = () => btnCancel.style.backgroundColor = '#f4f4f5';

  const btnOk = document.createElement('button');
  btnOk.innerText = btnText;
  btnOk.style.padding = '14px 24px';
  btnOk.style.border = 'none';
  btnOk.style.borderRadius = '999px';
  btnOk.style.backgroundColor = '#C84B1F';
  btnOk.style.color = '#fff';
  btnOk.style.fontWeight = '600';
  btnOk.style.cursor = 'pointer';
  btnOk.style.transition = 'background 0.2s';
  btnOk.style.flex = '1';
  btnOk.onmouseover = () => btnOk.style.backgroundColor = '#A03A14';
  btnOk.onmouseout = () => btnOk.style.backgroundColor = '#C84B1F';

  const closeModal = () => {
    overlay.style.opacity = '0';
    modal.style.transform = 'scale(0.95) translateY(10px)';
    setTimeout(() => overlay.remove(), 250);
  };

  btnCancel.onclick = closeModal;
  btnOk.onclick = () => {
    closeModal();
    if(onConfirm) onConfirm();
  };

  actions.appendChild(btnCancel);
  actions.appendChild(btnOk);
  
  modal.appendChild(iconContainer);
  modal.appendChild(titleEl);
  modal.appendChild(msgEl);
  modal.appendChild(actions);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  // Trigger animation
  requestAnimationFrame(() => {
    overlay.style.opacity = '1';
    modal.style.transform = 'scale(1) translateY(0)';
  });
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ NOVO: HEADERS & FORMATOS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function getToken() {
  return localStorage.getItem('access_token');
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${getToken()}`
  };
}

function publicHeaders() {
  return { 'Content-Type': 'application/json' };
}

function formatarPreco(valor) {
  return new Intl.NumberFormat('pt-AO').format(valor || 0) + ' Kz';
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ NOVO: CARRINHO LOCALSTORAGE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function getCarrinho() {
  return JSON.parse(localStorage.getItem('byclick_carrinho') || '{"itens":[]}');
}

function salvarCarrinho(carrinho) {
  localStorage.setItem('byclick_carrinho', JSON.stringify(carrinho));
  // Dispara evento global para atualizar Ã­cones de carrinho na navbar
  window.dispatchEvent(new Event('carrinhoAtualizado'));
}

function adicionarAoCarrinho(item) {
  const carrinho = getCarrinho();
  const existente = carrinho.itens.find(i => i.id === item.id && i.tipo === item.tipo);
  
  if (existente && item.tipo === 'produto') {
    existente.quantidade += item.quantidade || 1;
  } else {
    carrinho.itens.push({ ...item, quantidade: item.quantidade || 1 });
  }
  salvarCarrinho(carrinho);
}

function removerDoCarrinho(id, tipo) {
  const carrinho = getCarrinho();
  carrinho.itens = carrinho.itens.filter(i => !(String(i.id) === String(id) && i.tipo === tipo));
  salvarCarrinho(carrinho);
}

function totalCarrinho() {
  return getCarrinho().itens.reduce((acc, i) => acc + ((i.preco || 0) * (i.quantidade || 1)), 0);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ IMOVEIS (REAL ESTATE) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function listarImoveis(filtros = {}) {
  try {
    const queryParams = new URLSearchParams();
    if (filtros.vendedor_id) queryParams.append('vendedor_id', filtros.vendedor_id);
    if (filtros.tipo_negocio) queryParams.append('tipo_negocio', filtros.tipo_negocio);
    if (filtros.tipo_imovel) queryParams.append('tipo_imovel', filtros.tipo_imovel);
    
    const queryString = queryParams.toString();
    const url = `/imoveis/${queryString ? '?' + queryString : ''}`;
    
    return await apiCall('GET', url);
  } catch (error) {
    return respostaErro(error);
  }
}

async function obterImovel(id) {
  try {
    return await apiCall('GET', `/imoveis/${id}`);
  } catch (error) {
    return respostaErro(error);
  }
}

async function criarImovel(dados) {
  try {
    return await apiCall('POST', '/imoveis/', dados);
  } catch (error) {
    return respostaErro(error);
  }
}

async function enviarPropostaImovel(imovelId, dados) {
  try {
    return await apiCall('POST', `/imoveis/${imovelId}/propostas`, dados);
  } catch (error) {
    return respostaErro(error);
  }
}

async function listarPropostasImovel(imovelId) {
  try {
    return await apiCall('GET', `/imoveis/${imovelId}/propostas`);
  } catch (error) {
    return respostaErro(error);
  }
}

async function listarConversasMensagens(modo = null, empresaId = null) {
  try {
    const params = new URLSearchParams();
    if (modo) params.set('modo', modo);
    if (empresaId) params.set('empresa_id', String(empresaId));
    const qs = params.toString();
    return await apiCall('GET', `/mensagens/conversas${qs ? `?${qs}` : ''}`);
  } catch (error) {
    return { conversas: [], total_nao_lidas: 0, error: error?.message };
  }
}

async function obterConversaMensagens(conversaId, modo = null) {
  try {
    const qs = modo ? `?modo=${encodeURIComponent(modo)}` : '';
    return await apiCall('GET', `/mensagens/conversas/${Number(conversaId)}${qs}`);
  } catch (error) {
    return respostaErro(error);
  }
}

async function iniciarConversaMensagens(dados) {
  try {
    return await apiCall('POST', '/mensagens/conversas', dados);
  } catch (error) {
    return respostaErro(error);
  }
}

async function enviarMensagemChat(conversaId, texto, modo = null) {
  try {
    return await apiCall('POST', `/mensagens/conversas/${Number(conversaId)}/mensagens`, {
      texto,
      modo,
    });
  } catch (error) {
    return respostaErro(error);
  }
}

async function marcarConversaLida(conversaId, modo = null) {
  try {
    return await apiCall('PUT', `/mensagens/conversas/${Number(conversaId)}/ler`, { modo });
  } catch (error) {
    return respostaErro(error);
  }
}

