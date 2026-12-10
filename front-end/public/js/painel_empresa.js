/**
 * Painel da Empresa — ByClick
 * Liga o novo layout empresarial aos endpoints reais da API e mantém compatibilidade
 * com as subpáginas (definicoes.html, financeiro.html, avaliacoes.html).
 */

const state = {
  usuario: null,
  empresa: null,
  stats: null,
  produtos: [],
  servicos: [],
  imoveis: [],
  pedidos: [],
  notificacoes: [],
  activeView: 'painel',
  adFilter: 'todos',
  searchQuery: '',
  modalTipo: 'produto',
  servCoberturaModo: 'raio',
  servLocais: [],
  companyMapObj: null,
  imovelMapObj: null,
  imovelReverseSeq: 0,
  chartPeriod: 30,
  autoRefreshInterval: null,
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

// ===== AUTH CHECK =====
function verificarAutenticacao() {
  if (!estaAutenticado()) {
    window.location.href = '../../login/';
    return false;
  }
  return true;
}

// ===== SIDEBAR & VIEW NAVIGATION =====
function openMobileSidebar() {
  document.getElementById('sidebar')?.classList.add('active');
  document.getElementById('overlay')?.classList.remove('hidden');
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('active');
  document.getElementById('overlay')?.classList.add('hidden');
}

function switchView(viewName) {
  if (viewName === 'estatisticas') {
    viewName = 'painel';
    setTimeout(() => {
      document.getElementById('desempenho')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }
  if (viewName === 'notificacoes') {
    viewName = 'mensagens';
  }

  state.activeView = viewName;
  document.querySelectorAll('.view-section').forEach((el) => {
    el.classList.add('hidden');
    el.classList.remove('flex');
  });

  const target = document.getElementById(`view-${viewName}`);
  if (target) {
    target.classList.remove('hidden');
    target.classList.add('flex');
  }

  document.querySelectorAll('[data-nav-view]').forEach((btn) => {
    const active = btn.dataset.navView === viewName;
    btn.classList.toggle('active', active);
    if (active) {
      btn.classList.remove('text-dark-on-surface-variant');
    } else {
      btn.classList.add('text-dark-on-surface-variant');
    }
  });

  if (viewName === 'painel' && state.companyMapObj?.map) {
    setTimeout(() => state.companyMapObj.map.invalidateSize(), 80);
  }

  closeMobileSidebar();
}

// ===== DATA LOADING =====
async function carregarDadosPainel() {
  if (!verificarAutenticacao()) return;

  try {
    const [userRes, empresaRes, statsRes, pedidosRes, prodsRes, servsRes, notifsRes] = await Promise.allSettled([
      obterMeuPerfil(),
      obterDadosEmpresa(),
      obterEstatisticas('empresa'),
      obterMeusPedidos('empresa', 20),
      apiCall('GET', '/vendedor/meus-produtos'),
      apiCall('GET', '/vendedor/meus-servicos'),
      apiCall('GET', '/notificacoes/'),
    ]);

    if (userRes.status === 'fulfilled' && userRes.value.success && userRes.value.data) {
      state.usuario = userRes.value.data;
      localStorage.setItem('usuario', JSON.stringify(state.usuario));
      if (state.usuario.tipo_utilizador === 'comprador') {
        window.location.href = '../painel_comprador/painel_comprador.html';
        return;
      }
      if (state.usuario.tipo_vendedor && state.usuario.tipo_vendedor !== 'empresa') {
        window.location.href = '../painel_vendedor/painel_vendedor.html';
        return;
      }
    }

    if (empresaRes.status === 'fulfilled' && empresaRes.value.success && empresaRes.value.data) {
      state.empresa = empresaRes.value.data;
    } else if (state.usuario?.perfil_vendedor) {
      state.empresa = state.usuario.perfil_vendedor;
    }

    state.stats = statsRes.status === 'fulfilled' && statsRes.value.success ? statsRes.value.data : null;
    state.pedidos = pedidosRes.status === 'fulfilled' && pedidosRes.value.success ? (pedidosRes.value.data || []) : [];
    state.produtos = prodsRes.status === 'fulfilled' && Array.isArray(prodsRes.value) ? prodsRes.value : [];
    state.servicos = servsRes.status === 'fulfilled' && Array.isArray(servsRes.value) ? servsRes.value : [];
    state.notificacoes = notifsRes.status === 'fulfilled' && Array.isArray(notifsRes.value) ? notifsRes.value : [];

    if (state.empresa?.id) {
      try {
        const imovList = await apiCall('GET', `/imoveis?vendedor_id=${state.empresa.id}`);
        state.imoveis = Array.isArray(imovList) ? imovList : [];
      } catch {
        state.imoveis = [];
      }
    }

    atualizarPerfilUsuario(state.usuario || {});
    atualizarDadosEmpresa(state.empresa || {});
    atualizarEstatisticas(state.stats || {});
    renderDashStoresAndOffers();
    renderCompanyMap();
    renderPerformanceSvg();
    renderLojasOverview();
    renderEmpresaServicos();
    renderEmpresaProdutos();
    atualizarTabelaPedidos(state.pedidos);
    renderMensagens();
  } catch (erro) {
    console.error('Erro ao carregar dados do painel:', erro);
  }
}

// ===== UPDATE IDENTITY & KPIs =====
function atualizarPerfilUsuario(usuario) {
  const nome = usuario.nome_completo || usuario.nome_utilizador || 'Representante';
  const email = usuario.email || '—';
  const avatarSrc = resolveMediaUrl(usuario.foto_perfil_url) || '../../images/marketplace-africa.jpg';

  document.querySelectorAll('[data-user-name]').forEach((el) => {
    el.textContent = nome;
  });
  document.querySelectorAll('[data-user-email]').forEach((el) => {
    el.textContent = email;
  });
  document.querySelectorAll('[data-user-photo]').forEach((el) => {
    el.src = avatarSrc;
    el.onerror = () => {
      el.src = avatarByClick(nome);
    };
  });

  const end = usuario.endereco;
  const localStr = end ? [end.municipio, end.provincia].filter(Boolean).join(', ') : 'Angola';
  document.querySelectorAll('[data-user-location]').forEach((el) => {
    el.textContent = localStr || 'Angola';
  });
}

function atualizarDadosEmpresa(empresa) {
  const nomeEmpresa = empresa.nome_loja || state.usuario?.nome_completo || 'Sua Empresa';
  const localStr = state.usuario?.endereco
    ? [state.usuario.endereco.municipio, state.usuario.endereco.provincia].filter(Boolean).join(', ')
    : 'Angola';

  document.querySelectorAll('[data-store-name]').forEach((el) => {
    el.textContent = nomeEmpresa;
  });
  document.querySelectorAll('[data-store-desc]').forEach((el) => {
    el.textContent = empresa.descricao_loja || 'Descrição institucional não informada.';
  });
  document.querySelectorAll('[data-greeting]').forEach((el) => {
    el.textContent = `Olá, ${nomeEmpresa}!`;
  });

  const heroSub = document.getElementById('heroCompanySubtitle');
  if (heroSub) {
    heroSub.textContent = `Gerencie a sua empresa em ${localStr || 'Angola'}, acompanhe o alcance por geolocalização e atenda solicitações de clientes perto de si.`;
  }

  const heroImg = document.getElementById('heroCompanyImg');
  if (heroImg) {
    const imgSrc = resolveMediaUrl(empresa.logo_loja_url || state.usuario?.foto_perfil_url) || '../../images/marketplace-africa.jpg';
    heroImg.src = imgSrc;
    heroImg.onerror = () => {
      heroImg.src = '../../images/marketplace-africa.jpg';
    };
  }

  const logoEl = document.querySelector('[data-store-logo]');
  if (logoEl) logoEl.textContent = nomeEmpresa.substring(0, 3).toUpperCase();

  const statusText = empresa.verificado ? 'Empresa Verificada' : 'Aguardando verificação';
  document.querySelectorAll('[data-store-status]').forEach((el) => {
    el.textContent = statusText;
  });

  const lojaMap = {
    produtos: 'Produtos',
    servicos: 'Serviços',
    imobiliaria: 'Imóveis',
    ambos: 'Produtos & Serviços',
  };
  document.querySelectorAll('[data-store-type]').forEach((el) => {
    el.textContent = lojaMap[empresa.tipo_loja] || 'Empresa';
  });

  document.querySelectorAll('[data-member-since]').forEach((el) => {
    if (empresa.criado_em) {
      el.textContent = new Date(empresa.criado_em).toLocaleDateString('pt-AO');
    }
  });

  const verText = document.getElementById('verificacaoStatusText');
  const btnInsc = document.getElementById('btnPedidoInscricao');
  if (verText) {
    verText.textContent = empresa.verificado ? 'Estado: Empresa Verificada ✓' : 'Estado: Aguardando verificação';
  }
  if (btnInsc) {
    btnInsc.classList.toggle('hidden', Boolean(empresa.verificado));
  }

  const editNome = document.getElementById('editLojaNome');
  const editDesc = document.getElementById('editLojaDescricao');
  const editIban = document.getElementById('editLojaIban');
  if (editNome) editNome.value = empresa.nome_loja || '';
  if (editDesc) editDesc.value = empresa.descricao_loja || '';
  if (editIban) editIban.value = empresa.iban || '';
}

function atualizarEstatisticas(stats) {
  const totalAnuncios = stats.anuncios_count ?? (state.produtos.length + state.servicos.length + state.imoveis.length);
  const totalCatalog = (stats.produtos_count ?? state.produtos.length) + (stats.servicos_count ?? state.servicos.length);
  const totalSolicitacoes = stats.solicitacoes_count ?? state.pedidos.length;
  const pendentes = state.pedidos.filter((p) => p.status === 'pendente').length;
  const receitaMes = Number(stats.receita_mes || 0);
  const totalVendas = Number(stats.total_vendas || 0);

  document.querySelectorAll('[data-anuncios-count]').forEach((el) => {
    el.textContent = String(totalAnuncios);
  });
  document.querySelectorAll('[data-catalog-count]').forEach((el) => {
    el.textContent = String(totalCatalog);
  });
  document.querySelectorAll('[data-products-count]').forEach((el) => {
    el.textContent = String(stats.produtos_count ?? state.produtos.length);
  });
  document.querySelectorAll('[data-services-count]').forEach((el) => {
    el.textContent = String(stats.servicos_count ?? state.servicos.length);
  });
  document.querySelectorAll('[data-orders-count]').forEach((el) => {
    el.textContent = String(stats.pedidos_mes ?? state.pedidos.length);
  });
  document.querySelectorAll('[data-solicitacoes-count], [data-solicitacoes-badge]').forEach((el) => {
    el.textContent = String(totalSolicitacoes);
  });
  document.querySelectorAll('[data-solicitacoes-pending]').forEach((el) => {
    el.textContent = `${pendentes} pendentes`;
  });
  document.querySelectorAll('[data-revenue]').forEach((el) => {
    el.textContent = formatKz(receitaMes);
  });
  document.querySelectorAll('[data-total-sales]').forEach((el) => {
    el.textContent = String(totalVendas);
  });
  document.querySelectorAll('[data-total-sales-badge]').forEach((el) => {
    el.textContent = `${totalVendas} ${totalVendas === 1 ? 'venda concluída' : 'vendas concluídas'}`;
  });

  const catLabels = stats.grafico_categorias?.labels || [];
  const catCount = catLabels.filter((l) => l && l !== 'Sem categorias').length;
  document.querySelectorAll('[data-categories-count]').forEach((el) => {
    el.textContent = `${catCount} ${catCount === 1 ? 'categoria' : 'categorias'}`;
  });

  const ratingVal = Number(stats.avaliacao_media ?? state.empresa?.avaliacao_media ?? 0);
  const revCount = Number(stats.avaliacoes_count ?? 0);
  document.querySelectorAll('[data-rating]').forEach((el) => {
    el.textContent = ratingVal.toFixed(1);
  });
  document.querySelectorAll('[data-rating-stars]').forEach((el) => {
    const filled = Math.round(ratingVal);
    el.textContent = '★'.repeat(filled) + '☆'.repeat(Math.max(0, 5 - filled));
  });
  document.querySelectorAll('[data-reviews-count-paren]').forEach((el) => {
    el.textContent = `(${revCount})`;
  });

  const naoLidas = state.notificacoes.filter((n) => !n.lida).length;
  document.querySelectorAll('[data-notif-count]').forEach((el) => {
    el.textContent = String(naoLidas);
  });
}

// ===== MIDDLE LEFT: AS SUAS LOJAS & OFERTAS =====
function getNormalizedOfferings() {
  const list = [];
  state.produtos.forEach((p) => {
    list.push({
      id: p.id,
      tipo: 'produto',
      tipoLabel: 'Produto',
      titulo: p.nome,
      sub: `${formatKz(p.preco)} • Stock: ${p.stock ?? 0}`,
      imagem: resolveMediaUrl(p.imagens?.[0]?.url || p.imagem_principal) || '../../images/marketplace-africa.jpg',
      href: `../../produto/?id=${p.id}`,
      criado_em: p.criado_em || '',
    });
  });
  state.servicos.forEach((s) => {
    list.push({
      id: s.id,
      tipo: 'servico',
      tipoLabel: 'Serviço',
      titulo: s.nome,
      sub: `${formatKz(s.preco_base)}${s.duracao_estimada ? ` • ${s.duracao_estimada}` : ''}`,
      imagem: resolveMediaUrl(s.imagens?.[0]?.url || s.imagem_principal) || '../../images/marketplace-africa.jpg',
      href: `../../servico/?id=${s.id}`,
      criado_em: s.criado_em || '',
    });
  });
  state.imoveis.forEach((im) => {
    list.push({
      id: im.id,
      tipo: 'imovel',
      tipoLabel: 'Imóvel',
      titulo: im.titulo,
      sub: `${formatKz(im.preco)} • ${im.municipio || im.provincia || 'Angola'}`,
      imagem: resolveMediaUrl(im.imagens?.[0]?.url) || '../../images/luanda-baia.jpg',
      href: `../../imovel/?id=${im.id}`,
      criado_em: im.criado_em || '',
    });
  });
  return list.sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
}

function renderDashStoresAndOffers() {
  const container = document.getElementById('dashStoresList');
  if (!container) return;

  const empresa = state.empresa || {};
  const nomeEmpresa = empresa.nome_loja || state.usuario?.nome_completo || 'Minha Empresa';
  const end = state.usuario?.endereco;
  const localStr = end ? [end.municipio, end.provincia].filter(Boolean).join(', ') : 'Angola';
  const storeImg = resolveMediaUrl(empresa.logo_loja_url || state.usuario?.foto_perfil_url) || '../../images/marketplace-africa.jpg';

  const q = state.searchQuery.trim().toLowerCase();
  let offers = getNormalizedOfferings();
  if (q) {
    offers = offers.filter((o) => o.titulo.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q));
  }

  container.replaceChildren();

  // Linha principal da Empresa / Loja
  const mainStoreRow = document.createElement('div');
  mainStoreRow.className = 'flex items-center justify-between gap-gutter-sm p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low';
  mainStoreRow.innerHTML = `
    <div class="flex items-center gap-gutter-sm min-w-0">
      <img src="${esc(storeImg)}" alt="${esc(nomeEmpresa)}" class="w-16 h-12 rounded object-cover shrink-0 border border-light-outline-variant">
      <div class="flex flex-col min-w-0">
        <span class="font-label text-label-lg text-light-on-surface truncate">${esc(nomeEmpresa)}</span>
        <span class="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full ${empresa.ativo !== false ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'} font-label text-label-sm">${empresa.ativo !== false ? 'Activa' : 'Inactiva'}</span>
        <span class="inline-flex items-center gap-1 font-body text-body-sm text-light-on-surface-variant truncate">
          <span class="material-symbols-outlined text-body-sm text-light-primary" aria-hidden="true">location_on</span>
          ${esc(localStr)}
        </span>
      </div>
    </div>
  `;
  const manageBtn = document.createElement('button');
  manageBtn.type = 'button';
  manageBtn.className = 'inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:border-light-primary shrink-0';
  manageBtn.innerHTML = '<span>Gerir</span><span class="material-symbols-outlined text-body-md" aria-hidden="true">edit</span>';
  manageBtn.addEventListener('click', () => abrirModal('modalEditarLoja'));
  mainStoreRow.appendChild(manageBtn);
  container.appendChild(mainStoreRow);

  // Até 2 anúncios ativos mais recentes da empresa
  const topOffers = offers.slice(0, 2);
  if (topOffers.length === 0) {
    const hint = document.createElement('div');
    hint.className = 'p-gutter-sm rounded border border-dashed border-light-outline-variant bg-light-surface text-center font-body text-body-sm text-light-on-surface-variant';
    hint.textContent = q
      ? 'Nenhum anúncio encontrado para esta pesquisa.'
      : 'Publique o seu primeiro produto, serviço ou imóvel no botão ao lado.';
    container.appendChild(hint);
    return;
  }

  topOffers.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between gap-gutter-sm p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low';
    row.innerHTML = `
      <div class="flex items-center gap-gutter-sm min-w-0">
        <img src="${esc(item.imagem)}" alt="${esc(item.titulo)}" class="w-16 h-12 rounded object-cover shrink-0 border border-light-outline-variant">
        <div class="flex flex-col min-w-0">
          <span class="font-label text-label-lg text-light-on-surface truncate">${esc(item.titulo)}</span>
          <span class="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">${esc(item.tipoLabel)}</span>
          <span class="font-mono text-body-sm text-light-on-surface-variant tabular-nums truncate">${esc(item.sub)}</span>
        </div>
      </div>
      <a href="${esc(item.href)}" class="inline-flex items-center gap-1 px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:border-light-primary shrink-0">
        <span>Ver</span>
        <span class="material-symbols-outlined text-body-md" aria-hidden="true">arrow_forward</span>
      </a>
    `;
    container.appendChild(row);
  });
}

