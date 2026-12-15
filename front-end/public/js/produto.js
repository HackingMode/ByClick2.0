/**
 * Detalhes do Produto — ByClick Angola (Modelo de Intermediação)
 * Adapta dinamicamente para Vendedor Individual vs Empresa (com filiais),
 * cenários A/B/C (entrega, recolha em ponto de encontro, ambos),
 * rota real pelas estradas (200 m – 2,5 km) apenas para lojas físicas,
 * e solicitação direta via API /produtos/:id/contacto.
 */

(function () {
  const FAVORITOS_KEY = 'byclick_favoritos';
  const COORDS_STORAGE_KEY = 'byclick_user_coords';
  const MAX_ROUTE_RANGE_METERS = 2500;
  const ARRIVAL_THRESHOLD_METERS = 20;
  const ARRIVAL_MESSAGE = 'Chegou ao seu destino!!';

  let currentProduct = null;
  let selectedBranch = null;
  let galleryUrls = [];
  let currentImgIndex = 0;
  let buyerCoords = loadStoredBuyerCoords();
  let storeMap = null;
  let storeMarker = null;
  let buyerMarker = null;
  let routePolyline = null;
  let routeCasingPolyline = null;
  let routeCalloutMarker = null;
  let currentRouteMode = 'driving';
  let routeStatus = 'idle'; // 'idle' | 'active' | 'cancelled' | 'arrived'
  let routeArrivedStoreName = null;
  let routeWatchId = null;
  let routeRequestSeq = 0;
  let lastRoadRouteSummary = null;
  let routeModeEtas = { driving: null, walking: null };
  let activeModalType = 'chat';

  document.addEventListener('DOMContentLoaded', async () => {
    routeStatus = 'idle';
    routeArrivedStoreName = null;
    initMobileMenu();
    atualizarNavbarAuth();
    atualizarBadgeFavoritos();
    atualizarBotaoGeoHeader();
    bindGlobalHandlers();

    const params = new URLSearchParams(window.location.search);
    const produtoId = params.get('id');

    if (!produtoId || !/^\d+$/.test(produtoId)) {
      mostrarErro('Produto não encontrado.');
      return;
    }

    await carregarProduto(produtoId);
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      resetarRotaCompletamente();
    }
  });

  window.addEventListener('beforeunload', () => {
    stopRouteWatch();
    routeStatus = 'idle';
  });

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

  function haversineKm(lat1, lon1, lat2, lon2) {
    const aLat = Number(lat1);
    const aLon = Number(lon1);
    const bLat = Number(lat2);
    const bLon = Number(lon2);
    if (![aLat, aLon, bLat, bLon].every(Number.isFinite)) return null;
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLon = toRad(bLon - aLon);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
    return R * (2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
  }

  function formatDistanceShort(meters) {
    return meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
  }

  function getActiveTargetCoords() {
    if (!currentProduct) return { lat: null, lon: null, label: null };
    const isEmpresa = currentProduct.vendedor_tipo === 'empresa';
    if (!isEmpresa) return { lat: null, lon: null, label: null };
    const lat = selectedBranch?.latitude ?? currentProduct.vendedor_latitude ?? null;
    const lon = selectedBranch?.longitude ?? currentProduct.vendedor_longitude ?? null;
    const label = selectedBranch
      ? `${selectedBranch.nome_loja} · ${selectedBranch.endereco}`
      : currentProduct.localizacao || currentProduct.vendedor_nome || 'Loja ByClick';
    return {
      lat: lat !== null && Number.isFinite(Number(lat)) ? Number(lat) : null,
      lon: lon !== null && Number.isFinite(Number(lon)) ? Number(lon) : null,
      label,
    };
  }

  function checkStoreProximity(sLat, sLon) {
    if (!buyerCoords) {
      return { known: false, allowed: true, distanceMeters: null, formattedDistance: null };
    }
    const km = haversineKm(buyerCoords.lat, buyerCoords.lon, sLat, sLon);
    if (km === null) {
      return { known: false, allowed: false, distanceMeters: null, formattedDistance: null };
    }
    const distanceMeters = Math.max(0, Math.round(km * 1000));
    return {
      known: true,
      allowed: distanceMeters <= MAX_ROUTE_RANGE_METERS,
      distanceMeters,
      formattedDistance: formatDistanceShort(distanceMeters),
    };
  }

  function calcularEstimativaRota(bCoords, sLat, sLon, mode = currentRouteMode) {
    if (!bCoords) return null;
    const km = haversineKm(bCoords.lat, bCoords.lon, sLat, sLon);
    if (km === null) return null;
    const meters = Math.max(10, Math.round(km * 1000));
    const formatted = formatDistanceShort(meters);
    const speedMPerMin = mode === 'walking' ? 75 : 450;
    const mins = Math.max(1, Math.round(meters / speedMPerMin));
    const modeLabel = mode === 'walking' ? 'A pé' : 'De carro';
    return { meters, formatted, mins, label: `${modeLabel}: ${formatted} • ~${mins} min` };
  }

  function formatKz(valor) {
    const n = Math.round(Number(valor || 0));
    return `Kz ${(Number.isFinite(n) ? n : 0).toLocaleString('pt-AO')}`;
  }

  function normalizarUrlWhatsapp(telefone, produtoNome, vendedorNome) {
    const digits = String(telefone || '').replace(/\D/g, '').replace(/^00/, '');
    if (!digits) return null;
    const full = digits.length === 9 ? `244${digits}` : digits;
    if (full.length < 9) return null;
    const text = `Olá${vendedorNome ? ` ${vendedorNome}` : ''}! Vi "${produtoNome || 'este produto'}" na ByClick e gostaria de combinar a aquisição.`;
    return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
  }

  function resolveCenario(p) {
    if (p.cenario_aquisicao === 'A' || p.cenario_aquisicao === 'B' || p.cenario_aquisicao === 'C') {
      return p.cenario_aquisicao;
    }
    const ent = Boolean(p.entrega_disponivel);
    const rec = p.recolha_disponivel !== false;
    if (ent && rec) return 'C';
    if (ent) return 'A';
    return 'B';
  }

  function initMobileMenu() {
    const btn = document.getElementById('btnMobileMenu');
    const menu = document.getElementById('mobileMenu');
    const icon = document.getElementById('mobileMenuIcon');
    if (!btn || !menu) return;

    const setOpen = (open) => {
      menu.classList.toggle('hidden', !open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (icon) icon.textContent = open ? 'close' : 'menu';
    };

    btn.addEventListener('click', () => setOpen(menu.classList.contains('hidden')));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        closeModal();
      }
    });
  }

  function atualizarNavbarAuth() {
    const loggedIn = typeof estaAutenticado === 'function' && estaAutenticado();
    const loginBtn = document.getElementById('btnLogin');
    const cadastroBtn = document.getElementById('btnCadastro');
    const painelBtn = document.getElementById('btnPainel');
    const mobileAuthRow = document.getElementById('mobileAuthRow');

    if (loggedIn) {
      if (loginBtn) loginBtn.style.display = 'none';
      if (cadastroBtn) cadastroBtn.style.display = 'none';
      if (mobileAuthRow) mobileAuthRow.classList.add('hidden');
      if (painelBtn) {
        painelBtn.style.display = 'inline-flex';
        let userData = {};
        try {
          userData = JSON.parse(localStorage.getItem('usuario') || '{}');
        } catch (_) {}
        painelBtn.href =
          typeof resolverUrlPainelUsuario === 'function'
            ? resolverUrlPainelUsuario(userData, '../paineis/')
            : '../paineis/painel_comprador/painel_comprador.html';
        const initialsEl = document.getElementById('headerUserInitials');
        if (initialsEl && userData?.nome_completo) {
          initialsEl.textContent = String(userData.nome_completo)
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0] || '')
            .join('')
            .toUpperCase();
        }
      }
    }
  }

  function getFavoritos() {
    try {
      const list = JSON.parse(localStorage.getItem(FAVORITOS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function setFavoritos(list) {
    localStorage.setItem(FAVORITOS_KEY, JSON.stringify(list));
    atualizarBadgeFavoritos();
  }

  function isProdutoFavorito(produtoId) {
    const list = getFavoritos();
    return list.some(
      (item) => String(item?.id) === String(produtoId) && (!item?.tipo || item.tipo === 'produto')
    );
  }

  function atualizarBadgeFavoritos() {
    const badge = document.getElementById('header-fav-count');
    if (!badge) return;
    const count = getFavoritos().length;
    badge.textContent = String(count);
  }

  function atualizarBotaoGeoHeader() {
    const lbl = document.getElementById('header-geo-label');
    const mobileLbl = document.getElementById('mobile-geo-label');
    const text = buyerCoords?.label ? `${buyerCoords.label} • 2,5 km` : 'Ativar localização · Angola';
    if (lbl) lbl.textContent = text;
    if (mobileLbl) mobileLbl.textContent = buyerCoords?.label ? `Local: ${buyerCoords.label}` : 'Ativar localização em tempo real';
  }

  async function detectarLocalizacaoAtual() {
    if (!navigator.geolocation) {
      if (typeof mostrarToast === 'function') mostrarToast('Geolocalização não disponível neste navegador.', 'warning');
      return null;
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lon = Number(pos.coords.longitude.toFixed(6));
          let label = 'Sua localização';
          let provincia = 'Luanda';
          let municipio = 'Luanda';
          try {
            const rev = await apiCall('GET', `/localidades/reverse?lat=${lat}&lon=${lon}`);
            if (rev?.provincia) provincia = rev.provincia;
            if (rev?.municipio) municipio = rev.municipio;
            label = [rev?.municipio, rev?.provincia].filter(Boolean).join(', ') || label;
          } catch (_) {}
          buyerCoords = { lat, lon, provincia, municipio, label };
          lastRoadRouteSummary = null;
          routeModeEtas = { driving: null, walking: null };
          localStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(buyerCoords));
          atualizarBotaoGeoHeader();
          atualizarMarcadorCompradorNoMapa(routeStatus !== 'active');
          atualizarDistanciaERotaUI();
          const target = getActiveTargetCoords();
          if (routeStatus === 'active' && storeMap && currentProduct?.vendedor_tipo === 'empresa' && target.lat && target.lon) {
            const prox = checkStoreProximity(target.lat, target.lon);
            if (prox.known && prox.distanceMeters !== null && prox.distanceMeters <= ARRIVAL_THRESHOLD_METERS) {
              concluirChegadaRota(target.label || currentProduct.vendedor_nome || 'Loja');
            } else {
              desenharRotaLeaflet(target.lat, target.lon, currentRouteMode);
            }
          }
          resolve(buyerCoords);
        },
        () => {
          if (typeof mostrarToast === 'function') {
            mostrarToast('Ative a permissão de localização para calcular a distância exata.', 'info');
          }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 7000 }
      );
    });
  }

  function bindGlobalHandlers() {
    document.getElementById('header-geo-btn')?.addEventListener('click', detectarLocalizacaoAtual);
    document.getElementById('mobile-geo-btn')?.addEventListener('click', detectarLocalizacaoAtual);
    document.getElementById('header-messages-btn')?.addEventListener('click', () => {
      if (currentProduct) openActionModal('chat');
    });

    document.querySelectorAll('.detail-tab').forEach((tab) => {
      tab.addEventListener('click', () => activateTab(tab.dataset.tabTarget));
    });

    document.getElementById('btnJumpReviews')?.addEventListener('click', () => {
      activateTab('tab-reviews');
      document.getElementById('tab-reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.querySelectorAll('.route-mode-btn[data-route-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.routeMode === 'walking' ? 'walking' : 'driving';
        if (currentRouteMode === nextMode && routeStatus === 'active' && routePolyline) return;
        currentRouteMode = nextMode;
        lastRoadRouteSummary = null;
        syncRouteModeButtons();
        if (routeStatus === 'active') {
          ativarRotaNoMapa();
        }
      });
    });

    document.getElementById('btn-dismiss-produto-arrival')?.addEventListener('click', () => {
      resetarRotaCompletamente();
    });

    document.getElementById('close-modal-btn')?.addEventListener('click', closeModal);
    document.getElementById('action-modal')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeModal();
    });
    document.getElementById('action-modal-form')?.addEventListener('submit', handleActionModalSubmit);
  }

  function syncRouteModeButtons() {
    document.querySelectorAll('.route-mode-btn[data-route-mode]').forEach((btn) => {
      const m = btn.dataset.routeMode === 'walking' ? 'walking' : 'driving';
      const active = m === currentRouteMode;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('bg-light-primary', active);
      btn.classList.toggle('text-light-on-primary', active);
      btn.classList.toggle('text-light-on-surface-variant', !active);
      btn.classList.toggle('hover:text-light-on-surface', !active);
      const labelSpan = btn.querySelector('span:last-child');
      if (labelSpan) {
        const base = m === 'walking' ? 'A pé' : 'Carro';
        const eta = routeModeEtas[m];
        labelSpan.textContent = eta ? `${base} · ${eta}` : base;
      }
    });
  }

  function activateTab(targetId) {
    document.querySelectorAll('.detail-tab').forEach((t) => {
      const active = t.dataset.tabTarget === targetId;
      t.setAttribute('aria-selected', active ? 'true' : 'false');
      t.classList.toggle('border-light-primary', active);
      t.classList.toggle('text-light-primary', active);
      t.classList.toggle('border-transparent', !active);
      t.classList.toggle('text-light-on-surface-variant', !active);
    });
    document.querySelectorAll('.detail-panel').forEach((p) => {
      const show = p.id === targetId;
      p.classList.toggle('hidden', !show);
      p.classList.toggle('flex', show);
    });
  }

  async function carregarProduto(id) {
    const loading = document.getElementById('loadingState');
    const content = document.getElementById('productContent');

    try {
      const geoQs = buyerCoords
        ? `?lat=${encodeURIComponent(buyerCoords.lat)}&lon=${encodeURIComponent(buyerCoords.lon)}`
        : '';
      const produto = await apiCall('GET', `/produtos/${id}${geoQs}`);
      currentProduct = produto;
      selectedBranch = null;
      if (produto.vendedor_tipo === 'empresa' && Array.isArray(produto.lojas_disponiveis) && produto.lojas_disponiveis.length > 0) {
        selectedBranch =
          produto.lojas_disponiveis.find((b) => Number(b.loja_id) === Number(produto.loja_principal_id)) ||
          produto.lojas_disponiveis[0];
      }
      if (loading) loading.classList.add('hidden');
      if (content) {
        content.classList.remove('hidden');
        content.classList.add('flex');
      }
      renderizarProduto(produto);
      await carregarAvaliacoes(produto.id, produto.vendedor_id);
    } catch (erro) {
      console.error('Erro ao carregar produto:', erro);
      if (content) content.classList.add('hidden');
      mostrarErro(
        erro?.status === 404
          ? 'Produto não encontrado.'
          : 'Não foi possível carregar o produto. Tente novamente.'
      );
    }
  }

  function renderizarProduto(p) {
    const isEmpresa = p.vendedor_tipo === 'empresa';
    const condicaoLabel = String(p.condicao || 'novo').toLowerCase() === 'usado' ? 'Usado' : 'Novo';
    const estadoDisp = p.estado_disponibilidade || 'disponivel';
    const activeStock = selectedBranch ? Number(selectedBranch.stock ?? 0) : Number(p.stock ?? 0);
    const activePrice =
      selectedBranch && Number(selectedBranch.preco) > 0
        ? Number(selectedBranch.preco)
        : Number(p.preco_promocional && p.preco_promocional < p.preco ? p.preco_promocional : p.preco || 0);
    const precoBase = Number(p.preco || activePrice || 0);
    const temDesconto = activePrice > 0 && activePrice < precoBase;
    const descontoPct = temDesconto ? Math.round(((precoBase - activePrice) / precoBase) * 100) : null;

    // Document title & breadcrumb
    document.title = `${p.nome} — ByClick`;
    setText('[data-product-title]', p.nome || 'Produto');
    setText('[data-product-name]', p.nome || 'Produto');
    setText('#listing-id-label', `ID #BC-${Number(p.id)}`);

    const catNome = p.categoria_nome || 'Produtos';
    const breadCategory = document.getElementById('breadCategory');
    if (breadCategory) {
      breadCategory.textContent = catNome;
      breadCategory.href = `../vitrine/?tipo=produto&q=${encodeURIComponent(catNome)}`;
    }

    const catCondEl = document.getElementById('productCategoryConditionBadge');
    if (catCondEl) {
      catCondEl.textContent = `${catNome.toUpperCase()} • ${condicaoLabel.toUpperCase()}`;
    }

    // Condition & Stock badges on gallery
    const condBadgeText = document.getElementById('conditionBadgeText');
    const condDot = document.getElementById('conditionDot');
    if (condBadgeText) condBadgeText.textContent = condicaoLabel;
    if (condDot) {
      condDot.classList.toggle('bg-success', condicaoLabel === 'Novo');
      condDot.classList.toggle('bg-accent-ochre', condicaoLabel !== 'Novo');
    }

    const stockHeroPill = document.getElementById('stockHeroPill');
    const availabilityText = document.getElementById('availabilityStatusText');
    let availLabel = 'Disponível';
    if (estadoDisp === 'esgotado' || (estadoDisp === 'disponivel' && activeStock <= 0)) {
      availLabel = 'Esgotado';
    } else if (estadoDisp === 'sob_consulta') {
      availLabel = activeStock > 0 ? `Sob consulta • ${activeStock} un.` : 'Sob consulta';
    } else if (activeStock > 0) {
      availLabel = `${activeStock} disponíve${activeStock === 1 ? 'l' : 'is'}`;
    }
    if (stockHeroPill) stockHeroPill.textContent = availLabel;
    if (availabilityText) {
      availabilityText.textContent =
        estadoDisp === 'esgotado'
          ? 'Esgotado'
          : estadoDisp === 'sob_consulta'
            ? 'Disponibilidade sob consulta'
            : activeStock > 0
              ? `Disponível • ${activeStock} unidade${activeStock === 1 ? '' : 's'}`
              : 'Disponível';
      availabilityText.classList.toggle('text-light-error', estadoDisp === 'esgotado');
      availabilityText.classList.toggle('text-accent-ochre', estadoDisp === 'sob_consulta');
      availabilityText.classList.toggle('text-success', estadoDisp === 'disponivel');
    }

    // Subtitle & Full Description
    const desc = String(p.descricao || 'Produto anunciado na ByClick Angola.').trim();
    const firstSentence = desc.split(/(?<=[.!?])\s+/)[0] || desc;
    setText('[data-product-subtitle]', firstSentence);
    setText('[data-product-desc]', desc);

    // Gallery
    const imgs = Array.isArray(p.imagens) && p.imagens.length > 0
      ? p.imagens.map((i) => i.url).filter(Boolean)
      : p.imagem_url
      ? [p.imagem_url]
      : ['../images/marketplace-africa.jpg'];
    galleryUrls = imgs;
    renderGallery();

    // Prices
    setText('[data-product-price]', formatKz(activePrice));
    const oldPriceEl = document.getElementById('productOldPrice');
    const discEl = document.getElementById('productDiscountBadge');
    if (temDesconto && descontoPct) {
      if (oldPriceEl) {
        oldPriceEl.textContent = formatKz(precoBase);
        oldPriceEl.classList.remove('hidden');
      }
      if (discEl) {
        discEl.textContent = `-${descontoPct}%`;
        discEl.classList.remove('hidden');
      }
    } else {
      if (oldPriceEl) oldPriceEl.classList.add('hidden');
      if (discEl) discEl.classList.add('hidden');
    }

    // Ratings
    const avg = Number(p.avaliacao_media || p.vendedor_avaliacao_media || 5).toFixed(1);
    const totalReviews = Number(p.total_avaliacoes || 0);
    setText('[data-rating-avg]', avg);
    setText('[data-rating-avg-tab]', avg);
    setText('[data-rating-count]', String(totalReviews));
    setText('[data-rating-count-tab]', String(totalReviews));
    pintarEstrelas(Math.round(Number(avg)));

    // Report link
    const reportBtn = document.getElementById('btn-report');
    if (reportBtn) {
      reportBtn.href = `../denunciar/?tipo=produto&id=${Number(p.id)}`;
    }

    // Acquisition conditions cards & Scenarios A / B / C
    renderAcquisitionConditions(p, isEmpresa);

    // Seller Card (Vendedor Individual vs Empresa)
    renderSellerCard(p, isEmpresa, avg);

    // Tabs (Aquisição e Entrega + Especificações)
    renderAcquisitionTab(p, isEmpresa);
    renderSpecsTable(p, catNome, condicaoLabel, availLabel, isEmpresa);

    // Actions (Request Delivery, Meeting Point, Internal Chat, WhatsApp, Favorites, Conditional Trace Route)
    configurarAcoes(p, activePrice, isEmpresa);

    // Map vs Privacy Zone
    inicializarMapaOuPrivacidade(p, isEmpresa);
    atualizarDistanciaERotaUI();
  }

  function renderAcquisitionConditions(p, isEmpresa) {
    const scenario = resolveCenario(p);
    const deliveryCard = document.getElementById('modality-delivery-card');
    const deliveryDesc = document.getElementById('delivery-modality-desc');
    const deliveryFee = document.getElementById('delivery-fee-badge');
    const pickupCard = document.getElementById('modality-pickup-card');
    const pickupTitle = document.getElementById('pickup-title');
    const pickupDesc = document.getElementById('pickup-desc');

    const showDelivery = scenario === 'A' || scenario === 'C';
    const showPickup = scenario === 'B' || scenario === 'C';

    if (deliveryCard) {
      deliveryCard.classList.toggle('hidden', !showDelivery);
      deliveryCard.classList.toggle('flex', showDelivery);
    }
    if (showDelivery) {
      const zonasText = p.zonas_entrega
        ? `Zonas: ${p.zonas_entrega}`
        : `Zonas: ${p.zona_atuacao || 'A combinar com o anunciante'}`;
      const courierText = p.aceita_estafeta ? ' • Também aceita estafeta por acordo' : '';
      if (deliveryDesc) deliveryDesc.textContent = `${zonasText}${courierText}`;
      if (deliveryFee) {
        if (p.entrega_gratuita) {
          deliveryFee.textContent = 'Gratuita';
          deliveryFee.className = 'font-label text-label-sm text-success whitespace-nowrap shrink-0';
        } else if (p.taxa_entrega != null && Number(p.taxa_entrega) > 0) {
          deliveryFee.textContent = formatKz(p.taxa_entrega);
          deliveryFee.className = 'font-mono text-label-md text-light-on-surface whitespace-nowrap shrink-0 tabular-nums';
        } else {
          deliveryFee.textContent = 'A combinar';
          deliveryFee.className = 'font-label text-label-sm text-light-on-surface-variant whitespace-nowrap shrink-0';
        }
      }
    }

    if (pickupCard) {
      pickupCard.classList.toggle('hidden', !showPickup);
      pickupCard.classList.toggle('flex', showPickup);
    }
    if (showPickup) {
      if (isEmpresa) {
        if (pickupTitle) pickupTitle.textContent = 'Recolha na loja física';
        const branchDesc = selectedBranch
          ? `${selectedBranch.nome_loja} · ${selectedBranch.endereco}${selectedBranch.horario_funcionamento ? ` (${selectedBranch.horario_funcionamento})` : ''}`
          : p.ponto_encontro_fixo || p.localizacao || 'Loja física da empresa';
        if (pickupDesc) pickupDesc.textContent = branchDesc;
      } else {
        if (pickupTitle) pickupTitle.textContent = 'Recolha em ponto de encontro';
        const ponto = p.ponto_encontro_fixo || 'Local público combinado no chat';
        const zona = p.zona_preferencial || p.zona_atuacao || 'Luanda';
        if (pickupDesc) pickupDesc.textContent = `${ponto} • Zona: ${zona} (local público)`;
      }
    }

    // Dynamic Primary CTAs
    const btnDelivery = document.getElementById('btn-request-delivery');
    const btnMeeting = document.getElementById('btn-meeting-point');
    const btnMeetingLabel = document.getElementById('btn-meeting-point-label');
    if (btnMeetingLabel) {
      btnMeetingLabel.textContent = isEmpresa ? 'Combinar recolha na loja' : 'Combinar ponto de encontro';
    }
    if (btnDelivery) {
      btnDelivery.classList.toggle('hidden', !showDelivery);
      btnDelivery.classList.toggle('sm:col-span-2', showDelivery && !showPickup);
    }
    if (btnMeeting) {
      btnMeeting.classList.toggle('hidden', !showPickup);
      btnMeeting.classList.toggle('sm:col-span-2', showPickup && !showDelivery);
    }
  }

  function renderSellerCard(p, isEmpresa, avg) {
    const indivCard = document.getElementById('seller-card-individual');
    const companyCard = document.getElementById('seller-card-company');

    if (indivCard) {
      indivCard.classList.toggle('hidden', isEmpresa);
      indivCard.classList.toggle('flex', !isEmpresa);
    }
    if (companyCard) {
      companyCard.classList.toggle('hidden', !isEmpresa);
      companyCard.classList.toggle('flex', isEmpresa);
    }

    const sellerName = p.vendedor_nome || 'Vendedor ByClick';

    if (!isEmpresa) {
      setText('#indiv-seller-name', sellerName);
      setText('#indiv-rating-summary', `${avg} ★`);
      setText('#indiv-responsividade', p.vendedor_responsividade || 'Responde em ~15 min');
      setText('#indiv-zone-label', p.zona_atuacao || [p.vendedor_municipio, p.vendedor_provincia].filter(Boolean).join(', ') || 'Luanda');
      const vIcon = document.getElementById('indiv-verified-icon');
      const badge = document.getElementById('indiv-status-badge');
      if (vIcon) vIcon.classList.toggle('hidden', !p.vendedor_verificado);
      if (badge) {
        badge.textContent = p.vendedor_verificado ? 'Identidade verificada' : 'Vendedor particular';
      }

      const photo = document.getElementById('indiv-seller-photo');
      const initials = document.getElementById('indiv-seller-initials');
      if (initials) {
        initials.textContent = sellerName
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0] || '')
          .join('')
          .toUpperCase() || 'V';
      }
      if (photo && p.vendedor_foto_perfil_url) {
        photo.src = p.vendedor_foto_perfil_url;
        photo.alt = sellerName;
        photo.classList.remove('hidden');
        if (initials) initials.classList.add('hidden');
        photo.onerror = () => {
          photo.classList.add('hidden');
          if (initials) initials.classList.remove('hidden');
        };
      } else if (photo) {
        photo.classList.add('hidden');
        if (initials) initials.classList.remove('hidden');
      }
      return;
    }

    // Company View
    const activeBranchName = selectedBranch ? selectedBranch.nome_loja : sellerName;
    setText('#company-name', activeBranchName);
    setText('#company-subtitle', `Empresa: ${sellerName}`);
    setText('#company-rating-summary', `${avg} ★`);
    const hours = selectedBranch?.horario_funcionamento || '08h–20h';
    setText('#company-hours-label', `Loja aberta • ${hours}`);

    const cVerified = document.getElementById('company-verified-icon');
    const cBadge = document.getElementById('company-status-badge');
    if (cVerified) cVerified.classList.toggle('hidden', !p.vendedor_verificado);
    if (cBadge) cBadge.textContent = p.vendedor_verificado ? 'Empresa verificada' : 'Empresa registada';

    const cLogo = document.getElementById('company-logo-img');
    const cIcon = document.getElementById('company-logo-icon');
    if (cLogo && p.vendedor_logo_url) {
      cLogo.src = p.vendedor_logo_url;
      cLogo.alt = sellerName;
      cLogo.classList.remove('hidden');
      if (cIcon) cIcon.classList.add('hidden');
      cLogo.onerror = () => {
        cLogo.classList.add('hidden');
        if (cIcon) cIcon.classList.remove('hidden');
      };
    } else if (cLogo) {
      cLogo.classList.add('hidden');
      if (cIcon) cIcon.classList.remove('hidden');
    }

    const branchLocText = selectedBranch
      ? [selectedBranch.bairro, selectedBranch.municipio, selectedBranch.provincia].filter(Boolean).join(', ') || selectedBranch.endereco
      : [p.vendedor_municipio, p.vendedor_provincia].filter(Boolean).join(', ') || 'Angola';
    setText('#company-branch-location', branchLocText);

    const branches = Array.isArray(p.lojas_disponiveis) ? p.lojas_disponiveis : [];
    const totalBranches = branches.length || Number(p.vendedor_total_lojas || 1);
    setText('#company-branches-count', `${totalBranches} loja${totalBranches === 1 ? '' : 's'} física${totalBranches === 1 ? '' : 's'}`);

    const branchSelectWrap = document.getElementById('company-branch-selector-wrap');
    const branchSelect = document.getElementById('company-branch-select');
    if (branchSelectWrap && branchSelect) {
      if (branches.length > 1) {
        branchSelectWrap.classList.remove('hidden');
        branchSelectWrap.classList.add('flex');
        branchSelect.replaceChildren();
        branches.forEach((b) => {
          const opt = document.createElement('option');
          opt.value = String(b.loja_id);
          const stockTag = b.disponivel ? `${b.stock} un.` : 'Sem stock';
          const distTag = b.distancia_metros !== null ? ` · ${formatDistanceShort(b.distancia_metros)}` : '';
          opt.textContent = `${b.nome_loja} (${stockTag}${distTag})`;
          if (selectedBranch && Number(selectedBranch.loja_id) === Number(b.loja_id)) {
            opt.selected = true;
          }
          branchSelect.appendChild(opt);
        });
        branchSelect.onchange = () => {
          const picked = branches.find((b) => String(b.loja_id) === String(branchSelect.value));
          if (picked) {
            selectedBranch = picked;
            resetarRotaCompletamente();
            renderizarProduto(currentProduct);
          }
        };
      } else {
        branchSelectWrap.classList.add('hidden');
        branchSelectWrap.classList.remove('flex');
      }
    }

    const btnVerLoja = document.getElementById('btnVerLoja');
    if (btnVerLoja && p.vendedor_id) {
      btnVerLoja.href = `../loja/?id=${Number(p.vendedor_id)}`;
    }
  }

  function renderAcquisitionTab(p, isEmpresa) {
    const feeEl = document.getElementById('tab-delivery-fee');
    const zonesEl = document.getElementById('tab-delivery-zones');
    if (p.entrega_disponivel) {
      if (feeEl) {
        feeEl.textContent = p.entrega_gratuita
          ? 'Gratuita'
          : p.taxa_entrega != null && Number(p.taxa_entrega) > 0
            ? `Taxa: ${formatKz(p.taxa_entrega)}`
            : 'Valor a combinar';
      }
      if (zonesEl) {
        zonesEl.textContent = p.zonas_entrega || p.zona_atuacao || 'Cobertura combinada diretamente.';
      }
    } else {
      if (feeEl) feeEl.textContent = 'Indisponível';
      if (zonesEl) zonesEl.textContent = 'Este anunciante disponibiliza apenas recolha.';
    }

    const pTitle = document.getElementById('tab-pickup-title');
    const pFee = document.getElementById('tab-pickup-fee');
    const pDesc = document.getElementById('tab-pickup-desc');
    if (pTitle) pTitle.textContent = isEmpresa ? 'Recolha na loja' : 'Ponto de encontro';
    if (p.recolha_disponivel !== false) {
      if (pFee) pFee.textContent = 'Gratuito';
      if (pDesc) {
        pDesc.textContent = isEmpresa
          ? (selectedBranch ? `${selectedBranch.nome_loja}: ${selectedBranch.endereco}` : p.localizacao || 'Balcão da loja física.')
          : (p.ponto_encontro_fixo ? `${p.ponto_encontro_fixo} (combinado pelo chat).` : 'Local público combinado pelo chat interno.');
      }
    } else {
      if (pFee) pFee.textContent = 'Indisponível';
      if (pDesc) pDesc.textContent = 'Disponível apenas através de entrega.';
    }

    const cStatus = document.getElementById('tab-courier-status');
    const cDesc = document.getElementById('tab-courier-desc');
    if (cStatus) {
      cStatus.textContent = p.aceita_estafeta ? 'Por acordo direto' : 'Combinado via chat';
    }
    if (cDesc) {
      cDesc.textContent = p.aceita_estafeta
        ? 'Anunciante aceita envio por transportadora ou estafeta independente. Custos definidos entre as partes.'
        : 'Pode perguntar ao anunciante no chat sobre envio por estafeta independente.';
    }

    // 3 Location types
    setText('#loc-type-1-title', isEmpresa ? '1. Loja física' : '1. Zona do anunciante');
    setText(
      '#loc-type-1',
      isEmpresa
        ? (selectedBranch ? `${selectedBranch.nome_loja} (${selectedBranch.endereco})` : p.zona_atuacao || 'Loja registada')
        : `${p.zona_atuacao || 'Luanda'} (sem morada residencial)`
    );
    setText('#loc-type-2-title', isEmpresa ? '2. Local de recolha' : '2. Ponto de encontro');
    setText(
      '#loc-type-2',
      p.recolha_disponivel !== false
        ? (isEmpresa
            ? (selectedBranch?.nome_loja || p.ponto_encontro_fixo || 'Balcão da loja')
            : (p.ponto_encontro_fixo || 'Local público seguro a combinar'))
        : 'Não aplicável (apenas entrega)'
    );
    setText(
      '#loc-type-3',
      p.entrega_disponivel
        ? 'Indicado por si ao solicitar entrega'
        : 'Não disponível neste anúncio'
    );
  }

  function renderGallery() {
    const mainImg = document.getElementById('mainImage');
    const fallback = document.getElementById('mainImageFallback');
    const fallbackLabel = document.getElementById('fallbackImgLabel');
    const thumbsEl = document.getElementById('galleryThumbs');
    const prevBtn = document.getElementById('prevImgBtn');
    const nextBtn = document.getElementById('nextImgBtn');

    if (fallbackLabel && currentProduct) {
      fallbackLabel.textContent = currentProduct.nome || 'Produto ByClick';
    }

    const selectIndex = (idx) => {
      if (!galleryUrls.length) return;
      currentImgIndex = (idx + galleryUrls.length) % galleryUrls.length;
      if (mainImg) {
        if (fallback) fallback.classList.add('hidden');
        mainImg.classList.remove('hidden');
        mainImg.src = galleryUrls[currentImgIndex];
        mainImg.alt = currentProduct?.nome || 'Imagem do produto';
        mainImg.onerror = () => {
          mainImg.classList.add('hidden');
          if (fallback) {
            fallback.classList.remove('hidden');
            fallback.classList.add('flex');
          }
        };
      }
      if (thumbsEl) {
        Array.from(thumbsEl.children).forEach((btn, i) => {
          btn.classList.toggle('border-2', i === currentImgIndex);
          btn.classList.toggle('border-light-primary', i === currentImgIndex);
          btn.classList.toggle('border', i !== currentImgIndex);
          btn.classList.toggle('border-light-outline-variant', i !== currentImgIndex);
        });
      }
    };

    if (thumbsEl) {
      if (galleryUrls.length <= 1) {
        thumbsEl.classList.add('hidden');
      } else {
        thumbsEl.classList.remove('hidden');
        thumbsEl.replaceChildren();
        galleryUrls.forEach((url, i) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('aria-label', `Ver imagem ${i + 1}`);
          btn.className = 'rounded border border-light-outline-variant overflow-hidden aspect-[4/3] bg-light-surface hover:border-light-primary transition-colors';
          const img = document.createElement('img');
          img.src = url;
          img.alt = `${currentProduct?.nome || 'Produto'} (${i + 1})`;
          img.referrerPolicy = 'no-referrer';
          img.className = 'w-full h-full object-cover';
          btn.appendChild(img);
          btn.addEventListener('click', () => selectIndex(i));
          thumbsEl.appendChild(btn);
        });
      }
    }

    const showArrows = galleryUrls.length > 1;
    if (prevBtn) {
      prevBtn.classList.toggle('hidden', !showArrows);
      prevBtn.onclick = () => selectIndex(currentImgIndex - 1);
    }
    if (nextBtn) {
      nextBtn.classList.toggle('hidden', !showArrows);
      nextBtn.onclick = () => selectIndex(currentImgIndex + 1);
    }

    selectIndex(0);
  }

  function renderSpecsTable(p, catNome, condicaoLabel, availLabel, isEmpresa) {
    const container = document.getElementById('specsTableGrid');
    if (!container) return;
    const rows = [
      { label: 'Categoria', value: catNome },
      { label: 'Condição', value: condicaoLabel },
      { label: 'Disponibilidade', value: availLabel },
      {
        label: 'Entrega ao domicílio',
        value: p.entrega_disponivel
          ? p.entrega_gratuita
            ? 'Disponível (Gratuita)'
            : p.taxa_entrega
              ? `Disponível (${formatKz(p.taxa_entrega)})`
              : 'Disponível (A combinar)'
          : 'Não disponibilizada',
      },
      {
        label: 'Recolha',
        value:
          p.recolha_disponivel !== false
            ? isEmpresa
              ? 'Na loja física'
              : 'Em ponto de encontro público'
            : 'Não disponibilizada',
      },
      { label: 'Anunciante', value: isEmpresa ? 'Empresa / Loja Física' : 'Vendedor Individual' },
      { label: isEmpresa ? 'Loja / Morada' : 'Zona de atuação', value: p.zona_atuacao || 'Luanda' },
    ];
    if (p.sku) rows.push({ label: 'Referência (SKU)', value: p.sku });

    container.replaceChildren();
    for (const r of rows) {
      const cell = document.createElement('div');
      cell.className = 'p-gutter-sm rounded bg-light-surface-container-low border border-light-outline-variant/60';
      const k = document.createElement('span');
      k.className = 'font-label text-label-sm text-light-on-surface-variant block';
      k.textContent = r.label;
      const v = document.createElement('span');
      v.className = 'font-body text-body-md font-medium text-light-on-surface';
      v.textContent = r.value;
      cell.append(k, v);
      container.appendChild(cell);
    }
  }

  function configurarAcoes(p, precoFinal, isEmpresa) {
    // Primary Intermediary Modals
    document.getElementById('btn-request-delivery')?.addEventListener('click', () => openActionModal('delivery'));
    document.getElementById('btn-meeting-point')?.addEventListener('click', () => openActionModal('meeting'));
    document.getElementById('btn-chat-byclick')?.addEventListener('click', () => openActionModal('chat'));

    // WhatsApp button
    const btnWhatsapp = document.getElementById('btnWhatsapp');
    if (btnWhatsapp) {
      const tel = selectedBranch?.whatsapp || selectedBranch?.telefone || p.vendedor_telefone;
      const waUrl = normalizarUrlWhatsapp(tel, p.nome, p.vendedor_nome);
      if (waUrl) {
        btnWhatsapp.href = waUrl;
        btnWhatsapp.onclick = null;
        btnWhatsapp.classList.remove('opacity-60');
      } else {
        btnWhatsapp.removeAttribute('href');
        btnWhatsapp.onclick = (e) => {
          e.preventDefault();
          openActionModal('chat');
        };
      }
    }

    // Favorite toggle (synced across gallery icon, secondary button, and header counter)
    const favBtn = document.getElementById('btnFavorite');
    const favIcon = document.getElementById('favIcon');
    const saveFavBtn = document.getElementById('btn-save-fav');
    const saveFavIcon = document.getElementById('save-fav-icon');
    const saveFavText = document.getElementById('save-fav-text');

    const syncFavUI = () => {
      const active = isProdutoFavorito(p.id);
      [favIcon, saveFavIcon].forEach((ic) => {
        if (!ic) return;
        ic.textContent = active ? 'favorite' : 'favorite_border';
        ic.style.fontVariationSettings = active ? "'FILL' 1" : "'FILL' 0";
      });
      if (favBtn) {
        favBtn.classList.toggle('text-light-primary', active);
        favBtn.classList.toggle('border-light-primary', active);
        favBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      if (saveFavBtn) {
        saveFavBtn.classList.toggle('border-light-primary', active);
        saveFavBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      if (saveFavText) {
        saveFavText.textContent = active ? 'Guardado na Lista de interesse' : 'Guardar nos favoritos';
      }
    };

    const toggleFavorite = () => {
      const list = getFavoritos();
      const existsIdx = list.findIndex(
        (item) => String(item?.id) === String(p.id) && (!item?.tipo || item.tipo === 'produto')
      );
      if (existsIdx >= 0) {
        list.splice(existsIdx, 1);
        setFavoritos(list);
        if (typeof mostrarToast === 'function') mostrarToast('Removido da lista de interesse.', 'info');
      } else {
        list.unshift({
          id: p.id,
          tipo: 'produto',
          nome: p.nome,
          preco: precoFinal,
          imagem_url: galleryUrls[0] || '../images/marketplace-africa.jpg',
          vendedor_nome: p.vendedor_nome || 'Vendedor ByClick',
          localizacao: isEmpresa ? p.zona_atuacao || 'Luanda' : `${p.zona_atuacao || 'Luanda'} (Vendedor individual)`,
        });
        setFavoritos(list);
        if (typeof mostrarToast === 'function') mostrarToast('Guardado na Lista de interesse!', 'success');
      }
      syncFavUI();
    };

    syncFavUI();
    if (favBtn) favBtn.onclick = toggleFavorite;
    if (saveFavBtn) saveFavBtn.onclick = toggleFavorite;

    // Route tracing: strictly ONLY when pode_tracar_rota is true (Company physical store)
    const btnTraceRoute = document.getElementById('btn-trace-route');
    const traceMapBtn = document.getElementById('trace-map-btn');
    const target = getActiveTargetCoords();
    const canRoute = isEmpresa && Boolean(p.pode_tracar_rota ?? (target.lat && target.lon)) && Boolean(target.lat && target.lon);

    if (btnTraceRoute) {
      btnTraceRoute.classList.toggle('hidden', !canRoute);
      btnTraceRoute.classList.toggle('inline-flex', canRoute);
      btnTraceRoute.onclick = canRoute ? toggleRotaNoMapa : null;
    }
    if (traceMapBtn) {
      traceMapBtn.classList.toggle('hidden', !canRoute);
      traceMapBtn.onclick = canRoute ? toggleRotaNoMapa : null;
    }
    syncRouteButtonsUI();
    syncRouteAvailabilityControls();
  }

  function openActionModal(type) {
    if (!currentProduct) return;
    activeModalType = type;
    const modal = document.getElementById('action-modal');
    const title = document.getElementById('modal-title');
    const body = document.getElementById('modal-body');
    const successEl = document.getElementById('modal-success');
    if (!modal || !title || !body) return;

    if (successEl) successEl.classList.add('hidden');
    const isGuest = !(typeof estaAutenticado === 'function' && estaAutenticado());
    const guestPhoneHtml = isGuest
      ? '<input id="modal-contact-phone" type="tel" required placeholder="O seu telefone para resposta (ex: 923000111)" class="w-full h-10 px-3 rounded border border-light-outline-variant bg-light-surface-container-low font-mono text-body-md focus:border-light-primary focus:ring-1 focus:ring-light-primary">'
      : '';

    body.replaceChildren();

    if (type === 'delivery') {
      title.textContent = 'Solicitar entrega ao domicílio';
      const feeSummary = currentProduct.entrega_gratuita
        ? '<strong>entrega gratuita</strong>'
        : currentProduct.taxa_entrega
          ? `taxa de <strong>${formatKz(currentProduct.taxa_entrega)}</strong>`
          : 'taxa a combinar diretamente';
      const courierNote = currentProduct.aceita_estafeta
        ? ' Também aceita entrega por estafeta independente por acordo.'
        : '';
      body.innerHTML = `
        <p class="font-body text-body-sm text-light-on-surface-variant">Indique a sua localização de entrega (${feeSummary}).${courierNote}</p>
        <input id="modal-delivery-address" type="text" required placeholder="Município e Bairro (ex.: Talatona, Rua S8)" class="w-full h-10 px-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md focus:border-light-primary focus:ring-1 focus:ring-light-primary">
        <input id="modal-delivery-ref" type="text" placeholder="Ponto de referência (opcional)" class="w-full h-10 px-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md focus:border-light-primary focus:ring-1 focus:ring-light-primary">
        ${guestPhoneHtml}
        <button type="submit" id="confirm-modal-action" class="w-full min-h-10 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta transition-colors">Enviar pedido de entrega</button>
      `;
    } else if (type === 'meeting') {
      const isEmpresa = currentProduct.vendedor_tipo === 'empresa';
      title.textContent = isEmpresa ? 'Combinar recolha na loja' : 'Combinar ponto de encontro';

      const suggestions = [];
      if (isEmpresa && selectedBranch) {
        suggestions.push(`${selectedBranch.nome_loja} (${selectedBranch.endereco})`);
      }
      if (currentProduct.ponto_encontro_fixo) {
        suggestions.push(currentProduct.ponto_encontro_fixo);
      }
      if (!isEmpresa) {
        suggestions.push('Shopping Fortaleza (Maianga)');
        suggestions.push('Largo da Independência');
      }
      suggestions.push('Outro local público a combinar no chat');

      const optionsHtml = suggestions
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .map((opt) => `<option value="${escapeAttr(opt)}">${escapeHtml(opt)}</option>`)
        .join('');

      body.innerHTML = `
        <p class="font-body text-body-sm text-light-on-surface-variant">${
          isEmpresa
            ? 'Indique a filial e o horário pretendido para levantamento na loja.'
            : 'Escolha um local público seguro para recolha. A morada residencial do vendedor permanece privada.'
        }</p>
        <select id="modal-meeting-select" class="w-full h-10 px-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md focus:border-light-primary focus:ring-1 focus:ring-light-primary">${optionsHtml}</select>
        <input id="modal-meeting-datetime" type="text" required placeholder="Data e hora sugerida (ex.: Amanhã, 15h00)" class="w-full h-10 px-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md focus:border-light-primary focus:ring-1 focus:ring-light-primary">
        ${guestPhoneHtml}
        <button type="submit" id="confirm-modal-action" class="w-full min-h-10 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta transition-colors">Propor ponto de encontro no chat</button>
      `;
    } else {
      title.textContent = 'Chat interno ByClick';
      body.innerHTML = `
        <p class="font-body text-body-sm text-light-on-surface-variant">Converse diretamente com ${escapeHtml(currentProduct.vendedor_nome || 'o anunciante')}. Todas as propostas de entrega ou recolha ficam registadas aqui.</p>
        <textarea id="modal-chat-message" rows="3" required placeholder="Olá! Tenho interesse em ${escapeAttr(currentProduct.nome)}. Ainda está disponível?" class="w-full p-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md focus:border-light-primary focus:ring-1 focus:ring-light-primary"></textarea>
        ${guestPhoneHtml}
        <button type="submit" id="confirm-modal-action" class="w-full min-h-10 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 transition-opacity">Enviar mensagem na ByClick</button>
      `;
    }

    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }

  function closeModal() {
    const modal = document.getElementById('action-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  async function handleActionModalSubmit(e) {
    e.preventDefault();
    if (!currentProduct) return;

    const btn = document.getElementById('confirm-modal-action');
    const successEl = document.getElementById('modal-success');
    const feedback = document.getElementById('request-feedback');
    const phone = document.getElementById('modal-contact-phone')?.value?.trim() || undefined;

    const payload = {
      telefone: phone,
      loja_id: selectedBranch?.loja_id || undefined,
    };

    if (activeModalType === 'delivery') {
      const addr = document.getElementById('modal-delivery-address')?.value?.trim();
      const ref = document.getElementById('modal-delivery-ref')?.value?.trim();
      if (!addr) return;
      payload.tipo_solicitacao = 'entrega';
      payload.endereco_entrega = addr;
      if (ref) payload.ponto_referencia = ref;
    } else if (activeModalType === 'meeting') {
      const place = document.getElementById('modal-meeting-select')?.value?.trim();
      const dt = document.getElementById('modal-meeting-datetime')?.value?.trim();
      if (!dt) return;
      payload.tipo_solicitacao = 'recolha';
      payload.ponto_encontro = place;
      payload.data_hora_sugerida = dt;
    } else {
      const msg = document.getElementById('modal-chat-message')?.value?.trim();
      if (!msg) return;
      payload.tipo_solicitacao = 'mensagem';
      payload.mensagem = msg;
    }

    if (btn) btn.disabled = true;
    try {
      const resp = await apiCall('POST', `/produtos/${currentProduct.id}/contacto`, payload);
      const okMsg = resp?.mensagem || 'Solicitação enviada! O anunciante recebeu a sua mensagem na ByClick.';
      const chatHref = resp?.conversa_id
        ? `../paineis/painel_comprador/painel_comprador.html?view=mensagens&conversa_id=${encodeURIComponent(String(resp.conversa_id))}`
        : null;
      const renderSuccessHtml = (el) => {
        if (!el) return;
        el.innerHTML = chatHref
          ? `<span>${escapeHtml(okMsg)}</span> <a href="${chatHref}" class="inline-flex items-center gap-1 ml-1 font-label underline text-light-primary hover:opacity-80">Abrir em Minhas Mensagens</a>`
          : escapeHtml(okMsg);
        el.classList.remove('hidden');
      };
      renderSuccessHtml(successEl);
      renderSuccessHtml(feedback);
      if (typeof mostrarToast === 'function') mostrarToast(okMsg, 'success');
    } catch (err) {
      if (typeof mostrarToast === 'function') mostrarToast(err?.message || 'Erro ao enviar solicitação.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function inicializarMapaOuPrivacidade(p, isEmpresa) {
    const mapWrap = document.getElementById('storeMapWrapper');
    const modeControls = document.getElementById('storeRouteModeControls');
    const privacyNotice = document.getElementById('privacyLocationNotice');
    const provLabel = document.getElementById('mapProvinceLabel');
    const panelTitle = document.getElementById('map-panel-title');
    const privacyBadge = document.getElementById('privacy-badge');
    const zoneLabel = document.getElementById('coverage-zone-label');

    const target = getActiveTargetCoords();
    const hasCoords = isEmpresa && target.lat !== null && target.lon !== null;

    if (!hasCoords) {
      if (storeMap) {
        storeMap.remove();
        storeMap = null;
      }
      if (panelTitle) panelTitle.textContent = 'Zona de Atuação';
      if (privacyBadge) privacyBadge.classList.remove('hidden');
      if (zoneLabel) {
        zoneLabel.textContent = p.zona_atuacao || [p.vendedor_municipio, p.vendedor_provincia].filter(Boolean).join(' • ') || 'Luanda';
      }
      if (mapWrap) mapWrap.classList.add('hidden');
      if (modeControls) {
        modeControls.classList.add('hidden');
        modeControls.classList.remove('flex');
      }
      if (privacyNotice) {
        privacyNotice.classList.remove('hidden');
        privacyNotice.classList.add('flex');
      }
      return;
    }

    if (panelTitle) panelTitle.textContent = 'Localização da Loja';
    if (privacyBadge) privacyBadge.classList.add('hidden');
    if (privacyNotice) {
      privacyNotice.classList.add('hidden');
      privacyNotice.classList.remove('flex');
    }
    if (modeControls) {
      modeControls.classList.remove('hidden');
      modeControls.classList.add('flex');
      syncRouteModeButtons();
    }
    if (mapWrap) mapWrap.classList.remove('hidden');
    if (provLabel) {
      provLabel.textContent =
        selectedBranch?.provincia || p.vendedor_provincia || p.vendedor_municipio || 'Luanda';
    }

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
        .bindPopup(`<b>${escapeHtml(selectedBranch?.nome_loja || p.vendedor_nome || 'Loja')}</b><br>${escapeHtml(target.label || '')}`);

      const mapEl = document.getElementById('storeMap');
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-status', routeStatus);
      }

      if (buyerCoords) {
        atualizarMarcadorCompradorNoMapa(routeStatus !== 'active');
      }

      if (routeStatus === 'active' && buyerCoords) {
        desenharRotaLeaflet(target.lat, target.lon, currentRouteMode);
      }
    }, 150);
  }

  function atualizarMarcadorCompradorNoMapa(fitIfClose = false) {
    if (!storeMap || typeof L === 'undefined') return;
    if (buyerMarker) {
      storeMap.removeLayer(buyerMarker);
      buyerMarker = null;
    }
    if (!buyerCoords) return;

    const buyerIcon = L.divIcon({
      className: '',
      html: '<div class="byclick-pin-buyer" title="Você"></div>',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });

    buyerMarker = L.marker([buyerCoords.lat, buyerCoords.lon], { icon: buyerIcon })
      .addTo(storeMap)
      .bindPopup('<b>Você</b><br>Sua localização atual');

    if (fitIfClose) {
      const target = getActiveTargetCoords();
      if (target.lat !== null && target.lon !== null) {
        const prox = checkStoreProximity(target.lat, target.lon);
        if (prox.known && prox.allowed) {
          const bounds = L.latLngBounds([
            [buyerCoords.lat, buyerCoords.lon],
            [target.lat, target.lon],
          ]);
          storeMap.fitBounds(bounds.pad(0.24), { maxZoom: 16 });
        }
      }
    }
  }

  function clearDrawnRouteLayers() {
    if (!storeMap) return;
    if (routeCasingPolyline) {
      storeMap.removeLayer(routeCasingPolyline);
      routeCasingPolyline = null;
    }
    if (routePolyline) {
      storeMap.removeLayer(routePolyline);
      routePolyline = null;
    }
    if (routeCalloutMarker) {
      storeMap.removeLayer(routeCalloutMarker);
      routeCalloutMarker = null;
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
          provincia: prev?.provincia || 'Luanda',
          municipio: prev?.municipio || 'Luanda',
          label: prev?.label || 'Sua localização',
        };
        localStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(buyerCoords));
        atualizarBotaoGeoHeader();
        atualizarMarcadorCompradorNoMapa(false);

        const target = getActiveTargetCoords();
        if (target.lat === null || target.lon === null) return;
        const prox = checkStoreProximity(target.lat, target.lon);
        if (prox.known && prox.distanceMeters !== null && prox.distanceMeters <= ARRIVAL_THRESHOLD_METERS) {
          concluirChegadaRota(target.label || currentProduct?.vendedor_nome || 'Loja');
          return;
        }
        const movedMeters = prev ? Math.round((haversineKm(prev.lat, prev.lon, lat, lon) || 0) * 1000) : 999;
        if (movedMeters >= 15) {
          desenharRotaLeaflet(target.lat, target.lon, currentRouteMode);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
  }

  function syncRouteButtonsUI() {
    const isActive = routeStatus === 'active';
    const isArrived = routeStatus === 'arrived';

    const btnTraceRoute = document.getElementById('btn-trace-route');
    if (btnTraceRoute) {
      const iconEl = btnTraceRoute.querySelector('.material-symbols-outlined');
      const labelEl = btnTraceRoute.querySelector('span:last-child');
      if (iconEl) iconEl.textContent = isActive ? 'close' : 'near_me';
      if (labelEl) labelEl.textContent = isActive ? 'Desativar rota' : 'Traçar rota até a loja';
      btnTraceRoute.classList.toggle('border-light-error', isActive);
      btnTraceRoute.classList.toggle('text-light-error', isActive);
      btnTraceRoute.classList.toggle('border-light-outline-variant', !isActive);
      btnTraceRoute.classList.toggle('text-light-primary', !isActive);
      btnTraceRoute.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    const traceMapBtn = document.getElementById('trace-map-btn');
    if (traceMapBtn) {
      const iconEl = traceMapBtn.querySelector('.material-symbols-outlined');
      const labelEl = traceMapBtn.querySelector('span:last-child');
      if (iconEl) {
        iconEl.textContent = isActive ? 'close' : 'directions';
        iconEl.classList.toggle('text-light-error', isActive);
        iconEl.classList.toggle('text-light-primary', !isActive);
      }
      if (labelEl) labelEl.textContent = isActive ? 'Desativar rota' : 'Traçar rota até a loja';
      traceMapBtn.classList.toggle('border-light-error', isActive);
      traceMapBtn.classList.toggle('text-light-error', isActive);
      traceMapBtn.classList.toggle('border-light-outline-variant', !isActive);
      traceMapBtn.classList.toggle('text-light-on-surface', !isActive);
      traceMapBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    const arrivalBanner = document.getElementById('produto-arrival-banner');
    const arrivalDetail = document.getElementById('produto-arrival-detail');
    if (arrivalBanner) {
      arrivalBanner.classList.toggle('hidden', !isArrived);
      arrivalBanner.classList.toggle('flex', isArrived);
      if (isArrived && arrivalDetail) {
        arrivalDetail.textContent = routeArrivedStoreName
          ? `Destino alcançado: ${routeArrivedStoreName}. A rota foi encerrada.`
          : 'A rota foi encerrada.';
      }
    }
  }

  function resetarRotaCompletamente() {
    routeRequestSeq++;
    stopRouteWatch();
    clearDrawnRouteLayers();
    routeStatus = 'idle';
    routeArrivedStoreName = null;
    lastRoadRouteSummary = null;
    routeModeEtas = { driving: null, walking: null };
    const mapEl = document.getElementById('storeMap');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'idle');
    }
    const routeBadge = document.getElementById('route-status-badge');
    if (routeBadge) routeBadge.classList.add('hidden');
    syncRouteModeButtons();
    syncRouteButtonsUI();
    atualizarDistanciaERotaUI();
  }

  function desativarRotaNoMapa() {
    routeRequestSeq++;
    stopRouteWatch();
    clearDrawnRouteLayers();
    routeStatus = 'cancelled';
    routeArrivedStoreName = null;
    lastRoadRouteSummary = null;
    routeModeEtas = { driving: null, walking: null };
    const mapEl = document.getElementById('storeMap');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'cancelled');
    }
    const routeBadge = document.getElementById('route-status-badge');
    if (routeBadge) routeBadge.classList.add('hidden');
    syncRouteModeButtons();
    syncRouteButtonsUI();
    atualizarDistanciaERotaUI();
  }

  function concluirChegadaRota(storeName) {
    routeRequestSeq++;
    stopRouteWatch();
    clearDrawnRouteLayers();
    routeStatus = 'arrived';
    routeArrivedStoreName = storeName || currentProduct?.vendedor_nome || 'Loja';
    lastRoadRouteSummary = null;
    routeModeEtas = { driving: null, walking: null };
    const mapEl = document.getElementById('storeMap');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'arrived');
    }
    const routeBadge = document.getElementById('route-status-badge');
    if (routeBadge) routeBadge.classList.add('hidden');
    syncRouteModeButtons();
    syncRouteButtonsUI();
    atualizarDistanciaERotaUI();
    if (typeof mostrarToast === 'function') {
      mostrarToast(ARRIVAL_MESSAGE, 'success', 5000);
    }
  }

  function toggleRotaNoMapa() {
    if (routeStatus === 'active') {
      desativarRotaNoMapa();
      return;
    }
    ativarRotaNoMapa();
  }

  function syncRouteAvailabilityControls() {
    const btnTraceRoute = document.getElementById('btn-trace-route');
    const traceMapBtn = document.getElementById('trace-map-btn');
    const modeButtons = document.querySelectorAll('.route-mode-btn[data-route-mode]');

    const target = getActiveTargetCoords();
    const isEmpresa = currentProduct?.vendedor_tipo === 'empresa' && target.lat !== null && target.lon !== null;
    if (!isEmpresa) return;

    const prox = checkStoreProximity(target.lat, target.lon);
    const outOfRange = prox.known && !prox.allowed;

    [btnTraceRoute, traceMapBtn].forEach((btn) => {
      if (!btn) return;
      btn.disabled = outOfRange;
      btn.classList.toggle('opacity-50', outOfRange);
      btn.classList.toggle('cursor-not-allowed', outOfRange);
      btn.title = outOfRange
        ? `Fora do alcance de 200 m a 2,5 km (${prox.formattedDistance})`
        : routeStatus === 'active'
          ? 'Desativar rota no mapa'
          : 'Traçar rota pelas estradas até a loja';
    });

    modeButtons.forEach((btn) => {
      btn.disabled = outOfRange;
      btn.classList.toggle('opacity-50', outOfRange);
      btn.classList.toggle('cursor-not-allowed', outOfRange);
    });
  }

  async function desenharRotaLeaflet(storeLat, storeLon, mode = currentRouteMode) {
    if (!storeMap || !buyerCoords || typeof L === 'undefined') return;

    const mapEl = document.getElementById('storeMap');
    const prox = checkStoreProximity(storeLat, storeLon);
    atualizarMarcadorCompradorNoMapa(false);

    if (prox.known && prox.distanceMeters !== null && prox.distanceMeters <= ARRIVAL_THRESHOLD_METERS) {
      const target = getActiveTargetCoords();
      concluirChegadaRota(target.label || currentProduct?.vendedor_nome || 'Loja');
      return;
    }

    if (prox.known && !prox.allowed) {
      stopRouteWatch();
      clearDrawnRouteLayers();
      routeStatus = 'idle';
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-in-range', 'false');
        mapEl.setAttribute('data-route-status', 'idle');
      }
      storeMap.setView([storeLat, storeLon], 14);
      syncRouteButtonsUI();
      atualizarDistanciaERotaUI();
      return;
    }

    routeStatus = 'active';
    routeArrivedStoreName = null;
    syncRouteButtonsUI();
    startRouteWatch();

    const reqSeq = ++routeRequestSeq;
    const routeBadge = document.getElementById('route-status-badge');
    const distBadge = document.getElementById('productDistanceBadge');
    if (routeBadge) {
      routeBadge.textContent = mode === 'walking' ? 'A traçar rota a pé...' : 'A traçar rota de carro...';
      routeBadge.classList.remove('hidden', 'bg-warning-container', 'text-on-warning-container');
      routeBadge.classList.add('bg-light-primary-container', 'text-light-on-primary-container');
    }
    if (mapEl) {
      mapEl.setAttribute('data-route-status', 'active');
    }

    let routeData = null;
    let rejectedOutOfRange = false;
    try {
      const qs = new URLSearchParams({
        fromLat: String(buyerCoords.lat),
        fromLon: String(buyerCoords.lon),
        toLat: String(storeLat),
        toLon: String(storeLon),
        mode,
        radiusMeters: String(MAX_ROUTE_RANGE_METERS),
      });
      const resp = await fetch(`${API_BASE_URL}/rotas?${qs.toString()}`);
      if (resp.ok) {
        routeData = await resp.json();
      } else if (resp.status === 422) {
        const errBody = await resp.json().catch(() => null);
        if (errBody?.code === 'OUT_OF_RANGE') {
          rejectedOutOfRange = true;
        }
      }
    } catch (_) {
      routeData = null;
    }

    if (reqSeq !== routeRequestSeq || !storeMap || routeStatus !== 'active') return;

    if (rejectedOutOfRange) {
      stopRouteWatch();
      clearDrawnRouteLayers();
      routeStatus = 'idle';
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-in-range', 'false');
        mapEl.setAttribute('data-route-status', 'idle');
      }
      syncRouteButtonsUI();
      atualizarDistanciaERotaUI();
      return;
    }

    clearDrawnRouteLayers();

    const rawCoords = Array.isArray(routeData?.coordinates) && routeData.coordinates.length >= 2
      ? routeData.coordinates
      : [
          [buyerCoords.lat, buyerCoords.lon],
          [storeLat, storeLon],
        ];
    const isFallback = !routeData || Boolean(routeData.fallback) || rawCoords.length < 2;
    const isWalking = mode === 'walking';

    routeCasingPolyline = L.polyline(rawCoords, {
      color: isWalking ? '#1E3A8A' : '#ffffff',
      weight: isWalking ? 7.5 : 8.5,
      dashArray: isWalking ? '1 10' : undefined,
      opacity: isWalking ? 0.85 : 0.94,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(storeMap);

    routePolyline = L.polyline(
      rawCoords,
      isWalking
        ? {
            color: '#2563EB',
            weight: 4.5,
            dashArray: '1 10',
            opacity: 0.98,
            lineJoin: 'round',
            lineCap: 'round',
          }
        : {
            color: isFallback ? '#A13303' : '#1A73E8',
            weight: 5,
            dashArray: isFallback ? '8 8' : undefined,
            opacity: 0.96,
            lineJoin: 'round',
            lineCap: 'round',
          }
    ).addTo(storeMap);

    const midPoint = Array.isArray(routeData?.midpoint) && routeData.midpoint.length === 2
      ? routeData.midpoint
      : rawCoords[Math.floor(rawCoords.length / 2)];

    if (midPoint && routeData?.formattedDuration && routeData?.formattedDistance) {
      const iconName = isWalking ? 'directions_walk' : 'directions_car';
      const bgColor = isFallback ? '#A13303' : '#1A73E8';
      const calloutHtml = `<div style="display:inline-flex;align-items:center;gap:4px;background:${bgColor};color:#ffffff;padding:4px 8px;border-radius:6px;box-shadow:0 3px 10px rgba(15,23,42,0.28);border:1.5px solid #ffffff;white-space:nowrap;font-family:'Red Hat Text',sans-serif;font-size:11px;line-height:1.15;transform:translate(-50%,-120%);">
        <span class="material-symbols-outlined" style="font-size:14px;">${iconName}</span>
        <span><strong>${routeData.formattedDuration}</strong> · ${routeData.formattedDistance}</span>
      </div>`;
      routeCalloutMarker = L.marker(midPoint, {
        interactive: false,
        zIndexOffset: 900,
        icon: L.divIcon({
          className: '',
          html: calloutHtml,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).addTo(storeMap);
    }

    const bounds = routePolyline.getBounds().extend([buyerCoords.lat, buyerCoords.lon]).extend([storeLat, storeLon]);
    storeMap.fitBounds(bounds.pad(0.24), { maxZoom: 16 });

    if (mapEl) {
      mapEl.setAttribute('data-route-points', String(rawCoords.length));
      mapEl.setAttribute('data-route-mode', mode);
      mapEl.setAttribute('data-route-in-range', 'true');
      mapEl.setAttribute('data-route-status', 'active');
      mapEl.setAttribute('data-route-fallback', isFallback ? 'true' : 'false');
    }

    if (routeData && routeData.formattedDuration) {
      routeModeEtas[mode] = routeData.formattedDuration;
      syncRouteModeButtons();
    }

    const otherMode = mode === 'walking' ? 'driving' : 'walking';
    if (!routeModeEtas[otherMode]) {
      const altQs = new URLSearchParams({
        fromLat: String(buyerCoords.lat),
        fromLon: String(buyerCoords.lon),
        toLat: String(storeLat),
        toLon: String(storeLon),
        mode: otherMode,
        radiusMeters: String(MAX_ROUTE_RANGE_METERS),
      });
      fetch(`${API_BASE_URL}/rotas?${altQs.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((alt) => {
          if (reqSeq === routeRequestSeq && routeStatus === 'active' && alt?.formattedDuration) {
            routeModeEtas[otherMode] = alt.formattedDuration;
            syncRouteModeButtons();
          }
        })
        .catch(() => {});
    }

    if (routeData && routeData.label) {
      lastRoadRouteSummary = routeData;
      if (routeBadge) {
        routeBadge.textContent = routeData.label;
        routeBadge.setAttribute('data-route-mode', mode);
        routeBadge.classList.remove('hidden', 'bg-warning-container', 'text-on-warning-container');
        routeBadge.classList.add('bg-light-primary-container', 'text-light-on-primary-container');
      }
      if (distBadge && routeData.formattedDistance) {
        distBadge.textContent = `${routeData.formattedDistance} de si`;
      }
    } else {
      atualizarDistanciaERotaUI();
    }
  }

  async function ativarRotaNoMapa() {
    const target = getActiveTargetCoords();
    if (!currentProduct || currentProduct.vendedor_tipo !== 'empresa' || target.lat === null || target.lon === null) {
      return;
    }
    if (!buyerCoords) {
      const detected = await detectarLocalizacaoAtual();
      if (!detected) {
        if (typeof mostrarToast === 'function') {
          mostrarToast('Ative a sua localização para verificar se a loja está no alcance de 200 m a 2,5 km.', 'info');
        }
        return;
      }
    }

    const prox = checkStoreProximity(target.lat, target.lon);
    document.getElementById('mapa-loja')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    if (prox.known && prox.distanceMeters !== null && prox.distanceMeters <= ARRIVAL_THRESHOLD_METERS) {
      concluirChegadaRota(target.label || currentProduct.vendedor_nome || 'Loja');
      return;
    }

    if (prox.known && !prox.allowed) {
      desativarRotaNoMapa();
      if (typeof mostrarToast === 'function') {
        mostrarToast(
          `Rota indisponível: esta loja está a ${prox.formattedDistance} (alcance máximo de 2,5 km).`,
          'warning'
        );
      }
      return;
    }

    await desenharRotaLeaflet(target.lat, target.lon, currentRouteMode);
  }

  function atualizarDistanciaERotaUI() {
    if (!currentProduct) return;
    const distBadge = document.getElementById('productDistanceBadge');
    const routeBadge = document.getElementById('route-status-badge');
    const isEmpresa = currentProduct.vendedor_tipo === 'empresa';
    const target = getActiveTargetCoords();

    if (!isEmpresa || target.lat === null || target.lon === null) {
      if (distBadge) {
        distBadge.textContent = currentProduct.zona_atuacao || 'Zona combinada';
      }
      if (routeBadge) routeBadge.classList.add('hidden');
      return;
    }

    syncRouteAvailabilityControls();

    const prox = checkStoreProximity(target.lat, target.lon);
    if (prox.known && !prox.allowed) {
      if (distBadge) distBadge.textContent = `${prox.formattedDistance} (fora dos 2,5 km)`;
      if (routeBadge) {
        routeBadge.textContent = `Fora do alcance (${prox.formattedDistance} · máx. 2,5 km)`;
        routeBadge.classList.remove('hidden', 'bg-light-primary-container', 'text-light-on-primary-container');
        routeBadge.classList.add('bg-warning-container', 'text-on-warning-container');
      }
      return;
    }

    if (routeStatus !== 'active') {
      if (routeBadge) routeBadge.classList.add('hidden');
      const estIdle = calcularEstimativaRota(buyerCoords, target.lat, target.lon, currentRouteMode);
      if (estIdle && distBadge) {
        distBadge.textContent = `${estIdle.formatted} de si`;
      } else if (distBadge) {
        distBadge.textContent = selectedBranch?.municipio || currentProduct.vendedor_provincia || 'Luanda';
      }
      return;
    }

    if (lastRoadRouteSummary && lastRoadRouteSummary.mode === currentRouteMode) {
      if (distBadge && lastRoadRouteSummary.formattedDistance) {
        distBadge.textContent = `${lastRoadRouteSummary.formattedDistance} de si`;
      }
      if (routeBadge) {
        routeBadge.textContent = lastRoadRouteSummary.label;
        routeBadge.classList.remove('hidden', 'bg-warning-container', 'text-on-warning-container');
        routeBadge.classList.add('bg-light-primary-container', 'text-light-on-primary-container');
      }
      return;
    }

    const est = calcularEstimativaRota(buyerCoords, target.lat, target.lon, currentRouteMode);
    if (est) {
      if (distBadge) distBadge.textContent = `${est.formatted} de si`;
      if (routeBadge) {
        routeBadge.textContent = est.label;
        routeBadge.classList.remove('hidden', 'bg-warning-container', 'text-on-warning-container');
        routeBadge.classList.add('bg-light-primary-container', 'text-light-on-primary-container');
      }
    } else {
      if (routeBadge) routeBadge.classList.add('hidden');
      if (distBadge) distBadge.textContent = selectedBranch?.municipio || currentProduct.vendedor_provincia || 'Luanda';
    }
  }

  function pintarEstrelas(notaInt) {
    document.querySelectorAll('#productStarBar .star-btn').forEach((btn) => {
      const val = Number(btn.dataset.star);
      const icon = btn.querySelector('.material-symbols-outlined');
      if (!icon) return;
      const filled = val <= notaInt;
      icon.style.fontVariationSettings = filled ? "'FILL' 1" : "'FILL' 0";
      btn.classList.toggle('text-accent-ochre', filled);
      btn.classList.toggle('text-light-outline', !filled);
      btn.onclick = () => {
        const notaSelect = document.getElementById('reviewNota');
        if (notaSelect) notaSelect.value = String(val);
        activateTab('tab-reviews');
        document.getElementById('reviewForm')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
    });
  }

  async function carregarAvaliacoes(produtoId, vendedorId) {
    const listEl = document.getElementById('reviewsList');
    const reviewForm = document.getElementById('reviewForm');
    try {
      const items = await apiCall('GET', `/avaliacoes?produto_id=${produtoId}`);
      renderAvaliacoesList(items || []);
      if (Array.isArray(items) && items.length > 0) {
        const media = (items.reduce((s, r) => s + Number(r.nota || 0), 0) / items.length).toFixed(1);
        setText('[data-rating-avg]', media);
        setText('[data-rating-avg-tab]', media);
        setText('[data-rating-count]', String(items.length));
        setText('[data-rating-count-tab]', String(items.length));
        setText('#indiv-rating-summary', `${media} ★`);
        setText('#company-rating-summary', `${media} ★`);
        pintarEstrelas(Math.round(Number(media)));
      }
    } catch (_) {
      if (listEl) listEl.innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Ainda sem avaliações publicadas.</p>';
    }

    if (reviewForm) {
      reviewForm.onsubmit = async (e) => {
        e.preventDefault();
        if (typeof estaAutenticado !== 'function' || !estaAutenticado()) {
          if (typeof mostrarToast === 'function') mostrarToast('Inicie sessão para publicar uma avaliação.', 'warning');
          window.location.href = '../login/';
          return;
        }
        const nota = Number(document.getElementById('reviewNota')?.value || 5);
        const comentario = document.getElementById('reviewComentario')?.value?.trim() || '';
        try {
          await apiCall('POST', '/avaliacoes', {
            vendedor_id: vendedorId,
            produto_id: produtoId,
            nota,
            comentario,
          });
          if (document.getElementById('reviewComentario')) {
            document.getElementById('reviewComentario').value = '';
          }
          if (typeof mostrarToast === 'function') mostrarToast('Avaliação publicada com sucesso!', 'success');
          await carregarAvaliacoes(produtoId, vendedorId);
        } catch (err) {
          if (typeof mostrarToast === 'function') mostrarToast(err?.message || 'Não foi possível enviar a avaliação.', 'error');
        }
      };
    }
  }

  function renderAvaliacoesList(items) {
    const listEl = document.getElementById('reviewsList');
    if (!listEl) return;
    listEl.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'font-body text-body-md text-light-on-surface-variant';
      empty.textContent = 'Ainda não existem avaliações para este produto. Seja o primeiro a avaliar!';
      listEl.appendChild(empty);
      return;
    }
    for (const r of items) {
      const card = document.createElement('div');
      card.className = 'p-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1';
      const head = document.createElement('div');
      head.className = 'flex items-center justify-between gap-2';
      const author = document.createElement('span');
      author.className = 'font-label text-label-md text-light-on-surface';
      author.textContent = r.avaliador_nome || 'Cliente ByClick';
      const stars = document.createElement('span');
      stars.className = 'font-mono text-label-sm text-accent-ochre tabular-nums';
      stars.textContent = `${'★'.repeat(Number(r.nota || 5))} (${r.nota}/5)`;
      head.append(author, stars);

      const comment = document.createElement('p');
      comment.className = 'font-body text-body-sm text-light-on-surface-variant';
      comment.textContent = r.comentario || 'Interação recomendada.';
      card.append(head, comment);
      listEl.appendChild(card);
    }
  }

  function setText(selector, value) {
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = value;
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/"/g, '&quot;');
  }

  function mostrarErro(msg) {
    const loading = document.getElementById('loadingState');
    if (!loading) return;
    loading.classList.remove('hidden');
    loading.replaceChildren();
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined text-headline-lg text-light-error';
    icon.textContent = 'error_outline';
    const text = document.createElement('p');
    text.className = 'font-body text-body-lg text-light-error';
    text.textContent = msg;
    const backLink = document.createElement('a');
    backLink.href = '../vitrine/';
    backLink.className = 'inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs min-h-10 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta';
    backLink.textContent = 'Voltar para a Vitrine';
    loading.append(icon, text, backLink);
  }
})();
