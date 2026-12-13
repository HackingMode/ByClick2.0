/**
 * Painel do Vendedor Individual — ByClick
 * Adapta layout, métricas, anúncios e ações à área de atuação do vendedor
 * (produtos, serviços, imóveis ou multicategoria).
 */

const state = {
  usuario: null,
  loja: null,
  empresas: [],
  area: 'produtos',
  stats: null,
  produtos: [],
  servicos: [],
  imoveis: [],
  pedidos: [],
  propostas: [],
  avaliacoes: [],
  notificacoes: [],
  activeView: 'painel',
  adFilter: 'todos',
  adSearch: '',
  modalTipo: 'produto',
  servCoberturaModo: 'raio',
  servLocais: [],
  imovelMapObj: null,
  imovelReverseSeq: 0,
  empresaCreateMapObj: null,
  empresaCreateReverseSeq: 0,
  autoOpenedCriarEmpresa: false,
  mensagensWorkspace: null,
  chatLoadedOnce: false,
  autoOpenedMensagens: false,
  chartDays: 9,
  autoRefreshTimer: null,
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function iniciais(nome) {
  const parts = String(nome || 'V').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  const base = typeof DEFAULT_API_ORIGIN !== 'undefined' ? DEFAULT_API_ORIGIN : window.location.origin;
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

function formatKz(valor) {
  return `${Number(valor || 0).toLocaleString('pt-AO')} Kz`;
}

function formatDataCurta(iso) {
  if (!iso) return 'Hoje';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Hoje';
  return d.toLocaleDateString('pt-AO', { day: '2-digit', month: 'short' });
}

function normalizarArea(tipoLoja) {
  const raw = String(tipoLoja || 'produtos').toLowerCase();
  if (raw.includes('imov') || raw.includes('imóv')) return 'imobiliaria';
  if (raw.includes('serv')) return 'servicos';
  if (raw === 'ambos' || raw === 'todos') return 'ambos';
  return 'produtos';
}

function getAreaConfig(area) {
  switch (area) {
    case 'servicos':
      return {
        label: 'Serviços',
        navAnuncios: 'Meus Serviços',
        navAnunciosIcon: 'handyman',
        navSolicitacoes: 'Agendamentos',
        cta: 'Novo Serviço',
        defaultModalTipo: 'servico',
        subtitle: 'Gerencie os seus serviços, confirme agendamentos e responda a clientes perto de si.',
        kpi1Label: 'Serviços Ativos',
        kpi1Icon: 'handyman',
        kpi1Sub: 'Serviços publicados na vitrine',
        kpi3Label: 'Atendimentos Concluídos',
        kpi3Icon: 'event_available',
        kpi3Sub: 'Serviços finalizados',
        recentListingsTitle: 'Meus Serviços Recentes',
        recentRequestsTitle: 'Clientes Interessados em Serviços',
        legacyHref: 'meus_servicos.html',
        legacyText: 'Gerir Serviços',
        showAgenda: true,
      };
    case 'imobiliaria':
      return {
        label: 'Imóveis',
        navAnuncios: 'Meus Imóveis',
        navAnunciosIcon: 'home_work',
        navSolicitacoes: 'Propostas',
        cta: 'Novo Imóvel',
        defaultModalTipo: 'imovel',
        subtitle: 'Publique casas, apartamentos ou terrenos e acompanhe propostas de interessados perto de si.',
        kpi1Label: 'Imóveis Publicados',
        kpi1Icon: 'home_work',
        kpi1Sub: 'Disponíveis para venda ou arrendamento',
        kpi3Label: 'Propostas Recebidas',
        kpi3Icon: 'handshake',
        kpi3Sub: 'Negociações em andamento',
        recentListingsTitle: 'Meus Imóveis Recentes',
        recentRequestsTitle: 'Propostas e Interessados',
        legacyHref: '../../imoveis/',
        legacyText: 'Ver Mapa de Imóveis',
        showAgenda: false,
      };
    case 'ambos':
      return {
        label: 'Multicategoria',
        navAnuncios: 'Meus Anúncios',
        navAnunciosIcon: 'campaign',
        navSolicitacoes: 'Solicitações',
        cta: 'Novo Anúncio',
        defaultModalTipo: 'produto',
        subtitle: 'Aqui estão os clientes perto de si que solicitaram seus produtos, agendaram serviços ou demonstraram interesse nos seus imóveis.',
        kpi1Label: 'Meus Anúncios',
        kpi1Icon: 'campaign',
        kpi1Sub: 'Produtos, serviços e imóveis ativos',
        kpi3Label: 'Pedidos Concluídos',
        kpi3Icon: 'task_alt',
        kpi3Sub: 'Vendas e atendimentos fechados',
        recentListingsTitle: 'Meus Anúncios Recentes',
        recentRequestsTitle: 'Clientes Interessados Recentes',
        legacyHref: 'meus_produtos.html',
        legacyText: 'Gerir Produtos',
        showAgenda: true,
      };
    default:
      return {
        label: 'Produtos',
        navAnuncios: 'Meus Produtos',
        navAnunciosIcon: 'inventory_2',
        navSolicitacoes: 'Pedidos',
        cta: 'Novo Produto',
        defaultModalTipo: 'produto',
        subtitle: 'Gerencie o seu catálogo de produtos, acompanhe encomendas e conecte-se com compradores próximos.',
        kpi1Label: 'Produtos Publicados',
        kpi1Icon: 'inventory_2',
        kpi1Sub: 'Itens disponíveis na vitrine',
        kpi3Label: 'Encomendas Concluídas',
        kpi3Icon: 'local_shipping',
        kpi3Sub: 'Pedidos entregues aos clientes',
        recentListingsTitle: 'Meus Produtos Recentes',
        recentRequestsTitle: 'Pedidos de Clientes Recentes',
        legacyHref: 'meus_produtos.html',
        legacyText: 'Gerir Produtos',
        showAgenda: false,
      };
  }
}

// ===== AUTH GUARD =====
function verificarAutenticacao() {
  if (!estaAutenticado()) {
    window.location.href = '../../login/';
    return false;
  }
  return true;
}

// ===== NAVIGATION / VIEWS =====
function switchView(viewName) {
  if (viewName === 'estatisticas') {
    viewName = 'painel';
    setTimeout(() => {
      document.getElementById('performanceChartSvg')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  state.activeView = viewName;
  document.querySelectorAll('.view-section').forEach(el => {
    el.classList.add('hidden');
    el.classList.remove('flex');
  });

  const target = document.getElementById(`view-${viewName}`);
  if (target) {
    target.classList.remove('hidden');
    target.classList.add('flex');
  }

  document.querySelectorAll('[data-nav-view]').forEach(btn => {
    const active = btn.dataset.navView === viewName;
    btn.classList.toggle('active', active);
    if (!active) {
      btn.classList.add('text-dark-on-surface-variant');
    } else {
      btn.classList.remove('text-dark-on-surface-variant');
    }
  });

  const titles = {
    painel: 'Painel Inicial',
    empresa: 'Minha Empresa',
    anuncios: getAreaConfig(state.area).navAnuncios,
    solicitacoes: getAreaConfig(state.area).navSolicitacoes,
    agenda: 'Agenda de Serviços',
    avaliacoes: 'Avaliações',
    mensagens: 'Mensagens',
    notificacoes: 'Notificações',
    verificacao: 'Verificação e Destaque',
  };
  const titleEl = document.getElementById('topbarSectionTitle');
  if (titleEl) titleEl.textContent = titles[viewName] || 'Painel do Anunciante';

  if (viewName === 'mensagens' && state.mensagensWorkspace) {
    state.mensagensWorkspace.load();
  }

  closeMobileSidebar();
}

function openMobileSidebar() {
  document.getElementById('sidebar')?.classList.add('active');
  document.getElementById('overlay')?.classList.remove('hidden');
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('active');
  document.getElementById('overlay')?.classList.add('hidden');
}

// ===== LOAD ALL DATA =====
async function carregarDadosPainel() {
  if (!verificarAutenticacao()) return;

  const [userRes, lojaRes, empresasRes, statsRes, pedidosRes, prodsRes, servsRes, imoveisVendRes, notifsRes, promoRes] = await Promise.allSettled([
    obterMeuPerfil(),
    obterDadosVendedor(),
    typeof obterMinhasEmpresas === 'function' ? obterMinhasEmpresas() : Promise.resolve({ success: false, data: [] }),
    obterEstatisticas('vendedor'),
    obterMeusPedidos('vendedor', 25),
    apiCall('GET', '/vendedor/meus-produtos'),
    apiCall('GET', '/vendedor/meus-servicos'),
    typeof obterMeusImoveisVendedor === 'function' ? obterMeusImoveisVendedor() : Promise.resolve([]),
    apiCall('GET', '/notificacoes/'),
    apiCall('GET', '/vendedor/promocao/status'),
  ]);

  if (userRes.status === 'fulfilled' && userRes.value.success && userRes.value.data) {
    state.usuario = userRes.value.data;
    localStorage.setItem('usuario', JSON.stringify(state.usuario));
    if (state.usuario.tipo_utilizador === 'comprador' || state.usuario.tipo_utilizador === 'cliente') {
      window.location.href = '../painel_comprador/painel_comprador.html';
      return;
    }
    const pureCompany =
      typeof isContaEmpresa === 'function'
        ? isContaEmpresa(state.usuario)
        : !state.usuario.perfil_individual?.id &&
          (state.usuario.tipo_utilizador === 'empresa' ||
            state.usuario.tipo_vendedor === 'empresa' ||
            state.usuario.perfil_vendedor?.tipo_vendedor === 'empresa');
    if (pureCompany) {
      window.location.href = '../painel_empresa/painel_empresa.html';
      return;
    }
  }

  if (lojaRes.status === 'fulfilled' && lojaRes.value.success && lojaRes.value.data) {
    state.loja = lojaRes.value.data;
    state.area = normalizarArea(state.loja.tipo_loja);
  } else if (state.usuario?.perfil_individual) {
    state.loja = state.usuario.perfil_individual;
    state.area = normalizarArea(state.loja.tipo_loja);
  } else if (state.usuario?.perfil_vendedor) {
    state.loja = state.usuario.perfil_vendedor;
    state.area = normalizarArea(state.loja.tipo_loja);
  }

  if (empresasRes.status === 'fulfilled' && empresasRes.value?.success && Array.isArray(empresasRes.value.data)) {
    state.empresas = empresasRes.value.data;
  } else if (Array.isArray(state.usuario?.empresas)) {
    state.empresas = state.usuario.empresas;
  } else {
    state.empresas = [];
  }

  state.stats = statsRes.status === 'fulfilled' && statsRes.value.success ? statsRes.value.data : null;
  state.pedidos = pedidosRes.status === 'fulfilled' && pedidosRes.value.success ? (pedidosRes.value.data || []) : [];
  state.produtos = prodsRes.status === 'fulfilled' && Array.isArray(prodsRes.value) ? prodsRes.value : [];
  state.servicos = servsRes.status === 'fulfilled' && Array.isArray(servsRes.value) ? servsRes.value : [];
  state.imoveis = imoveisVendRes.status === 'fulfilled' && Array.isArray(imoveisVendRes.value) ? imoveisVendRes.value : [];
  state.notificacoes = notifsRes.status === 'fulfilled' && Array.isArray(notifsRes.value) ? notifsRes.value : [];

  // Carregar imóveis (fallback caso o endpoint dedicado não tenha devolvido) e avaliações pessoais
  if (state.loja?.id) {
    const reqs = [apiCall('GET', `/avaliacoes?vendedor_id=${state.loja.id}`)];
    const needImovelFallback = imoveisVendRes.status !== 'fulfilled' || !Array.isArray(imoveisVendRes.value);
    if (needImovelFallback) {
      reqs.push(apiCall('GET', `/imoveis?vendedor_id=${state.loja.id}`));
    }

    const [avalsRes, imoveisFallbackRes] = await Promise.allSettled(reqs);
    state.avaliacoes = avalsRes.status === 'fulfilled' && Array.isArray(avalsRes.value) ? avalsRes.value : [];
    if (needImovelFallback && imoveisFallbackRes?.status === 'fulfilled' && Array.isArray(imoveisFallbackRes.value)) {
      state.imoveis = imoveisFallbackRes.value;
    }

    // Carregar propostas dos imóveis do anunciante
    if (state.imoveis.length > 0) {
      const propResults = await Promise.allSettled(
        state.imoveis.slice(0, 10).map(im =>
          apiCall('GET', `/imoveis/${im.id}/propostas`).then(list =>
            (Array.isArray(list) ? list : []).map(p => ({ ...p, imovel_titulo: im.titulo, imovel_id: im.id }))
          )
        )
      );
      state.propostas = propResults
        .filter(r => r.status === 'fulfilled')
        .flatMap(r => r.value)
        .sort((a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || '')));
    } else {
      state.propostas = [];
    }
  }

  const promoData = promoRes.status === 'fulfilled' ? promoRes.value : null;

  aplicarIdentidadeEArea();
  renderMinhaEmpresa();
  renderKPIs();
  renderQuickActions();
  renderPerformanceChart();
  renderRecentListings();
  renderAllListings();
  renderRecentRequests();
  renderAllRequests();
  renderAgenda();
  renderAvaliacoes();
  renderMensagens();
  renderVerificacao(promoData);
  atualizarDataCabecalho();

  const params = new URLSearchParams(window.location.search);
  const paramConvId = params.get('conversa_id') ? Number(params.get('conversa_id')) : null;

  if (!state.mensagensWorkspace && window.ByClickMensagens) {
    state.mensagensWorkspace = window.ByClickMensagens.createWorkspace({
      containerId: 'vendedorMensagensWorkspace',
      modo: 'vendedor',
      initialConvId: paramConvId,
      notificationsAction: {
        label: 'Ver notificações',
        onClick: () => switchView('notificacoes'),
      },
      onUnreadChange: (unread) => {
        document.querySelectorAll('[data-msg-count]').forEach((el) => {
          el.textContent = String(unread);
        });
      },
    });
  }

  const chatWrapEl = document.getElementById('vendedorMensagensWorkspace');
  const userTypingInChat = chatWrapEl && chatWrapEl.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT';
  if (state.mensagensWorkspace && (!state.chatLoadedOnce || (state.activeView !== 'mensagens' && !userTypingInChat))) {
    state.chatLoadedOnce = true;
    await state.mensagensWorkspace.load(paramConvId ? { selectConvId: paramConvId } : {});
  }

  if (params.get('criar_empresa') === '1' && !state.autoOpenedCriarEmpresa) {
    state.autoOpenedCriarEmpresa = true;
    switchView('empresa');
    abrirModalCriarEmpresa();
  } else if ((params.get('view') === 'mensagens' || paramConvId) && !state.autoOpenedMensagens) {
    state.autoOpenedMensagens = true;
    switchView('mensagens');
  }
}

// ===== APPLY PROFILE & AREA OF ACTIVITY =====
function aplicarIdentidadeEArea() {
  const u = state.usuario || {};
  const loja = state.loja || {};
  const cfg = getAreaConfig(state.area);

  const nomeCompleto = u.nome_completo || u.nome_utilizador || 'Anunciante';
  const nomeUtilizador = u.nome_utilizador || nomeCompleto;

  document.querySelectorAll('[data-user-name]').forEach(el => {
    el.textContent = nomeUtilizador;
  });
  document.querySelectorAll('[data-user-type]').forEach(el => {
    el.textContent = `Anunciante • ${cfg.label}`;
  });
  document.querySelectorAll('[data-greeting]').forEach(el => {
    el.textContent = `Olá, ${nomeCompleto}!`;
  });

  const initialsEl = document.getElementById('sidebarAvatarInitials');
  const avatarImg = document.getElementById('sidebarAvatarImg');
  if (initialsEl) initialsEl.textContent = iniciais(nomeCompleto);
  if (avatarImg) {
    if (u.foto_perfil_url) {
      avatarImg.src = resolveMediaUrl(u.foto_perfil_url);
      avatarImg.classList.remove('hidden');
      avatarImg.onerror = () => {
        avatarImg.classList.add('hidden');
      };
    } else {
      avatarImg.classList.add('hidden');
    }
  }

  // Labels adaptados à área de atuação
  const topArea = document.getElementById('topbarAreaLabel');
  if (topArea) topArea.textContent = `Anunciante · ${cfg.label}`;

  const areaBadge = document.getElementById('areaBadgeHero');
  if (areaBadge) areaBadge.textContent = `Minha Conta · ${cfg.label}`;

  const areaSub = document.getElementById('areaSubtitleHero');
  if (areaSub) areaSub.textContent = cfg.subtitle;

  const heroCta = document.getElementById('heroCtaLabel');
  if (heroCta) heroCta.textContent = cfg.cta;

  const sideCta = document.getElementById('sidebarCtaLabel');
  if (sideCta) sideCta.textContent = cfg.cta;

  const navAnunciosLabel = document.getElementById('navAnunciosLabel');
  const navAnunciosIcon = document.getElementById('navAnunciosIcon');
  if (navAnunciosLabel) navAnunciosLabel.textContent = cfg.navAnuncios;
  if (navAnunciosIcon) navAnunciosIcon.textContent = cfg.navAnunciosIcon;

  const navSolLabel = document.getElementById('navSolicitacoesLabel');
  if (navSolLabel) navSolLabel.textContent = cfg.navSolicitacoes;

  const navAgenda = document.getElementById('navAgenda');
  if (navAgenda) {
    navAgenda.classList.toggle('hidden', !cfg.showAgenda);
  }

  const recentListingsTitle = document.getElementById('recentListingsTitle');
  const recentRequestsTitle = document.getElementById('recentRequestsTitle');
  if (recentListingsTitle) recentListingsTitle.textContent = cfg.recentListingsTitle;
  if (recentRequestsTitle) recentRequestsTitle.textContent = cfg.recentRequestsTitle;

  const anunciosTitle = document.getElementById('anunciosPageTitle');
  if (anunciosTitle) anunciosTitle.textContent = cfg.navAnuncios;
  const viewNovoLabel = document.getElementById('viewAnunciosNovoLabel');
  if (viewNovoLabel) viewNovoLabel.textContent = cfg.cta;

  const legacyLink = document.getElementById('linkLegacySubpage');
  const legacyText = document.getElementById('linkLegacySubpageText');
  if (legacyLink) legacyLink.href = cfg.legacyHref;
  if (legacyText) legacyText.textContent = cfg.legacyText;

  // Dados da loja pessoal e localização
  const storeNameEl = document.querySelector('[data-store-name]');
  if (storeNameEl) storeNameEl.textContent = loja.nome_loja || nomeCompleto;
  const storeAreaEl = document.querySelector('[data-store-area]');
  if (storeAreaEl) storeAreaEl.textContent = `Atuação em ${cfg.label}`;

  const handleEl = document.querySelector('[data-user-handle]');
  if (handleEl) handleEl.textContent = `@${u.nome_utilizador || 'anunciante'}`;

  const end = u.endereco;
  const localStr = end ? [end.municipio, end.provincia].filter(Boolean).join(', ') : 'Angola';
  const locEl = document.querySelector('[data-user-location]');
  if (locEl) locEl.textContent = localStr || 'Angola';

  const verBadge = document.querySelector('[data-store-verified-badge]');
  if (verBadge) {
    if (loja.verificado) {
      verBadge.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0';
      verBadge.innerHTML = '<span class="material-symbols-outlined text-body-md" aria-hidden="true">verified</span>Verificado';
    } else {
      verBadge.className = 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm shrink-0';
      verBadge.innerHTML = '<span class="material-symbols-outlined text-body-md" aria-hidden="true">schedule</span>Pendente';
    }
  }

  // Preencher modal de edição da loja
  const editNome = document.getElementById('editLojaNome');
  const editDesc = document.getElementById('editLojaDescricao');
  const editIban = document.getElementById('editLojaIban');
  if (editNome) editNome.value = loja.nome_loja || '';
  if (editDesc) editDesc.value = loja.descricao_loja || '';
  if (editIban) editIban.value = loja.iban || '';

  // Filtro padrão em "Meus Anúncios" conforme área
  if (state.adFilter === 'todos') {
    if (state.area === 'produtos') setAdFilter('produto', false);
    else if (state.area === 'servicos') setAdFilter('servico', false);
    else if (state.area === 'imobiliaria') setAdFilter('imovel', false);
  }
}

function atualizarDataCabecalho() {
  const el = document.querySelector('[data-current-date]');
  if (!el) return;
  const agora = new Date();
  const data = agora.toLocaleDateString('pt-AO', { day: 'numeric', month: 'short', year: 'numeric' });
  const end = state.usuario?.endereco;
  const local = end?.municipio || end?.provincia || 'Angola';
  el.textContent = `${data} • ${local}`;
}

// ===== MINHA EMPRESA (MODO EMPRESARIAL NO MESMO ACESSO) =====
const ROLE_LABELS = {
  administrador: 'Administrador',
  gestor_comercial: 'Gestor Comercial',
  gestor_loja: 'Gestor de Loja',
  funcionario: 'Funcionário',
};

function renderMinhaEmpresa() {
  const empresas = Array.isArray(state.empresas) ? state.empresas : [];
  document.querySelectorAll('[data-empresas-count]').forEach(el => {
    el.textContent = String(empresas.length);
  });

  const heroLabel = document.getElementById('heroEmpresaCtaLabel');
  if (heroLabel) {
    heroLabel.textContent = empresas.length > 0 ? 'Entrar na Empresa' : 'Criar Empresa';
  }

  const dashTitle = document.getElementById('dashEmpresaTitle');
  const dashDesc = document.getElementById('dashEmpresaDesc');
  const dashActions = document.getElementById('dashEmpresaActions');

  if (dashTitle && dashDesc && dashActions) {
    dashActions.replaceChildren();
    if (empresas.length === 0) {
      dashTitle.textContent = 'Modo Empresa & Lojas Físicas';
      dashDesc.textContent = 'Crie uma empresa para adicionar filiais no mapa, gerir stock por loja e delegar equipa sem criar outra conta.';
      const btnCriar = document.createElement('button');
      btnCriar.type = 'button';
      btnCriar.id = 'btnDashCriarEmpresa';
      btnCriar.className = 'inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs min-h-10 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta transition-colors whitespace-nowrap shrink-0';
      btnCriar.innerHTML = '<span class="material-symbols-outlined text-title-md" aria-hidden="true">add_business</span><span>+ Criar empresa</span>';
      btnCriar.addEventListener('click', abrirModalCriarEmpresa);
      dashActions.appendChild(btnCriar);
    } else {
      const primary = empresas[0];
      const lojasCount = Array.isArray(primary.lojas) ? primary.lojas.length : Number(primary.lojas_count || 1);
      dashTitle.textContent = empresas.length === 1 ? primary.nome_loja : `${empresas.length} empresas associadas`;
      dashDesc.textContent = `${lojasCount} ${lojasCount === 1 ? 'loja física' : 'lojas físicas'} • Papel: ${ROLE_LABELS[primary.meu_papel] || 'Gestor'} • Os anúncios pessoais continuam separados.`;

      const linkEntrar = document.createElement('a');
      linkEntrar.href = `../painel_empresa/painel_empresa.html?empresa_id=${encodeURIComponent(primary.id)}`;
      linkEntrar.className = 'inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs min-h-10 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta transition-colors whitespace-nowrap shrink-0';
      linkEntrar.innerHTML = '<span class="material-symbols-outlined text-title-md" aria-hidden="true">login</span><span>Entrar no Painel da Empresa</span>';
      dashActions.appendChild(linkEntrar);

      const btnNova = document.createElement('button');
      btnNova.type = 'button';
      btnNova.className = 'inline-flex items-center gap-1 px-gutter-md py-gutter-xs min-h-10 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-md hover:border-light-primary transition-colors whitespace-nowrap shrink-0';
      btnNova.textContent = '+ Nova Empresa';
      btnNova.addEventListener('click', abrirModalCriarEmpresa);
      dashActions.appendChild(btnNova);
    }
  }

  const grid = document.getElementById('minhasEmpresasGrid');
  if (!grid) return;
  grid.replaceChildren();

  if (empresas.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'col-span-full rounded border border-dashed border-light-outline-variant p-8 text-center flex flex-col items-center gap-gutter-sm bg-light-surface-container-low';
    empty.innerHTML = `
      <span class="material-symbols-outlined text-headline-md text-light-primary" aria-hidden="true">apartment</span>
      <h2 class="font-headline text-title-lg text-light-on-surface">Ainda não gere nenhuma empresa</h2>
      <p class="font-body text-body-md text-light-on-surface-variant max-w-md">Pode continuar a publicar produtos, serviços e imóveis pessoais aqui ou criar a sua empresa para adicionar múltiplas lojas físicas no mapa.</p>
    `;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm min-h-10 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta transition-colors whitespace-nowrap';
    btn.innerHTML = '<span class="material-symbols-outlined text-title-md" aria-hidden="true">add_business</span><span>+ Criar empresa</span>';
    btn.addEventListener('click', abrirModalCriarEmpresa);
    empty.appendChild(btn);
    grid.appendChild(empty);
    return;
  }

  empresas.forEach(emp => {
    const lojasList = Array.isArray(emp.lojas) ? emp.lojas : [];
    const lojasCount = lojasList.length || Number(emp.lojas_count || 1);
    const localStr = [emp.municipio, emp.provincia].filter(Boolean).join(', ') || 'Angola';
    const roleLabel = ROLE_LABELS[emp.meu_papel] || 'Gestor';
    const verificado = Boolean(emp.verificado);

    const card = document.createElement('article');
    card.className = 'rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex flex-col justify-between gap-gutter-md';
    card.innerHTML = `
      <div class="flex flex-col gap-gutter-xs">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h3 class="font-headline text-title-lg text-light-on-surface truncate">${esc(emp.nome_loja)}</h3>
            <p class="font-body text-body-sm text-light-on-surface-variant truncate">${esc(localStr)} • ${esc(emp.tipo_loja || 'ambos')}</p>
          </div>
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full ${verificado ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'} font-label text-label-sm shrink-0">
            ${verificado ? 'Verificada' : 'Pendente'}
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-2 pt-1">
          <span class="px-2 py-0.5 rounded bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">${esc(roleLabel)}</span>
          <span class="px-2 py-0.5 rounded bg-light-surface border border-light-outline-variant font-mono text-label-sm text-light-on-surface tabular-nums">${lojasCount} ${lojasCount === 1 ? 'loja física' : 'lojas físicas'}</span>
          ${emp.nif ? `<span class="font-mono text-body-sm text-light-on-surface-variant">NIF ${esc(emp.nif)}</span>` : ''}
        </div>
      </div>
      <div class="flex items-center justify-between gap-2 pt-gutter-sm border-t border-light-outline-variant">
        <span class="font-body text-body-sm text-light-on-surface-variant truncate">${lojasList[0]?.nome ? `Sede: ${esc(lojasList[0].nome)}` : 'Gestão multi-loja'}</span>
        <a href="../painel_empresa/painel_empresa.html?empresa_id=${encodeURIComponent(emp.id)}" class="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs min-h-10 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-brand-terracotta transition-colors whitespace-nowrap shrink-0">
          <span class="material-symbols-outlined text-body-lg" aria-hidden="true">login</span>
          <span>Entrar no Painel da Empresa</span>
        </a>
      </div>
    `;
    grid.appendChild(card);
  });
}

// ===== KPIs =====
function renderKPIs() {
  const cfg = getAreaConfig(state.area);
  const stats = state.stats || {};

  let totalAnuncios = state.produtos.length + state.servicos.length + state.imoveis.length;
  if (state.area === 'produtos') totalAnuncios = state.produtos.length;
  else if (state.area === 'servicos') totalAnuncios = state.servicos.length;
  else if (state.area === 'imobiliaria') totalAnuncios = state.imoveis.length;

  const totalSolicitacoes = state.area === 'imobiliaria'
    ? state.propostas.length
    : state.area === 'ambos'
      ? state.pedidos.length + state.propostas.length
      : state.pedidos.length;

  const pendentesCount =
    state.pedidos.filter(p => p.status === 'pendente').length +
    state.propostas.filter(p => p.status === 'pendente').length;

  document.getElementById('kpi1Label').textContent = cfg.kpi1Label;
  document.getElementById('kpi1Icon').textContent = cfg.kpi1Icon;
  document.getElementById('kpi1Sub').textContent = cfg.kpi1Sub;
  document.querySelector('[data-anuncios-count]').textContent = String(totalAnuncios);

  document.querySelectorAll('[data-solicitacoes-count], [data-solicitacoes-badge]').forEach(el => {
    el.textContent = String(totalSolicitacoes);
  });
  const pendEl = document.querySelector('[data-solicitacoes-pending]');
  if (pendEl) pendEl.textContent = `${pendentesCount} pendentes`;

  // KPI 3
  document.getElementById('kpi3Label').textContent = cfg.kpi3Label;
  document.getElementById('kpi3Icon').textContent = cfg.kpi3Icon;
  document.getElementById('kpi3Sub').textContent = cfg.kpi3Sub;
  if (state.area === 'imobiliaria') {
    document.getElementById('kpi3Value').textContent = String(state.propostas.length);
    document.getElementById('kpi3Badge').textContent = 'Propostas';
  } else {
    document.getElementById('kpi3Value').textContent = String(stats.total_vendas ?? state.pedidos.filter(p => p.status === 'entregue').length);
    document.getElementById('kpi3Badge').textContent = stats.receita_mes > 0 ? formatKz(stats.receita_mes) : 'Este mês';
  }

  // KPI 4: Avaliações
  const media = Number(stats.avaliacao_media ?? state.loja?.avaliacao_media ?? 0);
  const mediaEl = document.querySelector('[data-rating]');
  const starsEl = document.querySelector('[data-rating-stars]');
  const revCountEl = document.querySelector('[data-reviews-count]');
  if (mediaEl) mediaEl.textContent = media.toFixed(1).replace('.', ',');
  if (starsEl) {
    const filled = Math.round(media);
    starsEl.textContent = '★'.repeat(filled) + '☆'.repeat(Math.max(0, 5 - filled));
  }
  const totalReviews = stats.avaliacoes_count ?? state.avaliacoes.length;
  if (revCountEl) revCountEl.textContent = `Com base em ${totalReviews} ${totalReviews === 1 ? 'avaliação' : 'avaliações'}`;

  // Notificações não lidas
  const naoLidas = state.notificacoes.filter(n => !n.lida).length;
  document.querySelectorAll('[data-notif-count]').forEach(el => {
    el.textContent = String(naoLidas);
  });
}

// ===== QUICK ACTIONS (AREA-SPECIFIC) =====
function renderQuickActions() {
  const grid = document.getElementById('quickActionsGrid');
  if (!grid) return;

  const actionsByArea = {
    produtos: [
      { icon: 'add_circle', color: 'text-light-primary', label: 'Novo Produto', onClick: () => abrirModalNovoAnuncio('produto') },
      { icon: 'inventory_2', color: 'text-light-tertiary', label: 'Meus Produtos', href: 'meus_produtos.html' },
      { icon: 'receipt_long', color: 'text-light-primary', label: 'Ver Pedidos', onClick: () => switchView('solicitacoes') },
      { icon: 'headset_mic', color: 'text-accent-ochre', label: 'Suporte', href: '../../ajuda/' },
    ],
    servicos: [
      { icon: 'add_circle', color: 'text-light-primary', label: 'Novo Serviço', onClick: () => abrirModalNovoAnuncio('servico') },
      { icon: 'event_available', color: 'text-light-tertiary', label: 'Agenda', onClick: () => switchView('agenda') },
      { icon: 'handyman', color: 'text-light-primary', label: 'Meus Serviços', href: 'meus_servicos.html' },
      { icon: 'headset_mic', color: 'text-accent-ochre', label: 'Suporte', href: '../../ajuda/' },
    ],
    imobiliaria: [
      { icon: 'add_circle', color: 'text-light-primary', label: 'Novo Imóvel', onClick: () => abrirModalNovoAnuncio('imovel') },
      { icon: 'map', color: 'text-light-tertiary', label: 'Mapa Imóveis', href: '../../imoveis/' },
      { icon: 'handshake', color: 'text-light-primary', label: 'Propostas', onClick: () => switchView('solicitacoes') },
      { icon: 'headset_mic', color: 'text-accent-ochre', label: 'Suporte', href: '../../ajuda/' },
    ],
    ambos: [
      { icon: 'add_circle', color: 'text-light-primary', label: 'Criar Anúncio', onClick: () => abrirModalNovoAnuncio('produto') },
      { icon: 'event_available', color: 'text-light-tertiary', label: 'Agenda', onClick: () => switchView('agenda') },
      { icon: 'storefront', color: 'text-light-primary', label: 'Meus Anúncios', onClick: () => switchView('anuncios') },
      { icon: 'headset_mic', color: 'text-accent-ochre', label: 'Suporte', href: '../../ajuda/' },
    ],
  };

  const actions = actionsByArea[state.area] || actionsByArea.produtos;
  grid.replaceChildren();

  actions.forEach(item => {
    const el = document.createElement(item.href ? 'a' : 'button');
    if (item.href) {
      el.href = item.href;
    } else {
      el.type = 'button';
      el.addEventListener('click', item.onClick);
    }
    el.className = 'flex flex-col items-center justify-center gap-gutter-xs p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary hover:bg-light-primary-container transition-colors text-center';
    el.innerHTML = `
      <span class="material-symbols-outlined text-title-lg ${item.color}" aria-hidden="true">${item.icon}</span>
      <span class="font-label text-label-sm text-light-on-surface">${esc(item.label)}</span>
    `;
    grid.appendChild(el);
  });
}

// ===== SVG PERFORMANCE CHART =====
function renderPerformanceChart() {
  const svg = document.getElementById('performanceChartSvg');
  const labelsEl = document.getElementById('performanceChartLabels');
  if (!svg || !labelsEl) return;

  const days = state.chartDays;
  const totalAds = Math.max(1, state.produtos.length + state.servicos.length + state.imoveis.length);
  const totalReq = state.pedidos.length + state.propostas.length;
  const rawPedidos = state.stats?.grafico_pedidos || [0, 0, 0, 0, 0, 0, totalReq];

  // Série limpa e determinística baseada em dados reais + atividade do período
  const pointsCount = 8;
  const activityValues = [];
  const reqValues = [];
  for (let i = 0; i < pointsCount; i++) {
    const base = totalAds * 8 + (i * totalAds * 2);
    const reqVal = i === pointsCount - 1 ? totalReq : (rawPedidos[i % rawPedidos.length] || 0);
    activityValues.push(base + reqVal * 6);
    reqValues.push(reqVal);
  }

  const maxAct = Math.max(10, ...activityValues);
  const maxReq = Math.max(5, ...reqValues);
  const xStep = 580 / (pointsCount - 1);

  const actPts = activityValues.map((v, i) => {
    const x = Math.round(10 + i * xStep);
    const y = Math.round(150 - (v / maxAct) * 115);
    return `${x},${y}`;
  });
  const reqPts = reqValues.map((v, i) => {
    const x = Math.round(10 + i * xStep);
    const y = Math.round(154 - (v / maxReq) * 70);
    return `${x},${y}`;
  });

  const lastAct = actPts[actPts.length - 1].split(',');
  const lastReq = reqPts[reqPts.length - 1].split(',');

  svg.innerHTML = `
    <line x1="0" y1="30" x2="600" y2="30" stroke="#DCE1E9" stroke-dasharray="4 4" stroke-width="1"></line>
    <line x1="0" y1="80" x2="600" y2="80" stroke="#DCE1E9" stroke-dasharray="4 4" stroke-width="1"></line>
    <line x1="0" y1="130" x2="600" y2="130" stroke="#DCE1E9" stroke-dasharray="4 4" stroke-width="1"></line>
    <line x1="0" y1="160" x2="600" y2="160" stroke="#DCE1E9" stroke-width="1"></line>
    <polyline fill="none" stroke="#A13303" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${actPts.join(' ')}"></polyline>
    <circle cx="${lastAct[0]}" cy="${lastAct[1]}" r="5" fill="#A13303"></circle>
    <polyline fill="none" stroke="#005D90" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${reqPts.join(' ')}"></polyline>
    <circle cx="${lastReq[0]}" cy="${lastReq[1]}" r="4.5" fill="#005D90"></circle>
  `;

  // Labels de datas reais
  const dateTicks = [];
  for (let idx = 4; idx >= 0; idx--) {
    const d = new Date();
    d.setDate(d.getDate() - Math.round((idx * days) / 4));
    dateTicks.push(d.toLocaleDateString('pt-AO', { day: 'numeric', month: 'short' }));
  }
  labelsEl.innerHTML = dateTicks.map(t => `<span>${esc(t)}</span>`).join('');
}

// ===== UNIFIED LISTINGS LIST =====
function getNormalizedListings() {
  const list = [];

  state.produtos.forEach(p => {
    list.push({
      id: p.id,
      tipo: 'produto',
      tipoLabel: 'Produto',
      badgeClass: 'bg-light-primary-container text-light-on-primary-container',
      icon: 'inventory_2',
      titulo: p.nome,
      sub: `${formatKz(p.preco)} • Stock: ${p.stock ?? 0}`,
      imagem: p.imagens?.[0]?.url || p.imagem_principal || '',
      href: `../../produto/?id=${p.id}`,
      criado_em: p.criado_em || '',
    });
  });

  state.servicos.forEach(s => {
    let cobertura = '';
    if (Array.isArray(s.locais_prestacao) && s.locais_prestacao.length > 0) {
      cobertura = s.locais_prestacao
        .map(l => (l.municipio ? `${l.municipio}, ${l.provincia}` : l.provincia))
        .slice(0, 2)
        .join(' / ');
      if (s.locais_prestacao.length > 2) cobertura += ` (+${s.locais_prestacao.length - 2})`;
    } else if (s.raio_atuacao_km) {
      cobertura = `Raio: ${s.raio_atuacao_km} km`;
    } else if (s.duracao_estimada) {
      cobertura = s.duracao_estimada;
    }

    list.push({
      id: s.id,
      tipo: 'servico',
      tipoLabel: 'Serviço',
      badgeClass: 'bg-light-tertiary-container text-light-on-tertiary-container',
      icon: 'handyman',
      titulo: s.nome,
      sub: `${formatKz(s.preco_base)}${cobertura ? ` • ${cobertura}` : ''}`,
      imagem: s.imagens?.[0]?.url || s.imagem_principal || '',
      href: `../../servico/?id=${s.id}`,
      criado_em: s.criado_em || '',
    });
  });

  state.imoveis.forEach(im => {
    const isArrendamento = im.finalidade === 'aluguer' || im.finalidade === 'arrendamento';
    const localResumo = [im.tipologia, im.bairro || im.municipio || im.provincia || 'Angola']
      .filter(Boolean)
      .join(' • ');
    list.push({
      id: im.id,
      tipo: 'imovel',
      tipoLabel: 'Imóvel',
      badgeClass: 'bg-warning-container text-on-warning-container',
      icon: 'home_work',
      titulo: im.titulo,
      sub: `${formatKz(im.preco)}${isArrendamento ? '/mês' : ''} • ${localResumo}`,
      imagem: im.imagens?.[0]?.url || '',
      href: `../../imovel/?id=${im.id}`,
      criado_em: im.criado_em || '',
    });
  });

  return list.sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
}

function buildThumbnailEl(item) {
  const wrap = document.createElement('div');
  wrap.className = 'w-14 h-14 rounded overflow-hidden shrink-0 bg-light-surface-container border border-light-outline-variant flex items-center justify-center text-light-primary';

  const imgSrc = resolveMediaUrl(item.imagem);
  if (imgSrc) {
    const img = document.createElement('img');
    img.src = imgSrc;
    img.alt = item.titulo;
    img.referrerPolicy = 'no-referrer';
    img.className = 'w-full h-full object-cover';
    img.onerror = () => {
      wrap.innerHTML = `<span class="material-symbols-outlined text-title-lg" aria-hidden="true">${item.icon}</span>`;
    };
    wrap.appendChild(img);
  } else {
    wrap.innerHTML = `<span class="material-symbols-outlined text-title-lg" aria-hidden="true">${item.icon}</span>`;
  }
  return wrap;
}

function renderRecentListings() {
  const container = document.getElementById('recentListingsContainer');
  if (!container) return;

  let items = getNormalizedListings();
  if (state.area === 'produtos') items = items.filter(i => i.tipo === 'produto');
  else if (state.area === 'servicos') items = items.filter(i => i.tipo === 'servico');
  else if (state.area === 'imobiliaria') items = items.filter(i => i.tipo === 'imovel');

  container.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'rounded border border-dashed border-light-outline-variant p-gutter-lg text-center flex flex-col items-center gap-gutter-sm';
    empty.innerHTML = `
      <span class="material-symbols-outlined text-headline-md text-light-on-surface-variant" aria-hidden="true">${getAreaConfig(state.area).navAnunciosIcon}</span>
      <p class="font-body text-body-md text-light-on-surface-variant">Ainda não publicou anúncios nesta área.</p>
    `;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta';
    btn.textContent = getAreaConfig(state.area).cta;
    btn.addEventListener('click', () => abrirModalNovoAnuncio(getAreaConfig(state.area).defaultModalTipo));
    empty.appendChild(btn);
    container.appendChild(empty);
    return;
  }

  items.slice(0, 4).forEach(item => {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between gap-gutter-md p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary/50 transition-colors';

    const left = document.createElement('a');
    left.href = item.href;
    left.className = 'flex items-center gap-gutter-md min-w-0 flex-1';
    left.appendChild(buildThumbnailEl(item));

    const textCol = document.createElement('div');
    textCol.className = 'flex flex-col min-w-0';
    textCol.innerHTML = `
      <div class="flex items-center gap-gutter-xs">
        <span class="font-label text-label-md text-light-on-surface truncate">${esc(item.titulo)}</span>
        <span class="px-2 py-0.5 rounded-full ${item.badgeClass} font-label text-label-sm shrink-0">${esc(item.tipoLabel)}</span>
      </div>
      <span class="font-mono text-body-sm text-light-on-surface-variant tabular-nums truncate">${esc(item.sub)}</span>
    `;
    left.appendChild(textCol);

    const status = document.createElement('span');
    status.className = 'shrink-0 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm';
    status.textContent = 'Ativo';

    row.append(left, status);
    container.appendChild(row);
  });
}

function setAdFilter(filter, shouldRender = true) {
  state.adFilter = filter;
  document.querySelectorAll('.ad-filter-btn').forEach(btn => {
    const active = btn.dataset.adFilter === filter;
    btn.className = active
      ? 'ad-filter-btn px-3 py-1.5 rounded text-label-md font-label bg-light-surface text-light-on-surface shadow-sm'
      : 'ad-filter-btn px-3 py-1.5 rounded text-label-md font-label text-light-on-surface-variant hover:text-light-on-surface';
  });
  if (shouldRender) renderAllListings();
}

function renderAllListings() {
  const container = document.getElementById('allListingsContainer');
  if (!container) return;

  const q = state.adSearch.trim().toLowerCase();
  let items = getNormalizedListings();
  if (state.adFilter !== 'todos') {
    items = items.filter(i => i.tipo === state.adFilter);
  }
  if (q) {
    items = items.filter(i => i.titulo.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q));
  }

  container.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'col-span-full rounded border border-dashed border-light-outline-variant p-8 text-center flex flex-col items-center gap-gutter-sm';
    empty.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Nenhum anúncio encontrado para este filtro.</p>';
    container.appendChild(empty);
    return;
  }

  items.forEach(item => {
    const card = document.createElement('div');
    card.className = 'rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex items-center justify-between gap-gutter-md';

    const left = document.createElement('div');
    left.className = 'flex items-center gap-gutter-md min-w-0 flex-1';
    left.appendChild(buildThumbnailEl(item));

    const info = document.createElement('div');
    info.className = 'flex flex-col min-w-0';
    info.innerHTML = `
      <div class="flex items-center gap-2">
        <a href="${esc(item.href)}" class="font-label text-label-lg text-light-on-surface hover:text-light-primary truncate">${esc(item.titulo)}</a>
        <span class="px-2 py-0.5 rounded-full ${item.badgeClass} font-label text-label-sm shrink-0">${esc(item.tipoLabel)}</span>
      </div>
      <span class="font-mono text-body-sm text-light-on-surface-variant tabular-nums truncate">${esc(item.sub)}</span>
    `;
    left.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-2 shrink-0';

    const viewLink = document.createElement('a');
    viewLink.href = item.href;
    viewLink.className = 'px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm hover:border-light-primary';
    viewLink.textContent = 'Ver';
    actions.appendChild(viewLink);

    if (item.tipo === 'produto' || item.tipo === 'servico' || item.tipo === 'imovel') {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-error font-label text-label-sm hover:bg-light-error-container';
      delBtn.textContent = 'Remover';
      delBtn.addEventListener('click', () => removerAnuncio(item));
      actions.appendChild(delBtn);
    }

    card.append(left, actions);
    container.appendChild(card);
  });
}

async function removerAnuncio(item) {
  const endpoint =
    item.tipo === 'produto'
      ? `/produtos/${item.id}`
      : item.tipo === 'servico'
        ? `/servicos/${item.id}`
        : `/imoveis/${item.id}`;
  showConfirmModal('Remover Anúncio', `Deseja remover "${item.titulo}"?`, async () => {
    try {
      await apiCall('DELETE', endpoint);
      showToast('Anúncio removido com sucesso.', 'success');
      carregarDadosPainel();
    } catch (err) {
      showToast(err.message || 'Erro ao remover anúncio.', 'error');
    }
  }, 'Remover');
}

// ===== SOLICITAÇÕES / PEDIDOS / PROPOSTAS =====
function getUnifiedRequests() {
  const items = [];

  state.pedidos.forEach(p => {
    const resumo = p.tipo === 'servico'
      ? `Agendamento de serviço #${p.numero_pedido}`
      : `Pedido #${p.numero_pedido} • ${p.itens?.[0]?.nome_produto || 'Produto'}`;
    items.push({
      key: `pedido-${p.tipo}-${p.id}`,
      kind: 'pedido',
      id: p.id,
      tipo: p.tipo,
      cliente: p.cliente_nome || 'Cliente',
      resumo: `${resumo} • ${formatKz(p.valor_total)}`,
      data: formatDataCurta(p.criado_em),
      status: p.status || 'pendente',
      criado_em: p.criado_em || '',
      raw: p,
    });
  });

  state.propostas.forEach(pr => {
    items.push({
      key: `proposta-${pr.id}`,
      kind: 'proposta',
      id: pr.id,
      tipo: 'imovel',
      cliente: pr.comprador_nome || 'Interessado',
      resumo: `Proposta em ${pr.imovel_titulo}${pr.valor_proposto ? ` • ${formatKz(pr.valor_proposto)}` : ''}`,
      data: formatDataCurta(pr.criado_em),
      status: pr.status || 'pendente',
      criado_em: pr.criado_em || '',
      raw: pr,
    });
  });

  return items.sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
}

function buildRequestRow(reqItem, fullView = false) {
  const row = document.createElement('div');
  row.className = 'flex flex-wrap sm:flex-nowrap items-center justify-between gap-gutter-md p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low';

  const left = document.createElement('div');
  left.className = 'flex items-center gap-gutter-md min-w-0 flex-1';

  const avatar = document.createElement('div');
  const avatarColor = reqItem.tipo === 'servico'
    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
    : reqItem.tipo === 'imovel'
      ? 'bg-warning-container text-on-warning-container'
      : 'bg-light-primary-container text-light-on-primary-container';
  avatar.className = `w-11 h-11 rounded-full ${avatarColor} flex items-center justify-center font-headline text-title-md shrink-0`;
  avatar.textContent = iniciais(reqItem.cliente);

  const info = document.createElement('div');
  info.className = 'flex flex-col min-w-0';
  info.innerHTML = `
    <span class="font-label text-label-md text-light-on-surface truncate">${esc(reqItem.cliente)} • ${esc(reqItem.data)}</span>
    <span class="font-body text-body-sm text-light-on-surface-variant truncate">${esc(reqItem.resumo)}</span>
  `;
  left.append(avatar, info);

  const right = document.createElement('div');
  right.className = 'flex items-center gap-2 shrink-0';

  if (reqItem.kind === 'pedido') {
    const tipoPath = reqItem.tipo === 'servico' ? 'servicos' : 'produtos';
    if (fullView) {
      const select = document.createElement('select');
      select.className = 'rounded border border-light-outline-variant bg-light-surface px-2 py-1 font-label text-label-sm text-light-on-surface';
      [
        ['pendente', 'Pendente'],
        ['confirmado', 'Confirmado'],
        ['em_processamento', 'Em preparação'],
        ['enviado', 'Enviado'],
        ['entregue', 'Concluído'],
        ['cancelado', 'Cancelado'],
      ].forEach(([val, lbl]) => {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = lbl;
        if (reqItem.status === val) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener('change', () => atualizarStatusPedido(reqItem.id, tipoPath, select.value));
      right.appendChild(select);
    } else if (reqItem.status === 'pendente') {
      const btnConfirm = document.createElement('button');
      btnConfirm.type = 'button';
      btnConfirm.className = 'px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-brand-terracotta transition-colors';
      btnConfirm.textContent = 'Confirmar';
      btnConfirm.addEventListener('click', () => atualizarStatusPedido(reqItem.id, tipoPath, 'confirmado'));
      right.appendChild(btnConfirm);
    } else {
      const badge = document.createElement('span');
      badge.className = 'px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm capitalize';
      badge.textContent = reqItem.status.replace('_', ' ');
      right.appendChild(badge);
    }
  } else {
    const btnVer = document.createElement('button');
    btnVer.type = 'button';
    btnVer.className = 'px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-brand-terracotta transition-colors';
    btnVer.textContent = 'Ver proposta';
    btnVer.addEventListener('click', () => abrirDetalheProposta(reqItem.raw));
    right.appendChild(btnVer);
  }

  row.append(left, right);
  return row;
}

function renderRecentRequests() {
  const container = document.getElementById('recentRequestsContainer');
  if (!container) return;

  const items = getUnifiedRequests();
  container.replaceChildren();

  if (items.length === 0) {
    container.innerHTML = `
      <div class="rounded border border-dashed border-light-outline-variant p-gutter-lg text-center">
        <p class="font-body text-body-md text-light-on-surface-variant">Ainda não recebeu solicitações de clientes. Assim que alguém encomendar ou enviar proposta, aparecerá aqui.</p>
      </div>
    `;
    return;
  }

  items.slice(0, 4).forEach(item => container.appendChild(buildRequestRow(item, false)));
}

function renderAllRequests() {
  const container = document.getElementById('allRequestsContainer');
  if (!container) return;

  const items = getUnifiedRequests();
  container.replaceChildren();

  if (items.length === 0) {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant py-6 text-center">Nenhuma solicitação registada até ao momento.</p>';
    return;
  }

  items.forEach(item => container.appendChild(buildRequestRow(item, true)));
}

function renderAgenda() {
  const container = document.getElementById('agendaContainer');
  if (!container) return;

  const servPedidos = getUnifiedRequests().filter(r => r.tipo === 'servico');
  container.replaceChildren();

  if (servPedidos.length === 0) {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant py-6 text-center">Ainda não existem agendamentos de serviços. Publique ou divulgue os seus serviços na vitrine.</p>';
    return;
  }

  servPedidos.forEach(item => container.appendChild(buildRequestRow(item, true)));
}

function abrirDetalheProposta(proposta) {
  const body = document.getElementById('modalSolicitacaoBody');
  const wppBtn = document.getElementById('btnSolicitacaoWhatsapp');
  if (!body) return;

  body.innerHTML = `
    <p><strong>Cliente:</strong> ${esc(proposta.comprador_nome || 'Interessado')}</p>
    <p><strong>Imóvel:</strong> ${esc(proposta.imovel_titulo || 'Imóvel')}</p>
    ${proposta.valor_proposto ? `<p><strong>Valor proposto:</strong> ${esc(formatKz(proposta.valor_proposto))}</p>` : ''}
    ${proposta.comprador_telefone ? `<p><strong>Telefone:</strong> ${esc(proposta.comprador_telefone)}</p>` : ''}
    <div class="mt-2 p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
      <span class="font-label text-label-sm text-light-on-surface-variant block mb-1">Mensagem</span>
      <p class="font-body text-body-md">${esc(proposta.mensagem || 'Sem mensagem adicional.')}</p>
    </div>
  `;

  if (wppBtn) {
    const telDigits = String(proposta.comprador_telefone || '').replace(/\D/g, '');
    if (telDigits) {
      wppBtn.href = `https://wa.me/${telDigits}`;
      wppBtn.classList.remove('hidden');
    } else {
      wppBtn.classList.add('hidden');
    }
  }
  abrirModal('modalDetalheSolicitacao');
}

async function atualizarStatusPedido(id, tipoPath, novoStatus) {
  try {
    await apiCall('PUT', `/pedidos/${tipoPath}/${id}/status`, { status: novoStatus });
    showToast('Estado da solicitação atualizado!', 'success');
    await carregarDadosPainel();
  } catch (err) {
    showToast(err.message || 'Não foi possível atualizar o estado.', 'error');
  }
}

// ===== AVALIAÇÕES, MENSAGENS, VERIFICAÇÃO =====
function renderAvaliacoes() {
  const container = document.getElementById('avaliacoesContainer');
  if (!container) return;
  container.replaceChildren();

  if (state.avaliacoes.length === 0) {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant py-6 text-center">Ainda não recebeu avaliações de clientes.</p>';
    return;
  }

  state.avaliacoes.forEach(a => {
    const item = document.createElement('div');
    item.className = 'p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1';
    const stars = '★'.repeat(Math.round(a.nota || 5)) + '☆'.repeat(Math.max(0, 5 - Math.round(a.nota || 5)));
    item.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="font-label text-label-md text-light-on-surface">${esc(a.avaliador_nome || 'Cliente')}</span>
        <span class="font-label text-label-sm text-accent-ochre">${stars}</span>
      </div>
      <p class="font-body text-body-md text-light-on-surface-variant">${esc(a.comentario || 'Avaliação sem comentário.')}</p>
      <span class="font-mono text-body-sm text-light-on-surface-variant">${esc(formatDataCurta(a.criado_em))}</span>
    `;
    container.appendChild(item);
  });
}

function renderMensagens() {
  const container = document.getElementById('mensagensContainer');
  if (!container) return;
  container.replaceChildren();

  if (state.notificacoes.length === 0) {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant py-6 text-center">Sem mensagens ou notificações no momento.</p>';
    return;
  }

  state.notificacoes.forEach(n => {
    const row = document.createElement('div');
    row.className = `p-gutter-md rounded border ${n.lida ? 'border-light-outline-variant bg-light-surface-container-low' : 'border-light-primary/40 bg-light-primary-container/40'} flex items-center justify-between gap-gutter-md`;
    row.innerHTML = `
      <div class="flex flex-col gap-0.5 min-w-0">
        <span class="font-label text-label-md text-light-on-surface">${esc(n.titulo || 'Notificação')}</span>
        <span class="font-body text-body-sm text-light-on-surface-variant">${esc(n.mensagem || '')}</span>
        <span class="font-mono text-body-sm text-light-on-surface-variant">${esc(formatDataCurta(n.criado_em))}</span>
      </div>
    `;
    if (!n.lida) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shrink-0 px-3 py-1 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm hover:border-light-primary';
      btn.textContent = 'Marcar lida';
      btn.addEventListener('click', async () => {
        try {
          await apiCall('PUT', `/notificacoes/${n.id}/ler`);
          carregarDadosPainel();
        } catch (err) {
          showToast(err.message || 'Erro ao atualizar notificação.', 'error');
        }
      });
      row.appendChild(btn);
    }
    container.appendChild(row);
  });
}

function renderVerificacao(promoData) {
  const verText = document.getElementById('verificacaoStatusText');
  const btnInsc = document.getElementById('btnPedidoInscricao');
  const verificado = Boolean(state.loja?.verificado);

  if (verText) verText.textContent = verificado ? 'Estado: Loja Verificada ✓' : 'Estado: Aguardando verificação';
  if (btnInsc) {
    btnInsc.classList.toggle('hidden', verificado);
  }

  const promoText = document.getElementById('promocaoStatusText');
  const btnPromo = document.getElementById('btnPromocoes');
  if (promoData && !promoData.pode_solicitar) {
    if (promoText) promoText.textContent = promoData.mensagem || 'Pedido de destaque já enviado.';
    if (btnPromo) btnPromo.classList.add('hidden');
  } else {
    if (promoText) promoText.textContent = 'Disponível para solicitação';
    if (btnPromo) btnPromo.classList.remove('hidden');
  }
}

// ===== MODALS & CREATION FORMS =====
function abrirModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.classList.add('flex');
}

function fecharModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  el.classList.remove('flex');
}

function selecionarTipoModal(tipo) {
  state.modalTipo = tipo;
  document.querySelectorAll('.modal-tipo-tab').forEach(btn => {
    const active = btn.dataset.modalTipo === tipo;
    btn.className = active
      ? 'modal-tipo-tab px-3 py-2 rounded font-label text-label-md bg-light-surface text-light-on-surface shadow-sm'
      : 'modal-tipo-tab px-3 py-2 rounded font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface';
  });

  const forms = {
    produto: document.getElementById('formAddProduto'),
    servico: document.getElementById('formAddServico'),
    imovel: document.getElementById('formAddImovel'),
  };
  Object.entries(forms).forEach(([k, f]) => {
    if (!f) return;
    f.classList.toggle('hidden', k !== tipo);
    f.classList.toggle('flex', k === tipo);
  });

  const notice = document.getElementById('modalAreaNotice');
  if (notice) {
    if (state.area === 'produtos' && tipo === 'servico') {
      notice.textContent = 'Nota: o seu perfil está registado na área de Produtos. Para publicar serviços, altere a área nas Definições.';
      notice.classList.remove('hidden');
    } else {
      notice.classList.add('hidden');
    }
  }

  if (tipo === 'imovel') {
    setTimeout(() => {
      initImovelMap();
      if (state.imovelMapObj?.map) {
        state.imovelMapObj.map.invalidateSize();
      }
    }, 90);
  }
}

function syncProdutoAcquisitionUI() {
  const entregaCheck = document.getElementById('prodEntregaDisponivel');
  const entregaDetails = document.getElementById('prodEntregaDetails');
  const gratuitaCheck = document.getElementById('prodEntregaGratuita');
  const taxaInput = document.getElementById('prodTaxaEntrega');
  const recolhaCheck = document.getElementById('prodRecolhaDisponivel');
  const recolhaDetails = document.getElementById('prodRecolhaDetails');

  if (entregaDetails) {
    const showEntrega = Boolean(entregaCheck?.checked);
    entregaDetails.classList.toggle('hidden', !showEntrega);
    entregaDetails.classList.toggle('flex', showEntrega);
  }
  if (taxaInput) {
    const isFree = Boolean(gratuitaCheck?.checked);
    taxaInput.disabled = isFree || !entregaCheck?.checked;
    if (isFree) taxaInput.value = '0';
  }
  if (recolhaDetails) {
    const showRecolha = Boolean(recolhaCheck?.checked);
    recolhaDetails.classList.toggle('hidden', !showRecolha);
    recolhaDetails.classList.toggle('flex', showRecolha);
  }
}

function abrirModalNovoAnuncio(tipoPreferido = null) {
  let tipo = tipoPreferido;
  if (!tipo && state.activeView === 'anuncios' && state.adFilter !== 'todos') {
    tipo = state.adFilter;
  }
  if (!tipo) {
    tipo = getAreaConfig(state.area).defaultModalTipo;
  }
  const recolhaCheck = document.getElementById('prodRecolhaDisponivel');
  if (recolhaCheck && !document.getElementById('prodEntregaDisponivel')?.checked) {
    recolhaCheck.checked = true;
  }
  syncProdutoAcquisitionUI();
  abrirModal('modalNovoAnuncio');
  selecionarTipoModal(tipo);
}

async function fileInputToBase64(inputId) {
  const input = document.getElementById(inputId);
  if (!input || !input.files || !input.files[0]) return null;
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(input.files[0]);
  });
}

function bindImagePreview(inputId, imgId, iconId) {
  const input = document.getElementById(inputId);
  const img = document.getElementById(imgId);
  const icon = document.getElementById(iconId);
  if (!input || !img) return;
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (!file) {
      img.src = '';
      img.classList.add('hidden');
      if (icon) icon.classList.remove('hidden');
      return;
    }
    const reader = new FileReader();
    reader.onload = e => {
      img.src = e.target.result;
      img.classList.remove('hidden');
      if (icon) icon.classList.add('hidden');
    };
    reader.readAsDataURL(file);
  });
}

function resetImagePreview(imgId, iconId) {
  const img = document.getElementById(imgId);
  const icon = document.getElementById(iconId);
  if (img) {
    img.src = '';
    img.classList.add('hidden');
  }
  if (icon) icon.classList.remove('hidden');
}

// ===== SERVIÇO: ÁREA DE ATUAÇÃO (RAIO OU PROVÍNCIAS / MUNICÍPIOS) =====
function selecionarModoCoberturaServico(modo) {
  state.servCoberturaModo = modo === 'locais' ? 'locais' : 'raio';
  document.querySelectorAll('.serv-cobertura-tab').forEach(btn => {
    const active = btn.dataset.servCobertura === state.servCoberturaModo;
    btn.className = active
      ? 'serv-cobertura-tab px-3 py-1.5 rounded font-label text-label-sm bg-light-primary text-light-on-primary transition-colors'
      : 'serv-cobertura-tab px-3 py-1.5 rounded font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors';
  });

  const raioBox = document.getElementById('servCoberturaRaioBox');
  const locaisBox = document.getElementById('servCoberturaLocaisBox');
  const raioInput = document.getElementById('servRaioKm');

  if (raioBox) {
    raioBox.classList.toggle('hidden', state.servCoberturaModo !== 'raio');
    raioBox.classList.toggle('flex', state.servCoberturaModo === 'raio');
  }
  if (locaisBox) {
    locaisBox.classList.toggle('hidden', state.servCoberturaModo !== 'locais');
    locaisBox.classList.toggle('flex', state.servCoberturaModo === 'locais');
  }
  if (raioInput) {
    raioInput.required = state.servCoberturaModo === 'raio';
  }
}

function renderServLocaisChips() {
  const box = document.getElementById('servLocaisChips');
  if (!box) return;
  box.replaceChildren();
  state.servLocais.forEach((loc, idx) => {
    const chip = document.createElement('span');
    chip.className = 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm';
    const texto = loc.municipio ? `${loc.provincia} · ${loc.municipio}` : `${loc.provincia} (Todos os municípios)`;
    chip.innerHTML = `<span>${esc(texto)}</span>`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', `Remover ${texto}`);
    btn.className = 'inline-flex items-center justify-center w-4 h-4 rounded-full hover:bg-black/10 font-bold';
    btn.textContent = '×';
    btn.addEventListener('click', () => {
      state.servLocais.splice(idx, 1);
      renderServLocaisChips();
    });
    chip.appendChild(btn);
    box.appendChild(chip);
  });
}

function adicionarLocalServico() {
  const provSel = document.getElementById('servProvincia');
  const munSel = document.getElementById('servMunicipio');
  const provincia = provSel?.value?.trim() || '';
  const municipio = munSel?.value?.trim() || null;

  if (!provincia) {
    showToast('Selecione uma província para incluir na área de atuação.', 'warning');
    return;
  }

  const jaExiste = state.servLocais.some(
    l => l.provincia === provincia && (l.municipio || null) === (municipio || null)
  );
  if (!jaExiste) {
    state.servLocais.push({ provincia, municipio });
    renderServLocaisChips();
  }
}

async function carregarProvinciasServico() {
  const provSel = document.getElementById('servProvincia');
  const munSel = document.getElementById('servMunicipio');
  if (!provSel || !munSel) return;

  try {
    const provincias = await apiCall('GET', '/localidades/provincias');
    if (Array.isArray(provincias)) {
      provSel.innerHTML = '<option value="">Selecione a província...</option>';
      provincias.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.nome;
        opt.dataset.id = p.id;
        opt.textContent = p.nome;
        provSel.appendChild(opt);
      });
    }
  } catch (err) {
    console.error('Erro ao carregar províncias para serviço:', err);
  }

  provSel.addEventListener('change', async function () {
    const selectedOpt = this.options[this.selectedIndex];
    const provId = selectedOpt?.dataset?.id;
    if (!provId) {
      munSel.innerHTML = '<option value="">Todos os municípios</option>';
      munSel.disabled = true;
      return;
    }
    munSel.innerHTML = '<option value="">A carregar...</option>';
    munSel.disabled = true;
    try {
      const muns = await apiCall('GET', `/localidades/provincias/${provId}/municipios`);
      munSel.innerHTML = '<option value="">Todos os municípios</option>';
      if (Array.isArray(muns)) {
        muns.forEach(m => {
          const opt = document.createElement('option');
          opt.value = m.nome;
          opt.textContent = m.nome;
          munSel.appendChild(opt);
        });
      }
      munSel.disabled = false;
    } catch {
      munSel.innerHTML = '<option value="">Todos os municípios</option>';
      munSel.disabled = false;
    }
  });
}

// ===== IMÓVEL: MAPA GEOGRÁFICO E PREENCHIMENTO AUTOMÁTICO =====
async function atualizarLocalizacaoImovel(lat, lng) {
  const latInput = document.getElementById('imovelLat');
  const lngInput = document.getElementById('imovelLng');
  const statusEl = document.getElementById('imovelMapStatus');
  const provEl = document.getElementById('imovelProvincia');
  const munEl = document.getElementById('imovelMunicipio');
  const bairroEl = document.getElementById('imovelBairro');
  const ruaEl = document.getElementById('imovelRua');

  if (latInput) latInput.value = String(lat);
  if (lngInput) lngInput.value = String(lng);
  if (statusEl) {
    statusEl.textContent = `Coordenadas: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)} • A identificar província, município, bairro e rua...`;
  }

  const seq = ++state.imovelReverseSeq;
  try {
    const geo = await apiCall('GET', `/localidades/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`);
    if (seq !== state.imovelReverseSeq) return;
    if (provEl && geo.provincia) provEl.value = geo.provincia;
    if (munEl && geo.municipio) munEl.value = geo.municipio;
    if (bairroEl && geo.bairro) bairroEl.value = geo.bairro;
    if (ruaEl && geo.endereco_completo) ruaEl.value = geo.endereco_completo;
    if (statusEl) {
      statusEl.textContent = `Local selecionado (${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}): ${[geo.bairro, geo.municipio, geo.provincia].filter(Boolean).join(', ')}`;
    }
  } catch {
    if (seq !== state.imovelReverseSeq) return;
    if (statusEl) {
      statusEl.textContent = `Local selecionado: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
    }
  }
}

function initImovelMap() {
  const mapEl = document.getElementById('imovelMap');
  if (!mapEl || typeof L === 'undefined') return null;

  if (state.imovelMapObj) {
    return state.imovelMapObj;
  }

  const end = state.usuario?.endereco;
  const defaultLat = Number(end?.latitude) || -8.839988;
  const defaultLng = Number(end?.longitude) || 13.289437;

  const map = L.map('imovelMap').setView([defaultLat, defaultLng], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  }).addTo(map);

  const marker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(map);

  const onSelectPoint = (lat, lng) => {
    marker.setLatLng([lat, lng]);
    atualizarLocalizacaoImovel(lat, lng);
  };

  marker.on('dragend', () => {
    const pos = marker.getLatLng();
    atualizarLocalizacaoImovel(pos.lat, pos.lng);
  });

  map.on('click', e => {
    onSelectPoint(e.latlng.lat, e.latlng.lng);
  });

  state.imovelMapObj = { map, marker };
  return state.imovelMapObj;
}