// ===== MIDDLE RIGHT: INTERACTIVE COMPANY LEAFLET MAP =====
function renderCompanyMap() {
  const mapEl = document.getElementById('companyMap');
  if (!mapEl || typeof L === 'undefined') return;

  const end = state.usuario?.endereco;
  const lat = Number(end?.latitude) || -8.8147;
  const lon = Number(end?.longitude) || 13.2302;
  const nome = state.empresa?.nome_loja || 'Empresa ByClick';

  if (!state.companyMapObj) {
    const map = L.map('companyMap', { zoomControl: false, attributionControl: false }).setView([lat, lon], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    const pinIcon = L.divIcon({
      className: '',
      html: '<div style="width:34px;height:34px;border-radius:9999px;background:#A13303;color:#FFFFFF;display:flex;align-items:center;justify-content:center;border:2px solid #FFFFFF;box-shadow:0 4px 12px rgba(0,0,0,0.25);"><span class="material-symbols-outlined" style="font-size:18px;font-variation-settings:\'FILL\' 1;">location_on</span></div>',
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });
    const marker = L.marker([lat, lon], { icon: pinIcon }).addTo(map);
    marker.bindPopup(`<strong>${esc(nome)}</strong>`);
    state.companyMapObj = { map, marker, lat, lon };
  } else {
    state.companyMapObj.lat = lat;
    state.companyMapObj.lon = lon;
    state.companyMapObj.map.setView([lat, lon], 13);
    state.companyMapObj.marker.setLatLng([lat, lon]);
  }
}

// ===== BOTTOM LEFT: SVG PERFORMANCE CHART =====
function renderPerformanceSvg() {
  const svg = document.getElementById('empresaChartSvg');
  if (!svg) return;

  const stats = state.stats || {};
  const totalAds = Math.max(1, state.produtos.length + state.servicos.length + state.imoveis.length);
  const totalSol = Number(stats.solicitacoes_count ?? state.pedidos.length);
  const receita = Number(stats.receita_mes || 0);
  const rawSeries = Array.isArray(stats.grafico_vendas) && stats.grafico_vendas.length > 0
    ? stats.grafico_vendas
    : [0, 0, 0, 0, 0, 0, 0, 0, receita];

  const count = 10;
  const xs = [];
  const vals = [];
  for (let i = 0; i < count; i++) {
    xs.push(Math.round(44 + (i * 396) / (count - 1)));
    const base = totalAds * 1200 + totalSol * 600;
    const rawVal = Number(rawSeries[i % rawSeries.length] || 0);
    const wave = Math.round(base * (0.55 + ((i % 4) * 0.14)) + rawVal * (i === count - 1 ? 1 : 0.2));
    vals.push(Math.max(1000, wave));
  }

  const maxVal = Math.max(15000, ...vals);
  const points = vals.map((v, idx) => {
    const y = Math.round(125 - (v / maxVal) * 100);
    return `${xs[idx]},${y}`;
  });

  const topK = Math.round(maxVal / 1000);
  const midHighK = Math.round((maxVal * 0.66) / 1000);
  const midLowK = Math.round((maxVal * 0.33) / 1000);

  const dateLabels = [];
  const stepDays = Math.max(1, Math.floor(state.chartPeriod / 4));
  for (let i = 4; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i * stepDays);
    dateLabels.push(d.toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' }));
  }
  const labelXs = [36, 132, 228, 324, 415];

  svg.innerHTML = `
    <line x1="36" y1="20" x2="445" y2="20" stroke="#DCE1E9" stroke-width="1"></line>
    <line x1="36" y1="55" x2="445" y2="55" stroke="#DCE1E9" stroke-width="1"></line>
    <line x1="36" y1="90" x2="445" y2="90" stroke="#DCE1E9" stroke-width="1"></line>
    <line x1="36" y1="125" x2="445" y2="125" stroke="#DCE1E9" stroke-width="1"></line>
    <text x="6" y="24" fill="#4B5565" font-size="11" font-family="Red Hat Mono">${topK}k</text>
    <text x="6" y="59" fill="#4B5565" font-size="11" font-family="Red Hat Mono">${midHighK}k</text>
    <text x="12" y="94" fill="#4B5565" font-size="11" font-family="Red Hat Mono">${midLowK}k</text>
    <text x="18" y="129" fill="#4B5565" font-size="11" font-family="Red Hat Mono">0</text>
    <polygon points="${points.join(' ')} ${xs[count - 1]},125 ${xs[0]},125" fill="#FFEDE8" opacity="0.65"></polygon>
    <polyline fill="none" stroke="#A13303" stroke-width="2.5" points="${points.join(' ')}"></polyline>
    ${points.map((pt) => {
      const [cx, cy] = pt.split(',');
      return `<circle cx="${cx}" cy="${cy}" r="3.5" fill="#FFFFFF" stroke="#A13303" stroke-width="2"></circle>`;
    }).join('')}
    ${dateLabels.map((lbl, idx) => `<text x="${labelXs[idx]}" y="144" fill="#4B5565" font-size="11" font-family="Red Hat Mono">${esc(lbl)}</text>`).join('')}
  `;
}

// ===== SUB-VIEWS RENDERERS =====
function renderLojasOverview() {
  const container = document.getElementById('lojasOverviewContainer');
  if (!container) return;

  const empresa = state.empresa || {};
  const end = state.usuario?.endereco;
  const localStr = end ? [end.bairro, end.municipio, end.provincia].filter(Boolean).join(', ') : 'Angola';
  const imgSrc = resolveMediaUrl(empresa.logo_loja_url || state.usuario?.foto_perfil_url) || '../../images/marketplace-africa.jpg';

  container.innerHTML = `
    <div class="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex items-start gap-gutter-md">
      <img src="${esc(imgSrc)}" alt="${esc(empresa.nome_loja || 'Empresa')}" class="w-20 h-20 rounded-md object-cover border border-light-outline-variant shrink-0">
      <div class="flex flex-col gap-1 min-w-0">
        <span class="font-headline text-title-md text-light-on-surface truncate">${esc(empresa.nome_loja || 'Empresa ByClick')}</span>
        <span class="inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full ${empresa.verificado ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'} font-label text-label-sm">${empresa.verificado ? 'Verificada' : 'Verificação Pendente'}</span>
        <span class="font-body text-body-sm text-light-on-surface-variant">${esc(localStr)}</span>
        <p class="font-body text-body-sm text-light-on-surface-variant mt-1">${esc(empresa.descricao_loja || 'Sem descrição registada.')}</p>
      </div>
    </div>
    <div class="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex flex-col justify-between gap-gutter-sm">
      <div class="font-headline text-title-md text-light-on-surface">Resumo do Catálogo</div>
      <div class="grid grid-cols-3 gap-gutter-sm text-center">
        <div class="p-2 rounded bg-light-surface border border-light-outline-variant">
          <div class="font-mono text-title-lg text-light-on-surface">${state.produtos.length}</div>
          <div class="font-body text-body-sm text-light-on-surface-variant">Produtos</div>
        </div>
        <div class="p-2 rounded bg-light-surface border border-light-outline-variant">
          <div class="font-mono text-title-lg text-light-on-surface">${state.servicos.length}</div>
          <div class="font-body text-body-sm text-light-on-surface-variant">Serviços</div>
        </div>
        <div class="p-2 rounded bg-light-surface border border-light-outline-variant">
          <div class="font-mono text-title-lg text-light-on-surface">${state.imoveis.length}</div>
          <div class="font-body text-body-sm text-light-on-surface-variant">Imóveis</div>
        </div>
      </div>
    </div>
  `;
}

function buildListingCard(item) {
  const card = document.createElement('div');
  card.className = 'rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex items-center justify-between gap-gutter-md';
  card.innerHTML = `
    <div class="flex items-center gap-gutter-md min-w-0 flex-1">
      <img src="${esc(item.imagem)}" alt="${esc(item.titulo)}" class="w-16 h-16 rounded object-cover border border-light-outline-variant shrink-0">
      <div class="flex flex-col min-w-0">
        <div class="flex items-center gap-2">
          <a href="${esc(item.href)}" class="font-label text-label-lg text-light-on-surface hover:text-light-primary truncate">${esc(item.titulo)}</a>
          <span class="px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm shrink-0">${esc(item.tipoLabel)}</span>
        </div>
        <span class="font-mono text-body-sm text-light-on-surface-variant tabular-nums truncate">${esc(item.sub)}</span>
      </div>
    </div>
  `;
  const actions = document.createElement('div');
  actions.className = 'flex items-center gap-2 shrink-0';

  const verLink = document.createElement('a');
  verLink.href = item.href;
  verLink.className = 'px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm hover:border-light-primary';
  verLink.textContent = 'Ver';

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface text-light-error font-label text-label-sm hover:bg-light-error-container';
  delBtn.textContent = 'Remover';
  delBtn.addEventListener('click', () => {
    const endpoint = item.tipo === 'produto' ? `/produtos/${item.id}` : item.tipo === 'servico' ? `/servicos/${item.id}` : `/imoveis/${item.id}`;
    showConfirmModal('Remover Anúncio', `Deseja remover "${item.titulo}"?`, async () => {
      try {
        await apiCall('DELETE', endpoint);
        showToast('Anúncio removido com sucesso!', 'success');
        await carregarDadosPainel();
      } catch (err) {
        showToast(err.message || 'Erro ao remover anúncio.', 'error');
      }
    }, 'Remover');
  });

  actions.append(verLink, delBtn);
  card.appendChild(actions);
  return card;
}

function renderEmpresaServicos() {
  const container = document.getElementById('empresaServicosContainer');
  if (!container) return;

  const q = state.searchQuery.trim().toLowerCase();
  let items = getNormalizedOfferings().filter((i) => i.tipo === 'servico');
  if (q) items = items.filter((i) => i.titulo.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q));

  container.replaceChildren();
  if (items.length === 0) {
    container.innerHTML = '<div class="col-span-full p-8 text-center rounded border border-dashed border-light-outline-variant font-body text-body-md text-light-on-surface-variant">Ainda não existem serviços publicados nesta empresa.</div>';
    return;
  }
  items.forEach((item) => container.appendChild(buildListingCard(item)));
}

