/**
 * Painel do Comprador — ByClick
 * Liga o novo layout de comprador aos endpoints reais da API,
 * Vitrine com geolocalização, favoritos, pedidos, notificações e edição de perfil.
 */

const FAVORITOS_KEY = 'byclick_favoritos';
const VITRINE_COORDS_KEY = 'byclick_vitrine_coords';
const PREFS_KEY = 'byclick_buyer_notif_prefs';

const buyerState = {
  usuario: null,
  pedidosProdutos: [],
  pedidosServicos: [],
  notificacoes: [],
  vitrineItens: [],
  favoritos: [],
  coords: null,
  localLabel: 'Luanda',
  activeView: 'painel',
  activeOrderTab: 'produto',
  mensagensWorkspace: null,
  chatLoadedOnce: false,
  autoOpenedMensagens: false,
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveMediaUrl(url, fallback = '../../images/marketplace-africa.jpg') {
  if (!url) return fallback;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  const base = typeof DEFAULT_API_ORIGIN !== 'undefined' ? DEFAULT_API_ORIGIN : window.location.origin;
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

function verificarAutenticacao() {
  if (!estaAutenticado()) {
    window.location.href = '../../login/';
    return false;
  }
  return true;
}

function getFavoritosStorage() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITOS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function setFavoritosStorage(list) {
  localStorage.setItem(FAVORITOS_KEY, JSON.stringify(list));
}

function buildSearchUrl({ q = '', maxPreco = '', tipo = '' } = {}) {
  const params = new URLSearchParams();
  if (String(q || '').trim()) params.set('q', String(q).trim());
  if (tipo && tipo !== 'todos') params.set('tipo', tipo);
  if (maxPreco && Number(maxPreco) > 0) params.set('max_preco', String(Number(maxPreco)));
  if (buyerState.coords && Number.isFinite(buyerState.coords.lat) && Number.isFinite(buyerState.coords.lon)) {
    params.set('lat', String(buyerState.coords.lat));
    params.set('lon', String(buyerState.coords.lon));
    params.set('raio_m', '15000');
  }
  const qs = params.toString();
  return qs ? `../../vitrine/?${qs}` : '../../vitrine/';
}

function offerDetailUrl(item) {
  const id = encodeURIComponent(String(item.id));
  if (item.tipo === 'imovel') return `../../imovel/index.html?id=${id}`;
  if (item.tipo === 'servico') return `../../servico/?id=${id}`;
  return `../../produto/?id=${id}`;
}

// ===== NAVIGATION & MOBILE DRAWER =====
function openMobileSidebar() {
  document.getElementById('sidebar')?.classList.add('active');
  document.getElementById('overlay')?.classList.remove('hidden');
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('active');
  document.getElementById('overlay')?.classList.add('hidden');
}

function ativarSubAbaDefinicoes(aba) {
  const tabs = {
    perfil: document.getElementById('btn-def-perfil'),
    seguranca: document.getElementById('btn-def-seguranca'),
    notificacoes: document.getElementById('btn-def-notificacoes'),
  };
  const panels = {
    perfil: document.getElementById('panel-perfil-content'),
    seguranca: document.getElementById('panel-seguranca-content'),
    notificacoes: document.getElementById('panel-notificacoes-content'),
  };

  Object.entries(tabs).forEach(([key, btn]) => {
    if (!btn) return;
    const isActive = key === aba;
    btn.classList.toggle('bg-light-primary-container', isActive);
    btn.classList.toggle('text-light-on-primary-container', isActive);
    btn.classList.toggle('text-light-on-surface-variant', !isActive);
    btn.classList.toggle('hover:bg-light-surface-container', !isActive);
  });

  Object.entries(panels).forEach(([key, panel]) => {
    if (!panel) return;
    const isActive = key === aba;
    panel.classList.toggle('hidden', !isActive);
    panel.classList.toggle('flex', isActive);
  });
}

function switchView(viewName) {
  let targetView = viewName;
  let settingsSubTab = null;

  if (viewName === 'perfil') {
    targetView = 'definicoes';
    settingsSubTab = 'perfil';
  } else if (viewName === 'definicoes') {
    targetView = 'definicoes';
    settingsSubTab = 'perfil';
  }

  buyerState.activeView = viewName;
  document.querySelectorAll('.view-section').forEach((el) => {
    el.classList.add('hidden');
    el.classList.remove('flex');
  });

  const targetEl = document.getElementById(`view-${targetView}`);
  if (targetEl) {
    targetEl.classList.remove('hidden');
    targetEl.classList.add('flex');
  }

  document.querySelectorAll('.nav-item[data-nav-view]').forEach((btn) => {
    const isMatch = btn.dataset.navView === viewName;
    btn.classList.toggle('active', isMatch);
    if (isMatch) {
      btn.classList.remove('text-dark-on-surface-variant');
    } else {
      btn.classList.add('text-dark-on-surface-variant');
    }
  });

  if (settingsSubTab) {
    ativarSubAbaDefinicoes(settingsSubTab);
  }
  if (targetView === 'favoritos') {
    renderFavoritosView();
  }
  if (targetView === 'mensagens' && buyerState.mensagensWorkspace) {
    buyerState.mensagensWorkspace.load();
  }

  closeMobileSidebar();
}

// ===== PROFILE & COUNTS RENDERING =====
function atualizarPerfilUsuario(usuario) {
  if (!usuario) return;
  buyerState.usuario = usuario;

  const nome = usuario.nome_completo || usuario.nome_utilizador || 'Cliente';
  const primeiroNome = nome.split(' ')[0] || 'Cliente';
  const defaultAvatar = avatarByClick(nome);
  const avatarSrc = usuario.foto_perfil_url ? resolveMediaUrl(usuario.foto_perfil_url, defaultAvatar) : defaultAvatar;

  document.querySelectorAll('[data-user-name]').forEach((el) => {
    el.textContent = nome;
  });
  document.querySelectorAll('[data-user-photo]').forEach((el) => {
    el.src = avatarSrc;
    el.onerror = () => {
      el.src = defaultAvatar;
    };
  });
  document.querySelectorAll('[data-greeting]').forEach((el) => {
    el.textContent = `Olá, ${primeiroNome}!`;
  });

  const profNameEl = document.querySelector('[data-profile-name]');
  const profEmailEl = document.querySelector('[data-profile-email]');
  const profPhoneEl = document.querySelector('[data-profile-phone]');
  const profLocEl = document.querySelector('[data-profile-location]');
  const profFotoEl = document.querySelector('[data-profile-photo]');
  const profVerEl = document.querySelector('[data-profile-verified]');
  const membroEl = document.querySelector('[data-member-since]');

  if (profNameEl) profNameEl.textContent = nome;
  if (profEmailEl) profEmailEl.textContent = usuario.email || '—';
  if (profPhoneEl) profPhoneEl.textContent = usuario.numero_telefone || '—';
  if (profFotoEl) {
    profFotoEl.src = avatarSrc;
    profFotoEl.onerror = () => {
      profFotoEl.src = defaultAvatar;
    };
  }
  if (profVerEl) profVerEl.textContent = usuario.email_verificado ? 'Verificado' : 'Pendente';
  if (membroEl && usuario.criado_em) {
    membroEl.textContent = new Date(usuario.criado_em).toLocaleDateString('pt-AO');
  }

  const end = usuario.endereco;
  const localStr = end ? [end.municipio, end.provincia].filter(Boolean).join(', ') : '';
  if (profLocEl) profLocEl.textContent = localStr || 'Angola';

  if (!buyerState.coords && end?.latitude && end?.longitude) {
    buyerState.coords = {
      lat: Number(end.latitude),
      lon: Number(end.longitude),
      label: localStr || 'Luanda',
    };
  }
  if (!localStorage.getItem(VITRINE_COORDS_KEY) && localStr) {
    buyerState.localLabel = localStr;
    atualizarLabelsLocalidade();
  }

  const secStatus = document.querySelector('[data-security-status]');
  const secBtnLabel = document.getElementById('btnVerifyAccountLabel');
  if (usuario.email_verificado && usuario.telefone_verificado) {
    if (secStatus) secStatus.textContent = 'A sua conta está verificada e pronta para compras e propostas seguras.';
    if (secBtnLabel) secBtnLabel.textContent = 'Conta Verificada';
  } else {
    if (secStatus) secStatus.textContent = 'A ByClick ajuda a encontrar opções verificadas e confiáveis perto de si.';
    if (secBtnLabel) secBtnLabel.textContent = 'Verificar Conta';
  }
}

function atualizarLabelsLocalidade() {
  const label = buyerState.localLabel || 'Luanda';
  const topLabel = document.getElementById('topLocationLabel');
  const heroInput = document.getElementById('heroLocation');
  if (topLabel) topLabel.textContent = label;
  if (heroInput && document.activeElement !== heroInput) {
    heroInput.value = `${label} (15 km)`;
  }
}

function inicializarLocalidadeInicial() {
  try {
    const saved = JSON.parse(localStorage.getItem(VITRINE_COORDS_KEY) || 'null');
    if (saved && Number.isFinite(Number(saved.lat)) && Number.isFinite(Number(saved.lon))) {
      buyerState.coords = {
        lat: Number(saved.lat),
        lon: Number(saved.lon),
        label: saved.label || 'Luanda',
      };
      buyerState.localLabel = saved.label || 'Luanda';
    }
  } catch {
    // ignorar JSON inválido
  }
  atualizarLabelsLocalidade();
}

async function detetarLocalidadeComprador() {
  const btn = document.getElementById('btnTopLocation');
  const topLabel = document.getElementById('topLocationLabel');
  if (topLabel) topLabel.textContent = 'A detetar...';
  if (btn) btn.disabled = true;

  const concluirComCoords = async (lat, lon) => {
    let label = 'Luanda';
    try {
      const rev = await apiCall('GET', `/localidades/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
      const partes = [rev?.municipio, rev?.provincia].filter(Boolean);
      const unicas = [];
      partes.forEach((p) => {
        if (!unicas.some((u) => u.toLowerCase() === String(p).toLowerCase())) unicas.push(p);
      });
      if (unicas.length) label = unicas.join(', ');
    } catch {
      label = 'Talatona, Luanda';
    }
    buyerState.coords = { lat, lon, label };
    buyerState.localLabel = label;
    localStorage.setItem(VITRINE_COORDS_KEY, JSON.stringify(buyerState.coords));
    atualizarLabelsLocalidade();
    await carregarDescobertasProximas();
    renderAtividadesRecentes();
    if (typeof showToast === 'function') {
      showToast(`Localização atualizada: ${label}`, 'success');
    }
  };

  if (!navigator.geolocation) {
    const fallbackLat = buyerState.usuario?.endereco?.latitude ?? -8.916;
    const fallbackLon = buyerState.usuario?.endereco?.longitude ?? 13.186;
    await concluirComCoords(Number(fallbackLat), Number(fallbackLon));
    if (btn) btn.disabled = false;
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      await concluirComCoords(pos.coords.latitude, pos.coords.longitude);
      if (btn) btn.disabled = false;
    },
    async () => {
      const fallbackLat = buyerState.usuario?.endereco?.latitude ?? -8.916;
      const fallbackLon = buyerState.usuario?.endereco?.longitude ?? 13.186;
      await concluirComCoords(Number(fallbackLat), Number(fallbackLon));
      if (btn) btn.disabled = false;
    },
    { enableHighAccuracy: false, timeout: 5000 }
  );
}

function atualizarBadgesTopo() {
  const carrinho = getCarrinho();
  const cartTotal = (carrinho?.itens || []).reduce((acc, item) => acc + (item.quantidade || 1), 0);
  const cartBadge = document.getElementById('topCartBadge');
  if (cartBadge) cartBadge.textContent = String(cartTotal);

  const favs = getFavoritosStorage();
  document.querySelectorAll('[data-favorites-count]').forEach((el) => {
    el.textContent = String(favs.length);
  });

  const unreadNotifs = buyerState.notificacoes.filter((n) => !n.lida).length;
  document.querySelectorAll('[data-notif-count]').forEach((el) => {
    el.textContent = String(unreadNotifs);
  });
}

function atualizarEstatisticasGerais() {
  const todosPedidos = [...buyerState.pedidosProdutos, ...buyerState.pedidosServicos];
  const pendingStatuses = new Set(['pendente', 'confirmado', 'em_processamento', 'enviado']);

  document.querySelectorAll('[data-orders-count]').forEach((el) => {
    el.textContent = String(todosPedidos.length);
  });
  document.querySelectorAll('[data-pending-count]').forEach((el) => {
    el.textContent = String(todosPedidos.filter((p) => pendingStatuses.has(String(p.status || '').toLowerCase())).length);
  });
  document.querySelectorAll('[data-delivered-count]').forEach((el) => {
    el.textContent = String(todosPedidos.filter((p) => p.status === 'entregue' || p.status === 'concluido').length);
  });
}

function atualizarTabelaPedidos(pedidos, tipo) {
  const tbody = document.getElementById('ordersTableBody');
  if (!tbody) return;

  if (!pedidos || pedidos.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="py-10 text-center text-light-on-surface-variant">
          <div class="flex flex-col items-center gap-2">
            <span class="material-symbols-outlined text-headline-md text-light-outline" aria-hidden="true">shopping_bag</span>
            <p class="font-body text-body-md">Nenhum pedido de ${esc(tipo)} encontrado.</p>
            <a href="../../vitrine/" class="font-label text-label-md text-light-primary hover:underline">Explorar Vitrine →</a>
          </div>
        </td>
      </tr>`;
    return;
  }

  const statusClasses = {
    pendente: 'bg-warning-container text-on-warning-container',
    confirmado: 'bg-light-tertiary-container text-light-on-tertiary-container',
    em_processamento: 'bg-warning-container text-on-warning-container',
    enviado: 'bg-light-tertiary-container text-light-on-tertiary-container',
    entregue: 'bg-success-container text-on-success-container',
    concluido: 'bg-success-container text-on-success-container',
    cancelado: 'bg-light-error-container text-light-on-error-container',
  };
  const statusLabels = {
    pendente: 'Pendente',
    confirmado: 'Confirmado',
    em_processamento: 'Em preparação',
    enviado: 'Em envio',
    entregue: 'Entregue',
    concluido: 'Concluído',
    cancelado: 'Cancelado',
  };

  tbody.innerHTML = pedidos
    .map((p) => {
      const st = String(p.status || 'pendente').toLowerCase();
      return `
        <tr class="hover:bg-light-surface-container-low transition-colors">
          <td class="py-3 pr-4 font-mono text-mono-md text-light-on-surface">${esc(p.numero_pedido || `#${p.id}`)}</td>
          <td class="py-3 pr-4 font-body text-body-md text-light-on-surface">${tipo === 'servico' ? 'Serviço' : 'Produto'}</td>
          <td class="py-3 pr-4 font-mono text-mono-md text-light-on-surface tabular-nums">${Number(p.valor_total || 0).toLocaleString('pt-AO')} Kz</td>
          <td class="py-3 pr-4">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${statusClasses[st] || 'bg-light-surface-container text-light-on-surface'}">${esc(statusLabels[st] || st)}</span>
          </td>
          <td class="py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">${p.criado_em ? new Date(p.criado_em).toLocaleDateString('pt-AO') : '—'}</td>
        </tr>`;
    })
    .join('');
}

function renderNotificacoes() {
  const lista = document.getElementById('buyerNotifications');
  if (!lista) return;

  if (!buyerState.notificacoes.length) {
    lista.innerHTML = `
      <div class="p-gutter-lg rounded border border-light-outline-variant bg-light-surface-container-low text-center">
        <p class="font-body text-body-md text-light-on-surface-variant">Ainda não tem mensagens ou notificações.</p>
      </div>`;
    return;
  }

  lista.innerHTML = buyerState.notificacoes
    .map((n) => {
      const lida = Boolean(n.lida);
      return `
        <div class="p-gutter-md rounded border ${lida ? 'border-light-outline-variant bg-light-surface-container-low' : 'border-light-primary bg-light-primary-container'} flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
          <div class="flex flex-col gap-0.5 min-w-0">
            <div class="font-label text-label-lg text-light-on-surface">${esc(n.titulo || 'Notificação')}</div>
            ${n.mensagem ? `<p class="font-body text-body-sm text-light-on-surface-variant">${esc(n.mensagem)}</p>` : ''}
            <span class="font-body text-body-sm text-light-on-surface-variant">${n.criado_em ? new Date(n.criado_em).toLocaleDateString('pt-AO') : 'Hoje'}</span>
          </div>
          ${
            lida
              ? '<span class="font-label text-label-sm text-light-on-surface-variant shrink-0">Lida</span>'
              : `<button type="button" data-mark-read="${n.id}" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-light-primary bg-light-surface text-light-primary font-label text-label-sm hover:bg-light-primary hover:text-light-on-primary transition-colors shrink-0">Marcar como lida</button>`
          }
        </div>`;
    })
    .join('');

  lista.querySelectorAll('[data-mark-read]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-mark-read'));
      try {
        await apiCall('PUT', `/notificacoes/${id}/ler`);
        const item = buyerState.notificacoes.find((n) => n.id === id);
        if (item) item.lida = true;
        atualizarBadgesTopo();
        renderNotificacoes();
      } catch {
        if (typeof showToast === 'function') showToast('Não foi possível atualizar a notificação.', 'error');
      }
    });
  });
}

function renderFavoritosView() {
  const grid = document.getElementById('gridFavoritos');
  if (!grid) return;

  const favRefs = getFavoritosStorage();
  if (!favRefs.length) {
    grid.innerHTML = `
      <div class="col-span-full rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
        <span class="material-symbols-outlined text-headline-lg text-light-outline" aria-hidden="true">favorite</span>
        <h2 class="font-headline text-title-lg text-light-on-surface">Sem Favoritos Guardados</h2>
        <p class="font-body text-body-md text-light-on-surface-variant">Guarde produtos, serviços ou imóveis na Vitrine para acompanhá-los aqui.</p>
        <a href="../../vitrine/" class="mt-2 inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm min-h-10 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta">Explorar Vitrine</a>
      </div>`;
    return;
  }

  const matched = favRefs
    .map((ref) => {
      const found = buyerState.vitrineItens.find(
        (item) => Number(item.id) === Number(ref.id) && (item.tipo || 'produto') === (ref.tipo || 'produto')
      );
      return found || {
        id: ref.id,
        tipo: ref.tipo || 'produto',
        nome: `${ref.tipo === 'imovel' ? 'Imóvel' : ref.tipo === 'servico' ? 'Serviço' : 'Produto'} #${ref.id}`,
        preco: 0,
        imagem_url: '../../images/landing/novidade_produto.jpg',
      };
    });

  grid.innerHTML = matched
    .map((item) => {
      const img = resolveMediaUrl(item.imagem_url, '../../images/landing/novidade_produto.jpg');
      const tipoLabel = item.tipo === 'imovel' ? 'Imóvel' : item.tipo === 'servico' ? 'Serviço' : 'Produto';
      const precoTxt = item.preco ? `${Number(item.preco).toLocaleString('pt-AO')} Kz` : 'Consultar';
      return `
        <article class="rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col">
          <a href="${offerDetailUrl(item)}" class="block h-40 bg-light-surface-container overflow-hidden">
            <img src="${esc(img)}" alt="${esc(item.nome)}" referrerPolicy="no-referrer" class="w-full h-full object-cover">
          </a>
          <div class="p-gutter-md flex flex-col gap-gutter-sm flex-1 justify-between">
            <div>
              <div class="font-label text-label-sm text-light-primary">${esc(tipoLabel)}</div>
              <a href="${offerDetailUrl(item)}" class="font-headline text-title-md text-light-on-surface hover:text-light-primary line-clamp-1">${esc(item.nome)}</a>
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant">
              <span class="font-mono text-mono-md text-light-on-surface tabular-nums">${esc(precoTxt)}</span>
              <div class="flex items-center gap-2">
                <button type="button" data-remove-fav-id="${item.id}" data-remove-fav-tipo="${esc(item.tipo || 'produto')}" aria-label="Remover dos favoritos" class="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant text-light-primary hover:bg-light-primary-container">
                  <span class="material-symbols-outlined text-title-md" style="font-variation-settings:'FILL' 1;" aria-hidden="true">favorite</span>
                </button>
                <a href="${offerDetailUrl(item)}" class="font-label text-label-md text-light-primary hover:underline">Ver</a>
              </div>
            </div>
          </div>
        </article>`;
    })
    .join('');

  grid.querySelectorAll('[data-remove-fav-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-remove-fav-id'));
      const tipo = btn.getAttribute('data-remove-fav-tipo') || 'produto';
      const next = getFavoritosStorage().filter((f) => !(Number(f.id) === id && (f.tipo || 'produto') === tipo));
      setFavoritosStorage(next);
      atualizarBadgesTopo();
      renderFavoritosView();
      renderAtividadesRecentes();
      if (typeof showToast === 'function') showToast('Removido dos favoritos.', 'info');
    });
  });
}

