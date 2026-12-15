/**
 * Perfil da Loja — ByClick Angola (Modelo de Intermediação)
 * Adapta dinamicamente para Empresa/Loja Física (filiais, mapa, rota 200m–2,5km)
 * vs Vendedor Individual (privacidade de morada residencial),
 * catálogo filtrável (produtos, serviços, imóveis), lista de interesse e chat direto.
 */

(function () {
  const FAVORITOS_KEY = 'byclick_favoritos';
  const COORDS_STORAGE_KEY = 'byclick_user_coords';
  const MAX_ROUTE_RANGE_METERS = 2500;
  const ARRIVAL_THRESHOLD_METERS = 20;
  const ARRIVAL_MESSAGE = 'Chegou ao seu destino!!';

  let currentStore = null;
  let selectedBranch = null;
  let currentFilter = 'all';
  let buyerCoords = loadStoredBuyerCoords();
  let storeMap = null;
  let storeMarker = null;
  let buyerMarker = null;
  let routePolyline = null;
  let routeCasingPolyline = null;
  let currentRouteMode = 'driving';
  let routeStatus = 'idle'; // 'idle' | 'active' | 'cancelled' | 'arrived'
  let routeArrivedName = null;
  let routeWatchId = null;
  let routeRequestSeq = 0;

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatKz(val) {
    const n = Math.round(Number(val || 0));
    return `Kz ${(Number.isFinite(n) ? n : 0).toLocaleString('pt-AO')}`;
  }

  function resolveMediaUrl(url, fallback) {
    if (!url) return fallback;
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
    if (url.startsWith('/')) return url;
    return `../${url.replace(/^\.\//, '')}`;
  }

  function loadStoredBuyerCoords() {
    try {
      const raw = localStorage.getItem(COORDS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Number.isFinite(Number(parsed?.lat)) && Number.isFinite(Number(parsed?.lon))) {
        return {
          lat: Number(parsed.lat),
          lon: Number(parsed.lon),
          label: parsed.label || parsed.municipio || parsed.provincia || 'Sua localização',
        };
      }
    } catch (_) {}
    return null;
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const aLat = Number(lat1);
    const aLon = Number(lon1);
    const bLat = Number(lat2);
    const bLon = Number(lon2);
    if (![aLat, aLon, bLat, bLon].every(Number.isFinite)) return null;
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLon = toRad(bLon - aLon);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
    return Math.max(0, Math.round(R * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)))));
  }

  function formatDistanceShort(meters) {
    if (meters === null || meters === undefined || !Number.isFinite(meters)) return null;
    return meters < 1000
      ? `~${Math.round(meters)} m de si`
      : `~${(meters / 1000).toFixed(1).replace('.', ',')} km de si`;
  }

  function initMobileMenu() {
    const btn = document.getElementById('btnMobileMenu');
    const drawer = document.getElementById('mobileMenu');
    const icon = document.getElementById('mobileMenuIcon');
    btn?.addEventListener('click', () => {
      const hidden = drawer?.classList.toggle('hidden');
      btn.setAttribute('aria-expanded', String(!hidden));
      if (icon) icon.textContent = hidden ? 'menu' : 'close';
    });
  }

  function resolveUserMessagesUrl() {
    let user = {};
    try {
      user = JSON.parse(localStorage.getItem('usuario') || '{}');
    } catch (_) {}
    if (typeof resolverUrlPainelUsuario === 'function') {
      const base = resolverUrlPainelUsuario(user, '../paineis/');
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}view=mensagens`;
    }
    return user.tipo_utilizador === 'vendedor'
      ? '../paineis/painel_vendedor/painel_vendedor.html?view=mensagens'
      : '../paineis/painel_comprador/painel_comprador.html?view=mensagens';
  }

  async function atualizarNavbarAuth() {
    const logged = typeof estaAutenticado === 'function' && estaAutenticado();
    const btnLogin = document.getElementById('btnLogin');
    const btnCadastro = document.getElementById('btnCadastro');
    const btnPainel = document.getElementById('btnPainel');
    const mobileAuth = document.getElementById('mobileAuthRow');
    const initialsEl = document.getElementById('headerUserInitials');
    const msgBadge = document.getElementById('header-msg-count');

    if (logged) {
      if (btnLogin) btnLogin.style.display = 'none';
      if (btnCadastro) btnCadastro.style.display = 'none';
      if (btnPainel) {
        btnPainel.style.display = 'inline-flex';
        let user = {};
        try {
          user = JSON.parse(localStorage.getItem('usuario') || '{}');
        } catch (_) {}
        btnPainel.href =
          typeof resolverUrlPainelUsuario === 'function'
            ? resolverUrlPainelUsuario(user, '../paineis/')
            : '../paineis/painel_comprador/painel_comprador.html';
        const nome = user.nome_completo || user.nome_utilizador || 'U';
        if (initialsEl) {
          initialsEl.textContent =
            nome
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0] || '')
              .join('')
              .toUpperCase() || 'U';
        }
      }
      if (mobileAuth) {
        mobileAuth.innerHTML = `<a href="${btnPainel?.href || '../paineis/painel_comprador/painel_comprador.html'}" class="flex-1 text-center py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md">Minha conta</a>`;
      }

      if (msgBadge && typeof apiCall === 'function') {
        try {
          const resp = await apiCall('GET', '/mensagens/conversas');
          const totalUnread = Number(resp?.total_nao_lidas || 0);
          if (totalUnread > 0) {
            msgBadge.textContent = String(totalUnread);
            msgBadge.classList.remove('hidden');
          } else {
            msgBadge.classList.add('hidden');
          }
        } catch (_) {}
      }
    }
  }

  function getFavoritosStorage() {
    try {
      const raw = JSON.parse(localStorage.getItem(FAVORITOS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function isFavorited(id, tipo) {
    const favs = getFavoritosStorage();
    return favs.some((f) => Number(f.id) === Number(id) && (f.tipo || 'produto') === tipo);
  }

  function toggleFavorite(item) {
    const favs = getFavoritosStorage();
    const idx = favs.findIndex(
      (f) => Number(f.id) === Number(item.id) && (f.tipo || 'produto') === item.tipo
    );
    let added = false;
    if (idx >= 0) {
      favs.splice(idx, 1);
    } else {
      favs.push({
        id: Number(item.id),
        tipo: item.tipo,
        nome: item.nome,
        preco: item.preco,
        imagem_url: item.imagem_url || null,
      });
      added = true;
    }
    localStorage.setItem(FAVORITOS_KEY, JSON.stringify(favs));
    atualizarBadgeFavoritos();
    return added;
  }

  function atualizarBadgeFavoritos() {
    const count = getFavoritosStorage().length;
    const badge = document.getElementById('fav-count-badge');
    if (badge) badge.textContent = String(count);
  }

  function atualizarBotaoGeoHeader() {
    const labelEl = document.getElementById('header-geo-label');
    const mobileEl = document.getElementById('mobile-geo-label');
    if (buyerCoords) {
      const dist =
        currentStore?.pode_tracar_rota && getActiveTargetCoords().lat !== null
          ? (() => {
              const t = getActiveTargetCoords();
              const m = haversineMeters(buyerCoords.lat, buyerCoords.lon, t.lat, t.lon);
              return m !== null ? (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`) : null;
            })()
          : null;
      const text = dist ? `${buyerCoords.label} • ${dist}` : `${buyerCoords.label} (2,5 km)`;
      if (labelEl) labelEl.textContent = text;
      if (mobileEl) mobileEl.textContent = `Localização: ${buyerCoords.label}`;
    } else {
      if (labelEl) labelEl.textContent = 'Ativar localização · Angola';
      if (mobileEl) mobileEl.textContent = 'Ativar localização em tempo real';
    }
  }

  function ativarGeolocalizacao() {
    if (!navigator.geolocation) {
      if (typeof mostrarToast === 'function') {
        mostrarToast('Geolocalização não suportada neste navegador.', 'warning');
      }
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          let label = 'Sua localização';
          try {
            const rev = await apiCall('GET', `/localidades/reverse?lat=${lat}&lon=${lon}`);
            label = [rev?.municipio, rev?.provincia].filter(Boolean).join(', ') || label;
          } catch (_) {}
          buyerCoords = { lat, lon, label };
          localStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(buyerCoords));
          atualizarBotaoGeoHeader();
          if (currentStore) {
            renderHeaderBanner(currentStore);
            atualizarMarcadorCompradorLoja(routeStatus !== 'active');
            const target = getActiveTargetCoords();
            if (routeStatus === 'active' && target.lat !== null && target.lon !== null) {
              const dist = haversineMeters(buyerCoords.lat, buyerCoords.lon, target.lat, target.lon);
              if (dist !== null && dist <= ARRIVAL_THRESHOLD_METERS) {
                concluirChegadaLoja(target.label || currentStore.nome);
              } else {
                desenharRotaLoja(target.lat, target.lon, currentRouteMode);
              }
            }
          }
          if (typeof mostrarToast === 'function') {
            mostrarToast(`Localização atualizada: ${label}`, 'success');
          }
          resolve(buyerCoords);
        },
        () => {
          if (typeof mostrarToast === 'function') {
            mostrarToast('Não foi possível obter a localização GPS.', 'warning');
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }

  function getActiveTargetCoords() {
    if (!currentStore || currentStore.tipo_vendedor !== 'empresa') {
      return { lat: null, lon: null, label: null };
    }
    const lat = selectedBranch?.latitude ?? currentStore.latitude ?? null;
    const lon = selectedBranch?.longitude ?? currentStore.longitude ?? null;
    const label = selectedBranch
      ? `${selectedBranch.nome} · ${selectedBranch.endereco_completo || currentStore.localizacao}`
      : currentStore.endereco_completo || currentStore.nome;
    return {
      lat: lat !== null && Number.isFinite(Number(lat)) ? Number(lat) : null,
      lon: lon !== null && Number.isFinite(Number(lon)) ? Number(lon) : null,
      label,
    };
  }

  function mostrarErro(msg) {
    const stateCard = document.getElementById('store-state-card');
    const msgEl = document.getElementById('store-state-msg');
    const backBtn = document.getElementById('store-state-back');
    const mainCard = document.getElementById('store-main-card');
    if (mainCard) mainCard.classList.add('hidden');
    if (stateCard) stateCard.classList.remove('hidden');
    if (msgEl) msgEl.textContent = msg;
    if (backBtn) backBtn.classList.remove('hidden');
  }

  async function carregarLoja(id) {
    try {
      const qs = new URLSearchParams();
      if (buyerCoords) {
        qs.set('lat', String(buyerCoords.lat));
        qs.set('lon', String(buyerCoords.lon));
      }
      const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
      const loja = await apiCall('GET', `/vendedor/lojas/${encodeURIComponent(id)}${querySuffix}`);
      currentStore = loja;

      const filiais = Array.isArray(loja.filiais) ? loja.filiais : [];
      selectedBranch =
        loja.filial_principal ||
        filiais.find((b) => b.principal) ||
        filiais[0] ||
        null;

      document.title = `${loja.nome} — Perfil da Loja | ByClick`;
      document.getElementById('store-state-card')?.classList.add('hidden');
      document.getElementById('store-main-card')?.classList.remove('hidden');

      renderHeaderBanner(loja);
      renderCatalogSection(loja);
      renderLocationSection(loja);
      atualizarBotaoGeoHeader();
    } catch (erro) {
      mostrarErro(erro?.status === 404 ? 'Loja não encontrada.' : 'Não foi possível carregar os dados desta loja.');
    }
  }

  function renderHeaderBanner(loja) {
    const isEmpresa = loja.tipo_vendedor === 'empresa';
    const nomeEl = document.getElementById('lojaNome');
    const locEl = document.getElementById('lojaLocalizacao');
    const descEl = document.getElementById('lojaDescricao');
    const verifiedEl = document.getElementById('store-verified-icon');
    const avatarIcon = document.getElementById('store-avatar-icon');
    const avatarImg = document.getElementById('store-avatar-img');
    const hoursText = document.getElementById('store-hours-text');
    const ratingPill = document.getElementById('store-rating-pill');
    const typePill = document.getElementById('store-type-pill');
    const subnavText = document.getElementById('subnav-store-status-text');
    const whatsappBtn = document.getElementById('btn-whatsapp-store');
    const routeBtn = document.getElementById('btn-jump-route');

    if (nomeEl) nomeEl.textContent = loja.nome || 'Loja ByClick';
    if (verifiedEl) verifiedEl.classList.toggle('hidden', !loja.verificado);

    const mediaUrl = loja.logo_url || loja.foto_perfil_url;
    if (avatarImg && mediaUrl) {
      avatarImg.src = resolveMediaUrl(mediaUrl, '');
      avatarImg.alt = loja.nome || 'Loja';
      avatarImg.classList.remove('hidden');
      if (avatarIcon) avatarIcon.classList.add('hidden');
      avatarImg.onerror = () => {
        avatarImg.classList.add('hidden');
        if (avatarIcon) avatarIcon.classList.remove('hidden');
      };
    } else if (avatarIcon) {
      avatarIcon.textContent = isEmpresa ? 'storefront' : 'person';
      avatarIcon.classList.remove('hidden');
      if (avatarImg) avatarImg.classList.add('hidden');
    }

    const target = getActiveTargetCoords();
    let distText = loja.distancia_label || null;
    if (isEmpresa && buyerCoords && target.lat !== null && target.lon !== null) {
      const m = haversineMeters(buyerCoords.lat, buyerCoords.lon, target.lat, target.lon);
      distText = formatDistanceShort(m);
    }

    const regionLabel =
      (selectedBranch && [selectedBranch.municipio, selectedBranch.provincia].filter(Boolean).join(', ')) ||
      loja.localizacao ||
      'Angola';
    const roleLabel = isEmpresa ? 'Empresa Verificada' : 'Anunciante Particular';
    if (locEl) {
      locEl.textContent = [regionLabel, roleLabel, distText].filter(Boolean).join(' • ');
    }

    if (descEl) {
      if (loja.descricao) {
        descEl.textContent = loja.descricao;
        descEl.classList.remove('hidden');
      } else {
        descEl.classList.add('hidden');
      }
    }

    if (hoursText) {
      const h = selectedBranch?.horario_funcionamento || loja.horario_funcionamento || '08h00 – 20h00';
      hoursText.textContent = isEmpresa ? `Aberta • ${h}` : 'Atendimento ativo no chat';
    }

    if (ratingPill) {
      const avg = Number(loja.avaliacao_media || 0).toFixed(1);
      const totalAv = Number(loja.total_avaliacoes || 0);
      const vendas = Number(loja.total_vendas || 0);
      ratingPill.textContent =
        totalAv > 0
          ? `${avg} ★ (${totalAv} avaliações)`
          : vendas > 0
            ? `${avg} ★ (${vendas} negócios concluídos)`
            : `${avg} ★`;
    }

    if (typePill) {
      const totalBranches = Array.isArray(loja.filiais) ? loja.filiais.length : 0;
      typePill.textContent = isEmpresa
        ? totalBranches > 1
          ? `Empresa • ${totalBranches} filiais`
          : 'Loja Física'
        : 'Vendedor Individual';
    }

    if (subnavText) {
      subnavText.textContent = isEmpresa
        ? loja.verificado
          ? `Loja física verificada em ${regionLabel}`
          : `Loja registada em ${regionLabel}`
        : `Anunciante em ${regionLabel} · Morada protegida`;
    }

    if (whatsappBtn) {
      if (loja.whatsapp_url) {
        whatsappBtn.href = loja.whatsapp_url;
        whatsappBtn.classList.remove('hidden');
        whatsappBtn.classList.add('inline-flex');
      } else {
        whatsappBtn.classList.add('hidden');
      }
    }

    if (routeBtn) {
      const canRoute = Boolean(isEmpresa && target.lat !== null && target.lon !== null);
      routeBtn.classList.toggle('hidden', !canRoute);
      if (canRoute) routeBtn.classList.add('inline-flex');
    }
  }

  function renderCatalogSection(loja) {
    const ofertas = Array.isArray(loja.ofertas) ? loja.ofertas : [];
    const counts = {
      all: ofertas.length,
      produto: ofertas.filter((o) => o.tipo === 'produto').length,
      servico: ofertas.filter((o) => o.tipo === 'servico').length,
      imovel: ofertas.filter((o) => o.tipo === 'imovel').length,
    };

    const heading = document.getElementById('store-catalog-heading');
    if (heading) {
      heading.textContent =
        counts.imovel > 0
          ? 'Produtos, Serviços e Imóveis desta loja'
          : 'Produtos e Serviços desta loja';
    }

    document.querySelectorAll('.store-filter-btn').forEach((btn) => {
      const key = btn.dataset.filter;
      if (key === 'all') btn.textContent = `Todos (${counts.all})`;
      else if (key === 'produto') btn.textContent = `Produtos (${counts.produto})`;
      else if (key === 'servico') btn.textContent = `Serviços (${counts.servico})`;
      else if (key === 'imovel') {
        btn.textContent = `Imóveis (${counts.imovel})`;
        btn.classList.toggle('hidden', counts.imovel === 0);
      }

      const active = key === currentFilter;
      btn.classList.toggle('bg-light-primary', active);
      btn.classList.toggle('text-light-on-primary', active);
      btn.classList.toggle('text-light-on-surface-variant', !active);
    });

    const filtered =
      currentFilter === 'all' ? ofertas : ofertas.filter((o) => o.tipo === currentFilter);

    const grid = document.getElementById('lojaProdutosGrid');
    const emptyEl = document.getElementById('store-empty-catalog');
    if (!grid) return;

    grid.replaceChildren();
    if (!filtered.length) {
      if (emptyEl) emptyEl.classList.remove('hidden');
      return;
    }
    if (emptyEl) emptyEl.classList.add('hidden');

    for (const oferta of filtered) {
      const isServ = oferta.tipo === 'servico';
      const isImov = oferta.tipo === 'imovel';
      const detailUrl = isServ
        ? `../servico/?id=${Number(oferta.id)}`
        : isImov
          ? `../imovel/index.html?id=${Number(oferta.id)}`
          : `../produto/?id=${Number(oferta.id)}`;
      const fallbackImg = isServ
        ? '../images/landing/novidade_servico.jpg'
        : isImov
          ? '../images/landing/novidade_imovel.jpg'
          : '../images/landing/novidade_produto.jpg';
      const imgSrc = resolveMediaUrl(oferta.imagem_url, fallbackImg);
      const badgeLabel = isServ
        ? 'Serviço'
        : isImov
          ? `Imóvel • ${oferta.condicao || 'Venda'}`
          : `Produto • ${oferta.condicao || 'Novo'}`;
      const badgeClass = isServ
        ? 'bg-light-tertiary-container text-light-on-tertiary-container'
        : isImov
          ? 'bg-success-container text-on-success-container'
          : 'bg-light-surface border border-light-outline-variant text-light-on-surface';
      const priceText = `${isServ ? 'Desde ' : ''}${formatKz(oferta.preco)}`;
      const ctaLabel = isServ ? 'Ver serviço' : isImov ? 'Ver imóvel' : 'Ver detalhes';
      const faved = isFavorited(oferta.id, oferta.tipo);

      const card = document.createElement('article');
      card.className =
        'store-item rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col hover:border-light-primary transition-colors';
      card.dataset.kind = oferta.tipo;

      card.innerHTML = `
        <div class="relative aspect-[4/3] bg-light-surface-container overflow-hidden">
          <img src="${escHtml(imgSrc)}" alt="${escHtml(oferta.nome)}" loading="lazy" class="w-full h-full object-cover">
          <span class="absolute top-2.5 left-2.5 px-2 py-0.5 rounded font-label text-label-sm ${badgeClass}">${escHtml(badgeLabel)}</span>
          <button type="button" data-fav-id="${Number(oferta.id)}" data-fav-tipo="${escHtml(oferta.tipo)}" aria-label="Guardar ${escHtml(oferta.nome)} na Lista de interesse" class="fav-item-btn absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-light-surface border border-light-outline-variant flex items-center justify-center ${faved ? 'text-light-primary' : 'text-light-on-surface'} hover:text-light-primary transition-colors">
            <span class="material-symbols-outlined text-body-lg" ${faved ? 'style="font-variation-settings: \'FILL\' 1;"' : ''} aria-hidden="true">${faved ? 'favorite' : 'favorite_border'}</span>
          </button>
        </div>
        <div class="p-gutter-sm flex-1 flex flex-col gap-1.5">
          <h3 class="font-headline text-title-md text-light-on-surface line-clamp-2">${escHtml(oferta.nome)}</h3>
          <span class="font-mono text-mono-md text-light-primary tabular-nums">${escHtml(priceText)}</span>
          <span class="font-body text-body-sm text-light-on-surface-variant">${escHtml(oferta.modalidade_resumo || 'Contactar anunciante')}</span>
          <a href="${escHtml(detailUrl)}" class="mt-auto inline-flex items-center justify-center h-9 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface hover:border-light-primary transition-colors">
            ${escHtml(ctaLabel)}
          </a>
        </div>
      `;

      const imgEl = card.querySelector('img');
      if (imgEl) {
        imgEl.onerror = () => {
          imgEl.src = fallbackImg;
        };
      }

      const favBtn = card.querySelector('.fav-item-btn');
      favBtn?.addEventListener('click', () => {
        const added = toggleFavorite(oferta);
        const icon = favBtn.querySelector('.material-symbols-outlined');
        if (icon) {
          icon.textContent = added ? 'favorite' : 'favorite_border';
          icon.style.fontVariationSettings = added ? "'FILL' 1" : "'FILL' 0";
        }
        favBtn.classList.toggle('text-light-primary', added);
        favBtn.classList.toggle('text-light-on-surface', !added);
        if (typeof mostrarToast === 'function') {
          mostrarToast(
            added ? 'Adicionado à Lista de interesse.' : 'Removido da Lista de interesse.',
            'info'
          );
        }
      });

      grid.appendChild(card);
    }
  }

  function renderLocationSection(loja) {
    const isEmpresa = loja.tipo_vendedor === 'empresa';
    const target = getActiveTargetCoords();
    const hasCoords = isEmpresa && target.lat !== null && target.lon !== null;

    const heading = document.getElementById('store-loc-heading');
    const addrEl = document.getElementById('store-loc-address');
    const hoursEl = document.getElementById('store-loc-hours');
    const orgRow = document.getElementById('store-loc-org-row');
    const orgText = document.getElementById('store-loc-org-text');
    const branchPicker = document.getElementById('store-branch-picker');
    const branchSelect = document.getElementById('store-branch-select');
    const routeActions = document.getElementById('store-route-actions');
    const privacyBtn = document.getElementById('btn-privacy-chat');
    const mapWrap = document.getElementById('storeMapWrapper');
    const privacyWrap = document.getElementById('privacyLocationNotice');
    const mapPillText = document.getElementById('store-map-pill-text');
    const zoneLabel = document.getElementById('coverage-zone-label');

    if (heading) {
      heading.textContent = isEmpresa ? 'Localização Física da Loja' : 'Zona de Atuação do Anunciante';
    }

    if (addrEl) {
      addrEl.textContent = isEmpresa
        ? selectedBranch?.endereco_completo || loja.endereco_completo || loja.localizacao || 'Angola'
        : loja.privacidade_nota || 'Por privacidade, a morada residencial não é exposta publicamente.';
    }

    if (hoursEl) {
      const horario = selectedBranch?.horario_funcionamento || loja.horario_funcionamento || '08h00 – 20h00';
      hoursEl.textContent = isEmpresa ? `Horário de atendimento: ${horario}` : horario;
    }

    const filiais = Array.isArray(loja.filiais) ? loja.filiais : [];
    if (orgRow && orgText) {
      if (isEmpresa) {
        orgText.textContent =
          filiais.length > 1
            ? `${loja.nome} (${filiais.length} filiais ativas na plataforma)`
            : `${loja.nome} · Levantamento presencial disponível`;
      } else {
        orgText.textContent = `Zona principal: ${loja.localizacao || 'Luanda, Angola'}`;
      }
    }

    if (branchPicker && branchSelect) {
      if (isEmpresa && filiais.length > 1) {
        branchPicker.classList.remove('hidden');
        branchSelect.replaceChildren();
        filiais.forEach((b) => {
          const opt = document.createElement('option');
          opt.value = String(b.id);
          const distM =
            buyerCoords && b.latitude != null && b.longitude != null
              ? haversineMeters(buyerCoords.lat, buyerCoords.lon, Number(b.latitude), Number(b.longitude))
              : null;
          const distStr = distM !== null ? ` (${formatDistanceShort(distM)})` : '';
          opt.textContent = `${b.nome}${distStr}`;
          if (selectedBranch && Number(selectedBranch.id) === Number(b.id)) {
            opt.selected = true;
          }
          branchSelect.appendChild(opt);
        });
        branchSelect.onchange = () => {
          const chosen = filiais.find((b) => String(b.id) === branchSelect.value);
          if (chosen) {
            selectedBranch = chosen;
            resetarRotaLoja();
            renderHeaderBanner(loja);
            renderLocationSection(loja);
          }
        };
      } else {
        branchPicker.classList.add('hidden');
      }
    }

    if (!hasCoords) {
      stopRouteWatch();
      if (storeMap) {
        storeMap.remove();
        storeMap = null;
      }
      routeActions?.classList.add('hidden');
      mapWrap?.classList.add('hidden');
      document.getElementById('trace-store-map-btn')?.classList.add('hidden');
      privacyBtn?.classList.remove('hidden');
      privacyWrap?.classList.remove('hidden');
      privacyWrap?.classList.add('flex');
      if (zoneLabel) zoneLabel.textContent = loja.localizacao || 'Luanda';
      return;
    }

    privacyBtn?.classList.add('hidden');
    privacyWrap?.classList.add('hidden');
    privacyWrap?.classList.remove('flex');
    routeActions?.classList.remove('hidden');
    mapWrap?.classList.remove('hidden');
    const mapBtn = document.getElementById('trace-store-map-btn');
    if (mapBtn) {
      mapBtn.classList.remove('hidden');
      mapBtn.classList.add('inline-flex');
    }

    const distToTarget =
      buyerCoords && target.lat !== null && target.lon !== null
        ? haversineMeters(buyerCoords.lat, buyerCoords.lon, target.lat, target.lon)
        : null;
    if (mapPillText) {
      const distSuffix = distToTarget !== null ? ` • ${formatDistanceShort(distToTarget)}` : '';
      mapPillText.textContent = `${selectedBranch?.nome || loja.nome}${distSuffix}`;
    }

    syncStoreRouteButtonsUI();

    setTimeout(() => {
      if (typeof L === 'undefined') return;
      if (storeMap) {
        storeMap.remove();
        storeMap = null;
      }
      storeMap = L.map('storeMap').setView([target.lat, target.lon], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(storeMap);

      const storeIcon = L.divIcon({
        className: '',
        html: '<div class="byclick-pin-store"><span class="material-symbols-outlined" style="font-size:17px;">storefront</span></div>',
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

      storeMarker = L.marker([target.lat, target.lon], { icon: storeIcon })
        .addTo(storeMap)
        .bindPopup(`<b>${escHtml(selectedBranch?.nome || loja.nome)}</b><br>${escHtml(target.label || '')}`);

      const mapEl = document.getElementById('storeMap');
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-status', routeStatus);
      }

      if (buyerCoords) {
        atualizarMarcadorCompradorLoja(routeStatus !== 'active');
      }

      if (routeStatus === 'active' && buyerCoords) {
        desenharRotaLoja(target.lat, target.lon, currentRouteMode);
      }
    }, 120);
  }

  function atualizarMarcadorCompradorLoja(fitIfClose = false) {
    if (!storeMap || typeof L === 'undefined') return;
    if (buyerMarker) {
      storeMap.removeLayer(buyerMarker);
      buyerMarker = null;
    }
    if (!buyerCoords) return;

    const buyerIcon = L.divIcon({
      className: '',
      html: '<div class="byclick-pin-buyer" title="A sua localização"></div>',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });
    buyerMarker = L.marker([buyerCoords.lat, buyerCoords.lon], { icon: buyerIcon })
      .addTo(storeMap)
      .bindPopup(`<b>Você</b><br>${escHtml(buyerCoords.label || 'Sua localização')}`);

    if (fitIfClose) {
      const target = getActiveTargetCoords();
      if (target.lat !== null && target.lon !== null) {
        const dist = haversineMeters(buyerCoords.lat, buyerCoords.lon, target.lat, target.lon);
        if (dist !== null && dist <= MAX_ROUTE_RANGE_METERS) {
          const bounds = L.latLngBounds([
            [buyerCoords.lat, buyerCoords.lon],
            [target.lat, target.lon],
          ]);
          storeMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 16 });
        }
      }
    }
  }

  function clearRouteLayers() {
    if (!storeMap) return;
    if (routeCasingPolyline) {
      storeMap.removeLayer(routeCasingPolyline);
      routeCasingPolyline = null;
    }
    if (routePolyline) {
      storeMap.removeLayer(routePolyline);
      routePolyline = null;
    }
  }

  function stopRouteWatch() {
    if (routeWatchId !== null && navigator.geolocation?.clearWatch) {
      navigator.geolocation.clearWatch(routeWatchId);
      routeWatchId = null;
    }
  }

  function startRouteWatch() {
    if (!navigator.geolocation?.watchPosition || routeWatchId !== null) return;
    routeWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (routeStatus !== 'active') return;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        const prev = buyerCoords;
        buyerCoords = {
          lat,
          lon,
          label: prev?.label || 'Sua localização',
        };
        localStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(buyerCoords));
        atualizarBotaoGeoHeader();
        if (currentStore) renderHeaderBanner(currentStore);
        atualizarMarcadorCompradorLoja(false);

        const target = getActiveTargetCoords();
        if (target.lat === null || target.lon === null) return;
        const meters = haversineMeters(lat, lon, target.lat, target.lon);
        if (meters !== null && meters <= ARRIVAL_THRESHOLD_METERS) {
          concluirChegadaLoja(target.label || currentStore?.nome || 'Loja');
          return;
        }
        const moved = prev ? haversineMeters(prev.lat, prev.lon, lat, lon) : 999;
        if (moved !== null && moved >= 15) {
          desenharRotaLoja(target.lat, target.lon, currentRouteMode);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  }

  function syncStoreRouteButtonsUI() {
    const isActive = routeStatus === 'active';
    const isArrived = routeStatus === 'arrived';

    const mainBtn = document.getElementById('trace-store-route');
    if (mainBtn) {
      const iconEl = mainBtn.querySelector('.material-symbols-outlined');
      const labelEl = mainBtn.querySelector('span:last-child');
      if (iconEl) iconEl.textContent = isActive ? 'close' : 'near_me';
      if (labelEl) labelEl.textContent = isActive ? 'Desativar rota' : 'Traçar rota até à loja';
      mainBtn.classList.toggle('bg-light-error', isActive);
      mainBtn.classList.toggle('text-light-on-error', isActive);
      mainBtn.classList.toggle('bg-light-primary', !isActive);
      mainBtn.classList.toggle('text-light-on-primary', !isActive);
      mainBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    const mapBtn = document.getElementById('trace-store-map-btn');
    if (mapBtn) {
      const iconEl = mapBtn.querySelector('.material-symbols-outlined');
      const labelEl = mapBtn.querySelector('span:last-child');
      if (iconEl) {
        iconEl.textContent = isActive ? 'close' : 'directions';
        iconEl.classList.toggle('text-light-error', isActive);
        iconEl.classList.toggle('text-light-primary', !isActive);
      }
      if (labelEl) labelEl.textContent = isActive ? 'Desativar rota' : 'Traçar rota';
      mapBtn.classList.toggle('border-light-error', isActive);
      mapBtn.classList.toggle('text-light-error', isActive);
      mapBtn.classList.toggle('border-light-outline-variant', !isActive);
      mapBtn.classList.toggle('text-light-on-surface', !isActive);
      mapBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    const arrivalBanner = document.getElementById('store-arrival-banner');
    const arrivalDetail = document.getElementById('store-arrival-detail');
    if (arrivalBanner) {
      arrivalBanner.classList.toggle('hidden', !isArrived);
      arrivalBanner.classList.toggle('flex', isArrived);
      if (isArrived && arrivalDetail) {
        arrivalDetail.textContent = routeArrivedName
          ? `Destino alcançado: ${routeArrivedName}. A rota foi encerrada.`
          : 'A rota foi encerrada.';
      }
    }
  }

  function resetarRotaLoja() {
    routeRequestSeq++;
    stopRouteWatch();
    clearRouteLayers();
    routeStatus = 'idle';
    routeArrivedName = null;
    const mapEl = document.getElementById('storeMap');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'idle');
    }
    const summaryEl = document.getElementById('store-route-summary');
    if (summaryEl) {
      summaryEl.textContent = '';
      summaryEl.classList.add('hidden');
    }
    syncStoreRouteButtonsUI();
  }

  function desativarRotaLoja() {
    routeRequestSeq++;
    stopRouteWatch();
    clearRouteLayers();
    routeStatus = 'cancelled';
    routeArrivedName = null;
    const mapEl = document.getElementById('storeMap');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'cancelled');
    }
    const summaryEl = document.getElementById('store-route-summary');
    if (summaryEl) {
      summaryEl.textContent = '';
      summaryEl.classList.add('hidden');
    }
    syncStoreRouteButtonsUI();
  }

  function concluirChegadaLoja(storeName) {
    routeRequestSeq++;
    stopRouteWatch();
    clearRouteLayers();
    routeStatus = 'arrived';
    routeArrivedName = storeName || currentStore?.nome || 'Loja';
    const mapEl = document.getElementById('storeMap');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'arrived');
    }
    const summaryEl = document.getElementById('store-route-summary');
    if (summaryEl) {
      summaryEl.textContent = '';
      summaryEl.classList.add('hidden');
    }
    syncStoreRouteButtonsUI();
    if (typeof mostrarToast === 'function') {
      mostrarToast(ARRIVAL_MESSAGE, 'success', 5000);
    }
  }

  async function toggleRotaLoja() {
    if (routeStatus === 'active') {
      desativarRotaLoja();
      return;
    }
    const target = getActiveTargetCoords();
    if (target.lat === null || target.lon === null) return;
    if (!buyerCoords) {
      const detected = await ativarGeolocalizacao();
      if (!detected) return;
    }
    await desenharRotaLoja(target.lat, target.lon, currentRouteMode);
  }

  function syncRouteModeButtons() {
    const drv = document.getElementById('btn-route-driving');
    const wlk = document.getElementById('btn-route-walking');
    if (drv) {
      drv.classList.toggle('bg-light-primary', currentRouteMode === 'driving');
      drv.classList.toggle('text-light-on-primary', currentRouteMode === 'driving');
      drv.classList.toggle('text-light-on-surface-variant', currentRouteMode !== 'driving');
    }
    if (wlk) {
      wlk.classList.toggle('bg-light-primary', currentRouteMode === 'walking');
      wlk.classList.toggle('text-light-on-primary', currentRouteMode === 'walking');
      wlk.classList.toggle('text-light-on-surface-variant', currentRouteMode !== 'walking');
    }
  }

  async function desenharRotaLoja(sLat, sLon, mode = 'driving') {
    if (!storeMap) return;
    const summaryEl = document.getElementById('store-route-summary');
    const mapEl = document.getElementById('storeMap');

    if (!buyerCoords) {
      if (summaryEl) {
        summaryEl.textContent = 'Ative a sua localização para traçar a rota (alcance de 200 m a 2,5 km).';
        summaryEl.classList.remove('hidden');
      }
      return;
    }

    const meters = haversineMeters(buyerCoords.lat, buyerCoords.lon, sLat, sLon);
    atualizarMarcadorCompradorLoja(false);

    if (meters !== null && meters <= ARRIVAL_THRESHOLD_METERS) {
      const target = getActiveTargetCoords();
      concluirChegadaLoja(target.label || currentStore?.nome || 'Loja');
      return;
    }

    if (meters !== null && meters > MAX_ROUTE_RANGE_METERS) {
      stopRouteWatch();
      clearRouteLayers();
      routeStatus = 'idle';
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-status', 'idle');
      }
      syncStoreRouteButtonsUI();
      if (summaryEl) {
        summaryEl.textContent = `Esta loja está a ${formatDistanceShort(meters)} — fora do raio de rota direta (200 m a 2,5 km). Combine envio pelo chat ou WhatsApp.`;
        summaryEl.classList.remove('hidden');
      }
      const bounds = L.latLngBounds([[buyerCoords.lat, buyerCoords.lon], [sLat, sLon]]);
      storeMap.fitBounds(bounds, { padding: [32, 32] });
      return;
    }

    routeStatus = 'active';
    routeArrivedName = null;
    syncStoreRouteButtonsUI();
    startRouteWatch();
    if (mapEl) {
      mapEl.setAttribute('data-route-status', 'active');
    }

    const reqId = ++routeRequestSeq;
    try {
      const resp = await apiCall(
        'GET',
        `/rotas?fromLat=${encodeURIComponent(buyerCoords.lat)}&fromLon=${encodeURIComponent(buyerCoords.lon)}&toLat=${encodeURIComponent(sLat)}&toLon=${encodeURIComponent(sLon)}&mode=${encodeURIComponent(mode)}&radiusMeters=${MAX_ROUTE_RANGE_METERS}`
      );
      if (reqId !== routeRequestSeq || !storeMap || routeStatus !== 'active') return;

      clearRouteLayers();

      const coords =
        Array.isArray(resp?.coordinates) && resp.coordinates.length >= 2
          ? resp.coordinates
          : [[buyerCoords.lat, buyerCoords.lon], [sLat, sLon]];

      routeCasingPolyline = L.polyline(coords, {
        color: '#ffffff',
        weight: 8,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(storeMap);

      routePolyline = L.polyline(coords, {
        color: mode === 'walking' ? '#005D90' : '#A13303',
        weight: 5,
        opacity: 0.95,
        dashArray: mode === 'walking' ? '8 8' : null,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(storeMap);

      if (mapEl) {
        mapEl.setAttribute('data-route-points', String(coords.length));
        mapEl.setAttribute('data-route-mode', mode);
        mapEl.setAttribute('data-route-status', 'active');
      }

      storeMap.fitBounds(routePolyline.getBounds(), { padding: [36, 36] });

      if (summaryEl) {
        const distM = Number(resp?.distanceMeters || meters || 0);
        const mins = Math.max(1, Math.round(Number(resp?.durationSeconds || 60) / 60));
        const modeTxt = mode === 'walking' ? 'A pé' : 'De carro';
        const roadTxt = resp?.mainRoad ? ` via ${resp.mainRoad}` : '';
        const distStr = distM < 1000 ? `${Math.round(distM)} m` : `${(distM / 1000).toFixed(1).replace('.', ',')} km`;
        summaryEl.textContent = `${modeTxt}: ${distStr} • ~${mins} min${roadTxt}`;
        summaryEl.classList.remove('hidden');
      }
    } catch (_) {
      if (reqId !== routeRequestSeq || !storeMap || routeStatus !== 'active') return;
      clearRouteLayers();
      const fallbackCoords = [[buyerCoords.lat, buyerCoords.lon], [sLat, sLon]];
      routePolyline = L.polyline(fallbackCoords, { color: '#A13303', weight: 4, dashArray: '6 6' }).addTo(storeMap);
      if (mapEl) {
        mapEl.setAttribute('data-route-points', String(fallbackCoords.length));
        mapEl.setAttribute('data-route-status', 'active');
      }
      storeMap.fitBounds(routePolyline.getBounds(), { padding: [36, 36] });
    }
  }

  function openChatModal() {
    if (!currentStore) return;
    const modal = document.getElementById('store-chat-modal');
    const title = document.getElementById('chat-modal-title');
    const guestFields = document.getElementById('store-chat-guest-fields');
    const feedback = document.getElementById('chat-feedback');
    const msgInput = document.getElementById('store-chat-message');

    if (title) title.textContent = `Conversar com ${currentStore.nome}`;
    if (feedback) {
      feedback.classList.add('hidden');
      feedback.innerHTML = '';
    }
    if (guestFields) {
      const isAuth = typeof estaAutenticado === 'function' && estaAutenticado();
      guestFields.classList.toggle('hidden', isAuth);
    }
    if (msgInput && !msgInput.value.trim()) {
      msgInput.value = `Olá ${currentStore.nome}! Gostaria de obter mais informações sobre os vossos anúncios na ByClick.`;
    }
    if (modal) {
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }
  }

  function closeChatModal() {
    const modal = document.getElementById('store-chat-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  function bindGlobalHandlers() {
    document.getElementById('header-geo-btn')?.addEventListener('click', ativarGeolocalizacao);
    document.getElementById('mobile-geo-btn')?.addEventListener('click', ativarGeolocalizacao);

    document.getElementById('header-messages-btn')?.addEventListener('click', () => {
      if (typeof estaAutenticado === 'function' && estaAutenticado()) {
        window.location.href = resolveUserMessagesUrl();
      } else {
        openChatModal();
      }
    });

    document.querySelectorAll('.store-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFilter = btn.dataset.filter || 'all';
        if (currentStore) renderCatalogSection(currentStore);
      });
    });

    document.getElementById('btn-chat-store')?.addEventListener('click', openChatModal);
    document.getElementById('btn-privacy-chat')?.addEventListener('click', openChatModal);
    document.getElementById('close-chat-modal')?.addEventListener('click', closeChatModal);
    document.getElementById('store-chat-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'store-chat-modal') closeChatModal();
    });
    document.addEventListener('keydown', (e) => {
      const modal = document.getElementById('store-chat-modal');
      if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
        closeChatModal();
      }
    });

    document.getElementById('btn-route-driving')?.addEventListener('click', () => {
      currentRouteMode = 'driving';
      syncRouteModeButtons();
      if (routeStatus === 'active') {
        const target = getActiveTargetCoords();
        if (target.lat !== null && target.lon !== null) desenharRotaLoja(target.lat, target.lon, 'driving');
      }
    });

    document.getElementById('btn-route-walking')?.addEventListener('click', () => {
      currentRouteMode = 'walking';
      syncRouteModeButtons();
      if (routeStatus === 'active') {
        const target = getActiveTargetCoords();
        if (target.lat !== null && target.lon !== null) desenharRotaLoja(target.lat, target.lon, 'walking');
      }
    });

    document.getElementById('trace-store-route')?.addEventListener('click', toggleRotaLoja);
    document.getElementById('trace-store-map-btn')?.addEventListener('click', toggleRotaLoja);
    document.getElementById('btn-dismiss-store-arrival')?.addEventListener('click', resetarRotaLoja);

    document.getElementById('store-chat-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentStore) return;
      const msgEl = document.getElementById('store-chat-message');
      const phoneEl = document.getElementById('store-chat-phone');
      const btn = document.getElementById('send-chat-btn');
      const feedback = document.getElementById('chat-feedback');
      const mensagem = msgEl?.value?.trim();
      if (!mensagem) return;

      if (btn) btn.disabled = true;
      try {
        const resp = await apiCall('POST', `/vendedor/lojas/${currentStore.id}/contacto`, {
          mensagem,
          telefone: phoneEl?.value?.trim() || undefined,
        });
        const okMsg = resp?.mensagem || 'Mensagem enviada! A loja responderá no chat interno da ByClick.';
        if (feedback) {
          if (resp?.conversa_id) {
            const chatHref = `../paineis/painel_comprador/painel_comprador.html?view=mensagens&conversa_id=${encodeURIComponent(String(resp.conversa_id))}`;
            feedback.innerHTML = `<span>${escHtml(okMsg)}</span> <a href="${chatHref}" class="inline-flex items-center gap-1 ml-1 font-label underline text-light-primary hover:opacity-80">Abrir em Minhas Mensagens</a>`;
          } else {
            feedback.textContent = okMsg;
          }
          feedback.classList.remove('hidden');
        }
        if (typeof mostrarToast === 'function') mostrarToast(okMsg, 'success');
      } catch (err) {
        if (typeof mostrarToast === 'function') {
          mostrarToast(err?.message || 'Erro ao enviar mensagem para a loja.', 'error');
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    routeStatus = 'idle';
    routeArrivedName = null;
    initMobileMenu();
    atualizarBadgeFavoritos();
    atualizarBotaoGeoHeader();
    bindGlobalHandlers();
    await atualizarNavbarAuth();

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (!/^\d+$/.test(id || '')) {
      mostrarErro('Loja não encontrada.');
      return;
    }

    await carregarLoja(id);
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      resetarRotaLoja();
    }
  });

  window.addEventListener('beforeunload', () => {
    stopRouteWatch();
    routeStatus = 'idle';
  });
})();