function renderEmpresaProdutos() {
  const container = document.getElementById('empresaProdutosContainer');
  const totalLbl = document.getElementById('produtosTotalLabel');
  if (!container) return;

  const q = state.searchQuery.trim().toLowerCase();
  let items = getNormalizedOfferings().filter((i) => i.tipo === 'produto' || i.tipo === 'imovel');
  if (state.adFilter !== 'todos') {
    items = items.filter((i) => i.tipo === state.adFilter);
  }
  if (q) items = items.filter((i) => i.titulo.toLowerCase().includes(q) || i.sub.toLowerCase().includes(q));

  if (totalLbl) totalLbl.textContent = `${items.length} ${items.length === 1 ? 'item' : 'itens'}`;
  container.replaceChildren();

  if (items.length === 0) {
    container.innerHTML = '<div class="col-span-full p-8 text-center rounded border border-dashed border-light-outline-variant font-body text-body-md text-light-on-surface-variant">Nenhum produto ou imóvel encontrado.</div>';
    return;
  }
  items.forEach((item) => container.appendChild(buildListingCard(item)));
}

function atualizarTabelaPedidos(pedidos) {
  const tbody = document.getElementById('ordersTableBody');
  if (!tbody) return;

  if (!pedidos || pedidos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="py-8 text-center text-light-on-surface-variant">Nenhum pedido recente</td></tr>';
    return;
  }

  const statusLabels = {
    pendente: 'Pendente',
    confirmado: 'Confirmado',
    em_processamento: 'Processando',
    enviado: 'Em envio',
    entregue: 'Entregue',
    cancelado: 'Cancelado',
    reembolsado: 'Reembolsado',
  };

  tbody.replaceChildren();
  pedidos.forEach((p) => {
    const tr = document.createElement('tr');
    const isServico = p.tipo === 'servico';
    const tipoPath = isServico ? 'servicos' : 'produtos';
    const statusBadgeClass = p.status === 'entregue' || p.status === 'confirmado'
      ? 'bg-success-container text-on-success-container'
      : p.status === 'cancelado' || p.status === 'reembolsado'
        ? 'bg-light-error-container text-light-on-error-container'
        : 'bg-warning-container text-on-warning-container';

    tr.innerHTML = `
      <td class="py-3 pr-4 font-label text-label-md text-light-on-surface">
        ${esc(p.numero_pedido)}
        <div class="font-body text-body-sm text-light-on-surface-variant">${isServico ? 'Serviço' : 'Produto'}</div>
      </td>
      <td class="py-3 pr-4">${esc(p.cliente_nome || 'Cliente')}</td>
      <td class="py-3 pr-4 font-mono tabular-nums">${esc(formatKz(p.valor_total || 0))}</td>
      <td class="py-3 pr-4"><span class="px-2.5 py-0.5 rounded-full ${statusBadgeClass} font-label text-label-sm">${esc(statusLabels[p.status] || p.status)}</span></td>
      <td class="py-3 pr-4 font-mono text-body-sm text-light-on-surface-variant">${p.criado_em ? esc(new Date(p.criado_em).toLocaleDateString('pt-AO')) : '—'}</td>
      <td class="py-3"></td>
    `;

    const select = document.createElement('select');
    select.className = 'rounded border border-light-outline-variant bg-light-surface px-2 py-1 font-label text-label-sm text-light-on-surface';
    Object.entries(statusLabels).forEach(([val, lbl]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = lbl;
      if (p.status === val) opt.selected = true;
      select.appendChild(opt);
    });
    select.addEventListener('change', () => atualizarStatusPedido(p.id, tipoPath, select.value));
    tr.lastElementChild.appendChild(select);
    tbody.appendChild(tr);
  });
}

