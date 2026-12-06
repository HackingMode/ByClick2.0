/**
 * Vitrine ByClick — Pesquisa em tempo real de Produtos, Serviços e Imóveis
 */

(function () {
  const ITENS_POR_PAGINA = 12;
  const FAVORITOS_KEY = 'byclick_favoritos';
  const RATINGS_KEY = 'byclick_vitrine_ratings';

  let todasAsOfertas = [];
  let ofertasFiltradas = [];
  let currentTab = 'todos'; // 'todos' | 'produtos' | 'servicos' | 'imoveis'
  let apenasFavoritos = false;
  let paginaAtual = 1;
  let searchTimeout = null;
  let ultimaPesquisa = 0;

  let userCoords = null; // { lat: number, lon: number, label: string }

  const tabMapSingular = {
    todos: '',
    produtos: 'produto',
    servicos: 'servico',
    imoveis: 'imovel',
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

  document.addEventListener('DOMContentLoaded', async () => {
    initMobileMenu();
    atualizarNavbarAuth();
    atualizarBadgeFavoritos();
    inicializarCoordenadasGuardadas();
    aplicarParametrosUrl();
    bindEventos();
    await carregarOfertas();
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

    btn.addEventListener('click', () => {
      setOpen(menu.classList.contains('hidden'));
    });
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
        const tipoRaw = userData.tipo_utilizador || 'comprador';
        const tipoVendedor = userData.tipo_vendedor || userData.perfil_vendedor?.tipo_vendedor;
        const tipo = tipoRaw === 'vendedor' && tipoVendedor === 'empresa' ? 'empresa' : tipoRaw;
        const panelMap = {
          comprador: '../paineis/painel_comprador/painel_comprador.html',
          vendedor: '../paineis/painel_vendedor/painel_vendedor.html',
          empresa: '../paineis/painel_empresa/painel_empresa.html',
          admin: '../paineis/painel_admin/painel_admin.html',
        };
        panelHref = panelMap[tipo] || panelMap.comprador;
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
        userCoords = {
          lat: Number(userData.endereco.latitude),
          lon: Number(userData.endereco.longitude),
          label: [userData.endereco.municipio, userData.endereco.provincia].filter(Boolean).join(', ') || 'Localização da conta',
        };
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

    if (tipoParam && tabMapFromParam[tipoParam]) {
      currentTab = tabMapFromParam[tipoParam];
    } else if (catParam && tabMapFromParam[catParam.toLowerCase()]) {
      currentTab = tabMapFromParam[catParam.toLowerCase()];
    }

    const searchInput = document.getElementById('search-query');
    if (searchInput) {
      if (qParam) {
        searchInput.value = qParam;
      } else if (catParam && !tabMapFromParam[catParam.toLowerCase()]) {
        searchInput.value = catParam;
      }
    }

    const maxPriceInput = document.getElementById('max-price-input');
    if (maxPriceInput && maxPrecoParam) {
      maxPriceInput.value = maxPrecoParam;
    }

    sincronizarBotoesTab();
  }

  function bindEventos() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveTab(btn.dataset.tab || 'todos');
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
        searchTimeout = setTimeout(() => aplicarFiltros(), 180);
      });
    }

    const maxPriceInput = document.getElementById('max-price-input');
    if (maxPriceInput) {
      maxPriceInput.addEventListener('input', () => aplicarFiltros());
    }

    const radiusSelect = document.getElementById('radius-select');
    if (radiusSelect) {
      radiusSelect.addEventListener('change', async () => {
        if (radiusSelect.value !== 'all' && !userCoords) {
          await ativarLocalizacaoTempoReal(true);
        } else {
          atualizarLabelsLocalizacao();
          aplicarFiltros();
        }
      });
    }

    const sortSelect = document.getElementById('sort-select');
    if (sortSelect) {
      sortSelect.addEventListener('change', () => aplicarFiltros());
    }

    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', async () => {
        const radiusVal = chip.dataset.quickRadius;
        const priceVal = chip.dataset.quickPrice;
        const tabVal = chip.dataset.quickTab || 'todos';

        if (radiusSelect && radiusVal) {
          radiusSelect.value = radiusVal;
          if (radiusVal !== 'all' && !userCoords) {
            await ativarLocalizacaoTempoReal(true);
          }
        }
        if (maxPriceInput) {
          maxPriceInput.value = priceVal || '';
        }
        apenasFavoritos = false;
        atualizarEstadoBotaoFavoritos();
        setActiveTab(tabVal);
      });
    });

    const clearHandler = () => limparTodosFiltros();
    document.getElementById('btn-clear-filters')?.addEventListener('click', clearHandler);
    document.getElementById('btn-reset-empty')?.addEventListener('click', clearHandler);

    document.getElementById('header-geo-btn')?.addEventListener('click', () => ativarLocalizacaoTempoReal(false));
    document.getElementById('hero-geo-btn')?.addEventListener('click', () => ativarLocalizacaoTempoReal(false));
    document.getElementById('mobile-geo-btn')?.addEventListener('click', () => {
      document.getElementById('mobileMenu')?.classList.add('hidden');
      ativarLocalizacaoTempoReal(false);
    });

    document.getElementById('header-fav-btn')?.addEventListener('click', () => {
      apenasFavoritos = !apenasFavoritos;
      atualizarEstadoBotaoFavoritos();
      aplicarFiltros();
    });
  }

  function limparTodosFiltros() {
    const searchInput = document.getElementById('search-query');
    const maxPriceInput = document.getElementById('max-price-input');
    const radiusSelect = document.getElementById('radius-select');
    const sortSelect = document.getElementById('sort-select');
    if (searchInput) searchInput.value = '';
    if (maxPriceInput) maxPriceInput.value = '';
    if (radiusSelect) radiusSelect.value = 'all';
    if (sortSelect) sortSelect.value = 'relevancia';
    apenasFavoritos = false;
    atualizarEstadoBotaoFavoritos();
    atualizarLabelsLocalizacao();
    setActiveTab('todos');
  }

  function setActiveTab(target) {
    currentTab = target || 'todos';
    sincronizarBotoesTab();
    aplicarFiltros();
  }

  function sincronizarBotoesTab() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = (btn.dataset.tab || 'todos') === currentTab;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.className = active
        ? 'tab-btn inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-secondary text-light-on-secondary font-label text-label-md transition-colors duration-state-change'
        : 'tab-btn inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change';
    });
  }

  function formatRadiusLabel(radiusVal) {
    if (!radiusVal || radiusVal === 'all') return 'Toda Angola';
    const meters = Number(radiusVal);
    if (Number.isNaN(meters)) return 'Toda Angola';
    return meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
  }

  function atualizarLabelsLocalizacao() {
    const headerGeoLabel = document.getElementById('header-geo-label');
    const heroGeoText = document.getElementById('hero-geo-text');
    const heroGeoBtn = document.getElementById('hero-geo-btn');
    const radiusSelect = document.getElementById('radius-select');
    const radiusLabel = formatRadiusLabel(radiusSelect?.value || 'all');

    if (headerGeoLabel) {
      const prefix = userCoords ? userCoords.label : 'Ativar localização';
      headerGeoLabel.textContent = `${prefix} • ${radiusLabel}`;
    }
    if (heroGeoText && userCoords) {
      heroGeoText.textContent = `Localização ativa: ${userCoords.label}`;
    }
    if (heroGeoBtn && userCoords) {
      heroGeoBtn.classList.remove('bg-light-primary-container', 'text-light-on-primary-container');
      heroGeoBtn.classList.add('bg-light-primary', 'text-light-on-primary');
    }
  }

  async function ativarLocalizacaoTempoReal(silentFallback) {
    const heroGeoText = document.getElementById('hero-geo-text');
    if (heroGeoText) heroGeoText.textContent = 'A obter localização...';

    const obterPosicaoBrowser = () =>
      new Promise((resolve, reject) => {
        if (!('geolocation' in navigator)) {
          reject(new Error('Geolocalização indisponível'));
          return;
        }
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 4000,
          maximumAge: 60000,
        });
      });

    try {
      const pos = await obterPosicaoBrowser();
      userCoords = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        label: 'Sua localização',
      };
      if (!silentFallback && typeof mostrarToast === 'function') {
        mostrarToast('Localização em tempo real ativada!', 'success');
      }
    } catch {
      // Fallback elegante para conta do utilizador ou centro de Luanda quando permissão é negada
      try {
        const userData = JSON.parse(localStorage.getItem('usuario') || '{}');
        if (userData?.endereco?.latitude && userData?.endereco?.longitude) {
          userCoords = {
            lat: Number(userData.endereco.latitude),
            lon: Number(userData.endereco.longitude),
            label: [userData.endereco.municipio, userData.endereco.provincia].filter(Boolean).join(', ') || 'Luanda',
          };
        } else {
          userCoords = { lat: -8.8147, lon: 13.2302, label: 'Luanda' };
        }
      } catch {
        userCoords = { lat: -8.8147, lon: 13.2302, label: 'Luanda' };
      }
      if (!silentFallback && typeof mostrarToast === 'function') {
        mostrarToast(`Localização definida para ${userCoords.label}.`, 'info');
      }
    }

    atualizarLabelsLocalizacao();
    await carregarOfertas();
  }

  async function carregarOfertas() {
    const pesquisaAtual = ++ultimaPesquisa;
    const loading = document.getElementById('loading-state');
    const grid = document.getElementById('listings-grid');
    if (loading && todasAsOfertas.length === 0) loading.classList.remove('hidden');

    try {
      const params = new URLSearchParams();
      params.set('limit', '100');
      if (userCoords) {
        params.set('lat', String(userCoords.lat));
        params.set('lon', String(userCoords.lon));
      }

      const dados = await apiCall('GET', `/vitrine/pesquisa?${params.toString()}`);
      if (pesquisaAtual !== ultimaPesquisa) return;
      todasAsOfertas = Array.isArray(dados) ? dados : [];
    } catch (erro) {
      if (pesquisaAtual !== ultimaPesquisa) return;
      console.error('Erro ao carregar vitrine:', erro);
      todasAsOfertas = [];
      if (grid) grid.innerHTML = '';
    } finally {
      if (loading) loading.classList.add('hidden');
    }

    aplicarFiltros();
  }

  function aplicarFiltros() {
    const query = (document.getElementById('search-query')?.value || '').trim().toLowerCase();
    const maxPriceRaw = document.getElementById('max-price-input')?.value || '';
    const maxPrice = maxPriceRaw !== '' ? Number(maxPriceRaw) : Number.POSITIVE_INFINITY;
    const radiusVal = document.getElementById('radius-select')?.value || 'all';
    const maxRadiusMeters =
      radiusVal && radiusVal !== 'all' ? Number(radiusVal) : Number.POSITIVE_INFINITY;
    const sort = document.getElementById('sort-select')?.value || 'relevancia';
    const tipoEsperado = tabMapSingular[currentTab] || '';
    const favoritos = getFavoritos();

    let lista = [...todasAsOfertas];

    if (tipoEsperado) {
      lista = lista.filter((item) => item.tipo === tipoEsperado);
    }

    if (query) {
      lista = lista.filter((item) => {
        const texto = [
          item.nome,
          item.descricao,
          item.categoria,
          item.vendedor_nome,
          item.vendedor_municipio,
          item.vendedor_provincia,
          item.endereco_completo,
          item.tipologia,
          item.finalidade,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return texto.includes(query);
      });
    }

    if (Number.isFinite(maxPrice)) {
      lista = lista.filter((item) => Number(item.preco || 0) <= maxPrice);
    }

    if (Number.isFinite(maxRadiusMeters)) {
      lista = lista.filter((item) => {
        if (item.distancia_km === null || item.distancia_km === undefined) return false;
        return Number(item.distancia_km) * 1000 <= maxRadiusMeters;
      });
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
    atualizarSubtituloResultados();
    atualizarLabelsLocalizacao();
    renderizarPagina();
  }

  function atualizarSubtituloResultados() {
    const subtitle = document.getElementById('results-subtitle');
    if (!subtitle) return;

    const total = ofertasFiltradas.length;
    const radiusVal = document.getElementById('radius-select')?.value || 'all';
    const radiusText = radiusVal === 'all' ? 'em toda Angola' : `no raio de ${formatRadiusLabel(radiusVal)}`;
    const tabLabels = {
      todos: 'produtos, serviços e imóveis',
      produtos: 'produtos',
      servicos: 'serviços',
      imoveis: 'imóveis',
    };
    const tipoLabel = tabLabels[currentTab] || 'ofertas';
    const favTag = apenasFavoritos ? ' (apenas favoritos)' : '';

    subtitle.textContent =
      total === 1
        ? `Mostrando 1 oferta em ${tipoLabel} ${radiusText}${favTag}.`
        : `Mostrando ${total} ofertas em ${tipoLabel} ${radiusText}${favTag}.`;
  }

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
    if (!grid) return;

    if (!itens || itens.length === 0) {
      grid.innerHTML = '';
      if (empty) empty.classList.remove('hidden');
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
          precoTexto = `${Number(item.preco || 0).toLocaleString('pt-AO')} Kz`;
        } else if (tipo === 'imovel') {
          badgeClass = 'bg-warning-container text-on-warning-container';
          const finLabel = item.finalidade === 'aluguer' ? 'Aluguer' : 'Venda';
          badgeLabel = `Imóvel • ${finLabel}`;
          actionText = item.finalidade === 'aluguer' ? 'Agendar visita' : 'Ver imóvel';
          detailUrl = `../imovel/index.html?id=${item.id}`;
          if (item.finalidade === 'aluguer') {
            precoTexto = `${Number(item.preco || 0).toLocaleString('pt-AO')} Kz/mês`;
          }
        }

        const distText = formatarDistancia(item.distancia_km);
        const cidadeText = item.vendedor_municipio || item.vendedor_provincia || 'Angola';
        const localLine = distText ? `${distText} • ${cidadeText}` : cidadeText;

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
        const subText = subParts.join(' • ') || 'ByClick Marketplace';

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

        return `
          <article data-category="${escapeHtml(tipo)}" data-item-id="${item.id}" class="listing-card group rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col transition-all duration-surface-enter hover:border-light-outline hover:-translate-y-0.5 shadow-sm">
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
                    <span class="material-symbols-outlined text-body-md shrink-0" aria-hidden="true">location_on</span>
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
                  <a href="${detailUrl}" class="font-label text-label-md text-light-primary hover:underline shrink-0">${escapeHtml(actionText)}</a>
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
    if (apenasFavoritos) aplicarFiltros();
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
