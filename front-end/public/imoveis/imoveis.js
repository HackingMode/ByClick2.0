/**
 * Imóveis — ByClick Angola
 */

(function () {
  const FAVORITOS_KEY = 'byclick_favoritos';
  const COORDS_STORAGE_KEY = 'byclick_user_coords';
  let buyerCoords = loadStoredBuyerCoords();
  let selectedPropertyForVisit = null;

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

  function getFavoritosStorage() {
    try {
      const raw = JSON.parse(localStorage.getItem(FAVORITOS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function isFavorited(id, tipo = 'imovel') {
    const favs = getFavoritosStorage();
    return favs.some((f) => Number(f.id) === Number(id) && (f.tipo || 'imovel') === tipo);
  }

  function toggleFavorite(item) {
    const favs = getFavoritosStorage();
    const idx = favs.findIndex(
      (f) => Number(f.id) === Number(item.id) && (f.tipo || 'imovel') === item.tipo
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

  async function atualizarNavbarAuth() {
    const logged = typeof estaAutenticado === 'function' && estaAutenticado();
    const btnLogin = document.getElementById('btnLogin');
    const btnCadastro = document.getElementById('btnCadastro');
    const btnPainel = document.getElementById('btnPainel');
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

  function atualizarGeoLabel() {
    const labelEl = document.getElementById('header-geo-label');
    if (labelEl && buyerCoords) {
      labelEl.textContent = `${buyerCoords.label} • 200 m`;
    }
  }

  async function carregarImoveisPagina() {
    const container = document.getElementById('imoveisContainer');
    const emptyState = document.getElementById('emptyState');
    const countLabel = document.getElementById('results-count');

    if (!container) return;

    container.innerHTML = `
      <div class="rounded-md border border-light-outline-variant bg-light-surface p-8 text-center text-light-on-surface-variant animate-pulse">A carregar imóveis...</div>
      <div class="rounded-md border border-light-outline-variant bg-light-surface p-8 text-center text-light-on-surface-variant animate-pulse">A carregar imóveis...</div>
      <div class="rounded-md border border-light-outline-variant bg-light-surface p-8 text-center text-light-on-surface-variant animate-pulse">A carregar imóveis...</div>
    `;
    if (emptyState) emptyState.classList.add('hidden');

    const tipoNegocio = document.getElementById('filtroFinalidade')?.value || '';
    const tipoImovel = document.getElementById('filtroTipo')?.value || '';
    const provincia = document.getElementById('filtroProvincia')?.value || '';

    const filtros = {};
    if (tipoNegocio) filtros.tipo_negocio = tipoNegocio;
    if (tipoImovel) filtros.tipo_imovel = tipoImovel;
    if (provincia && provincia !== 'Toda Angola / Luanda') filtros.provincia = provincia;

    let imoveis = [];
    try {
      const resp = await listarImoveis(filtros);
      imoveis = Array.isArray(resp) ? resp : resp?.data || [];
    } catch (_) {
      imoveis = [];
    }

    const ordenar = document.getElementById('ordenar')?.value || 'recentes';
    if (ordenar === 'preco-asc') {
      imoveis.sort((a, b) => Number(a.preco || 0) - Number(b.preco || 0));
    } else if (ordenar === 'preco-desc') {
      imoveis.sort((a, b) => Number(b.preco || 0) - Number(a.preco || 0));
    } else {
      imoveis.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    }

    container.replaceChildren();

    if (!imoveis.length) {
      if (emptyState) emptyState.classList.remove('hidden');
      if (countLabel) countLabel.textContent = '0 imóveis encontrados';
      return;
    }

    if (countLabel) {
      countLabel.textContent = `${imoveis.length} ${imoveis.length === 1 ? 'imóvel disponível' : 'imóveis disponíveis'}`;
    }

    imoveis.forEach((imovel) => {
      const fallbackImg = '../images/landing/novidade_imovel.jpg';
      const imgRaw = imovel.imagens?.[0]?.url || imovel.imagem_url || fallbackImg;
      const imageUrl = resolveMediaUrl(imgRaw, fallbackImg);
      const isAluguer = imovel.finalidade === 'aluguer';
      const badgeText = isAluguer ? 'ARRENDAMENTO' : 'VENDA';
      const badgeClass = isAluguer
        ? 'bg-light-secondary text-light-on-secondary'
        : 'bg-light-primary text-light-on-primary';
      const precoStr = `${formatKz(imovel.preco)}${isAluguer ? '/mês' : ''}`;
      const faved = isFavorited(imovel.id, 'imovel');

      const card = document.createElement('article');
      card.className =
        'property-card rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col hover:border-light-primary transition-colors';
      card.dataset.id = imovel.id;

      card.innerHTML = `
        <div class="relative aspect-[16/10] bg-light-surface-container overflow-hidden">
          <img src="${escHtml(imageUrl)}" alt="${escHtml(imovel.titulo)}" loading="lazy" class="w-full h-full object-cover">
          <span class="absolute top-3 left-3 px-2.5 py-1 rounded font-label text-label-sm ${badgeClass}">${escHtml(badgeText)}</span>
          <span class="absolute bottom-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface border border-light-outline-variant font-mono text-label-sm text-light-on-surface tabular-nums">
            <span class="material-symbols-outlined text-body-sm text-light-primary" aria-hidden="true">near_me</span>
            Próximo de si
          </span>
          <button type="button" data-fav-id="${Number(imovel.id)}" aria-label="Guardar imóvel" class="fav-card-btn absolute top-3 right-3 w-9 h-9 rounded-full bg-light-surface border border-light-outline-variant ${faved ? 'text-light-primary' : 'text-light-on-surface'} flex items-center justify-center hover:text-light-primary transition-colors">
            <span class="material-symbols-outlined text-title-md" ${faved ? 'style="font-variation-settings: \'FILL\' 1;"' : ''} aria-hidden="true">${faved ? 'favorite' : 'favorite_border'}</span>
          </button>
        </div>

        <div class="p-gutter-md flex-1 flex flex-col gap-gutter-sm">
          <h3 class="font-headline text-title-lg text-light-on-surface line-clamp-1">${escHtml(imovel.titulo)}</h3>
          <span class="font-mono text-mono-lg text-light-primary tabular-nums">${escHtml(precoStr)}</span>

          <div class="flex items-center gap-1 font-body text-body-sm text-light-on-surface-variant">
            <span class="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">location_on</span>
            <span>${escHtml(imovel.municipio || imovel.provincia || 'Luanda, Angola')}</span>
          </div>

          <div class="grid grid-cols-3 gap-gutter-xs py-gutter-xs border-y border-light-outline-variant">
            <span class="inline-flex items-center gap-1 font-body text-body-sm text-light-on-surface"><span class="material-symbols-outlined text-body-md text-light-on-surface-variant" aria-hidden="true">bed</span>${Number(imovel.quartos || 0)} Quartos</span>
            <span class="inline-flex items-center gap-1 font-body text-body-sm text-light-on-surface"><span class="material-symbols-outlined text-body-md text-light-on-surface-variant" aria-hidden="true">bathtub</span>${Number(imovel.casas_de_banho || 0)} WC</span>
            <span class="inline-flex items-center gap-1 font-mono text-body-sm text-light-on-surface tabular-nums"><span class="material-symbols-outlined text-body-md text-light-on-surface-variant" aria-hidden="true">square_foot</span>${imovel.area_m2 ? `${imovel.area_m2} m²` : '—'}</span>
          </div>

          <div class="flex items-center justify-between gap-gutter-xs text-body-sm">
            <span class="inline-flex items-center gap-1 font-label text-label-sm text-light-tertiary">
              <span class="material-symbols-outlined text-body-md" style="font-variation-settings: 'FILL' 1;" aria-hidden="true">verified</span>
              Anunciante verificado
            </span>
            <span class="font-body text-body-sm text-light-on-surface-variant">Visita presencial</span>
          </div>

          <div class="mt-auto pt-gutter-xs grid grid-cols-2 gap-gutter-sm">
            <button type="button" data-imovel-id="${Number(imovel.id)}" data-imovel-titulo="${escHtml(imovel.titulo)}" class="visit-btn inline-flex items-center justify-center gap-1 h-10 px-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-brand-terracotta transition-colors">
              <span class="material-symbols-outlined text-body-lg" aria-hidden="true">calendar_today</span>
              <span>Agendar visita</span>
            </button>
            <a href="../imovel/index.html?id=${Number(imovel.id)}" class="inline-flex items-center justify-center gap-1 h-10 px-gutter-sm rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-md hover:border-light-primary transition-colors">
              <span class="material-symbols-outlined text-body-lg" aria-hidden="true">visibility</span>
              <span>Ver detalhes</span>
            </a>
          </div>
        </div>
      `;

      const imgEl = card.querySelector('img');
      if (imgEl) {
        imgEl.onerror = () => {
          imgEl.src = fallbackImg;
        };
      }

      const favBtn = card.querySelector('.fav-card-btn');
      favBtn?.addEventListener('click', () => {
        const added = toggleFavorite({
          id: imovel.id,
          tipo: 'imovel',
          nome: imovel.titulo,
          preco: imovel.preco,
          imagem_url: imgRaw,
        });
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

      const visitBtn = card.querySelector('.visit-btn');
      visitBtn?.addEventListener('click', () => {
        selectedPropertyForVisit = imovel;
        openVisitModal(imovel.titulo);
      });

      container.appendChild(card);
    });
  }

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function openVisitModal(titulo) {
    const modal = document.getElementById('visit-modal');
    const nameEl = document.getElementById('visit-property-name');
    const feedback = document.getElementById('visit-feedback');
    if (nameEl) nameEl.textContent = titulo;
    if (feedback) {
      feedback.classList.add('hidden');
      feedback.textContent = '';
    }
    if (modal) {
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    }
  }

  function closeVisitModal() {
    const modal = document.getElementById('visit-modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    atualizarBadgeFavoritos();
    atualizarGeoLabel();
    await atualizarNavbarAuth();
    await carregarImoveisPagina();

    document.getElementById('property-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      carregarImoveisPagina();
    });

    document.getElementById('ordenar')?.addEventListener('change', () => {
      carregarImoveisPagina();
    });

    document.getElementById('close-visit-modal')?.addEventListener('click', closeVisitModal);
    document.getElementById('visit-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'visit-modal') closeVisitModal();
    });

    document.getElementById('confirm-visit-btn')?.addEventListener('click', async () => {
      const feedback = document.getElementById('visit-feedback');
      const dateVal = document.getElementById('visit-date-input')?.value?.trim();
      const msgVal = document.getElementById('visit-msg-input')?.value?.trim();

      if (!selectedPropertyForVisit) return;
      if (!dateVal) {
        if (typeof mostrarToast === 'function') mostrarToast('Indique a data sugerida para a visita.', 'warning');
        return;
      }

      try {
        if (typeof apiCall === 'function' && estaAutenticado()) {
          await apiCall('POST', `/imoveis/${selectedPropertyForVisit.id}/propostas`, {
            tipo_proposta: 'visita',
            valor_proposta: selectedPropertyForVisit.preco,
            mensagem: `Agendamento de visita para ${dateVal}. ${msgVal || ''}`,
          });
        }
        if (feedback) {
          feedback.textContent = 'Pedido de visita enviado com sucesso! O anunciante responderá no chat interno da ByClick.';
          feedback.classList.remove('hidden');
        }
        if (typeof mostrarToast === 'function') {
          mostrarToast('Pedido de visita enviado com sucesso!', 'success');
        }
        setTimeout(() => closeVisitModal(), 2000);
      } catch (err) {
        if (typeof mostrarToast === 'function') {
          mostrarToast(err?.message || 'Erro ao agendar visita. Inicie sessão para continuar.', 'error');
        }
      }
    });
  });
})();