function renderAtividadesRecentes() {
  const container = document.getElementById('recentActivitiesList');
  if (!container) return;

  const items = [];
  const favRefs = getFavoritosStorage();

  // 1. Pedidos reais do comprador
  buyerState.pedidosProdutos.slice(0, 2).forEach((p) => {
    items.push({
      href: '#pedidos',
      onClickView: 'pedidos',
      img: '../../images/landing/novidade_produto.jpg',
      title: `Pedido ${p.numero_pedido || `#${p.id}`}`,
      meta: `${Number(p.valor_total || 0).toLocaleString('pt-AO')} Kz · ${p.criado_em ? new Date(p.criado_em).toLocaleDateString('pt-AO') : 'Recente'}`,
      badge: p.status === 'entregue' ? 'Entregue' : 'Produto',
      badgeClass: p.status === 'entregue' ? 'bg-success-container text-on-success-container' : 'bg-light-primary-container text-light-on-primary-container',
    });
  });

  buyerState.pedidosServicos.slice(0, 1).forEach((s) => {
    items.push({
      href: '#pedidos',
      onClickView: 'pedidos',
      img: '../../images/landing/novidade_servico.jpg',
      title: `Solicitação ${s.numero_pedido || `#${s.id}`}`,
      meta: `${Number(s.valor_total || 0).toLocaleString('pt-AO')} Kz · ${s.criado_em ? new Date(s.criado_em).toLocaleDateString('pt-AO') : 'Recente'}`,
      badge: 'Serviço',
      badgeClass: 'bg-light-tertiary-container text-light-on-tertiary-container',
    });
  });

  // 2. Favoritos reais guardados
  favRefs.slice(0, 2).forEach((ref) => {
    if (items.length >= 3) return;
    const found = buyerState.vitrineItens.find(
      (it) => Number(it.id) === Number(ref.id) && (it.tipo || 'produto') === (ref.tipo || 'produto')
    );
    if (found) {
      items.push({
        href: offerDetailUrl(found),
        img: resolveMediaUrl(found.imagem_url, '../../images/landing/novidade_produto.jpg'),
        title: found.nome,
        meta: `${Number(found.preco || 0).toLocaleString('pt-AO')} Kz · Favorito`,
        badge: 'Favorito',
        badgeClass: 'bg-light-primary-container text-light-on-primary-container',
        icon: 'favorite',
      });
    }
  });

  // 3. Completar até 3 itens com ofertas reais próximas da Vitrine (imóvel, produto, serviço)
  const fallbackImgs = {
    imovel: '../../images/landing/novidade_imovel.jpg',
    servico: '../../images/landing/novidade_servico.jpg',
    produto: '../../images/landing/novidade_produto.jpg',
  };
  for (const tipoPref of ['imovel', 'produto', 'servico']) {
    if (items.length >= 3) break;
    const match = buyerState.vitrineItens.find(
      (it) => it.tipo === tipoPref && !items.some((added) => added.title === it.nome)
    );
    if (match) {
      const distTxt =
        match.distancia_m != null
          ? match.distancia_m < 1000
            ? `${Math.round(match.distancia_m)} m`
            : `${(match.distancia_m / 1000).toFixed(1)} km`
          : match.localizacao_resumo || buyerState.localLabel;
      const badgeLabel = tipoPref === 'imovel' ? 'Imóvel' : tipoPref === 'servico' ? 'Serviço' : 'Produto';
      const badgeCls =
        tipoPref === 'imovel'
          ? 'bg-success-container text-on-success-container'
          : tipoPref === 'servico'
            ? 'bg-light-tertiary-container text-light-on-tertiary-container'
            : 'bg-light-primary-container text-light-on-primary-container';
      items.push({
        href: offerDetailUrl(match),
        img: resolveMediaUrl(match.imagem_url, fallbackImgs[tipoPref]),
        title: match.nome,
        meta: `${Number(match.preco || 0).toLocaleString('pt-AO')} Kz · ${distTxt}`,
        badge: badgeLabel,
        badgeClass: badgeCls,
      });
    }
  }

  if (!items.length) {
    container.innerHTML = `
      <div class="p-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low text-center">
        <p class="font-body text-body-md text-light-on-surface-variant">Ainda sem atividades recentes. Explore a vitrine perto de si.</p>
        <a href="../../vitrine/" class="mt-2 inline-flex font-label text-label-md text-light-primary hover:underline">Abrir Vitrine →</a>
      </div>`;
    return;
  }

  container.innerHTML = items
    .slice(0, 3)
    .map(
      (item) => `
      <a href="${esc(item.href)}" ${item.onClickView ? `data-activity-view="${esc(item.onClickView)}"` : ''} class="flex items-center justify-between gap-gutter-sm p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary transition-colors">
        <div class="flex items-center gap-gutter-sm min-w-0">
          <img src="${esc(item.img)}" alt="${esc(item.title)}" referrerPolicy="no-referrer" class="w-16 h-12 rounded object-cover shrink-0 bg-light-surface">
          <div class="flex flex-col min-w-0">
            <span class="font-label text-label-lg text-light-on-surface truncate">${esc(item.title)}</span>
            <span class="font-body text-body-sm text-light-on-surface-variant truncate">${esc(item.meta)}</span>
          </div>
        </div>
        <div class="flex items-center gap-gutter-xs shrink-0">
          <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm ${item.badgeClass}">
            ${item.icon ? `<span class="material-symbols-outlined text-body-sm" style="font-variation-settings:'FILL' 1;" aria-hidden="true">${item.icon}</span>` : ''}
            ${esc(item.badge)}
          </span>
          <span class="material-symbols-outlined text-body-lg text-light-on-surface-variant" aria-hidden="true">chevron_right</span>
        </div>
      </a>`
    )
    .join('');

  container.querySelectorAll('[data-activity-view]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(link.getAttribute('data-activity-view'));
    });
  });
}

