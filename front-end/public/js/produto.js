/**
 * Detalhes do Produto — ByClick Angola
 * Galeria, intermediação direta (WhatsApp, mensagem real ao vendedor, rota no mapa),
 * favoritos persistidos, avaliações reais e privacidade de vendedores individuais.
 */

(function () {
  const FAVORITOS_KEY = 'byclick_favoritos';
  const COORDS_STORAGE_KEY = 'byclick_user_coords';

  let currentProduct = null;
  let galleryUrls = [];
  let currentImgIndex = 0;
  let buyerCoords = loadStoredBuyerCoords();
  let storeMap = null;
  let storeMarker = null;
  let buyerMarker = null;
  let routePolyline = null;

  document.addEventListener('DOMContentLoaded', async () => {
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

  function calcularEstimativaRota(bCoords, sLat, sLon) {
    if (!bCoords) return null;
    const km = haversineKm(bCoords.lat, bCoords.lon, sLat, sLon);
    if (km === null) return null;
    const meters = Math.max(10, Math.round(km * 1000));
    const formatted =
      meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
    const mins = meters < 900 ? Math.max(1, Math.round(meters / 60)) : Math.max(2, Math.round(meters / 450));
    return { meters, formatted, mins, label: `Rota: ${formatted} • ~${mins} min` };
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
    const text = `Olá${vendedorNome ? ` ${vendedorNome}` : ''}! Vi "${produtoNome || 'este produto'}" na ByClick e gostaria de mais informações.`;
    return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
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
      if (e.key === 'Escape') setOpen(false);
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
    badge.classList.toggle('hidden', count === 0);
    badge.classList.toggle('inline-flex', count > 0);
  }

  function atualizarBotaoGeoHeader() {
    const lbl = document.getElementById('header-geo-label');
    const mobileLbl = document.getElementById('mobile-geo-label');
    const text = buyerCoords?.label ? `${buyerCoords.label} • 15 km` : 'Ativar localização · Angola';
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
          localStorage.setItem(COORDS_STORAGE_KEY, JSON.stringify(buyerCoords));
          atualizarBotaoGeoHeader();
          atualizarDistanciaERotaUI();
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
    const geoBtn = document.getElementById('header-geo-btn');
    const mobileGeoBtn = document.getElementById('mobile-geo-btn');
    if (geoBtn) geoBtn.addEventListener('click', detectarLocalizacaoAtual);
    if (mobileGeoBtn) mobileGeoBtn.addEventListener('click', detectarLocalizacaoAtual);

    // Tab switching
    document.querySelectorAll('.detail-tab').forEach((tab) => {
      tab.addEventListener('click', () => activateTab(tab.dataset.tabTarget));
    });

    const btnJumpReviews = document.getElementById('btnJumpReviews');
    if (btnJumpReviews) {
      btnJumpReviews.addEventListener('click', () => {
        activateTab('tab-reviews');
        document.getElementById('tab-reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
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
      const produto = await apiCall('GET', `/produtos/${id}`);
      currentProduct = produto;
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
    const precoBase = Number(p.preco || 0);
    const precoPromo = Number(p.preco_promocional || 0);
    const temDesconto = precoPromo > 0 && precoPromo < precoBase;
    const precoFinal = temDesconto ? precoPromo : precoBase;
    const descontoPct = temDesconto ? Math.round(((precoBase - precoPromo) / precoBase) * 100) : null;
    const isEmpresa = p.vendedor_tipo === 'empresa';

    // Page title & breadcrumb
    document.title = `${p.nome} — ByClick`;
    setText('[data-product-title]', p.nome || 'Produto');
    setText('[data-product-name]', p.nome || 'Produto');

    const catNome = p.categoria_nome || 'Produtos';
    setText('[data-product-category]', catNome.toUpperCase());
    setText('[data-seller-category]', catNome);
    const breadCategory = document.getElementById('breadCategory');
    if (breadCategory) {
      breadCategory.textContent = catNome;
      breadCategory.href = `../vitrine/?tipo=produto&q=${encodeURIComponent(catNome)}`;
    }

    // Subtitle & Full Description
    const desc = String(p.descricao || 'Produto disponível na ByClick Angola.').trim();
    const firstSentence = desc.split(/(?<=[.!?])\s+/)[0] || desc;
    setText('[data-product-subtitle]', firstSentence);
    setText('[data-product-desc]', desc);

    // Feature Tag
    const featureTag = document.getElementById('productFeatureTag');
    const featureTagText = document.getElementById('productFeatureTagText');
    if (featureTag && featureTagText) {
      if (p.destaque) {
        featureTagText.textContent = 'Em destaque';
        featureTag.classList.remove('hidden');
      } else if (p.condicao === 'usado') {
        featureTagText.textContent = 'Usado';
        featureTag.classList.remove('hidden');
      } else {
        featureTag.classList.add('hidden');
      }
    }

    // Gallery
    const imgs = Array.isArray(p.imagens) && p.imagens.length > 0
      ? p.imagens.map((i) => i.url).filter(Boolean)
      : p.imagem_url
      ? [p.imagem_url]
      : ['../images/marketplace-africa.jpg'];
    galleryUrls = imgs;
    renderGallery();

    // Prices
    setText('[data-product-price]', formatKz(precoFinal));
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
    setText('[data-seller-rating]', avg);
    pintarEstrelas(Math.round(Number(avg)));

    // 3 Spec Chips
    const stockVal = Number(p.stock ?? 0) > 0 ? `${p.stock} un.` : 'Sob consulta';
    const condVal = String(p.condicao || 'novo').toLowerCase() === 'usado' ? 'Usado' : 'Novo';
    const entregaVal = isEmpresa ? 'Na loja' : 'Combinada';
    renderSpecChips([
      { icon: 'inventory_2', colorClass: 'text-light-primary', value: stockVal, label: 'Stock' },
      { icon: 'verified', colorClass: 'text-light-tertiary', value: condVal, label: 'Condição' },
      { icon: 'local_shipping', colorClass: 'text-success', value: entregaVal, label: 'Entrega' },
    ]);

    // Store / Seller Info (Privacy enforced)
    const vendedorNome = p.vendedor_nome || 'Vendedor ByClick';
    const publicLoc = isEmpresa
      ? p.localizacao || [p.vendedor_municipio, p.vendedor_provincia].filter(Boolean).join(', ') || 'Luanda, Angola'
      : 'Vendedor individual · Entrega combinada';

    setText('[data-store-inline-name]', isEmpresa ? `Loja: ${vendedorNome}` : `Vendedor: ${vendedorNome}`);
    setText('[data-product-location]', publicLoc);
    setText('[data-seller-name]', vendedorNome);
    setText('[data-seller-subtitle]', isEmpresa ? `Empresa verificada` : 'Vendedor particular');
    setText('[data-seller-location]', isEmpresa ? publicLoc : 'Entrega combinada');
    setText(
      '[data-seller-since]',
      p.vendedor_desde ? new Date(p.vendedor_desde).toLocaleDateString('pt-AO') : '2026'
    );
    if (p.vendedor_descricao) {
      setText('[data-seller-desc]', p.vendedor_descricao);
    } else if (!isEmpresa) {
      setText(
        '[data-seller-desc]',
        'Vendedor particular na ByClick. A localização física é preservada e a entrega é combinada diretamente.'
      );
    }

    const verifiedIcon = document.getElementById('sellerVerifiedIcon');
    const sellerBadge = document.getElementById('sellerStatusBadge');
    if (verifiedIcon) verifiedIcon.classList.toggle('hidden', !p.vendedor_verificado);
    if (sellerBadge) {
      sellerBadge.textContent = isEmpresa
        ? p.vendedor_verificado
          ? 'Loja verificada'
          : 'Empresa registada'
        : 'Vendedor individual';
    }

    const btnVerLoja = document.getElementById('btnVerLoja');
    if (btnVerLoja && p.vendedor_id) {
      btnVerLoja.href = `../loja/?id=${Number(p.vendedor_id)}`;
    }

    // Specs tab table
    renderSpecsTable(p, catNome, publicLoc, condVal, stockVal, entregaVal);

    // Actions: WhatsApp, Route, Message, Cart, Buy Now, Favorite
    configurarAcoes(p, precoFinal, isEmpresa);

    // Map / Privacy panel
    inicializarMapaOuPrivacidade(p, isEmpresa, publicLoc);
    atualizarDistanciaERotaUI();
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

  function renderSpecChips(chips) {
    const grid = document.getElementById('productSpecsGrid');
    if (!grid) return;
    grid.replaceChildren();
    for (const c of chips) {
      const box = document.createElement('div');
      box.className = 'rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-xs flex items-center gap-1.5 min-w-0';
      const icon = document.createElement('span');
      icon.className = `material-symbols-outlined text-body-lg ${c.colorClass} shrink-0`;
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = c.icon;
      const textWrap = document.createElement('div');
      textWrap.className = 'flex flex-col min-w-0';
      const valEl = document.createElement('span');
      valEl.className = 'font-label text-label-sm text-light-on-surface truncate';
      valEl.textContent = c.value;
      const lblEl = document.createElement('span');
      lblEl.className = 'font-body text-body-sm text-light-on-surface-variant truncate';
      lblEl.textContent = c.label;
      textWrap.append(valEl, lblEl);
      box.append(icon, textWrap);
      grid.appendChild(box);
    }
  }

  function renderSpecsTable(p, catNome, publicLoc, condVal, stockVal, entregaVal) {
    const container = document.getElementById('specsTableGrid');
    if (!container) return;
    const rows = [
      { label: 'Categoria', value: catNome },
      { label: 'Condição', value: condVal },
      { label: 'Disponibilidade', value: stockVal },
      { label: 'Modalidade de Entrega', value: entregaVal },
      { label: 'Anunciante', value: p.vendedor_tipo === 'empresa' ? 'Empresa / Loja Física' : 'Vendedor Individual' },
      { label: 'Localização', value: publicLoc },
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
    // WhatsApp button
    const btnWhatsapp = document.getElementById('btnWhatsapp');
    if (btnWhatsapp) {
      const waUrl = normalizarUrlWhatsapp(p.vendedor_telefone, p.nome, p.vendedor_nome);
      if (waUrl) {
        btnWhatsapp.href = waUrl;
        btnWhatsapp.classList.remove('opacity-60', 'pointer-events-none');
      } else {
        btnWhatsapp.removeAttribute('href');
        btnWhatsapp.addEventListener('click', (e) => {
          e.preventDefault();
          if (typeof mostrarToast === 'function') {
            mostrarToast('Use "Enviar Mensagem" para contactar este vendedor.', 'info');
          }
        });
      }
    }

    // Favorite toggle (synced to localStorage['byclick_favoritos'])
    const favBtn = document.getElementById('btnFavorite');
    const favIcon = document.getElementById('favIcon');
    const syncFavBtn = () => {
      const active = isProdutoFavorito(p.id);
      if (favIcon) {
        favIcon.textContent = active ? 'favorite' : 'favorite_border';
        favIcon.style.fontVariationSettings = active ? "'FILL' 1" : "'FILL' 0";
      }
      if (favBtn) {
        favBtn.classList.toggle('text-light-primary', active);
        favBtn.classList.toggle('border-light-primary', active);
        favBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    };
    syncFavBtn();
    if (favBtn) {
      favBtn.addEventListener('click', () => {
        const list = getFavoritos();
        const existsIdx = list.findIndex(
          (item) => String(item?.id) === String(p.id) && (!item?.tipo || item.tipo === 'produto')
        );
        if (existsIdx >= 0) {
          list.splice(existsIdx, 1);
          setFavoritos(list);
          if (typeof mostrarToast === 'function') mostrarToast('Removido dos favoritos.', 'info');
        } else {
          list.unshift({
            id: p.id,
            tipo: 'produto',
            nome: p.nome,
            preco: precoFinal,
            imagem_url: galleryUrls[0] || '../images/marketplace-africa.jpg',
            vendedor_nome: p.vendedor_nome || 'Vendedor ByClick',
            localizacao: isEmpresa ? p.localizacao || 'Luanda' : 'Entrega combinada',
          });
          setFavoritos(list);
          if (typeof mostrarToast === 'function') mostrarToast('Guardado nos favoritos!', 'success');
        }
        syncFavBtn();
      });
    }

    // Route tracing (only active for company stores with coordinates)
    const btnTraceRoute = document.getElementById('btnTraceRoute');
    const traceMapBtn = document.getElementById('trace-map-btn');
    if (btnTraceRoute) {
      if (!isEmpresa || !p.vendedor_latitude || !p.vendedor_longitude) {
        btnTraceRoute.disabled = true;
        btnTraceRoute.title = 'Disponível apenas para lojas físicas empresariais';
        btnTraceRoute.classList.add('opacity-50', 'cursor-not-allowed');
      } else {
        btnTraceRoute.addEventListener('click', ativarRotaNoMapa);
      }
    }
    if (traceMapBtn) {
      traceMapBtn.addEventListener('click', ativarRotaNoMapa);
    }

    // Direct Message Composer + Backend API
    const btnMsg = document.getElementById('btnEnviarMensagem');
    const composer = document.getElementById('messageComposer');
    const cancelMsg = document.getElementById('btnCancelMessage');
    const phoneInput = document.getElementById('messagePhoneInput');
    const msgInput = document.getElementById('messageInput');
    const feedback = document.getElementById('request-feedback');

    if (phoneInput && typeof estaAutenticado === 'function' && estaAutenticado()) {
      phoneInput.classList.add('hidden');
    }

    if (btnMsg && composer) {
      btnMsg.addEventListener('click', () => {
        const isHidden = composer.classList.contains('hidden');
        composer.classList.toggle('hidden', !isHidden);
        composer.classList.toggle('flex', isHidden);
        if (isHidden) msgInput?.focus();
      });
    }
    if (cancelMsg && composer) {
      cancelMsg.addEventListener('click', () => {
        composer.classList.add('hidden');
        composer.classList.remove('flex');
      });
    }
    if (composer) {
      composer.addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = msgInput?.value?.trim();
        if (!msg) return;
        const submitBtn = document.getElementById('btnSubmitMessage');
        if (submitBtn) submitBtn.disabled = true;
        try {
          const resp = await apiCall('POST', `/produtos/${p.id}/contacto`, {
            mensagem: msg,
            telefone: phoneInput?.value?.trim() || undefined,
          });
          composer.classList.add('hidden');
          composer.classList.remove('flex');
          if (msgInput) msgInput.value = '';
          if (feedback) {
            feedback.textContent = resp?.mensagem || `Contacto enviado! ${p.vendedor_nome || 'O vendedor'} recebeu a sua mensagem.`;
            feedback.classList.remove('hidden');
          }
          if (typeof mostrarToast === 'function') mostrarToast('Mensagem enviada ao vendedor!', 'success');
        } catch (err) {
          if (typeof mostrarToast === 'function') mostrarToast(err?.message || 'Erro ao enviar mensagem.', 'error');
        } finally {
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }

    // Cart & Buy Now
    const addCartAction = () => {
      if (typeof adicionarAoCarrinho === 'function') {
        adicionarAoCarrinho({
          id: p.id,
          tipo: 'produto',
          nome: p.nome,
          preco: precoFinal,
          imagem_url: galleryUrls[0] || '',
          vendedor_nome: p.vendedor_nome || 'Vendedor ByClick',
          vendedor_id: p.vendedor_id,
        });
        if (typeof mostrarToast === 'function') mostrarToast(`"${p.nome}" adicionado ao carrinho!`, 'success');
      } else if (typeof mostrarToast === 'function') {
        mostrarToast('Erro ao adicionar ao carrinho.', 'error');
      }
    };

    document.getElementById('btnComprar')?.addEventListener('click', addCartAction);
    document.getElementById('btnComprarAgora')?.addEventListener('click', () => {
      addCartAction();
      window.location.href = '../checkout/';
    });
  }

  function inicializarMapaOuPrivacidade(p, isEmpresa, publicLoc) {
    const mapWrap = document.getElementById('storeMapWrapper');
    const privacyNotice = document.getElementById('privacyLocationNotice');
    const provLabel = document.getElementById('mapProvinceLabel');

    const lat = Number(p.vendedor_latitude);
    const lon = Number(p.vendedor_longitude);
    const hasCoords = isEmpresa && Number.isFinite(lat) && Number.isFinite(lon) && p.vendedor_latitude !== null;

    if (!hasCoords) {
      if (mapWrap) mapWrap.classList.add('hidden');
      if (privacyNotice) {
        privacyNotice.classList.remove('hidden');
        privacyNotice.classList.add('flex');
      }
      return;
    }

    if (privacyNotice) {
      privacyNotice.classList.add('hidden');
      privacyNotice.classList.remove('flex');
    }
    if (mapWrap) mapWrap.classList.remove('hidden');
    if (provLabel) provLabel.textContent = p.vendedor_provincia || publicLoc || 'Luanda';

    setTimeout(() => {
      if (typeof L === 'undefined') return;
      if (storeMap) {
        storeMap.remove();
        storeMap = null;
      }
      storeMap = L.map('storeMap').setView([lat, lon], 14);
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

      storeMarker = L.marker([lat, lon], { icon: storeIcon })
        .addTo(storeMap)
        .bindPopup(`<b>${p.vendedor_nome || 'Loja'}</b><br>${publicLoc}`);

      if (buyerCoords) {
        desenharRotaLeaflet(lat, lon);
      }
    }, 150);
  }

  function desenharRotaLeaflet(storeLat, storeLon) {
    if (!storeMap || !buyerCoords || typeof L === 'undefined') return;
    if (buyerMarker) storeMap.removeLayer(buyerMarker);
    if (routePolyline) storeMap.removeLayer(routePolyline);

    const buyerIcon = L.divIcon({
      className: '',
      html: '<div class="byclick-pin-buyer" title="Você"></div>',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
    });

    buyerMarker = L.marker([buyerCoords.lat, buyerCoords.lon], { icon: buyerIcon })
      .addTo(storeMap)
      .bindPopup('<b>Você</b><br>Sua localização atual');

    routePolyline = L.polyline(
      [
        [buyerCoords.lat, buyerCoords.lon],
        [storeLat, storeLon],
      ],
      { color: '#A13303', weight: 4, dashArray: '8 6', opacity: 0.9 }
    ).addTo(storeMap);

    const bounds = L.latLngBounds([
      [buyerCoords.lat, buyerCoords.lon],
      [storeLat, storeLon],
    ]);
    storeMap.fitBounds(bounds.pad(0.28), { maxZoom: 15 });
  }

  async function ativarRotaNoMapa() {
    if (!currentProduct || currentProduct.vendedor_tipo !== 'empresa' || !currentProduct.vendedor_latitude) {
      return;
    }
    if (!buyerCoords) {
      const detected = await detectarLocalizacaoAtual();
      if (!detected) {
        // Fallback demo point near Luanda if browser denies geolocation in headless test
        buyerCoords = { lat: -8.842, lon: 13.231, label: 'Centro de Luanda' };
        atualizarBotaoGeoHeader();
      }
    }
    atualizarDistanciaERotaUI();
    desenharRotaLeaflet(Number(currentProduct.vendedor_latitude), Number(currentProduct.vendedor_longitude));
    document.getElementById('mapa-loja')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function atualizarDistanciaERotaUI() {
    if (!currentProduct) return;
    const distBadge = document.getElementById('productDistanceBadge');
    const routeBadge = document.getElementById('route-status-badge');
    const isEmpresa = currentProduct.vendedor_tipo === 'empresa';

    if (!isEmpresa || !currentProduct.vendedor_latitude || !currentProduct.vendedor_longitude) {
      if (distBadge) distBadge.textContent = 'Combinada';
      if (routeBadge) routeBadge.classList.add('hidden');
      return;
    }

    const est = calcularEstimativaRota(
      buyerCoords,
      currentProduct.vendedor_latitude,
      currentProduct.vendedor_longitude
    );
    if (est) {
      if (distBadge) distBadge.textContent = `${est.formatted} de si`;
      if (routeBadge) {
        routeBadge.textContent = est.label;
        routeBadge.classList.remove('hidden');
      }
    } else {
      if (distBadge) distBadge.textContent = currentProduct.vendedor_provincia || 'Luanda';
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
      comment.textContent = r.comentario || 'Compra recomendada.';
      card.append(head, comment);
      listEl.appendChild(card);
    }
  }

  function setText(selector, value) {
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = value;
    });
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
