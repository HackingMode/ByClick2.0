/**
 * Vitrine ByClick — Pesquisa em tempo real de Produtos, Serviços e Imóveis
 * Com geolocalização contínua, raio estrito (200 m – 2,5 km), mapa interactivo e privacidade de vendedores individuais.
 */

(function () {
  const ITENS_POR_PAGINA = 12;
  const FAVORITOS_KEY = 'byclick_favoritos';
  const RATINGS_KEY = 'byclick_vitrine_ratings';
  const MIN_RADIUS_M = 200;
  const MAX_RADIUS_M = 2500;
  const DEFAULT_ACTIVE_RADIUS_M = 2500;
  const DEFAULT_LUANDA = { lat: -8.8147, lon: 13.2302, provincia: 'Luanda', municipio: 'Ingombota', label: 'Ingombota, Luanda' };

  let todasAsOfertas = [];
  let ofertasFiltradas = [];
  let baseRadiusSetting = 'all'; // 'all' | number (200..2500)
  let effectiveRadiusMeters = null; // numeric when active (200..2500) or null for Toda Angola
  let selectedCategories = new Set(['produto', 'servico', 'imovel']);
  let apenasFavoritos = false;
  let apenasNoMapa = false;
  let paginaAtual = 1;
  let searchTimeout = null;
  let ultimaPesquisa = 0;
  let mapVisible = true;

  let userCoords = null; // { lat, lon, provincia, municipio, label }
  let prevMovementCoords = null; // { lat, lon }
  let lastReverseCoords = null; // { lat, lon }
  let movementInfo = { isMoving: false, directionLabel: null, displacementMeters: 0 };
  let watchId = null;

  const ARRIVAL_THRESHOLD_METERS = 20;
  const ARRIVAL_MESSAGE = 'Chegou ao seu destino!!';

  let mainMap = null;
  let mainBuyerMarker = null;
  let mainRadiusCircle = null;
  let mainOffersLayer = null;
  let mainDistanceLine = null;
  let mainRouteCasingLine = null;
  let mainRouteCalloutMarker = null;
  let vitrineRouteMode = 'driving';
  let routeNavState = {
    status: 'idle', // 'idle' | 'active' | 'cancelled' | 'arrived'
    activeTarget: null,
    cancelledTarget: null,
    arrivedTargetName: null,
  };
  let vitrineRouteSeq = 0;
  const markerByOfferKey = new Map();

  let miniMap = null;
  let miniBuyerMarker = null;
  let miniRadiusCircle = null;

  const tabToCategories = {
    todos: ['produto', 'servico', 'imovel'],
    produtos: ['produto'],
    servicos: ['servico'],
    imoveis: ['imovel'],
  };

  const tabMapFromParam = {
    produto: 'produtos',
    produtos: 'produtos',
    servico: 'servicos',
    servicos: 'servicos',
    imovel: 'imoveis',
    imoveis: 'imoveis',
    todos: 'todos',
    all: 'todos',
  };

  function purgeAnyStoredRouteState() {
    try {
      localStorage.removeItem('byclick_vitrine_route');
      sessionStorage.removeItem('byclick_vitrine_route');
    } catch {
      // ignora erro de storage
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    purgeAnyStoredRouteState();
    initMobileMenu();
    atualizarNavbarAuth();
    atualizarBadgeFavoritos();
    inicializarCoordenadasGuardadas();
    aplicarParametrosUrl();
    inicializarMapas();
    bindEventos();
    resetarEstadoRotaCompletamente(false);
    sincronizarControlesRaio();
    sincronizarBotoesTab();
    sincronizarCheckboxesCategoria();
    await carregarOfertas();
  });

  window.addEventListener('pageshow', (event) => {
    purgeAnyStoredRouteState();
    if (event.persisted) {
      resetarEstadoRotaCompletamente(true);
    }
  });

  window.addEventListener('beforeunload', () => {
    pararMonitorizacaoMovimento();
    purgeAnyStoredRouteState();
  });

  function initMobileMenu() {
    const btn = document.getElementById('btnMobileMenu');
    const menu = document.getElementById('mobileMenu');
    const icon = document.getElementById('mobileMenuIcon');
    if (!btn || !menu) return;

    const setOpen = (open) => {
      menu.classList.toggle('hidden', !open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
      if (icon) icon.textContent = open ? 'close' : 'menu';
    };

    btn.addEventListener('click', () => setOpen(menu.classList.contains('hidden')));
    menu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => setOpen(false));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setOpen(false);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024) setOpen(false);
    });
  }

  function atualizarNavbarAuth() {
    const loggedIn = typeof estaAutenticado === 'function' && estaAutenticado();
    const loginBtns = [document.getElementById('btnLogin'), document.getElementById('mobileBtnLogin')];
    const cadastroBtns = [document.getElementById('btnCadastro'), document.getElementById('mobileBtnCadastro')];
    const painelBtns = [document.getElementById('btnPainel'), document.getElementById('mobileBtnPainel')];

    if (loggedIn) {
      loginBtns.forEach((el) => { if (el) el.style.display = 'none'; });
      cadastroBtns.forEach((el) => { if (el) el.style.display = 'none'; });

      let panelHref = '../paineis/painel_comprador/painel_comprador.html';
      try {
        const userData = JSON.parse(localStorage.getItem('usuario') || '{}');
        if (typeof resolverUrlPainelUsuario === 'function') {
          panelHref = resolverUrlPainelUsuario(userData, '../paineis/');
        } else {
          const tipoRaw = userData.tipo_utilizador || 'comprador';
          const isPureEmpresa =
            !userData.perfil_individual?.id &&
            (tipoRaw === 'empresa' || userData.tipo_vendedor === 'empresa' || userData.perfil_vendedor?.tipo_vendedor === 'empresa');
          const panelMap = {
            comprador: '../paineis/painel_comprador/painel_comprador.html',
            vendedor: '../paineis/painel_vendedor/painel_vendedor.html',
            anunciante: '../paineis/painel_vendedor/painel_vendedor.html',
            empresa: '../paineis/painel_empresa/painel_empresa.html',
            admin: '../paineis/painel_admin/painel_admin.html',
          };
          panelHref = isPureEmpresa ? panelMap.empresa : (panelMap[tipoRaw] || panelMap.comprador);
        }
      } catch {
        panelHref = '../paineis/painel_comprador/painel_comprador.html';
      }

      painelBtns.forEach((el) => {
        if (el) {
          el.style.display = 'inline-flex';
          el.href = panelHref;
        }
      });
    } else {
      loginBtns.forEach((el) => { if (el) el.style.display = ''; });
      cadastroBtns.forEach((el) => { if (el) el.style.display = ''; });
      painelBtns.forEach((el) => { if (el) el.style.display = 'none'; });
    }
  }

  function inicializarCoordenadasGuardadas() {
    try {
      const userData = JSON.parse(localStorage.getItem('usuario') || '{}');
      if (userData?.endereco?.latitude && userData?.endereco?.longitude) {
        const provincia = userData.endereco.provincia || null;
        const municipio = userData.endereco.municipio || null;
        userCoords = {
          lat: Number(userData.endereco.latitude),
          lon: Number(userData.endereco.longitude),
          provincia,
          municipio,
          label: [municipio, provincia].filter(Boolean).join(', ') || 'Localização da conta',
        };
        baseRadiusSetting = DEFAULT_ACTIVE_RADIUS_M;
        effectiveRadiusMeters = DEFAULT_ACTIVE_RADIUS_M;
        atualizarLabelsLocalizacao();
      }
    } catch {
      // ignora erro de parse
    }
  }

  function aplicarParametrosUrl() {
    const params = new URLSearchParams(window.location.search);
    const tipoParam = (params.get('tipo') || '').toLowerCase().trim();
    const catParam = (params.get('categoria') || '').trim();
    const qParam = (params.get('q') || '').trim();
    const maxPrecoParam = (params.get('max_preco') || '').trim();
    const raioParam = (params.get('raio_m') || '').trim();

    if (tipoParam && tabMapFromParam[tipoParam]) {
      const mapped = tabMapFromParam[tipoParam];
      selectedCategories = new Set(tabToCategories[mapped] || ['produto', 'servico', 'imovel']);
    } else if (catParam && tabMapFromParam[catParam.toLowerCase()]) {
      const mapped = tabMapFromParam[catParam.toLowerCase()];
      selectedCategories = new Set(tabToCategories[mapped] || ['produto', 'servico', 'imovel']);
    }

    const searchInput = document.getElementById('search-query');
    if (searchInput) {
      if (qParam) searchInput.value = qParam;
      else if (catParam && !tabMapFromParam[catParam.toLowerCase()]) searchInput.value = catParam;
    }

    if (maxPrecoParam) {
      setMaxPriceInputs(maxPrecoParam);
    }

    if (raioParam && raioParam !== 'all' && Number.isFinite(Number(raioParam))) {
      baseRadiusSetting = clampRadius(Number(raioParam));
      effectiveRadiusMeters = baseRadiusSetting;
    }
  }

  function clampRadius(meters) {
    return Math.min(MAX_RADIUS_M, Math.max(MIN_RADIUS_M, Math.round(Number(meters))));
  }

  function calcularHaversineKm(lat1, lon1, lat2, lon2) {
    if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
    const R = 6371;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function calcularDirecaoCardinal(lat1, lon1, lat2, lon2) {
    if (lat1 === lat2 && lon1 === lon2) return null;
    const toRad = (d) => (d * Math.PI) / 180;
    const toDeg = (r) => (r * 180) / Math.PI;
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const dLon = toRad(lon2 - lon1);
    const y = Math.sin(dLon) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
    const deg = (toDeg(Math.atan2(y, x)) + 360) % 360;
    const dirs = ['Norte', 'Nordeste', 'Este', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'];
    return dirs[Math.round(deg / 45) % 8];
  }

  function bindEventos() {
    // Top tabs synchronized with sidebar checkboxes
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab || 'todos';
        selectedCategories = new Set(tabToCategories[tab] || ['produto', 'servico', 'imovel']);
        sincronizarBotoesTab();
        sincronizarCheckboxesCategoria();
        carregarOfertas();
      });
    });

    // Sidebar checkboxes
    document.querySelectorAll('.cat-checkbox').forEach((cb) => {
      cb.addEventListener('change', () => {
        const next = new Set();
        document.querySelectorAll('.cat-checkbox:checked').forEach((checked) => {
          if (checked.dataset.catCheck) next.add(checked.dataset.catCheck);
        });
        selectedCategories = next;
        sincronizarBotoesTab();
        carregarOfertas();
      });
    });

    const form = document.getElementById('smart-search-form');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        carregarOfertas();
      });
    }

    const searchQueryInput = document.getElementById('search-query');
    if (searchQueryInput) {
      searchQueryInput.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => carregarOfertas(), 180);
      });
    }

    // Price inputs synced between top bar and sidebar
    const topMax = document.getElementById('max-price-input');
    const sideMax = document.getElementById('sidebar-max-price-input');
    const minPriceInput = document.getElementById('min-price-input');

    topMax?.addEventListener('input', () => {
      if (sideMax && sideMax.value !== topMax.value) sideMax.value = topMax.value;
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => carregarOfertas(), 180);
    });
    sideMax?.addEventListener('input', () => {
      if (topMax && topMax.value !== sideMax.value) topMax.value = sideMax.value;
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => carregarOfertas(), 180);
    });
    minPriceInput?.addEventListener('input', () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => carregarOfertas(), 180);
    });

    // Radius controls: select, range slider, presets
    document.getElementById('radius-select')?.addEventListener('change', async (e) => {
      await definirRaio(e.target.value);
    });

    document.getElementById('radius-slider')?.addEventListener('input', (e) => {
      const val = clampRadius(e.target.value);
      baseRadiusSetting = val;
      effectiveRadiusMeters = val;
      sincronizarControlesRaio();
      atualizarLabelsLocalizacao();
      atualizarCamadaRaioMapa();
    });
    document.getElementById('radius-slider')?.addEventListener('change', async (e) => {
      await definirRaio(e.target.value);
    });

    document.querySelectorAll('.radius-preset-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await definirRaio(btn.dataset.radiusPreset || 'all');
      });
    });

    document.querySelectorAll('.vitrine-route-mode-btn[data-vitrine-route-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        vitrineRouteMode = btn.dataset.vitrineRouteMode === 'walking' ? 'walking' : 'driving';
        document.querySelectorAll('.vitrine-route-mode-btn[data-vitrine-route-mode]').forEach((b) => {
          const active = b.dataset.vitrineRouteMode === vitrineRouteMode;
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
          b.classList.toggle('bg-light-primary', active);
          b.classList.toggle('text-light-on-primary', active);
          b.classList.toggle('text-light-on-surface-variant', !active);
          b.classList.toggle('hover:text-light-on-surface', !active);
        });
        if (routeNavState.status === 'active' && routeNavState.activeTarget) {
          desenharLinhaDistancia(
            routeNavState.activeTarget.lat,
            routeNavState.activeTarget.lon,
            routeNavState.activeTarget.name
          );
        }
      });
    });

    document.getElementById('btn-cancel-vitrine-route')?.addEventListener('click', () => {
      cancelarRotaAtual();
    });

    document.getElementById('btn-reactivate-vitrine-route')?.addEventListener('click', () => {
      reativarRotaCancelada();
    });

    document.getElementById('btn-restart-vitrine-route')?.addEventListener('click', () => {
      reiniciarRotaAtual();
    });

    document.getElementById('btn-dismiss-cancelled-route')?.addEventListener('click', () => {
      resetarEstadoRotaCompletamente(true);
    });

    document.getElementById('btn-dismiss-arrival')?.addEventListener('click', () => {
      resetarEstadoRotaCompletamente(true);
    });

    // Availability & Favorites checkboxes
    document.getElementById('filter-only-map')?.addEventListener('change', (e) => {
      apenasNoMapa = !!e.target.checked;
      aplicarFiltrosLocais();
    });

    const syncFavCheckbox = (checked) => {
      apenasFavoritos = !!checked;
      const favCb = document.getElementById('filter-only-fav');
      if (favCb) favCb.checked = apenasFavoritos;
      atualizarEstadoBotaoFavoritos();
      aplicarFiltrosLocais();
    };

    document.getElementById('filter-only-fav')?.addEventListener('change', (e) => {
      syncFavCheckbox(e.target.checked);
    });

    document.getElementById('header-fav-btn')?.addEventListener('click', () => {
      syncFavCheckbox(!apenasFavoritos);
    });

    document.getElementById('sort-select')?.addEventListener('change', () => aplicarFiltrosLocais());

    // Live tracking toggles
    document.getElementById('toggle-live-tracking')?.addEventListener('change', (e) => {
      if (e.target.checked && userCoords) {
        iniciarMonitorizacaoMovimento();
      } else {
        pararMonitorizacaoMovimento();
      }
      atualizarLabelsLocalizacao();
    });
    document.getElementById('toggle-adaptive-radius')?.addEventListener('change', () => {
      if (baseRadiusSetting !== 'all') {
        effectiveRadiusMeters = clampRadius(baseRadiusSetting);
        sincronizarControlesRaio();
        carregarOfertas();
      }
    });

    // Geo activation buttons
    document.getElementById('header-geo-btn')?.addEventListener('click', () => ativarLocalizacaoTempoReal(false));
    document.getElementById('hero-geo-btn')?.addEventListener('click', () => ativarLocalizacaoTempoReal(false));
    document.getElementById('sidebar-geo-btn')?.addEventListener('click', () => ativarLocalizacaoTempoReal(false));
    document.getElementById('mobile-geo-btn')?.addEventListener('click', () => {
      document.getElementById('mobileMenu')?.classList.add('hidden');
      ativarLocalizacaoTempoReal(false);
    });

    // Clear & widen buttons
    const clearHandler = () => limparTodosFiltros();
    document.getElementById('btn-clear-filters')?.addEventListener('click', clearHandler);
    document.getElementById('btn-reset-empty')?.addEventListener('click', clearHandler);
    document.getElementById('btn-widen-2500m')?.addEventListener('click', () => definirRaio('2500'));

    // Map toggle & mobile sidebar toggle
    document.getElementById('btn-toggle-map')?.addEventListener('click', () => {
      setMapVisible(!mapVisible);
    });
    document.getElementById('btn-focus-main-map')?.addEventListener('click', () => {
      setMapVisible(true);
      document.getElementById('vitrine-map-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    document.getElementById('btn-mobile-filters')?.addEventListener('click', (e) => {
      const aside = document.getElementById('sidebar-filters');
      if (!aside) return;
      const isHidden = aside.classList.contains('hidden');
      aside.classList.toggle('hidden', !isHidden);
      aside.classList.toggle('flex', isHidden);
      e.currentTarget.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
      if (isHidden && miniMap) {
        setTimeout(() => miniMap.invalidateSize(), 120);
      }
    });
  }

  function setMapVisible(visible) {
    mapVisible = visible;
    const section = document.getElementById('vitrine-map-section');
    const btn = document.getElementById('btn-toggle-map');
    const lbl = document.getElementById('btn-toggle-map-label');
    if (section) section.classList.toggle('hidden', !visible);
    if (btn) btn.setAttribute('aria-expanded', visible ? 'true' : 'false');
    if (lbl) lbl.textContent = visible ? 'Ocultar mapa' : 'Mostrar mapa';
    if (visible && mainMap) {
      setTimeout(() => mainMap.invalidateSize(), 120);
    }
  }

  function setMaxPriceInputs(val) {
    const topMax = document.getElementById('max-price-input');
    const sideMax = document.getElementById('sidebar-max-price-input');
    if (topMax) topMax.value = val;
    if (sideMax) sideMax.value = val;
  }

  async function definirRaio(rawValue) {
    if (rawValue === 'all' || rawValue === '' || rawValue == null) {
      baseRadiusSetting = 'all';
      effectiveRadiusMeters = null;
      sincronizarControlesRaio();
      atualizarLabelsLocalizacao();
      await carregarOfertas();
      return;
    }

    const clamped = clampRadius(rawValue);
    baseRadiusSetting = clamped;
    effectiveRadiusMeters = clamped;
    sincronizarControlesRaio();

    if (!userCoords) {
      await ativarLocalizacaoTempoReal(true, clamped);
      return;
    }

    atualizarLabelsLocalizacao();
    await carregarOfertas();
  }

  function limparTodosFiltros() {
    const searchInput = document.getElementById('search-query');
    const minPriceInput = document.getElementById('min-price-input');
    const sortSelect = document.getElementById('sort-select');
    const onlyMapCb = document.getElementById('filter-only-map');
    const onlyFavCb = document.getElementById('filter-only-fav');

    if (searchInput) searchInput.value = '';
    if (minPriceInput) minPriceInput.value = '';
    setMaxPriceInputs('');
    if (sortSelect) sortSelect.value = 'relevancia';
    if (onlyMapCb) onlyMapCb.checked = false;
    if (onlyFavCb) onlyFavCb.checked = false;

    apenasNoMapa = false;
    apenasFavoritos = false;
    selectedCategories = new Set(['produto', 'servico', 'imovel']);

    if (userCoords) {
      baseRadiusSetting = DEFAULT_ACTIVE_RADIUS_M;
      effectiveRadiusMeters = DEFAULT_ACTIVE_RADIUS_M;
    } else {
      baseRadiusSetting = 'all';
      effectiveRadiusMeters = null;
    }

    resetarEstadoRotaCompletamente(false);
    atualizarEstadoBotaoFavoritos();
    sincronizarBotoesTab();
    sincronizarCheckboxesCategoria();
    sincronizarControlesRaio();
    atualizarLabelsLocalizacao();
    carregarOfertas();
  }

  function getActiveTabName() {
    if (selectedCategories.size === 3 || selectedCategories.size === 0) return 'todos';
    if (selectedCategories.size === 1) {
      const only = Array.from(selectedCategories)[0];
      if (only === 'produto') return 'produtos';
      if (only === 'servico') return 'servicos';
      if (only === 'imovel') return 'imoveis';
    }
    return 'personalizado';
  }

  function sincronizarBotoesTab() {
    const activeTab = getActiveTabName();
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = (btn.dataset.tab || 'todos') === activeTab;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.className = active
        ? 'tab-btn inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-md transition-colors duration-state-change'
        : 'tab-btn inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change';
    });
  }

  function sincronizarCheckboxesCategoria() {
    document.querySelectorAll('.cat-checkbox').forEach((cb) => {
      cb.checked = selectedCategories.has(cb.dataset.catCheck || '');
    });
  }

  function formatRadiusLabel(radiusVal) {
    if (radiusVal == null || radiusVal === 'all') return 'Toda Angola';
    const meters = Number(radiusVal);
    if (!Number.isFinite(meters) || meters <= 0) return 'Toda Angola';
    if (meters >= 1000) {
      const km = meters / 1000;
      return `${Number.isInteger(km) ? km : km.toFixed(1).replace('.', ',')} km`;
    }
    return `${Math.round(meters)} m`;
  }

  function sincronizarControlesRaio() {
    const selectEl = document.getElementById('radius-select');
    const sliderEl = document.getElementById('radius-slider');
    const displayEl = document.getElementById('radius-display-value');
    const activeVal = effectiveRadiusMeters != null ? String(effectiveRadiusMeters) : 'all';

    if (selectEl) {
      const exactOption = Array.from(selectEl.options).find((o) => o.value === activeVal);
      if (exactOption) {
        selectEl.value = activeVal;
      } else if (effectiveRadiusMeters != null) {
        // Custom slider radius: highlight nearest preset or keep custom value
        let customOpt = selectEl.querySelector('option[data-custom-radius="1"]');
        if (!customOpt) {
          customOpt = document.createElement('option');
          customOpt.dataset.customRadius = '1';
          selectEl.appendChild(customOpt);
        }
        customOpt.value = String(effectiveRadiusMeters);
        customOpt.textContent = `Raio de ${formatRadiusLabel(effectiveRadiusMeters)}`;
        selectEl.value = String(effectiveRadiusMeters);
      } else {
        selectEl.value = 'all';
      }
    }

    if (sliderEl && effectiveRadiusMeters != null) {
      sliderEl.value = String(effectiveRadiusMeters);
    }

    if (displayEl) {
      displayEl.textContent = formatRadiusLabel(effectiveRadiusMeters);
    }

    document.querySelectorAll('.radius-preset-btn').forEach((btn) => {
      const preset = btn.dataset.radiusPreset;
      const isMatch =
        (preset === 'all' && effectiveRadiusMeters == null) ||
        (effectiveRadiusMeters != null && Number(preset) === Number(effectiveRadiusMeters));
      btn.className = isMatch
        ? 'radius-preset-btn px-2.5 py-1 rounded-full border border-light-primary bg-light-primary-container text-light-on-primary-container font-label text-label-sm'
        : 'radius-preset-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-sm hover:border-light-primary';
    });
  }

  function atualizarLabelsLocalizacao() {
    const headerGeoLabel = document.getElementById('header-geo-label');
    const heroGeoText = document.getElementById('hero-geo-text');
    const heroGeoBtn = document.getElementById('hero-geo-btn');
    const detectedEl = document.getElementById('geo-detected-locality');
    const liveStatus = document.getElementById('live-movement-status');
    const liveText = document.getElementById('live-movement-text');
    const radiusLabel = formatRadiusLabel(effectiveRadiusMeters);

    if (headerGeoLabel) {
      const prefix = userCoords ? userCoords.label : 'Ativar localização';
      headerGeoLabel.textContent = `${prefix} · ${radiusLabel}`;
    }
    if (heroGeoText) {
      heroGeoText.textContent = userCoords
        ? `Localização ativa: ${userCoords.label}`
        : 'Ativar localização em tempo real';
    }
    if (heroGeoBtn) {
      heroGeoBtn.classList.toggle('bg-light-primary', Boolean(userCoords));
      heroGeoBtn.classList.toggle('text-light-on-primary', Boolean(userCoords));
      heroGeoBtn.classList.toggle('bg-light-primary-container', !userCoords);
      heroGeoBtn.classList.toggle('text-light-on-primary-container', !userCoords);
    }
    if (detectedEl) {
      detectedEl.textContent = userCoords ? userCoords.label : 'Localização desativada';
    }
    if (liveStatus && liveText) {
      if (userCoords && watchId !== null) {
        liveStatus.classList.remove('hidden');
        liveStatus.classList.add('inline-flex');
        if (movementInfo.isMoving && movementInfo.directionLabel) {
          liveText.textContent = `Em movimento (${movementInfo.directionLabel}) · Raio ${radiusLabel}`;
        } else {
          liveText.textContent = `GPS contínuo ativo · ${userCoords.label}`;
        }
      } else {
        liveStatus.classList.add('hidden');
        liveStatus.classList.remove('inline-flex');
      }
    }
  }

  async function reverterLocalidadeComprador(lat, lon) {
    try {
      const resp = await fetch(
        `${API_BASE_URL}/localidades/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`
      );
      if (!resp.ok) return null;
      return await resp.json();
    } catch {
      return null;
    }
  }

  async function atualizarLocalidadeEDistancias(lat, lon, speedMps, headingDeg, forceReverse) {
    const prev = prevMovementCoords;
    const distMovedKm = prev ? calcularHaversineKm(prev.lat, prev.lon, lat, lon) : 0;
    const distMovedM = distMovedKm ? Math.round(distMovedKm * 1000) : 0;

    const adaptiveEnabled = !!document.getElementById('toggle-adaptive-radius')?.checked;
    const speed = speedMps != null && Number.isFinite(Number(speedMps)) ? Number(speedMps) : 0;
    const isMoving = speed >= 1.2 || distMovedM >= 15;
    let directionLabel = null;
    if (isMoving && prev && distMovedM >= 5) {
      directionLabel = calcularDirecaoCardinal(prev.lat, prev.lon, lat, lon);
    }
    movementInfo = { isMoving, directionLabel, displacementMeters: distMovedM };

    if (adaptiveEnabled && baseRadiusSetting !== 'all') {
      const baseM = clampRadius(baseRadiusSetting);
      if (isMoving) {
        const factor = speed >= 8 || distMovedM >= 300 ? 1.4 : 1.15;
        effectiveRadiusMeters = clampRadius(Math.round(baseM * factor));
      } else {
        effectiveRadiusMeters = baseM;
      }
      sincronizarControlesRaio();
    }

    const shouldReverse =
      forceReverse ||
      !lastReverseCoords ||
      (calcularHaversineKm(lastReverseCoords.lat, lastReverseCoords.lon, lat, lon) || 0) >= 0.25;

    let provincia = userCoords?.provincia || null;
    let municipio = userCoords?.municipio || null;
    let label = userCoords?.label || 'Sua localização';

    if (shouldReverse) {
      const geo = await reverterLocalidadeComprador(lat, lon);
      if (geo) {
        provincia = geo.provincia || provincia;
        municipio = geo.municipio || municipio;
        const rawParts = [geo.bairro, municipio, provincia].filter(Boolean);
        const deduped = [];
        for (const part of rawParts) {
          const norm = String(part).trim().toLowerCase();
          if (norm && !deduped.some((existing) => existing.toLowerCase() === norm)) {
            deduped.push(String(part).trim());
          }
        }
        label = deduped.slice(0, 2).join(', ') || municipio || provincia || 'Sua localização';
        lastReverseCoords = { lat, lon };
      }
    }

    prevMovementCoords = { lat, lon };
    userCoords = { lat, lon, provincia, municipio, label };
    atualizarLabelsLocalizacao();
    verificarChegadaNaPosicaoAtual();
  }

  function iniciarMonitorizacaoMovimento() {
    if (!('geolocation' in navigator) || typeof navigator.geolocation.watchPosition !== 'function') {
      return;
    }
    pararMonitorizacaoMovimento();

    watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLon = pos.coords.longitude;
        const arrivedOnWatch = verificarChegadaEmCoordenadas(nextLat, nextLon);
        if (userCoords && !arrivedOnWatch) {
          const deltaKm = calcularHaversineKm(userCoords.lat, userCoords.lon, nextLat, nextLon) || 0;
          if (deltaKm * 1000 < 5) return; // ignora micro-ruído estacionário (< 5m)
        }
        await atualizarLocalidadeEDistancias(
          nextLat,
          nextLon,
          pos.coords.speed,
          pos.coords.heading,
          false
        );
        await carregarOfertas();
      },
      () => {
        // Silencia erros intermitentes de GPS durante watchPosition
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  }

  function pararMonitorizacaoMovimento() {
    if (watchId !== null && 'geolocation' in navigator && typeof navigator.geolocation.clearWatch === 'function') {
      navigator.geolocation.clearWatch(watchId);
    }
    watchId = null;
  }

  async function ativarLocalizacaoTempoReal(silentFallback, explicitRadiusMeters) {
    const heroGeoText = document.getElementById('hero-geo-text');
    if (heroGeoText) heroGeoText.textContent = 'A detectar localidade...';

    const obterPosicaoBrowser = () =>
      new Promise((resolve, reject) => {
        if (!('geolocation' in navigator)) {
          reject(new Error('Geolocalização indisponível'));
          return;
        }
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 5000,
          maximumAge: 15000,
        });
      });

    let lat;
    let lon;
    let usedFallback = false;

    try {
      const pos = await obterPosicaoBrowser();
      lat = pos.coords.latitude;
      lon = pos.coords.longitude;
    } catch {
      usedFallback = true;
      try {
        const userData = JSON.parse(localStorage.getItem('usuario') || '{}');
        if (userData?.endereco?.latitude && userData?.endereco?.longitude) {
          lat = Number(userData.endereco.latitude);
          lon = Number(userData.endereco.longitude);
        } else {
          lat = DEFAULT_LUANDA.lat;
          lon = DEFAULT_LUANDA.lon;
        }
      } catch {
        lat = DEFAULT_LUANDA.lat;
        lon = DEFAULT_LUANDA.lon;
      }
    }

    if (explicitRadiusMeters) {
      baseRadiusSetting = clampRadius(explicitRadiusMeters);
      effectiveRadiusMeters = baseRadiusSetting;
    } else if (baseRadiusSetting === 'all') {
      baseRadiusSetting = DEFAULT_ACTIVE_RADIUS_M;
      effectiveRadiusMeters = DEFAULT_ACTIVE_RADIUS_M;
    }

    await atualizarLocalidadeEDistancias(lat, lon, 0, null, true);

    if (document.getElementById('toggle-live-tracking')?.checked) {
      iniciarMonitorizacaoMovimento();
    }

    sincronizarControlesRaio();
    atualizarLabelsLocalizacao();

    if (!silentFallback && typeof mostrarToast === 'function') {
      mostrarToast(
        usedFallback
          ? `Localização definida para ${userCoords.label}.`
          : `Localização ativa em ${userCoords.label}!`,
        usedFallback ? 'info' : 'success'
      );
    }

    await carregarOfertas();
  }

  async function carregarOfertas() {
    const pesquisaAtual = ++ultimaPesquisa;
    const loading = document.getElementById('loading-state');
    if (loading && todasAsOfertas.length === 0) loading.classList.remove('hidden');

    const query = (document.getElementById('search-query')?.value || '').trim();
    const minPrice = (document.getElementById('min-price-input')?.value || '').trim();
    const maxPrice = (document.getElementById('max-price-input')?.value || '').trim();

    try {
      const baseParams = new URLSearchParams();
      baseParams.set('limit', '120');
      if (query) baseParams.set('q', query);
      if (minPrice !== '') baseParams.set('min_preco', minPrice);
      if (maxPrice !== '') baseParams.set('max_preco', maxPrice);

      if (userCoords) {
        baseParams.set('lat', String(userCoords.lat));
        baseParams.set('lon', String(userCoords.lon));
        if (userCoords.provincia) baseParams.set('buyer_provincia', userCoords.provincia);
        if (userCoords.municipio) baseParams.set('buyer_municipio', userCoords.municipio);
      }

      if (effectiveRadiusMeters != null) {
        baseParams.set('raio_m', String(effectiveRadiusMeters));
      }

      // If single category is active, send explicit `tipo` to backend too
      const catsArr = Array.from(selectedCategories);
      let dados;
      let dadosContagem;

      if (catsArr.length === 1) {
        const singleParams = new URLSearchParams(baseParams.toString());
        singleParams.set('tipo', catsArr[0]);
        const [resCat, resAll] = await Promise.all([
          apiCall('GET', `/vitrine/pesquisa?${singleParams.toString()}`),
          apiCall('GET', `/vitrine/pesquisa?${baseParams.toString()}`),
        ]);
        if (pesquisaAtual !== ultimaPesquisa) return;
        dados = Array.isArray(resCat) ? resCat : [];
        dadosContagem = Array.isArray(resAll) ? resAll : dados;
      } else {
        const resAll = await apiCall('GET', `/vitrine/pesquisa?${baseParams.toString()}`);
        if (pesquisaAtual !== ultimaPesquisa) return;
        const dadosAll = Array.isArray(resAll) ? resAll : [];
        dadosContagem = dadosAll;
        dados = catsArr.length === 0
          ? []
          : dadosAll.filter((item) => selectedCategories.has(item.tipo));
      }

      atualizarContadoresCategoria(dadosContagem);
      todasAsOfertas = dados;
    } catch (erro) {
      if (pesquisaAtual !== ultimaPesquisa) return;
      console.error('Erro ao carregar vitrine:', erro);
      todasAsOfertas = [];
    } finally {
      if (loading) loading.classList.add('hidden');
    }

    aplicarFiltrosLocais();
  }

  function atualizarContadoresCategoria(lista) {
    const counts = { produto: 0, servico: 0, imovel: 0 };
    (lista || []).forEach((item) => {
      if (counts[item.tipo] !== undefined) counts[item.tipo]++;
    });
    const elProd = document.getElementById('cat-count-produto');
    const elServ = document.getElementById('cat-count-servico');
    const elImov = document.getElementById('cat-count-imovel');
    if (elProd) elProd.textContent = String(counts.produto);
    if (elServ) elServ.textContent = String(counts.servico);
    if (elImov) elImov.textContent = String(counts.imovel);
  }

  function aplicarFiltrosLocais() {
    const sort = document.getElementById('sort-select')?.value || 'relevancia';
    const favoritos = getFavoritos();
    let lista = [...todasAsOfertas];

    if (apenasNoMapa) {
      lista = lista.filter((item) => Boolean(item.pode_exibir_no_mapa));
    }

    if (apenasFavoritos) {
      lista = lista.filter((item) =>
        favoritos.some((f) => Number(f.id) === Number(item.id) && f.tipo === item.tipo)
      );
    }

    switch (sort) {
      case 'preco_asc':
        lista.sort((a, b) => Number(a.preco || 0) - Number(b.preco || 0));
        break;
      case 'preco_desc':
        lista.sort((a, b) => Number(b.preco || 0) - Number(a.preco || 0));
        break;
      case 'avaliacao':
        lista.sort((a, b) => Number(b.avaliacao_media || 0) - Number(a.avaliacao_media || 0));
        break;
      default:
        lista.sort((a, b) => {
          const da = a.distancia_km ?? Number.POSITIVE_INFINITY;
          const db = b.distancia_km ?? Number.POSITIVE_INFINITY;
          if (da !== db) return da - db;
          return Number(b.avaliacao_media || 0) - Number(a.avaliacao_media || 0);
        });
        break;
    }

    ofertasFiltradas = lista;
    paginaAtual = 1;
    atualizarSubtituloECabecalhoResultados();
    renderizarChipsFiltrosAtivos();
    atualizarMarcadoresMapa();
    renderizarPagina();
  }

  function atualizarSubtituloECabecalhoResultados() {
    const heading = document.getElementById('results-heading');
    const subtitle = document.getElementById('results-subtitle');
    const total = ofertasFiltradas.length;

    if (heading) {
      if (userCoords) {
        heading.textContent =
          total === 1
            ? `1 oferta próxima a ${userCoords.label}`
            : `${total} ofertas próximas a ${userCoords.label}`;
      } else {
        heading.textContent =
          total === 1 ? '1 oferta na vitrine' : `${total} ofertas em Angola`;
      }
    }

    if (subtitle) {
      const radiusText =
        effectiveRadiusMeters != null
          ? `no raio de ${formatRadiusLabel(effectiveRadiusMeters)}`
          : 'em toda Angola';
      const catsNames = [];
      if (selectedCategories.has('produto')) catsNames.push('produtos');
      if (selectedCategories.has('servico')) catsNames.push('serviços');
      if (selectedCategories.has('imovel')) catsNames.push('imóveis');
      const tipoLabel = catsNames.length > 0 ? catsNames.join(', ') : 'nenhuma categoria seleccionada';
      const movTag =
        movementInfo.isMoving && movementInfo.directionLabel
          ? ` · Em movimento (${movementInfo.directionLabel})`
          : '';
      subtitle.textContent = `A exibir ${tipoLabel} ${radiusText}${movTag}.`;
    }
  }

  function renderizarChipsFiltrosAtivos() {
    const container = document.getElementById('active-filter-chips');
    if (!container) return;

    const chips = [];
    if (userCoords || effectiveRadiusMeters != null) {
      const locLabel = userCoords ? userCoords.label : 'Localização';
      const radLabel = formatRadiusLabel(effectiveRadiusMeters);
      chips.push({
        key: 'geo',
        label: `${locLabel} · ${radLabel}`,
        onRemove: () => definirRaio('all'),
      });
    }

    const q = (document.getElementById('search-query')?.value || '').trim();
    if (q) {
      chips.push({
        key: 'q',
        label: `Pesquisa: "${q}"`,
        onRemove: () => {
          const inp = document.getElementById('search-query');
          if (inp) inp.value = '';
          carregarOfertas();
        },
      });
    }

    if (selectedCategories.size > 0 && selectedCategories.size < 3) {
      const mapLabel = { produto: 'Produtos', servico: 'Serviços', imovel: 'Imóveis' };
      const names = Array.from(selectedCategories).map((c) => mapLabel[c] || c).join(' + ');
      chips.push({
        key: 'cat',
        label: `Categoria: ${names}`,
        onRemove: () => {
          selectedCategories = new Set(['produto', 'servico', 'imovel']);
          sincronizarBotoesTab();
          sincronizarCheckboxesCategoria();
          carregarOfertas();
        },
      });
    }

    const minP = (document.getElementById('min-price-input')?.value || '').trim();
    const maxP = (document.getElementById('max-price-input')?.value || '').trim();
    if (minP || maxP) {
      let priceLabel = '';
      if (minP && maxP) {
        priceLabel = `${Number(minP).toLocaleString('pt-AO')} – ${Number(maxP).toLocaleString('pt-AO')} Kz`;
      } else if (maxP) {
        priceLabel = `Até ${Number(maxP).toLocaleString('pt-AO')} Kz`;
      } else {
        priceLabel = `Desde ${Number(minP).toLocaleString('pt-AO')} Kz`;
      }
      chips.push({
        key: 'price',
        label: priceLabel,
        onRemove: () => {
          const minEl = document.getElementById('min-price-input');
          if (minEl) minEl.value = '';
          setMaxPriceInputs('');
          carregarOfertas();
        },
      });
    }

    if (apenasNoMapa) {
      chips.push({
        key: 'mapOnly',
        label: 'Com localização no mapa',
        onRemove: () => {
          apenasNoMapa = false;
          const cb = document.getElementById('filter-only-map');
          if (cb) cb.checked = false;
          aplicarFiltrosLocais();
        },
      });
    }

    if (apenasFavoritos) {
      chips.push({
        key: 'fav',
        label: 'Apenas favoritos',
        onRemove: () => {
          apenasFavoritos = false;
          const cb = document.getElementById('filter-only-fav');
          if (cb) cb.checked = false;
          atualizarEstadoBotaoFavoritos();
          aplicarFiltrosLocais();
        },
      });
    }

    if (chips.length === 0) {
      container.innerHTML = '';
      container.classList.add('hidden');
      container.classList.remove('flex');
      return;
    }

    container.classList.remove('hidden');
    container.classList.add('flex');
    container.innerHTML = chips
      .map(
        (c, idx) => `
          <span class="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-md border border-light-outline-variant">
            <span>${escapeHtml(c.label)}</span>
            <button type="button" data-chip-idx="${idx}" aria-label="Remover filtro ${escapeHtml(c.label)}" class="chip-remove-btn inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-light-surface-container-high text-light-on-surface-variant">
              <span class="material-symbols-outlined text-body-md" aria-hidden="true">close</span>
            </button>
          </span>
        `
      )
      .join('');

    container.querySelectorAll('.chip-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.chipIdx);
        if (chips[i]?.onRemove) chips[i].onRemove();
      });
    });
  }

  // ─────────────── LEAFLET MAPS ───────────────

  function inicializarMapas() {
    if (typeof L === 'undefined') return;
    const center = userCoords ? [userCoords.lat, userCoords.lon] : [DEFAULT_LUANDA.lat, DEFAULT_LUANDA.lon];

    const mainEl = document.getElementById('vitrine-main-map');
    if (mainEl && !mainMap) {
      mainMap = L.map(mainEl, { zoomControl: true }).setView(center, 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(mainMap);
      mainOffersLayer = L.layerGroup().addTo(mainMap);
    }

    const miniEl = document.getElementById('sidebar-mini-map');
    if (miniEl && !miniMap) {
      miniMap = L.map(miniEl, {
        zoomControl: false,
        attributionControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
      }).setView(center, 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18 }).addTo(miniMap);
    }

    atualizarCamadaRaioMapa();
  }

  function atualizarCamadaRaioMapa() {
    if (typeof L === 'undefined') return;
    const lat = userCoords ? userCoords.lat : DEFAULT_LUANDA.lat;
    const lon = userCoords ? userCoords.lon : DEFAULT_LUANDA.lon;
    const radiusMeters = effectiveRadiusMeters || DEFAULT_ACTIVE_RADIUS_M;

    if (mainMap) {
      if (mainBuyerMarker) mainMap.removeLayer(mainBuyerMarker);
      if (mainRadiusCircle) mainMap.removeLayer(mainRadiusCircle);

      if (userCoords) {
        const buyerIcon = L.divIcon({
          className: '',
          html: '<div class="byclick-pin-buyer" title="A sua localização"></div>',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        mainBuyerMarker = L.marker([lat, lon], { icon: buyerIcon, zIndexOffset: 1000 })
          .addTo(mainMap)
          .bindPopup(`<b>A sua localização</b><br>${escapeHtml(userCoords.label)}`);
      }

      if (effectiveRadiusMeters != null) {
        mainRadiusCircle = L.circle([lat, lon], {
          radius: radiusMeters,
          color: '#005D90',
          weight: 2,
          fillColor: '#005D90',
          fillOpacity: 0.08,
        }).addTo(mainMap);
      }
    }

    if (miniMap) {
      if (miniBuyerMarker) miniMap.removeLayer(miniBuyerMarker);
      if (miniRadiusCircle) miniMap.removeLayer(miniRadiusCircle);

      miniBuyerMarker = L.circleMarker([lat, lon], {
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: '#005D90',
        fillOpacity: 1,
      }).addTo(miniMap);

      if (effectiveRadiusMeters != null) {
        miniRadiusCircle = L.circle([lat, lon], {
          radius: radiusMeters,
          color: '#A13303',
          weight: 1.5,
          fillColor: '#A13303',
          fillOpacity: 0.12,
        }).addTo(miniMap);
        try {
          miniMap.fitBounds(miniRadiusCircle.getBounds(), { padding: [12, 12], maxZoom: 16 });
        } catch {
          miniMap.setView([lat, lon], 11);
        }
      } else {
        miniMap.setView([lat, lon], 6);
      }
    }
  }

  function atualizarMarcadoresMapa() {
    atualizarCamadaRaioMapa();
    if (typeof L === 'undefined' || !mainMap || !mainOffersLayer) return;

    mainOffersLayer.clearLayers();
    markerByOfferKey.clear();
    if (mainRouteCasingLine) {
      mainMap.removeLayer(mainRouteCasingLine);
      mainRouteCasingLine = null;
    }
    if (mainDistanceLine) {
      mainMap.removeLayer(mainDistanceLine);
      mainDistanceLine = null;
    }
    if (mainRouteCalloutMarker) {
      mainMap.removeLayer(mainRouteCalloutMarker);
      mainRouteCalloutMarker = null;
    }

    const boundsPoints = [];
    if (userCoords) boundsPoints.push([userCoords.lat, userCoords.lon]);

    let plotCount = 0;
    ofertasFiltradas.forEach((item) => {
      // Strictly respect backend & individual seller privacy rules
      if (!item.pode_exibir_no_mapa || item.latitude == null || item.longitude == null) {
        return;
      }
      plotCount++;
      const lat = Number(item.latitude);
      const lon = Number(item.longitude);
      boundsPoints.push([lat, lon]);

      const color =
        item.tipo === 'imovel' ? '#15803D' : item.tipo === 'servico' ? '#005D90' : '#A13303';
      const iconName =
        item.tipo === 'imovel' ? 'home_work' : item.tipo === 'servico' ? 'handyman' : 'storefront';

      const offerIcon = L.divIcon({
        className: '',
        html: `<div class="byclick-pin-offer" style="background:${color};"><span class="material-symbols-outlined" style="font-size:15px;">${iconName}</span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const distLabel = formatarDistancia(item.distancia_km);
      const detailUrl =
        item.tipo === 'imovel'
          ? `../imovel/index.html?id=${item.id}`
          : item.tipo === 'servico'
            ? `../servico/?id=${item.id}`
            : `../produto/?id=${item.id}`;
      const precoTexto =
        item.tipo === 'imovel' && item.finalidade === 'aluguer'
          ? `${Number(item.preco || 0).toLocaleString('pt-AO')} Kz/mês`
          : `${Number(item.preco || 0).toLocaleString('pt-AO')} Kz`;

      const maxRouteM = effectiveRadiusMeters != null ? clampRadius(effectiveRadiusMeters) : MAX_RADIUS_M;
      const distMeters =
        userCoords && Number.isFinite(lat) && Number.isFinite(lon)
          ? Math.round((calcularHaversineKm(userCoords.lat, userCoords.lon, lat, lon) || 0) * 1000)
          : null;
      const routeInRange = distMeters !== null && distMeters <= maxRouteM;

      const routeTitle = item.vendedor_nome || item.nome || 'Loja';
      const routeActionHtml = !userCoords
        ? `<button type="button" class="vitrine-popup-route-btn" data-route-lat="${lat}" data-route-lon="${lon}" data-route-name="${escapeHtml(routeTitle)}" style="font-size:12px;font-weight:600;color:#005D90;background:transparent;border:none;padding:0;cursor:pointer;text-decoration:underline;">Traçar rota até a loja</button>`
        : routeInRange
          ? `<button type="button" class="vitrine-popup-route-btn" data-route-lat="${lat}" data-route-lon="${lon}" data-route-name="${escapeHtml(routeTitle)}" style="font-size:12px;font-weight:600;color:#005D90;background:transparent;border:none;padding:0;cursor:pointer;text-decoration:underline;">Traçar rota até a loja</button>`
          : `<span style="font-size:11px;font-weight:600;color:#9A3412;">Fora do alcance de rota (máx. ${escapeHtml(formatRadiusLabel(maxRouteM))})</span>`;

      const popupHtml = `
        <div style="min-width:205px;font-family:'Red Hat Text',sans-serif;">
          <div style="font-size:11px;font-weight:600;color:${color};text-transform:uppercase;">${escapeHtml(item.tipo === 'imovel' ? 'Imóvel' : item.tipo === 'servico' ? 'Empresa de Serviço' : 'Loja Física')}</div>
          <div style="font-size:14px;font-weight:700;margin:2px 0;color:#141B29;">${escapeHtml(item.nome)}</div>
          <div style="font-size:12px;color:#4B5565;">${escapeHtml(item.vendedor_nome || '')}</div>
          ${distLabel ? `<div style="font-size:12px;font-weight:600;color:#005D90;margin-top:4px;">A ${escapeHtml(distLabel)} de si</div>` : ''}
          <div style="font-size:13px;font-weight:700;margin:4px 0 8px;color:#141B29;">${escapeHtml(precoTexto)}</div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <a href="${detailUrl}" style="font-size:12px;font-weight:600;color:#A13303;text-decoration:underline;">Ver oferta</a>
            ${routeActionHtml}
          </div>
        </div>
      `;

      const marker = L.marker([lat, lon], { icon: offerIcon })
        .addTo(mainOffersLayer)
        .bindPopup(popupHtml);

      marker.on('click', () => {
        if (userCoords && routeInRange) {
          desenharLinhaDistancia(lat, lon, routeTitle);
        }
      });

      marker.on('popupopen', () => {
        setTimeout(() => {
          document.querySelectorAll('.vitrine-popup-route-btn').forEach((btn) => {
            btn.onclick = async () => {
              const tLat = Number(btn.getAttribute('data-route-lat'));
              const tLon = Number(btn.getAttribute('data-route-lon'));
              const tName = btn.getAttribute('data-route-name') || 'Loja';
              if (!userCoords) {
                if (typeof obterLocalizacaoComprador === 'function') {
                  await obterLocalizacaoComprador(true);
                }
                if (!userCoords) {
                  if (typeof mostrarToast === 'function') {
                    mostrarToast('Ative a sua localização para traçar rota até lojas próximas (200 m a 2,5 km).', 'info');
                  }
                  return;
                }
              }
              await desenharLinhaDistancia(tLat, tLon, tName, true);
            };
          });
        }, 0);
      });

      markerByOfferKey.set(`${item.tipo}:${item.id}`, marker);
    });

    const mapEl = document.getElementById('vitrine-main-map');
    if (mapEl) {
      mapEl.setAttribute('data-map-markers', String(plotCount));
      mapEl.setAttribute('data-buyer-active', userCoords ? 'true' : 'false');
    }

    const caption = document.getElementById('map-status-caption');
    if (caption && routeNavState.status !== 'arrived') {
      if (routeNavState.status === 'cancelled' && routeNavState.cancelledTarget) {
        caption.textContent = `Rota cancelada para ${routeNavState.cancelledTarget.name}. Clique em "Ativar rota" quando quiser voltar a traçar.`;
      } else if (userCoords) {
        caption.textContent = `${plotCount} ponto(s) físicos no mapa a partir de ${userCoords.label} (raio de ${formatRadiusLabel(effectiveRadiusMeters)}).`;
      } else {
        caption.textContent = `${plotCount} lojas e imóveis com localização pública no mapa. Ative a sua localização para ver a rota pelas estradas até cada loja.`;
      }
    }

    try {
      if (mainRadiusCircle && userCoords && effectiveRadiusMeters != null && effectiveRadiusMeters <= MAX_RADIUS_M) {
        mainMap.fitBounds(mainRadiusCircle.getBounds(), { padding: [24, 24], maxZoom: 16 });
      } else if (boundsPoints.length >= 2) {
        mainMap.fitBounds(L.latLngBounds(boundsPoints), { padding: [32, 32], maxZoom: 15 });
      } else if (boundsPoints.length === 1) {
        mainMap.setView(boundsPoints[0], 13);
      }
    } catch {
      // ignora erro de bounds quando mapa oculto
    }

    sincronizarBarraControleRota();

    if (routeNavState.status === 'active' && routeNavState.activeTarget && userCoords) {
      if (!verificarChegadaNaPosicaoAtual()) {
        desenharLinhaDistancia(
          routeNavState.activeTarget.lat,
          routeNavState.activeTarget.lon,
          routeNavState.activeTarget.name,
          false
        );
      }
    }
  }

  function calcularDistanciaEmMetros(lat1, lon1, lat2, lon2) {
    const km = calcularHaversineKm(lat1, lon1, lat2, lon2);
    if (km === null || !Number.isFinite(km)) return null;
    return Math.max(0, Math.round(km * 1000));
  }

  function verificarChegadaEmCoordenadas(lat, lon) {
    if (routeNavState.status !== 'active' || !routeNavState.activeTarget) return false;
    const distM = calcularDistanciaEmMetros(
      lat,
      lon,
      routeNavState.activeTarget.lat,
      routeNavState.activeTarget.lon
    );
    return distM !== null && distM <= ARRIVAL_THRESHOLD_METERS;
  }

  function verificarChegadaNaPosicaoAtual() {
    if (!userCoords || routeNavState.status !== 'active' || !routeNavState.activeTarget) {
      return false;
    }
    if (verificarChegadaEmCoordenadas(userCoords.lat, userCoords.lon)) {
      concluirChegadaAoDestino(routeNavState.activeTarget.name);
      return true;
    }
    return false;
  }

  function concluirChegadaAoDestino(targetName) {
    vitrineRouteSeq++;
    clearVitrineRouteLayers();
    routeNavState = {
      status: 'arrived',
      activeTarget: null,
      cancelledTarget: null,
      arrivedTargetName: targetName || 'Destino',
    };
    const mapEl = document.getElementById('vitrine-main-map');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'arrived');
    }
    const caption = document.getElementById('map-status-caption');
    if (caption) {
      caption.textContent = `${ARRIVAL_MESSAGE} (${routeNavState.arrivedTargetName})`;
    }
    sincronizarBarraControleRota();
    if (typeof mostrarToast === 'function') {
      mostrarToast(ARRIVAL_MESSAGE, 'success', 5000);
    }
  }

  function cancelarRotaAtual() {
    if (routeNavState.status !== 'active' || !routeNavState.activeTarget) return;
    const target = routeNavState.activeTarget;
    vitrineRouteSeq++;
    clearVitrineRouteLayers();
    routeNavState = {
      status: 'cancelled',
      activeTarget: null,
      cancelledTarget: target,
      arrivedTargetName: null,
    };
    const mapEl = document.getElementById('vitrine-main-map');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'cancelled');
    }
    const caption = document.getElementById('map-status-caption');
    if (caption) {
      caption.textContent = `Rota cancelada para ${target.name}. Clique em "Ativar rota" para traçar novamente.`;
    }
    sincronizarBarraControleRota();
  }

  async function reativarRotaCancelada() {
    if (routeNavState.status !== 'cancelled' || !routeNavState.cancelledTarget) return;
    const target = routeNavState.cancelledTarget;
    if (!userCoords && typeof ativarLocalizacaoTempoReal === 'function') {
      await ativarLocalizacaoTempoReal(true);
    }
    if (!userCoords) return;
    await desenharLinhaDistancia(target.lat, target.lon, target.name, true);
  }

  async function reiniciarRotaAtual() {
    if (routeNavState.status !== 'active' || !routeNavState.activeTarget) return;
    const target = routeNavState.activeTarget;
    vitrineRouteSeq++;
    clearVitrineRouteLayers();
    await desenharLinhaDistancia(target.lat, target.lon, target.name, true);
  }

  function resetarEstadoRotaCompletamente(atualizarCaption = true) {
    vitrineRouteSeq++;
    clearVitrineRouteLayers();
    routeNavState = {
      status: 'idle',
      activeTarget: null,
      cancelledTarget: null,
      arrivedTargetName: null,
    };
    const mapEl = document.getElementById('vitrine-main-map');
    if (mapEl) {
      mapEl.setAttribute('data-route-points', '0');
      mapEl.setAttribute('data-route-status', 'idle');
    }
    sincronizarBarraControleRota();
    if (atualizarCaption) {
      const caption = document.getElementById('map-status-caption');
      if (caption) {
        caption.textContent = userCoords
          ? `Mapa centrado em ${userCoords.label} (raio de ${formatRadiusLabel(effectiveRadiusMeters)}). Clique numa loja para traçar a rota.`
          : 'Mostra a sua posição, o raio de pesquisa e lojas físicas, empresas de serviços e imóveis próximos.';
      }
    }
  }

  function sincronizarBarraControleRota(summaryLabel = '') {
    const controlsBar = document.getElementById('vitrine-route-controls');
    const titleEl = document.getElementById('vitrine-route-title');
    const summaryEl = document.getElementById('vitrine-route-summary');
    const iconEl = document.getElementById('vitrine-route-status-icon');
    const btnReactivate = document.getElementById('btn-reactivate-vitrine-route');
    const btnRestart = document.getElementById('btn-restart-vitrine-route');
    const btnCancel = document.getElementById('btn-cancel-vitrine-route');
    const btnDismissCancelled = document.getElementById('btn-dismiss-cancelled-route');
    const arrivalBanner = document.getElementById('vitrine-arrival-banner');
    const arrivalDetail = document.getElementById('vitrine-arrival-detail');

    const status = routeNavState.status;

    if (arrivalBanner) {
      const showArrival = status === 'arrived';
      arrivalBanner.classList.toggle('hidden', !showArrival);
      arrivalBanner.classList.toggle('flex', showArrival);
      if (showArrival && arrivalDetail) {
        arrivalDetail.textContent = routeNavState.arrivedTargetName
          ? `Destino alcançado: ${routeNavState.arrivedTargetName}. A rota foi encerrada.`
          : 'A rota foi encerrada.';
      }
    }

    if (!controlsBar) return;

    if (status === 'active' && routeNavState.activeTarget) {
      controlsBar.classList.remove('hidden');
      controlsBar.classList.add('flex');
      if (iconEl) iconEl.textContent = 'alt_route';
      if (titleEl) titleEl.textContent = `Rota ativa até ${routeNavState.activeTarget.name}`;
      if (summaryEl && summaryLabel) summaryEl.textContent = summaryLabel;
      btnReactivate?.classList.add('hidden');
      btnRestart?.classList.remove('hidden');
      btnCancel?.classList.remove('hidden');
      btnDismissCancelled?.classList.add('hidden');
    } else if (status === 'cancelled' && routeNavState.cancelledTarget) {
      controlsBar.classList.remove('hidden');
      controlsBar.classList.add('flex');
      if (iconEl) iconEl.textContent = 'pause_circle';
      if (titleEl) titleEl.textContent = `Rota cancelada — ${routeNavState.cancelledTarget.name}`;
      if (summaryEl) summaryEl.textContent = 'Rota removida do mapa. Pode ativar novamente quando quiser.';
      btnReactivate?.classList.remove('hidden');
      btnRestart?.classList.add('hidden');
      btnCancel?.classList.add('hidden');
      btnDismissCancelled?.classList.remove('hidden');
    } else {
      controlsBar.classList.add('hidden');
      controlsBar.classList.remove('flex');
      if (summaryEl) summaryEl.textContent = '';
    }
  }

  function clearVitrineRouteLayers() {
    if (!mainMap) return;
    if (mainRouteCasingLine) {
      mainMap.removeLayer(mainRouteCasingLine);
      mainRouteCasingLine = null;
    }
    if (mainDistanceLine) {
      mainMap.removeLayer(mainDistanceLine);
      mainDistanceLine = null;
    }
    if (mainRouteCalloutMarker) {
      mainMap.removeLayer(mainRouteCalloutMarker);
      mainRouteCalloutMarker = null;
    }
  }

  async function desenharLinhaDistancia(targetLat, targetLon, targetName = 'Loja', showToastOnReject = false) {
    if (typeof L === 'undefined' || !mainMap || !userCoords) return;

    const mapEl = document.getElementById('vitrine-main-map');
    const caption = document.getElementById('map-status-caption');
    const distM = calcularDistanciaEmMetros(userCoords.lat, userCoords.lon, targetLat, targetLon);

    if (distM !== null && distM <= ARRIVAL_THRESHOLD_METERS) {
      concluirChegadaAoDestino(targetName);
      return;
    }

    routeNavState = {
      status: 'active',
      activeTarget: { lat: targetLat, lon: targetLon, name: targetName },
      cancelledTarget: null,
      arrivedTargetName: null,
    };
    const reqSeq = ++vitrineRouteSeq;
    const mode = vitrineRouteMode === 'walking' ? 'walking' : 'driving';
    const maxRouteM = effectiveRadiusMeters != null ? clampRadius(effectiveRadiusMeters) : MAX_RADIUS_M;
    const distKm = distM !== null ? distM / 1000 : Infinity;

    if (distM === null || distM > maxRouteM || distM > MAX_RADIUS_M) {
      clearVitrineRouteLayers();
      routeNavState = {
        status: 'idle',
        activeTarget: null,
        cancelledTarget: null,
        arrivedTargetName: null,
      };
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-in-range', 'false');
        mapEl.setAttribute('data-route-status', 'idle');
      }
      sincronizarBarraControleRota();
      const distLabel = Number.isFinite(distKm) ? (formatarDistancia(distKm) || 'fora do raio') : 'fora do raio';
      const msg = `${targetName} está a ${distLabel} — só é possível traçar rota para lojas próximas (200 m a ${formatRadiusLabel(maxRouteM)}).`;
      if (caption) caption.textContent = msg;
      if (showToastOnReject && typeof mostrarToast === 'function') {
        mostrarToast(msg, 'warning');
      }
      return;
    }

    if (mapEl) {
      mapEl.setAttribute('data-route-status', 'active');
    }
    const loadingText = `A traçar rota ${mode === 'walking' ? 'a pé' : 'de carro'} até ${targetName}...`;
    if (caption) caption.textContent = loadingText;
    sincronizarBarraControleRota(loadingText);

    let routeData = null;
    let rejectedOutOfRange = false;
    try {
      const qs = new URLSearchParams({
        fromLat: String(userCoords.lat),
        fromLon: String(userCoords.lon),
        toLat: String(targetLat),
        toLon: String(targetLon),
        mode,
        radiusMeters: String(maxRouteM),
      });
      const resp = await fetch(`${API_BASE_URL}/rotas?${qs.toString()}`);
      if (resp.ok) {
        routeData = await resp.json();
      } else if (resp.status === 422) {
        const errBody = await resp.json().catch(() => null);
        if (errBody?.code === 'OUT_OF_RANGE') {
          rejectedOutOfRange = true;
          if (caption && errBody.detail) caption.textContent = errBody.detail;
          if (showToastOnReject && errBody.detail && typeof mostrarToast === 'function') {
            mostrarToast(errBody.detail, 'warning');
          }
        }
      }
    } catch {
      routeData = null;
    }

    if (reqSeq !== vitrineRouteSeq || !mainMap || routeNavState.status !== 'active') return;

    if (rejectedOutOfRange) {
      clearVitrineRouteLayers();
      routeNavState = {
        status: 'idle',
        activeTarget: null,
        cancelledTarget: null,
        arrivedTargetName: null,
      };
      if (mapEl) {
        mapEl.setAttribute('data-route-points', '0');
        mapEl.setAttribute('data-route-in-range', 'false');
        mapEl.setAttribute('data-route-status', 'idle');
      }
      sincronizarBarraControleRota();
      return;
    }

    clearVitrineRouteLayers();

    const coords = Array.isArray(routeData?.coordinates) && routeData.coordinates.length >= 2
      ? routeData.coordinates
      : [
          [userCoords.lat, userCoords.lon],
          [targetLat, targetLon],
        ];
    const isFallback = !routeData || Boolean(routeData.fallback) || coords.length < 2;
    const isWalking = mode === 'walking';

    mainRouteCasingLine = L.polyline(coords, {
      color: isWalking ? '#1E3A8A' : '#ffffff',
      weight: isWalking ? 7.5 : 8.5,
      dashArray: isWalking ? '1 10' : undefined,
      opacity: isWalking ? 0.85 : 0.94,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(mainMap);

    mainDistanceLine = L.polyline(
      coords,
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
            weight: 4.5,
            dashArray: isFallback ? '6 6' : undefined,
            opacity: 0.96,
            lineJoin: 'round',
            lineCap: 'round',
          }
    ).addTo(mainMap);

    const midPoint = Array.isArray(routeData?.midpoint) && routeData.midpoint.length === 2
      ? routeData.midpoint
      : coords[Math.floor(coords.length / 2)];
    if (midPoint && routeData?.formattedDuration && routeData?.formattedDistance) {
      const iconName = isWalking ? 'directions_walk' : 'directions_car';
      const bgColor = isFallback ? '#A13303' : '#1A73E8';
      mainRouteCalloutMarker = L.marker(midPoint, {
        interactive: false,
        zIndexOffset: 900,
        icon: L.divIcon({
          className: '',
          html: `<div style="display:inline-flex;align-items:center;gap:4px;background:${bgColor};color:#ffffff;padding:4px 8px;border-radius:6px;box-shadow:0 3px 10px rgba(15,23,42,0.28);border:1.5px solid #ffffff;white-space:nowrap;font-family:'Red Hat Text',sans-serif;font-size:11px;line-height:1.15;transform:translate(-50%,-120%);">
            <span class="material-symbols-outlined" style="font-size:14px;">${iconName}</span>
            <span><strong>${escapeHtml(routeData.formattedDuration)}</strong> · ${escapeHtml(routeData.formattedDistance)}</span>
          </div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).addTo(mainMap);
    }

    if (mapEl) {
      mapEl.setAttribute('data-route-points', String(coords.length));
      mapEl.setAttribute('data-route-mode', mode);
      mapEl.setAttribute('data-route-in-range', 'true');
      mapEl.setAttribute('data-route-status', 'active');
    }

    try {
      const bounds = mainDistanceLine.getBounds().extend([userCoords.lat, userCoords.lon]).extend([targetLat, targetLon]);
      mainMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 16 });
    } catch {
      // ignora
    }

    const summaryText = routeData?.label || `${mode === 'walking' ? 'A pé' : 'De carro'} · ${formatarDistancia(distKm) || ''}`;
    if (caption) {
      caption.textContent = `Rota até ${targetName} — ${summaryText}`;
    }
    sincronizarBarraControleRota(summaryText);
  }

  function focarOfertaNoMapa(tipo, id) {
    const key = `${tipo}:${id}`;
    const marker = markerByOfferKey.get(key);
    if (!marker || !mainMap) return;
    setMapVisible(true);
    const latLng = marker.getLatLng();
    const matched = ofertasFiltradas.find((o) => o.tipo === tipo && Number(o.id) === Number(id));
    const targetName = matched?.vendedor_nome || matched?.nome || 'Loja';

    mainMap.setView(latLng, Math.max(mainMap.getZoom(), 14), { animate: true });
    marker.openPopup();
    document.getElementById('vitrine-map-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    if (userCoords) {
      desenharLinhaDistancia(latLng.lat, latLng.lng, targetName, true);
    } else {
      const caption = document.getElementById('map-status-caption');
      if (caption) {
        caption.textContent = `Ative a sua localização para traçar rota até ${targetName} (apenas lojas entre 200 m e 2,5 km).`;
      }
    }
  }

  // ─────────────── RENDERING RESULTS ───────────────

  function renderizarPagina() {
    const inicio = (paginaAtual - 1) * ITENS_POR_PAGINA;
    const paginaItens = ofertasFiltradas.slice(inicio, inicio + ITENS_POR_PAGINA);
    renderizarCards(paginaItens);
    renderizarPaginacao();
  }

  function formatarDistancia(distanciaKm) {
    if (distanciaKm === null || distanciaKm === undefined || Number.isNaN(Number(distanciaKm))) {
      return null;
    }
    const km = Number(distanciaKm);
    if (km < 1) {
      return `${Math.max(10, Math.round(km * 1000))} m`;
    }
    return `${km.toFixed(1).replace('.', ',')} km`;
  }

  function getImagemPadrao(tipo) {
    if (tipo === 'servico') return '../images/landing/novidade_servico.jpg';
    if (tipo === 'imovel') return '../images/landing/novidade_imovel.jpg';
    return '../images/landing/novidade_produto.jpg';
  }

  function resolveImagemUrl(rawUrl, fallback) {
    if (!rawUrl) return fallback;
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('/')) {
      return rawUrl;
    }
    return `../${rawUrl}`;
  }

  function renderizarCards(itens) {
    const grid = document.getElementById('listings-grid');
    const empty = document.getElementById('empty-state');
    const emptyMsg = document.getElementById('empty-state-message');
    if (!grid) return;

    grid.setAttribute('data-results-count', String(ofertasFiltradas.length));

    if (!itens || itens.length === 0) {
      grid.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
      if (emptyMsg) {
        const radText =
          effectiveRadiusMeters != null
            ? `num raio de ${formatRadiusLabel(effectiveRadiusMeters)}`
            : 'em toda Angola';
        emptyMsg.textContent = `Não encontrámos ofertas correspondentes aos filtros aplicados ${radText}. Experimente alargar o raio ou ajustar o preço máximo.`;
      }
      return;
    }

    if (empty) empty.classList.add('hidden');
    const ratingsGuardados = getRatingsGuardados();
    const favoritos = getFavoritos();

    grid.innerHTML = itens
      .map((item) => {
        const tipo = item.tipo || 'produto';
        const fallbackImg = getImagemPadrao(tipo);
        const imgUrl = resolveImagemUrl(item.imagem_url, fallbackImg);

        let badgeClass = 'bg-light-surface text-light-on-surface border border-light-outline-variant';
        let badgeLabel = 'Produto';
        let actionText = 'Ver oferta';
        let detailUrl = `../produto/?id=${item.id}`;
        let locColor = 'text-light-primary';
        let precoTexto = `${Number(item.preco || 0).toLocaleString('pt-AO')} Kz`;

        if (tipo === 'servico') {
          badgeClass = 'bg-light-tertiary-container text-light-on-tertiary-container';
          badgeLabel = 'Serviço';
          actionText = 'Contactar';
          detailUrl = `../servico/?id=${item.id}`;
          locColor = 'text-light-tertiary';
        } else if (tipo === 'imovel') {
          badgeClass = 'bg-warning-container text-on-warning-container';
          const finLabel = item.finalidade === 'aluguer' ? 'Aluguer' : 'Venda';
          badgeLabel = `Imóvel · ${finLabel}`;
          actionText = item.finalidade === 'aluguer' ? 'Agendar visita' : 'Ver imóvel';
          detailUrl = `../imovel/index.html?id=${item.id}`;
          if (item.finalidade === 'aluguer') {
            precoTexto = `${Number(item.preco || 0).toLocaleString('pt-AO')} Kz/mês`;
          }
        }

        // Location line strictly adheres to seller privacy rules:
        // - Individual product: NEVER shows distance, city, or street
        // - Individual service: shows service area coverage without private home pin
        // - Imovel & Company offers: show real distance + locality
        const distText = item.ocultar_localizacao ? null : formatarDistancia(item.distancia_km);
        let localLine = item.localizacao_resumo || 'Angola';
        let locIcon = 'location_on';
        if (item.ocultar_localizacao) {
          locIcon = tipo === 'servico' ? 'near_me' : 'verified_user';
          locColor = tipo === 'servico' ? 'text-light-tertiary' : 'text-light-on-surface-variant';
        } else if (distText) {
          const place = item.vendedor_municipio || item.vendedor_provincia || item.localizacao_resumo || 'Angola';
          localLine = `${distText} · ${place}`;
        }

        const subParts = [];
        if (tipo === 'imovel') {
          if (item.area_m2) subParts.push(`${item.area_m2} m²`);
          if (item.endereco_completo) subParts.push(item.endereco_completo);
          else if (item.vendedor_nome) subParts.push(item.vendedor_nome);
        } else {
          if (item.vendedor_nome) subParts.push(item.vendedor_nome);
          if (tipo === 'servico' && item.duracao_estimada) subParts.push(item.duracao_estimada);
          else if (item.categoria) subParts.push(item.categoria);
        }
        const subText = subParts.join(' · ') || 'ByClick Marketplace';

        const ratingKey = `${tipo}:${item.id}`;
        const userRating = Number(ratingsGuardados[ratingKey] || 0);
        const notaBase = Number(item.avaliacao_media || 4.8);
        const notaExibida = notaBase.toFixed(1).replace('.', ',');
        const isFav = favoritos.some((f) => Number(f.id) === Number(item.id) && f.tipo === tipo);

        const starsHtml = [1, 2, 3, 4, 5]
          .map((star) => {
            const filled = star <= userRating;
            return `<button type="button" data-star="${star}" aria-label="${star} estrela${star > 1 ? 's' : ''}" class="star-btn ${filled ? 'text-accent-ochre' : 'text-light-outline'} hover:text-accent-ochre transition-colors"><span class="material-symbols-outlined text-body-lg" style="font-variation-settings:'FILL' ${filled ? 1 : 0};">star</span></button>`;
          })
          .join('');

        const mapBtnHtml = item.pode_exibir_no_mapa
          ? `<button type="button" data-map-tipo="${escapeHtml(tipo)}" data-map-id="${item.id}" class="focus-map-btn font-label text-label-sm text-light-tertiary hover:underline shrink-0">Ver no mapa</button>`
          : '';

        return `
          <article data-category="${escapeHtml(tipo)}" data-seller-type="${escapeHtml(item.tipo_vendedor || 'individual')}" data-location-hidden="${item.ocultar_localizacao ? 'true' : 'false'}" data-item-id="${item.id}" class="listing-card group rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col transition-all duration-surface-enter hover:border-light-outline hover:-translate-y-0.5 shadow-sm">
            <div class="relative aspect-[4/3] bg-light-surface-container overflow-hidden">
              <a href="${detailUrl}" class="block w-full h-full">
                <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.nome)}" loading="lazy" onerror="this.src='${fallbackImg}'" class="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-surface-enter">
              </a>
              <span class="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${badgeClass} font-label text-label-sm">${escapeHtml(badgeLabel)}</span>
              <button type="button" data-fav-id="${item.id}" data-fav-tipo="${escapeHtml(tipo)}" aria-label="${isFav ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}" class="fav-card-btn absolute top-3 right-3 inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface/90 border border-light-outline-variant ${isFav ? 'text-light-primary' : 'text-light-on-surface-variant'} hover:text-light-primary transition-colors">
                <span class="material-symbols-outlined text-title-md" style="font-variation-settings:'FILL' ${isFav ? 1 : 0};">favorite</span>
              </button>
            </div>
            <div class="p-gutter-md flex-1 flex flex-col justify-between gap-gutter-md">
              <div class="flex flex-col gap-gutter-xs">
                <div class="flex items-center justify-between gap-gutter-sm">
                  <span class="inline-flex items-center gap-1 font-label text-label-md ${locColor} truncate">
                    <span class="material-symbols-outlined text-body-md shrink-0" aria-hidden="true">${locIcon}</span>
                    <span class="truncate">${escapeHtml(localLine)}</span>
                  </span>
                  <span class="inline-flex items-center gap-1 font-label text-label-md text-light-on-surface-variant tabular-nums shrink-0">
                    <span class="material-symbols-outlined text-body-md text-accent-ochre" style="font-variation-settings:'FILL' 1;" aria-hidden="true">star</span>
                    <span class="rating-score">${notaExibida}</span>
                  </span>
                </div>
                <a href="${detailUrl}" class="font-headline text-title-lg text-light-on-surface group-hover:text-light-primary transition-colors line-clamp-2">${escapeHtml(item.nome)}</a>
                <p class="font-body text-body-sm text-light-on-surface-variant line-clamp-1">${escapeHtml(subText)}</p>
              </div>

              <div class="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-mono text-mono-lg text-light-on-surface tabular-nums">${escapeHtml(precoTexto)}</span>
                  <div class="flex items-center gap-3 shrink-0">
                    ${mapBtnHtml}
                    <a href="${detailUrl}" class="font-label text-label-md text-light-primary hover:underline">${escapeHtml(actionText)}</a>
                  </div>
                </div>
                <div class="flex items-center justify-between gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant">Sua qualificação:</span>
                  <div class="user-rating flex items-center gap-0.5" data-rating-key="${escapeHtml(ratingKey)}" data-card-rating="${userRating}" role="group" aria-label="Avaliar oferta">
                    ${starsHtml}
                  </div>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    bindCardInteractions(grid);
  }

  function bindCardInteractions(grid) {
    grid.querySelectorAll('.fav-card-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const id = Number(btn.dataset.favId);
        const tipo = btn.dataset.favTipo || 'produto';
        alternarFavorito(id, tipo, btn);
      });
    });

    grid.querySelectorAll('.focus-map-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        focarOfertaNoMapa(btn.dataset.mapTipo, Number(btn.dataset.mapId));
      });
    });

    grid.querySelectorAll('.user-rating').forEach((group) => {
      const ratingKey = group.dataset.ratingKey;
      const buttons = group.querySelectorAll('.star-btn');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = parseInt(btn.dataset.star || '0', 10);
          group.dataset.cardRating = String(val);
          guardarRating(ratingKey, val);

          buttons.forEach((b) => {
            const starNum = parseInt(b.dataset.star || '0', 10);
            const icon = b.querySelector('.material-symbols-outlined');
            if (starNum <= val) {
              b.classList.remove('text-light-outline');
              b.classList.add('text-accent-ochre');
              if (icon) icon.style.fontVariationSettings = "'FILL' 1";
            } else {
              b.classList.remove('text-accent-ochre');
              b.classList.add('text-light-outline');
              if (icon) icon.style.fontVariationSettings = "'FILL' 0";
            }
          });
        });
      });
    });
  }

  function renderizarPaginacao() {
    const paginacaoEl = document.getElementById('pagination-controls');
    if (!paginacaoEl) return;

    const totalPaginas = Math.ceil(ofertasFiltradas.length / ITENS_POR_PAGINA);
    if (totalPaginas <= 1) {
      paginacaoEl.classList.add('hidden');
      paginacaoEl.innerHTML = '';
      return;
    }

    paginacaoEl.classList.remove('hidden');
    let html = `<button type="button" ${paginaAtual === 1 ? 'disabled' : ''} data-page="${paginaAtual - 1}" class="page-btn px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-md disabled:opacity-40 hover:border-light-primary">Anterior</button>`;

    for (let i = 1; i <= totalPaginas; i++) {
      const active = i === paginaAtual;
      html += `<button type="button" data-page="${i}" class="page-btn px-3 py-1.5 rounded font-label text-label-md ${active ? 'bg-light-primary text-light-on-primary' : 'border border-light-outline-variant bg-light-surface hover:border-light-primary'}">${i}</button>`;
    }

    html += `<button type="button" ${paginaAtual === totalPaginas ? 'disabled' : ''} data-page="${paginaAtual + 1}" class="page-btn px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-md disabled:opacity-40 hover:border-light-primary">Próxima</button>`;
    paginacaoEl.innerHTML = html;

    paginacaoEl.querySelectorAll('.page-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const alvo = Number(btn.dataset.page);
        if (!alvo || alvo < 1 || alvo > totalPaginas) return;
        paginaAtual = alvo;
        renderizarPagina();
        document.getElementById('listings-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  function getFavoritos() {
    try {
      const raw = JSON.parse(localStorage.getItem(FAVORITOS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function alternarFavorito(id, tipo, btn) {
    const favoritos = getFavoritos();
    const idx = favoritos.findIndex((f) => Number(f.id) === Number(id) && f.tipo === tipo);
    const icon = btn?.querySelector('.material-symbols-outlined');

    if (idx > -1) {
      favoritos.splice(idx, 1);
      btn?.classList.remove('text-light-primary');
      btn?.classList.add('text-light-on-surface-variant');
      if (icon) icon.style.fontVariationSettings = "'FILL' 0";
      btn?.setAttribute('aria-label', 'Adicionar aos favoritos');
    } else {
      favoritos.push({ id, tipo });
      btn?.classList.remove('text-light-on-surface-variant');
      btn?.classList.add('text-light-primary');
      if (icon) icon.style.fontVariationSettings = "'FILL' 1";
      btn?.setAttribute('aria-label', 'Remover dos favoritos');
    }

    localStorage.setItem(FAVORITOS_KEY, JSON.stringify(favoritos));
    atualizarBadgeFavoritos();
    if (apenasFavoritos) aplicarFiltrosLocais();
  }

  function atualizarBadgeFavoritos() {
    const badge = document.getElementById('header-fav-count');
    if (!badge) return;
    const total = getFavoritos().length;
    if (total > 0) {
      badge.textContent = String(total);
      badge.classList.remove('hidden');
      badge.classList.add('inline-flex');
    } else {
      badge.classList.add('hidden');
      badge.classList.remove('inline-flex');
    }
  }

  function atualizarEstadoBotaoFavoritos() {
    const btn = document.getElementById('header-fav-btn');
    const icon = document.getElementById('header-fav-icon');
    if (!btn || !icon) return;
    if (apenasFavoritos) {
      btn.classList.add('border-light-primary', 'bg-light-primary-container', 'text-light-primary');
      icon.style.fontVariationSettings = "'FILL' 1";
    } else {
      btn.classList.remove('border-light-primary', 'bg-light-primary-container', 'text-light-primary');
      icon.style.fontVariationSettings = "'FILL' 0";
    }
  }

  function getRatingsGuardados() {
    try {
      return JSON.parse(localStorage.getItem(RATINGS_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function guardarRating(key, valor) {
    if (!key) return;
    const atual = getRatingsGuardados();
    atual[key] = valor;
    localStorage.setItem(RATINGS_KEY, JSON.stringify(atual));
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
})();