async function carregarDescobertasProximas() {
  try {
    const params = new URLSearchParams({ tipo: 'todos', limit: '40' });
    if (buyerState.coords && Number.isFinite(buyerState.coords.lat) && Number.isFinite(buyerState.coords.lon)) {
      params.set('lat', String(buyerState.coords.lat));
      params.set('lon', String(buyerState.coords.lon));
      params.set('raio_m', '15000');
    }
    const items = await apiCall('GET', `/vitrine/pesquisa?${params.toString()}`);
    buyerState.vitrineItens = Array.isArray(items) ? items : [];
  } catch {
    buyerState.vitrineItens = [];
  }

  let imoveisCount = buyerState.vitrineItens.filter((i) => i.tipo === 'imovel').length;
  let servicosCount = buyerState.vitrineItens.filter((i) => i.tipo === 'servico').length;
  let produtosCount = buyerState.vitrineItens.filter((i) => i.tipo === 'produto').length;

  // Fallback rápido se o raio local tiver 0 itens (mostra total disponível na plataforma)
  if (buyerState.vitrineItens.length === 0) {
    try {
      const all = await apiCall('GET', '/vitrine/pesquisa?tipo=todos&limit=40');
      if (Array.isArray(all)) {
        buyerState.vitrineItens = all;
        imoveisCount = all.filter((i) => i.tipo === 'imovel').length;
        servicosCount = all.filter((i) => i.tipo === 'servico').length;
        produtosCount = all.filter((i) => i.tipo === 'produto').length;
      }
    } catch {
      // manter 0
    }
  }

  const totalCount = imoveisCount + servicosCount + produtosCount;
  document.querySelectorAll('[data-discovery-imoveis]').forEach((el) => {
    el.textContent = String(imoveisCount);
  });
  document.querySelectorAll('[data-discovery-servicos]').forEach((el) => {
    el.textContent = String(servicosCount);
  });
  document.querySelectorAll('[data-discovery-produtos]').forEach((el) => {
    el.textContent = String(produtosCount);
  });
  document.querySelectorAll('[data-discovery-sugestoes]').forEach((el) => {
    el.textContent = String(totalCount);
  });
}