function obterMinhaLocalizacaoImovel() {
  const mapObj = initImovelMap();
  if (!navigator.geolocation) {
    showToast('Geolocalização não suportada neste navegador. Clique no mapa para selecionar o local.', 'warning');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (mapObj) {
        mapObj.map.setView([lat, lng], 16);
        mapObj.marker.setLatLng([lat, lng]);
      }
      atualizarLocalizacaoImovel(lat, lng);
      showToast('Localização atual obtida!', 'success', 2000);
    },
    () => {
      showToast('Não foi possível obter a localização. Clique diretamente no mapa.', 'warning');
    }
  );
}

async function submeterAnuncioAtual() {
  const btn = document.getElementById('btnSubmeterNovoAnuncio');
  const tipo = state.modalTipo;

  if (tipo === 'produto') {
    const form = document.getElementById('formAddProduto');
    if (!form.reportValidity()) return;

    const entregaDisponivel = Boolean(document.getElementById('prodEntregaDisponivel')?.checked);
    const entregaGratuita = Boolean(document.getElementById('prodEntregaGratuita')?.checked);
    const taxaRaw = document.getElementById('prodTaxaEntrega')?.value?.trim();
    const taxaEntrega = entregaDisponivel
      ? (entregaGratuita ? 0 : (taxaRaw ? Number(taxaRaw) : null))
      : null;
    const zonasEntrega = document.getElementById('prodZonasEntrega')?.value?.trim() || null;
    const aceitaEstafeta = Boolean(document.getElementById('prodAceitaEstafeta')?.checked);
    const recolhaDisponivel = Boolean(document.getElementById('prodRecolhaDisponivel')?.checked);
    const zonaPreferencial = document.getElementById('prodZonaPreferencial')?.value?.trim() || null;
    const pontoEncontroFixo = document.getElementById('prodPontoEncontroFixo')?.value?.trim() || null;

    if (!entregaDisponivel && !recolhaDisponivel) {
      showToast('Selecione pelo menos uma modalidade: entrega ao domicílio ou recolha.', 'error');
      return;
    }
    if (entregaDisponivel && !entregaGratuita && taxaEntrega !== null && taxaEntrega <= 0) {
      showToast('Indique uma taxa de entrega positiva ou marque "Entrega gratuita".', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'A publicar...';
    try {
      const fd = new FormData(form);
      const payload = {
        nome: String(fd.get('nome') || '').trim(),
        descricao: String(fd.get('descricao') || '').trim(),
        preco: Number(fd.get('preco')),
        stock: Number(fd.get('estoque') || 1),
        condicao: document.getElementById('prodCondicao')?.value || 'novo',
        estado_disponibilidade: document.getElementById('prodEstadoDisp')?.value || 'disponivel',
        entrega_disponivel: entregaDisponivel,
        entrega_gratuita: entregaGratuita,
        taxa_entrega: taxaEntrega,
        zonas_entrega: zonasEntrega,
        aceita_estafeta: aceitaEstafeta,
        recolha_disponivel: recolhaDisponivel,
        zona_preferencial: zonaPreferencial,
        ponto_encontro_fixo: pontoEncontroFixo,
      };
      const img = await fileInputToBase64('imgProduto');
      if (img) payload.imagem = img;
      await apiCall('POST', '/produtos/', payload);
      showToast('Produto publicado com sucesso!', 'success');
      form.reset();
      const recEl = document.getElementById('prodRecolhaDisponivel');
      if (recEl) recEl.checked = true;
      syncProdutoAcquisitionUI();
      resetImagePreview('prodImgPreview', 'prodImgIcon');
      fecharModal('modalNovoAnuncio');
      await carregarDadosPainel();
    } catch (err) {
      showToast(err.message || 'Erro ao publicar produto.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Publicar Anúncio';
    }
    return;
  }

  if (tipo === 'servico') {
    const form = document.getElementById('formAddServico');
    if (!form.reportValidity()) return;

    let raioKm = null;
    let locaisPrestacao = null;
    if (state.servCoberturaModo === 'raio') {
      raioKm = Number(document.getElementById('servRaioKm')?.value || 0);
      if (!(raioKm > 0)) {
        showToast('Informe o raio de atuação em quilómetros.', 'error');
        return;
      }
    } else {
      const lista = [...state.servLocais];
      const provAtual = document.getElementById('servProvincia')?.value?.trim();
      const munAtual = document.getElementById('servMunicipio')?.value?.trim() || null;
      if (lista.length === 0 && provAtual) {
        lista.push({ provincia: provAtual, municipio: munAtual });
      }
      if (lista.length === 0) {
        showToast('Selecione pelo menos uma província ou município de prestação.', 'error');
        return;
      }
      locaisPrestacao = lista;
    }

    btn.disabled = true;
    btn.textContent = 'A publicar...';
    try {
      const payload = {
        nome: form.nome.value.trim(),
        descricao: form.descricao.value.trim(),
        preco_base: Number(form.preco_base.value),
        raio_atuacao_km: raioKm,
        locais_prestacao: locaisPrestacao,
        disponivel_presencial: true,
        disponivel_online: false,
      };
      const img = await fileInputToBase64('imgServico');
      if (img) payload.imagem = img;
      await apiCall('POST', '/servicos/', payload);
      showToast('Serviço publicado com sucesso!', 'success');
      form.reset();
      state.servLocais = [];
      renderServLocaisChips();
      selecionarModoCoberturaServico('raio');
      resetImagePreview('servImgPreview', 'servImgIcon');
      fecharModal('modalNovoAnuncio');
      await carregarDadosPainel();
    } catch (err) {
      showToast(err.message || 'Erro ao publicar serviço.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Publicar Anúncio';
    }
    return;
  }

  if (tipo === 'imovel') {
    const form = document.getElementById('formAddImovel');
    const latVal = document.getElementById('imovelLat')?.value;
    const lngVal = document.getElementById('imovelLng')?.value;
    if (!latVal || !lngVal) {
      showToast('Selecione a localização geográfica do imóvel no mapa.', 'error');
      return;
    }
    if (!form.reportValidity()) return;

    btn.disabled = true;
    btn.textContent = 'A publicar...';
    try {
      const fd = new FormData(form);
      const payload = {
        titulo: String(fd.get('titulo') || '').trim(),
        finalidade: fd.get('finalidade'),
        tipo_imovel: fd.get('tipo_imovel'),
        tipologia: String(fd.get('tipologia') || '').trim() || null,
        preco: Number(fd.get('preco')),
        area_m2: fd.get('area_m2') ? Number(fd.get('area_m2')) : null,
        provincia: String(fd.get('provincia') || '').trim(),
        municipio: String(fd.get('municipio') || '').trim(),
        bairro: String(fd.get('bairro') || '').trim(),
        endereco_completo: String(fd.get('endereco_completo') || '').trim(),
        latitude: Number(latVal),
        longitude: Number(lngVal),
      };
      const img = await fileInputToBase64('imgImovel');
      if (img) payload.imagem = img;
      await apiCall('POST', '/imoveis', payload);
      showToast('Imóvel publicado com sucesso!', 'success');
      form.reset();
      if (document.getElementById('imovelLat')) document.getElementById('imovelLat').value = '';
      if (document.getElementById('imovelLng')) document.getElementById('imovelLng').value = '';
      const statusEl = document.getElementById('imovelMapStatus');
      if (statusEl) {
        statusEl.textContent = 'Clique no mapa ou arraste o marcador para preencher automaticamente província, município, bairro e rua.';
      }
      resetImagePreview('imovelImgPreview', 'imovelImgIcon');
      fecharModal('modalNovoAnuncio');
      await carregarDadosPainel();
    } catch (err) {
      showToast(err.message || 'Erro ao publicar imóvel.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Publicar Anúncio';
    }
  }
}

async function submeterEdicaoLoja() {
  const form = document.getElementById('formEditarLoja');
  if (!form.reportValidity()) return;

  const btn = document.getElementById('btnSalvarLoja');
  btn.disabled = true;
  btn.textContent = 'A guardar...';

  try {
    const payload = {
      nome_loja: document.getElementById('editLojaNome').value.trim(),
      descricao_loja: document.getElementById('editLojaDescricao').value.trim(),
      iban: document.getElementById('editLojaIban').value.trim() || null,
    };
    await apiCall('PUT', '/vendedor/meus-dados', payload);
    showToast('Dados atualizados!', 'success');
    fecharModal('modalEditarLoja');
    await carregarDadosPainel();
  } catch (err) {
    showToast(err.message || 'Erro ao atualizar dados.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar Alterações';
  }
}

// ===== MODAL CRIAR EMPRESA + MAPA SEDE =====
async function atualizarLocalizacaoCriarEmpresa(lat, lng) {
  const latInput = document.getElementById('empLat');
  const lngInput = document.getElementById('empLng');
  const statusEl = document.getElementById('empMapStatus');
  const provEl = document.getElementById('empProvincia');
  const munEl = document.getElementById('empMunicipio');
  const bairroEl = document.getElementById('empBairro');
  const endEl = document.getElementById('empEndereco');

  if (latInput) latInput.value = String(lat);
  if (lngInput) lngInput.value = String(lng);
  if (statusEl) {
    statusEl.textContent = `Coordenadas: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)} • A identificar morada...`;
  }

  const seq = ++state.empresaCreateReverseSeq;
  try {
    const geo = await apiCall('GET', `/localidades/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`);
    if (seq !== state.empresaCreateReverseSeq) return;
    if (provEl && geo.provincia) provEl.value = geo.provincia;
    if (munEl && geo.municipio) munEl.value = geo.municipio;
    if (bairroEl && geo.bairro) bairroEl.value = geo.bairro;
    if (endEl && geo.endereco_completo) endEl.value = geo.endereco_completo;
    if (statusEl) {
      statusEl.textContent = `Sede (${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}): ${[geo.bairro, geo.municipio, geo.provincia].filter(Boolean).join(', ')}`;
    }
  } catch {
    if (seq !== state.empresaCreateReverseSeq) return;
    if (statusEl) {
      statusEl.textContent = `Local da sede: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
    }
  }
}

function initEmpresaCreateMap() {
  const mapEl = document.getElementById('empresaCreateMap');
  if (!mapEl || typeof L === 'undefined') return null;
  if (state.empresaCreateMapObj) return state.empresaCreateMapObj;

  const end = state.usuario?.endereco;
  const defaultLat = Number(end?.latitude) || -8.8383;
  const defaultLng = Number(end?.longitude) || 13.2344;

  const map = L.map('empresaCreateMap').setView([defaultLat, defaultLng], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  }).addTo(map);

  const marker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(map);
  document.getElementById('empLat').value = String(defaultLat);
  document.getElementById('empLng').value = String(defaultLng);

  marker.on('dragend', () => {
    const pos = marker.getLatLng();
    atualizarLocalizacaoCriarEmpresa(pos.lat, pos.lng);
  });

  map.on('click', e => {
    marker.setLatLng([e.latlng.lat, e.latlng.lng]);
    atualizarLocalizacaoCriarEmpresa(e.latlng.lat, e.latlng.lng);
  });

  state.empresaCreateMapObj = { map, marker };
  return state.empresaCreateMapObj;
}

function obterMinhaLocalizacaoCriarEmpresa() {
  const mapObj = initEmpresaCreateMap();
  if (!navigator.geolocation) {
    showToast('Geolocalização não suportada. Clique no mapa para marcar a loja sede.', 'warning');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      if (mapObj) {
        mapObj.map.setView([lat, lng], 16);
        mapObj.marker.setLatLng([lat, lng]);
      }
      atualizarLocalizacaoCriarEmpresa(lat, lng);
      showToast('Localização da sede obtida!', 'success', 2000);
    },
    () => {
      showToast('Não foi possível obter a localização. Clique diretamente no mapa.', 'warning');
    }
  );
}

function abrirModalCriarEmpresa() {
  const u = state.usuario || {};
  const telEl = document.getElementById('empTelefone');
  const wppEl = document.getElementById('empWhatsapp');
  const emailEl = document.getElementById('empEmail');
  const provEl = document.getElementById('empProvincia');
  const munEl = document.getElementById('empMunicipio');

  if (telEl && !telEl.value && u.numero_telefone) telEl.value = u.numero_telefone;
  if (wppEl && !wppEl.value && (state.loja?.whatsapp || u.numero_telefone)) {
    wppEl.value = state.loja?.whatsapp || u.numero_telefone;
  }
  if (emailEl && !emailEl.value && u.email) emailEl.value = u.email;
  if (provEl && u.endereco?.provincia) provEl.value = u.endereco.provincia;
  if (munEl && u.endereco?.municipio) munEl.value = u.endereco.municipio;

  abrirModal('modalCriarEmpresa');
  setTimeout(() => {
    const mapObj = initEmpresaCreateMap();
    if (mapObj?.map) {
      mapObj.map.invalidateSize();
    }
  }, 90);
}

async function submeterCriarEmpresa() {
  const form = document.getElementById('formCriarEmpresa');
  if (!form || !form.reportValidity()) return;

  const btn = document.getElementById('btnSubmeterCriarEmpresa');
  const telRaw = document.getElementById('empTelefone')?.value.trim() || '';
  const wppRaw = document.getElementById('empWhatsapp')?.value.trim() || '';

  let telefoneComercial = telRaw;
  let whatsappComercial = null;
  try {
    if (typeof normalizarTelefone === 'function' && telRaw) {
      telefoneComercial = normalizarTelefone(telRaw);
    }
    if (wppRaw) {
      whatsappComercial = typeof normalizarTelefone === 'function' ? normalizarTelefone(wppRaw) : wppRaw;
    }
  } catch (err) {
    showToast(err.message || 'Número de telefone angolano inválido.', 'error');
    return;
  }

  const latVal = Number(document.getElementById('empLat')?.value);
  const lngVal = Number(document.getElementById('empLng')?.value);

  const payload = {
    nome_empresa: document.getElementById('empNome')?.value.trim(),
    nif: document.getElementById('empNif')?.value.trim() || null,
    tipo_loja: document.getElementById('empTipoLoja')?.value || 'ambos',
    telefone_comercial: telefoneComercial,
    whatsapp: whatsappComercial,
    email_comercial: document.getElementById('empEmail')?.value.trim() || null,
    descricao_loja: document.getElementById('empDescricao')?.value.trim() || null,
    nome_loja_sede: document.getElementById('empLojaSede')?.value.trim(),
    horario_funcionamento: document.getElementById('empHorario')?.value.trim() || null,
    provincia: document.getElementById('empProvincia')?.value.trim(),
    municipio: document.getElementById('empMunicipio')?.value.trim(),
    bairro: document.getElementById('empBairro')?.value.trim() || null,
    endereco_completo: document.getElementById('empEndereco')?.value.trim() || null,
    latitude: Number.isFinite(latVal) && latVal !== 0 ? latVal : null,
    longitude: Number.isFinite(lngVal) && lngVal !== 0 ? lngVal : null,
  };

  btn.disabled = true;
  btn.textContent = 'A criar empresa...';
  try {
    const res = await criarEmpresa(payload);
    if (!res.success) {
      throw new Error(res.error || 'Erro ao criar empresa.');
    }
    if (res.data?.user) {
      state.usuario = res.data.user;
      localStorage.setItem('usuario', JSON.stringify(res.data.user));
    }
    form.reset();
    fecharModal('modalCriarEmpresa');
    showToast('Empresa criada! Pode agora entrar no painel empresarial.', 'success');
    await carregarDadosPainel();
    switchView('empresa');
  } catch (err) {
    showToast(err.message || 'Erro ao criar empresa.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Criar Empresa';
  }
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  if (!verificarAutenticacao()) return;

  carregarProvinciasServico();
  carregarDadosPainel();
  bindImagePreview('imgProduto', 'prodImgPreview', 'prodImgIcon');
  bindImagePreview('imgServico', 'servImgPreview', 'servImgIcon');
  bindImagePreview('imgImovel', 'imovelImgPreview', 'imovelImgIcon');

  document.getElementById('menuToggle')?.addEventListener('click', openMobileSidebar);
  document.getElementById('btnCloseSidebar')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('overlay')?.addEventListener('click', closeMobileSidebar);

  document.querySelectorAll('[data-nav-view]').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.navView));
  });

  document.getElementById('btnTopNotif')?.addEventListener('click', () => switchView('notificacoes'));
  document.getElementById('btnSidebarCriarAnuncio')?.addEventListener('click', () => abrirModalNovoAnuncio());
  document.getElementById('btnHeroNovoAnuncio')?.addEventListener('click', () => abrirModalNovoAnuncio());
  document.getElementById('btnHeroCriarEmpresa')?.addEventListener('click', () => {
    if (state.empresas.length > 0) {
      switchView('empresa');
    } else {
      abrirModalCriarEmpresa();
    }
  });
  document.getElementById('btnDashCriarEmpresa')?.addEventListener('click', abrirModalCriarEmpresa);
  document.getElementById('btnViewCriarEmpresa')?.addEventListener('click', abrirModalCriarEmpresa);
  document.getElementById('btnEmpresaCriarMinhaLoc')?.addEventListener('click', obterMinhaLocalizacaoCriarEmpresa);
  document.getElementById('btnSubmeterCriarEmpresa')?.addEventListener('click', submeterCriarEmpresa);

  document.getElementById('btnViewAnunciosNovo')?.addEventListener('click', () => abrirModalNovoAnuncio());
  document.getElementById('btnAgendaNovoServico')?.addEventListener('click', () => abrirModalNovoAnuncio('servico'));

  document.getElementById('btnEditarLojaModal')?.addEventListener('click', () => abrirModal('modalEditarLoja'));
  document.getElementById('btnSalvarLoja')?.addEventListener('click', submeterEdicaoLoja);
  document.getElementById('btnSubmeterNovoAnuncio')?.addEventListener('click', submeterAnuncioAtual);

  ['prodEntregaDisponivel', 'prodEntregaGratuita', 'prodRecolhaDisponivel'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', syncProdutoAcquisitionUI);
  });
  syncProdutoAcquisitionUI();

  document.querySelectorAll('.serv-cobertura-tab').forEach(btn => {
    btn.addEventListener('click', () => selecionarModoCoberturaServico(btn.dataset.servCobertura));
  });
  document.getElementById('btnAddServLocal')?.addEventListener('click', adicionarLocalServico);
  document.getElementById('btnImovelMinhaLoc')?.addEventListener('click', obterMinhaLocalizacaoImovel);

  document.getElementById('btnRefreshDados')?.addEventListener('click', () => {
    carregarDadosPainel().then(() => showToast('Dados atualizados!', 'info', 1800));
  });

  document.querySelectorAll('.modal-tipo-tab').forEach(btn => {
    btn.addEventListener('click', () => selecionarTipoModal(btn.dataset.modalTipo));
  });

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => fecharModal(btn.dataset.closeModal));
  });

  document.querySelectorAll('.ad-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => setAdFilter(btn.dataset.adFilter));
  });

  document.getElementById('anunciosSearchInput')?.addEventListener('input', e => {
    state.adSearch = e.target.value;
    renderAllListings();
  });

  document.getElementById('chartPeriodSelect')?.addEventListener('change', e => {
    state.chartDays = Number(e.target.value) || 9;
    renderPerformanceChart();
  });

  document.getElementById('btnPedidoInscricao')?.addEventListener('click', async function () {
    this.disabled = true;
    try {
      await apiCall('POST', '/vendedor/inscricao');
      showToast('Pedido de verificação enviado!', 'success');
      await carregarDadosPainel();
    } catch (err) {
      showToast(err.message || 'Erro ao solicitar verificação.', 'error');
      this.disabled = false;
    }
  });

  document.getElementById('btnPromocoes')?.addEventListener('click', async function () {
    this.disabled = true;
    try {
      await apiCall('POST', '/vendedor/promocao', { mensagem_solicitacao: 'Desejo destacar o meu perfil na vitrine.' });
      showToast('Pedido de destaque enviado com sucesso!', 'success');
      await carregarDadosPainel();
    } catch (err) {
      showToast(err.message || 'Erro ao pedir destaque.', 'error');
      this.disabled = false;
    }
  });

  document.getElementById('btnLogout')?.addEventListener('click', e => {
    e.preventDefault();
    showConfirmModal('Terminar Sessão', 'Tem certeza que deseja terminar a sua sessão?', logout, 'Terminar Sessão');
  });

  state.autoRefreshTimer = setInterval(carregarDadosPainel, 45000);
  window.addEventListener('beforeunload', () => {
    if (state.autoRefreshTimer) clearInterval(state.autoRefreshTimer);
  });
});