async function atualizarStatusPedido(id, tipo, novoStatus) {
  try {
    await apiCall('PUT', `/pedidos/${tipo}/${id}/status`, { status: novoStatus });
    showToast('Estado atualizado com sucesso!', 'success');
    await carregarDadosPainel();
  } catch (e) {
    showToast(e.message || 'Erro ao atualizar estado.', 'error');
    await carregarDadosPainel();
  }
}

function renderMensagens() {
  const container = document.getElementById('mensagensContainer');
  if (!container) return;
  container.replaceChildren();

  if (state.notificacoes.length === 0) {
    container.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant py-6 text-center">Sem notificações ou mensagens no momento.</p>';
    return;
  }

  state.notificacoes.forEach((n) => {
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
      btn.className = 'shrink-0 px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface font-label text-label-sm hover:border-light-primary';
      btn.textContent = 'Marcar lida';
      btn.addEventListener('click', async () => {
        try {
          await apiCall('PUT', `/notificacoes/${n.id}/ler`);
          await carregarDadosPainel();
        } catch (err) {
          showToast(err.message || 'Erro ao atualizar notificação.', 'error');
        }
      });
      row.appendChild(btn);
    }
    container.appendChild(row);
  });
}

// ===== CATEGORIES, LOCALIDADES & MODALS =====
async function carregarCategoriasSelects() {
  try {
    const produtosSelect = document.getElementById('catProdutoSelect');
    if (produtosSelect) {
      const categoriasProd = await apiCall('GET', '/categorias/?tipo=produto');
      if (Array.isArray(categoriasProd)) {
        categoriasProd.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = c.nome;
          produtosSelect.appendChild(opt);
        });
      }
    }
    const servicosSelect = document.getElementById('catServicoSelect');
    if (servicosSelect) {
      const categoriasServ = await apiCall('GET', '/categorias/?tipo=servico');
      if (Array.isArray(categoriasServ)) {
        categoriasServ.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = c.nome;
          servicosSelect.appendChild(opt);
        });
      }
    }
  } catch (e) {
    console.error('Erro ao carregar categorias', e);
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
      provincias.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.nome;
        opt.dataset.id = p.id;
        opt.textContent = p.nome;
        provSel.appendChild(opt);
      });
    }
  } catch (err) {
    console.error('Erro ao carregar províncias:', err);
  }

  provSel.addEventListener('change', async function () {
    const provId = this.options[this.selectedIndex]?.dataset?.id;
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
        muns.forEach((m) => {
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

function selecionarModoCoberturaServico(modo) {
  state.servCoberturaModo = modo === 'locais' ? 'locais' : 'raio';
  document.querySelectorAll('.serv-cobertura-tab').forEach((btn) => {
    const active = btn.dataset.servCobertura === state.servCoberturaModo;
    btn.className = active
      ? 'serv-cobertura-tab px-3 py-1.5 rounded font-label text-label-sm bg-light-primary text-light-on-primary transition-colors'
      : 'serv-cobertura-tab px-3 py-1.5 rounded font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface transition-colors';
  });
  const raioBox = document.getElementById('servCoberturaRaioBox');
  const locaisBox = document.getElementById('servCoberturaLocaisBox');
  if (raioBox) {
    raioBox.classList.toggle('hidden', state.servCoberturaModo !== 'raio');
    raioBox.classList.toggle('flex', state.servCoberturaModo === 'raio');
  }
  if (locaisBox) {
    locaisBox.classList.toggle('hidden', state.servCoberturaModo !== 'locais');
    locaisBox.classList.toggle('flex', state.servCoberturaModo === 'locais');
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
  const provincia = document.getElementById('servProvincia')?.value?.trim() || '';
  const municipio = document.getElementById('servMunicipio')?.value?.trim() || null;
  if (!provincia) {
    showToast('Selecione uma província para incluir.', 'warning');
    return;
  }
  if (!state.servLocais.some((l) => l.provincia === provincia && (l.municipio || null) === (municipio || null))) {
    state.servLocais.push({ provincia, municipio });
    renderServLocaisChips();
  }
}

async function atualizarLocalizacaoImovel(lat, lng) {
  const latInput = document.getElementById('imovelLat');
  const lngInput = document.getElementById('imovelLng');
  const statusEl = document.getElementById('imovelMapStatus');
  if (latInput) latInput.value = String(lat);
  if (lngInput) lngInput.value = String(lng);
  if (statusEl) statusEl.textContent = `Coordenadas: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)} • A identificar endereço...`;

  const seq = ++state.imovelReverseSeq;
  try {
    const geo = await apiCall('GET', `/localidades/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`);
    if (seq !== state.imovelReverseSeq) return;
    if (geo.provincia) document.getElementById('imovelProvincia').value = geo.provincia;
    if (geo.municipio) document.getElementById('imovelMunicipio').value = geo.municipio;
    if (geo.bairro) document.getElementById('imovelBairro').value = geo.bairro;
    if (geo.endereco_completo) document.getElementById('imovelRua').value = geo.endereco_completo;
    if (statusEl) {
      statusEl.textContent = `Local selecionado: ${[geo.bairro, geo.municipio, geo.provincia].filter(Boolean).join(', ')}`;
    }
  } catch {
    if (seq === state.imovelReverseSeq && statusEl) {
      statusEl.textContent = `Coordenadas: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
    }
  }
}

function initImovelMap() {
  const mapEl = document.getElementById('imovelMap');
  if (!mapEl || typeof L === 'undefined') return null;
  if (state.imovelMapObj) return state.imovelMapObj;

  const end = state.usuario?.endereco;
  const lat = Number(end?.latitude) || -8.8147;
  const lng = Number(end?.longitude) || 13.2302;
  const map = L.map('imovelMap').setView([lat, lng], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  const marker = L.marker([lat, lng], { draggable: true }).addTo(map);
  marker.on('dragend', () => {
    const pos = marker.getLatLng();
    atualizarLocalizacaoImovel(pos.lat, pos.lng);
  });
  map.on('click', (e) => {
    marker.setLatLng([e.latlng.lat, e.latlng.lng]);
    atualizarLocalizacaoImovel(e.latlng.lat, e.latlng.lng);
  });
  state.imovelMapObj = { map, marker };
  return state.imovelMapObj;
}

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
  document.querySelectorAll('.modal-tipo-tab').forEach((btn) => {
    const active = btn.dataset.modalTipo === tipo;
    btn.className = active
      ? 'modal-tipo-tab px-3 py-2 rounded font-label text-label-md bg-light-surface text-light-on-surface shadow-sm'
      : 'modal-tipo-tab px-3 py-2 rounded font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface';
  });
  ['produto', 'servico', 'imovel'].forEach((k) => {
    const f = document.getElementById(`formAdd${k.charAt(0).toUpperCase()}${k.slice(1)}`);
    if (!f) return;
    f.classList.toggle('hidden', k !== tipo);
    f.classList.toggle('flex', k === tipo);
  });
  if (tipo === 'imovel') {
    setTimeout(() => {
      initImovelMap();
      state.imovelMapObj?.map?.invalidateSize();
    }, 80);
  }
}

function abrirModalNovoAnuncio(tipo = 'produto') {
  abrirModal('modalNovoAnuncio');
  selecionarTipoModal(tipo);
}

async function fileInputToBase64(inputId) {
  const input = document.getElementById(inputId);
  if (!input?.files?.[0]) return null;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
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
      icon?.classList.remove('hidden');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      img.src = e.target.result;
      img.classList.remove('hidden');
      icon?.classList.add('hidden');
    };
    reader.readAsDataURL(file);
  });
}

async function submeterAnuncioAtual() {
  const btn = document.getElementById('btnSubmeterNovoAnuncio');
  const tipo = state.modalTipo;

  if (tipo === 'produto') {
    const form = document.getElementById('formAddProduto');
    if (!form.reportValidity()) return;
    btn.disabled = true;
    btn.textContent = 'A publicar...';
    try {
      const fd = new FormData(form);
      const payload = {
        nome: String(fd.get('nome') || '').trim(),
        descricao: String(fd.get('descricao') || '').trim(),
        preco: Number(fd.get('preco')),
        stock: Number(fd.get('estoque') || 1),
      };
      const catId = fd.get('categoria_id');
      if (catId) payload.categoria_id = Number(catId);
      const img = await fileInputToBase64('imgProduto');
      if (img) payload.imagem = img;
      await apiCall('POST', '/produtos/', payload);
      showToast('Produto publicado com sucesso!', 'success');
      form.reset();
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
      if (lista.length === 0 && provAtual) lista.push({ provincia: provAtual, municipio: munAtual });
      if (lista.length === 0) {
        showToast('Selecione pelo menos uma província ou município.', 'error');
        return;
      }
      locaisPrestacao = lista;
    }

    btn.disabled = true;
    btn.textContent = 'A publicar...';
    try {
      const fd = new FormData(form);
      const payload = {
        nome: String(fd.get('nome') || '').trim(),
        descricao: String(fd.get('descricao') || '').trim(),
        preco_base: Number(fd.get('preco_base')),
        raio_atuacao_km: raioKm,
        locais_prestacao: locaisPrestacao,
        disponivel_presencial: true,
        disponivel_online: false,
      };
      const catId = fd.get('categoria_id');
      if (catId) payload.categoria_id = Number(catId);
      const img = await fileInputToBase64('imgServico');
      if (img) payload.imagem = img;
      await apiCall('POST', '/servicos/', payload);
      showToast('Serviço publicado com sucesso!', 'success');
      form.reset();
      state.servLocais = [];
      renderServLocaisChips();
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
    await apiCall('PUT', '/vendedor/meus-dados', {
      nome_loja: document.getElementById('editLojaNome').value.trim(),
      descricao_loja: document.getElementById('editLojaDescricao').value.trim(),
      iban: document.getElementById('editLojaIban').value.trim() || null,
    });
    showToast('Dados da empresa atualizados!', 'success');
    fecharModal('modalEditarLoja');
    await carregarDadosPainel();
  } catch (err) {
    showToast(err.message || 'Erro ao atualizar dados da empresa.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar Alterações';
  }
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', function () {
  if (!verificarAutenticacao()) return;

  carregarCategoriasSelects();
  carregarProvinciasServico();
  carregarDadosPainel();

  bindImagePreview('imgProduto', 'prodImgPreview', 'prodImgIcon');
  bindImagePreview('imgServico', 'servImgPreview', 'servImgIcon');
  bindImagePreview('imgImovel', 'imovelImgPreview', 'imovelImgIcon');

  // Mobile drawer & header toggle
  document.getElementById('menuToggle')?.addEventListener('click', () => {
    const sidebar = document.getElementById('sidebar');
    if (window.innerWidth < 1024) {
      if (sidebar?.classList.contains('active')) closeMobileSidebar();
      else openMobileSidebar();
    } else {
      sidebar?.classList.toggle('hidden');
      setTimeout(() => state.companyMapObj?.map?.invalidateSize(), 100);
    }
  });
  document.getElementById('btnCloseSidebar')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('overlay')?.addEventListener('click', closeMobileSidebar);

  // View navigation
  document.querySelectorAll('[data-nav-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.navView));
  });

  // Topbar search & notifications
  document.getElementById('btnTopNotif')?.addEventListener('click', () => switchView('mensagens'));
  document.getElementById('btnRefreshMensagens')?.addEventListener('click', () => carregarDadosPainel());
  document.getElementById('companySearchInput')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderDashStoresAndOffers();
    renderEmpresaServicos();
    renderEmpresaProdutos();
  });

  // Map controls
  document.getElementById('btnMapZoomIn')?.addEventListener('click', () => state.companyMapObj?.map?.zoomIn());
  document.getElementById('btnMapZoomOut')?.addEventListener('click', () => state.companyMapObj?.map?.zoomOut());
  document.getElementById('btnCenterMap')?.addEventListener('click', () => {
    if (state.companyMapObj?.map) {
      state.companyMapObj.map.setView([state.companyMapObj.lat, state.companyMapObj.lon], 15);
    }
  });

  // Chart period selector
  document.getElementById('empresaChartPeriod')?.addEventListener('change', (e) => {
    state.chartPeriod = Number(e.target.value) || 30;
    renderPerformanceSvg();
  });

  // Quick actions & CTA buttons
  document.getElementById('btnDashNovoAnuncio')?.addEventListener('click', () => abrirModalNovoAnuncio('produto'));
  document.getElementById('btnLojasNovoAnuncio')?.addEventListener('click', () => abrirModalNovoAnuncio('produto'));
  document.getElementById('btnAddServicoView')?.addEventListener('click', () => abrirModalNovoAnuncio('servico'));
  document.getElementById('btnAddProdutoView')?.addEventListener('click', () => abrirModalNovoAnuncio('produto'));
  document.getElementById('btnQuickProdutos')?.addEventListener('click', () => switchView('produtos'));
  document.getElementById('btnQuickRelatorios')?.addEventListener('click', () => switchView('pedidos'));

  // Edit store modal
  document.getElementById('btnEditarLojaModal')?.addEventListener('click', () => abrirModal('modalEditarLoja'));
  document.getElementById('btnPerfilEditarLoja')?.addEventListener('click', () => abrirModal('modalEditarLoja'));
  document.getElementById('btnSalvarLoja')?.addEventListener('click', submeterEdicaoLoja);

  // Modal tabs & controls
  document.querySelectorAll('.modal-tipo-tab').forEach((btn) => {
    btn.addEventListener('click', () => selecionarTipoModal(btn.dataset.modalTipo));
  });
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => fecharModal(btn.dataset.closeModal));
  });
  document.getElementById('btnSubmeterNovoAnuncio')?.addEventListener('click', submeterAnuncioAtual);

  document.querySelectorAll('.serv-cobertura-tab').forEach((btn) => {
    btn.addEventListener('click', () => selecionarModoCoberturaServico(btn.dataset.servCobertura));
  });
  document.getElementById('btnAddServLocal')?.addEventListener('click', adicionarLocalServico);
  document.getElementById('btnImovelMinhaLoc')?.addEventListener('click', () => {
    const mapObj = initImovelMap();
    if (!navigator.geolocation) {
      showToast('Geolocalização não suportada. Clique diretamente no mapa.', 'warning');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        if (mapObj) {
          mapObj.map.setView([latitude, longitude], 16);
          mapObj.marker.setLatLng([latitude, longitude]);
        }
        atualizarLocalizacaoImovel(latitude, longitude);
      },
      () => showToast('Não foi possível obter a localização. Clique diretamente no mapa.', 'warning')
    );
  });

  // Produtos / Imóveis filter tabs
  document.querySelectorAll('.ad-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.adFilter = btn.dataset.adFilter;
      document.querySelectorAll('.ad-filter-btn').forEach((b) => {
        const active = b.dataset.adFilter === state.adFilter;
        b.className = active
          ? 'ad-filter-btn px-3 py-1.5 rounded text-label-md font-label bg-light-surface text-light-on-surface shadow-sm'
          : 'ad-filter-btn px-3 py-1.5 rounded text-label-md font-label text-light-on-surface-variant hover:text-light-on-surface';
      });
      renderEmpresaProdutos();
    });
  });

  // Verificação da empresa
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

  // Logout
  document.getElementById('btnLogout')?.addEventListener('click', function (e) {
    e.preventDefault();
    showConfirmModal('Terminar Sessão', 'Tem certeza que deseja terminar a sua sessão?', logout, 'Terminar Sessão');
  });

  // Auto-refresh
  state.autoRefreshInterval = setInterval(() => {
    carregarDadosPainel();
  }, 45000);
  window.addEventListener('beforeunload', () => {
    if (state.autoRefreshInterval) clearInterval(state.autoRefreshInterval);
  });

  // ===== COMPATIBILIDADE COM definicoes.html =====
  const imgInput = document.getElementById('imgPerfilDefinicoes');
  const imgPreview = document.getElementById('previewPerfilDefinicoes');
  if (imgInput && imgPreview) {
    imgInput.addEventListener('change', function () {
      if (this.files && this.files[0]) {
        const reader = new FileReader();
        reader.onload = (e) => { imgPreview.src = e.target.result; };
        reader.readAsDataURL(this.files[0]);
      }
    });
  }

  if (document.getElementById('formUserEmpresa')) {
    obterMeuPerfil().then((res) => {
      if (res && res.success && res.data) {
        const u = res.data;
        document.getElementById('userNome').value = u.nome_completo || '';
        document.getElementById('userEmail').value = u.email || '';
        document.getElementById('userTelefone').value = u.numero_telefone || '';
        if (imgPreview) imgPreview.src = resolveMediaUrl(u.foto_perfil_url) || avatarByClick(u.nome_completo);
        if (u.perfil_vendedor) {
          document.getElementById('lojaNome').value = u.perfil_vendedor.nome_loja || '';
          document.getElementById('lojaDescricao').value = u.perfil_vendedor.descricao_loja || '';
          document.getElementById('lojaDoc').value = u.endereco?.nif || u.perfil_vendedor.numero_bi || '';
        }
      }
    });
  }

  const formUser = document.getElementById('formUserEmpresa');
  if (formUser) {
    formUser.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = formUser.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'A guardar...';
      let base64Img = null;
      if (imgInput && imgInput.files.length > 0) {
        base64Img = await fileInputToBase64('imgPerfilDefinicoes');
      }
      const payload = {
        nome_completo: document.getElementById('userNome').value,
        numero_telefone: document.getElementById('userTelefone').value,
      };
      if (base64Img) payload.foto_perfil = base64Img;
      try {
        await apiCall('PUT', '/empresa/meu-perfil', payload);
        showToast('Perfil do Representante atualizado com sucesso!', 'success');
        setTimeout(() => window.location.reload(), 1200);
      } catch (error) {
        showToast(error.message || 'Erro ao atualizar perfil', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Atualizar Perfil';
      }
    });
  }

  const formLoja = document.getElementById('formLojaEmpresa');
  if (formLoja) {
    formLoja.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiCall('PUT', '/vendedor/meus-dados', {
          nome_loja: document.getElementById('lojaNome').value,
          descricao_loja: document.getElementById('lojaDescricao').value,
        });
        showToast('Dados da Empresa atualizados!', 'success');
      } catch {
        showToast('Erro ao atualizar empresa', 'error');
      }
    });
  }

  const formSeguranca = document.getElementById('formSegurancaEmpresa');
  if (formSeguranca) {
    formSeguranca.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiCall('PUT', '/auth/mudar-senha', {
          senha_atual: document.getElementById('senhaAtual').value,
          nova_senha: document.getElementById('novaSenha').value,
        });
        showToast('Palavra-passe alterada!', 'success');
        formSeguranca.reset();
      } catch (error) {
        showToast(error.message || 'Erro ao alterar palavra-passe', 'error');
      }
    });
  }
});