// ===== MODAL EDITAR PERFIL =====
function setupModalPerfil() {
  const modal = document.getElementById('modalEditarPerfil');
  const form = document.getElementById('formEditarPerfil');
  const fileInput = document.getElementById('editFotoPerfil');

  const abrirModal = async () => {
    try {
      const result = await obterMeuPerfil();
      if (result.success && result.data) {
        const user = result.data;
        document.getElementById('editNome').value = user.nome_completo || '';
        document.getElementById('editTelefone').value = user.numero_telefone || '';
        document.getElementById('editProvincia').value = user.endereco?.provincia || '';
        document.getElementById('editMunicipio').value = user.endereco?.municipio || '';
        document.getElementById('editBairro').value = user.endereco?.bairro || '';
        const preview = document.getElementById('previewFotoEdit');
        const defaultAvatar = avatarByClick(user.nome_completo || 'Cliente');
        preview.src = user.foto_perfil_url ? resolveMediaUrl(user.foto_perfil_url, defaultAvatar) : defaultAvatar;
        if (fileInput) fileInput.value = '';
        modal.classList.remove('hidden');
        modal.classList.add('flex');
      }
    } catch {
      if (typeof showToast === 'function') showToast('Erro ao carregar dados do perfil.', 'error');
    }
  };

  const fecharModal = () => {
    modal?.classList.add('hidden');
    modal?.classList.remove('flex');
  };

  document.querySelectorAll('.btn-edit').forEach((btn) => btn.addEventListener('click', abrirModal));
  document.getElementById('btnCloseModalPerfil')?.addEventListener('click', fecharModal);
  document.getElementById('btnCancelModalPerfil')?.addEventListener('click', fecharModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) fecharModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) fecharModal();
  });

  if (fileInput) {
    fileInput.addEventListener('change', function () {
      const file = this.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const preview = document.getElementById('previewFotoEdit');
        if (preview && ev.target?.result) preview.src = String(ev.target.result);
      };
      reader.readAsDataURL(file);
    });
  }

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btnSubmit = document.getElementById('btnSubmitEditPerfil');
    const originalText = btnSubmit.textContent;
    btnSubmit.disabled = true;
    btnSubmit.textContent = 'A guardar...';

    const payload = {
      nome_completo: document.getElementById('editNome').value.trim(),
      numero_telefone: document.getElementById('editTelefone').value.trim(),
      provincia: document.getElementById('editProvincia').value.trim(),
      municipio: document.getElementById('editMunicipio').value.trim(),
      bairro: document.getElementById('editBairro').value.trim(),
    };

    if (fileInput && fileInput.files && fileInput.files.length > 0) {
      try {
        payload.foto_perfil = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = (err) => reject(err);
          reader.readAsDataURL(fileInput.files[0]);
        });
      } catch {
        if (typeof showToast === 'function') showToast('Erro ao processar a imagem.', 'error');
        btnSubmit.disabled = false;
        btnSubmit.textContent = originalText;
        return;
      }
    }

    try {
      const res = await apiCall('PUT', '/comprador/meu-perfil', payload);
      if (res) {
        if (typeof showToast === 'function') showToast('Perfil atualizado com sucesso!', 'success');
        fecharModal();
        await carregarDadosPainel();
      }
    } catch {
      if (typeof showToast === 'function') showToast('Erro ao atualizar perfil.', 'error');
    } finally {
      btnSubmit.disabled = false;
      btnSubmit.textContent = originalText;
    }
  });
}

// ===== MAIN LOAD =====
async function carregarDadosPainel() {
  if (!verificarAutenticacao()) return;

  try {
    const [userRes, reqPedidosProd, reqPedidosServ, notifsRes] = await Promise.allSettled([
      obterMeuPerfil(),
      apiCall('GET', '/comprador/meus-pedidos?limit=20'),
      apiCall('GET', '/comprador/meus-pedidos/servicos?limit=20'),
      apiCall('GET', '/notificacoes/'),
    ]);

    if (userRes.status === 'fulfilled' && userRes.value?.success && userRes.value.data) {
      localStorage.setItem('usuario', JSON.stringify(userRes.value.data));
      atualizarPerfilUsuario(userRes.value.data);
    }

    buyerState.pedidosProdutos = reqPedidosProd.status === 'fulfilled' && Array.isArray(reqPedidosProd.value) ? reqPedidosProd.value : [];
    buyerState.pedidosServicos = reqPedidosServ.status === 'fulfilled' && Array.isArray(reqPedidosServ.value) ? reqPedidosServ.value : [];
    buyerState.notificacoes = notifsRes.status === 'fulfilled' && Array.isArray(notifsRes.value) ? notifsRes.value : [];

    await carregarDescobertasProximas();
    atualizarTabelaPedidos(
      buyerState.activeOrderTab === 'servico' ? buyerState.pedidosServicos : buyerState.pedidosProdutos,
      buyerState.activeOrderTab
    );
    atualizarEstatisticasGerais();
    atualizarBadgesTopo();
    renderNotificacoes();
    renderAtividadesRecentes();

    const params = new URLSearchParams(window.location.search);
    const paramConvId = params.get('conversa_id') ? Number(params.get('conversa_id')) : null;

    if (!buyerState.mensagensWorkspace && window.ByClickMensagens) {
      buyerState.mensagensWorkspace = window.ByClickMensagens.createWorkspace({
        containerId: 'compradorMensagensWorkspace',
        modo: 'comprador',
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

    if (buyerState.mensagensWorkspace && !buyerState.chatLoadedOnce) {
      buyerState.chatLoadedOnce = true;
      await buyerState.mensagensWorkspace.load(paramConvId ? { selectConvId: paramConvId } : {});
    }

    if ((params.get('view') === 'mensagens' || paramConvId) && !buyerState.autoOpenedMensagens) {
      buyerState.autoOpenedMensagens = true;
      switchView('mensagens');
    }
  } catch (erro) {
    console.error('Erro ao carregar dados:', erro);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (!verificarAutenticacao()) return;

  inicializarLocalidadeInicial();

  // Mobile drawer
  document.getElementById('menuToggle')?.addEventListener('click', openMobileSidebar);
  document.getElementById('btnCloseSidebar')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('overlay')?.addEventListener('click', closeMobileSidebar);

  // Navigation buttons
  document.querySelectorAll('[data-nav-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.navView);
    });
  });

  document.getElementById('btnTopNotif')?.addEventListener('click', () => switchView('notificacoes'));
  document.getElementById('btnTopLocation')?.addEventListener('click', detetarLocalidadeComprador);

  // Logout
  const handleLogout = (e) => {
    e.preventDefault();
    showConfirmModal('Terminar Sessão', 'Tem certeza que deseja terminar a sua sessão?', logout, 'Terminar Sessão');
  };
  document.getElementById('btnLogout')?.addEventListener('click', handleLogout);
  document.getElementById('btnLogoutTop')?.addEventListener('click', handleLogout);

  // Hero & Top Search Forms -> Vitrine with location and max_preco
  document.getElementById('heroSearchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('heroQuery')?.value || '';
    const maxPreco = document.getElementById('heroMaxPrice')?.value || '';
    window.location.href = buildSearchUrl({ q, maxPreco });
  });

  document.getElementById('topSearchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('topSearchInput')?.value || '';
    window.location.href = buildSearchUrl({ q });
  });

  // Order history tabs
  const tabProd = document.getElementById('tabProdutos');
  const tabServ = document.getElementById('tabServicos');
  if (tabProd && tabServ) {
    tabProd.addEventListener('click', () => {
      buyerState.activeOrderTab = 'produto';
      tabProd.classList.add('bg-light-primary', 'text-light-on-primary');
      tabProd.classList.remove('text-light-on-surface-variant');
      tabServ.classList.remove('bg-light-primary', 'text-light-on-primary');
      tabServ.classList.add('text-light-on-surface-variant');
      atualizarTabelaPedidos(buyerState.pedidosProdutos, 'produto');
    });
    tabServ.addEventListener('click', () => {
      buyerState.activeOrderTab = 'servico';
      tabServ.classList.add('bg-light-primary', 'text-light-on-primary');
      tabServ.classList.remove('text-light-on-surface-variant');
      tabProd.classList.remove('bg-light-primary', 'text-light-on-primary');
      tabProd.classList.add('text-light-on-surface-variant');
      atualizarTabelaPedidos(buyerState.pedidosServicos, 'servico');
    });
  }

  // Settings sub-tabs
  document.getElementById('btn-def-perfil')?.addEventListener('click', () => ativarSubAbaDefinicoes('perfil'));
  document.getElementById('btn-def-seguranca')?.addEventListener('click', () => ativarSubAbaDefinicoes('seguranca'));
  document.getElementById('btn-def-notificacoes')?.addEventListener('click', () => ativarSubAbaDefinicoes('notificacoes'));

  // Saved notification preferences
  try {
    const savedPrefs = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
    if (savedPrefs) {
      const p1 = document.getElementById('prefPedidos');
      const p2 = document.getElementById('prefOfertas');
      const p3 = document.getElementById('prefMensagens');
      if (p1 && typeof savedPrefs.pedidos === 'boolean') p1.checked = savedPrefs.pedidos;
      if (p2 && typeof savedPrefs.ofertas === 'boolean') p2.checked = savedPrefs.ofertas;
      if (p3 && typeof savedPrefs.mensagens === 'boolean') p3.checked = savedPrefs.mensagens;
    }
  } catch {
    // ignorar
  }

  document.getElementById('btnSalvarPreferencias')?.addEventListener('click', () => {
    const prefs = {
      pedidos: Boolean(document.getElementById('prefPedidos')?.checked),
      ofertas: Boolean(document.getElementById('prefOfertas')?.checked),
      mensagens: Boolean(document.getElementById('prefMensagens')?.checked),
    };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    if (typeof showToast === 'function') showToast('Preferências guardadas com sucesso!', 'success');
  });

  // Security password form
  const formSeguranca = document.getElementById('formSeguranca');
  formSeguranca?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const senhaAtual = document.getElementById('secCurrentPass')?.value || '';
    const novaSenha = document.getElementById('secNewPass')?.value || '';
    const confirmarSenha = document.getElementById('secConfirmPass')?.value || '';

    if (novaSenha !== confirmarSenha) {
      if (typeof showToast === 'function') showToast('A nova palavra-passe e a confirmação não coincidem!', 'error');
      return;
    }

    const btn = formSeguranca.querySelector('button[type="submit"]');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'A atualizar...';

    try {
      await apiCall('PUT', '/auth/mudar-senha', {
        senha_atual: senhaAtual,
        nova_senha: novaSenha,
      });
      if (typeof showToast === 'function') showToast('Palavra-passe alterada com sucesso!', 'success');
      formSeguranca.reset();
    } catch (error) {
      if (typeof showToast === 'function') showToast(error.message || 'Erro ao alterar palavra-passe', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  // Support form
  document.getElementById('formSuporte')?.addEventListener('submit', (e) => {
    e.preventDefault();
    e.target.reset();
    if (typeof showToast === 'function') {
      showToast('Pedido de apoio enviado! Responderemos em breve.', 'success');
    }
  });

  window.addEventListener('carrinhoAtualizado', atualizarBadgesTopo);

  setupModalPerfil();
  carregarDadosPainel();
});
