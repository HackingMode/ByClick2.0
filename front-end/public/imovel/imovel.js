/**
 * Detalhe do Imóvel — ByClick Angola
 */

(function () {
  const FAVORITOS_KEY = 'byclick_favoritos';
  const COORDS_STORAGE_KEY = 'byclick_user_coords';
  let currentImovel = null;
  let currentImgIndex = 0;
  let loadedImages = [];
  let propertyMap = null;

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

  function isFavorited(id) {
    const favs = getFavoritosStorage();
    return favs.some((f) => Number(f.id) === Number(id) && (f.tipo || 'imovel') === 'imovel');
  }

  function toggleFavorite(item) {
    const favs = getFavoritosStorage();
    const idx = favs.findIndex(
      (f) => Number(f.id) === Number(item.id) && (f.tipo || 'imovel') === 'imovel'
    );
    let added = false;
    if (idx >= 0) {
      favs.splice(idx, 1);
    } else {
      favs.push({
        id: Number(item.id),
        tipo: 'imovel',
        nome: item.titulo,
        preco: item.preco,
        imagem_url: item.imagens?.[0]?.url || null,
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

  function updateGallery(index) {
    if (!loadedImages.length) return;
    currentImgIndex = (index + loadedImages.length) % loadedImages.length;
    const mainImg = document.getElementById('main-property-img');
    const targetUrl = resolveMediaUrl(loadedImages[currentImgIndex].url, '../images/landing/novidade_imovel.jpg');
    if (mainImg) mainImg.src = targetUrl;

    document.querySelectorAll('.thumb-btn').forEach((btn, idx) => {
      const active = idx === currentImgIndex;
      btn.classList.toggle('border-2', active);
      btn.classList.toggle('border-light-primary', active);
      btn.classList.toggle('border', !active);
      btn.classList.toggle('border-light-outline-variant', !active);
    });
  }

  function renderizarImovel(imovel) {
    currentImovel = imovel;
    document.getElementById('imovelLoading')?.classList.add('hidden');
    document.getElementById('imovelNotFound')?.classList.add('hidden');
    document.getElementById('imovelContent')?.classList.remove('hidden');

    document.title = `${imovel.titulo} — Imóveis | ByClick`;

    // Text details
    const tituloEl = document.getElementById('imovelTitulo');
    if (tituloEl) tituloEl.textContent = imovel.titulo;

    const locEl = document.getElementById('imovelLocalizacao');
    if (locEl) {
      const locStr = [imovel.endereco_completo || imovel.bairro, imovel.municipio, imovel.provincia].filter(Boolean).join(', ');
      locEl.innerHTML = `<span class="material-symbols-outlined text-body-lg text-light-primary" aria-hidden="true">location_on</span> ${escHtml(locStr || 'Angola')}`;
    }

    const descEl = document.getElementById('imovelDescricao');
    if (descEl) descEl.textContent = imovel.descricao || 'Nenhuma descrição detalhada fornecida pelo anunciante.';

    const qEl = document.getElementById('imovelQuartos');
    if (qEl) qEl.textContent = Number(imovel.quartos || 0);

    const wcEl = document.getElementById('imovelWC');
    if (wcEl) wcEl.textContent = Number(imovel.casas_de_banho || 0);

    const areaEl = document.getElementById('imovelArea');
    if (areaEl) areaEl.textContent = imovel.area_m2 ? `${imovel.area_m2} m²` : '—';

    const tipoEl = document.getElementById('imovelTipo');
    if (tipoEl) tipoEl.textContent = imovel.tipo_imovel ? imovel.tipo_imovel.charAt(0).toUpperCase() + imovel.tipo_imovel.slice(1) : 'Imóvel';

    const badge = document.getElementById('badgeFinalidade');
    if (badge) {
      const isAluguer = imovel.finalidade === 'aluguer';
      badge.textContent = isAluguer ? 'ARRENDAMENTO' : 'VENDA';
      badge.className = isAluguer
        ? 'px-3 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-md'
        : 'px-3 py-1 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-md';
    }

    const precoEl = document.getElementById('imovelPreco');
    if (precoEl) {
      const isAluguer = imovel.finalidade === 'aluguer';
      precoEl.textContent = `${formatKz(imovel.preco)}${isAluguer ? '/mês' : ''}`;
    }

    const vendedorNome = document.getElementById('vendedorNome');
    if (vendedorNome) vendedorNome.textContent = imovel.vendedor_nome || 'Anunciante ByClick';

    const vendedorTel = document.getElementById('vendedorTelefone');
    if (vendedorTel) vendedorTel.textContent = imovel.vendedor_telefone || '+244 928 144 032';

    const whatsappLink = document.getElementById('whatsapp-link');
    if (whatsappLink) {
      const rawTel = imovel.vendedor_telefone || '244928144032';
      const digits = String(rawTel).replace(/\D/g, '');
      const waNum = digits.length === 9 ? `244${digits}` : digits;
      whatsappLink.href = `https://wa.me/${waNum}?text=${encodeURIComponent(`Olá! Tenho interesse no imóvel "${imovel.titulo}" anunciado na ByClick.`)}`;
      whatsappLink.classList.remove('hidden');
    }

    // Images & thumbnails
    loadedImages = Array.isArray(imovel.imagens) && imovel.imagens.length > 0 ? imovel.imagens : [{ url: '../images/landing/novidade_imovel.jpg' }];
    updateGallery(0);

    const thumbContainer = document.getElementById('thumbnailContainer');
    if (thumbContainer) {
      thumbContainer.replaceChildren();
      loadedImages.forEach((img, idx) => {
        const url = resolveMediaUrl(img.url, '../images/landing/novidade_imovel.jpg');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `thumb-btn rounded ${idx === 0 ? 'border-2 border-light-primary' : 'border border-light-outline-variant'} overflow-hidden aspect-[4/3] bg-light-surface hover:border-light-primary transition-colors`;
        btn.innerHTML = `<img src="${escHtml(url)}" alt="Miniatura ${idx + 1}" class="w-full h-full object-cover">`;
        btn.addEventListener('click', () => updateGallery(idx));
        thumbContainer.appendChild(btn);
      });
    }

    // Favorite state
    const faved = isFavorited(imovel.id);
    updateFavButtonUI(faved);

    // Map
    const lat = Number(imovel.latitude || -8.839);
    const lon = Number(imovel.longitude || 13.289);
    setTimeout(() => {
      if (typeof L === 'undefined') return;
      if (propertyMap) {
        propertyMap.remove();
        propertyMap = null;
      }
      propertyMap = L.map('mapaImovel').setView([lat, lon], 14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(propertyMap);

      L.marker([lat, lon])
        .addTo(propertyMap)
        .bindPopup(`<b>${escHtml(imovel.titulo)}</b><br>${escHtml(imovel.municipio || 'Luanda')}`)
        .openPopup();
    }, 120);
  }

  function updateFavButtonUI(faved) {
    const iconEl = document.getElementById('fav-icon');
    const saveIcon = document.getElementById('save-list-icon');
    const saveText = document.getElementById('save-list-text');

    if (iconEl) iconEl.textContent = faved ? 'favorite' : 'favorite_border';
    if (saveIcon) saveIcon.textContent = faved ? 'favorite' : 'favorite_border';
    if (saveText) saveText.textContent = faved ? 'Guardado na Lista de interesse' : 'Guardar na Lista de interesse';
  }

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  document.addEventListener('DOMContentLoaded', async () => {
    atualizarBadgeFavoritos();
    await atualizarNavbarAuth();

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (!id || !/^\d+$/.test(id)) {
      document.getElementById('imovelLoading')?.classList.add('hidden');
      document.getElementById('imovelNotFound')?.classList.remove('hidden');
      return;
    }

    try {
      const resp = await apiCall('GET', `/imoveis/${encodeURIComponent(id)}`);
      if (resp && resp.id) {
        renderizarImovel(resp);
      } else {
        document.getElementById('imovelLoading')?.classList.add('hidden');
        document.getElementById('imovelNotFound')?.classList.remove('hidden');
      }
    } catch (_) {
      document.getElementById('imovelLoading')?.classList.add('hidden');
      document.getElementById('imovelNotFound')?.classList.remove('hidden');
    }

    document.getElementById('fav-toggle')?.addEventListener('click', () => {
      if (!currentImovel) return;
      const added = toggleFavorite(currentImovel);
      updateFavButtonUI(added);
      if (typeof mostrarToast === 'function') {
        mostrarToast(added ? 'Adicionado à Lista de interesse.' : 'Removido da Lista de interesse.', 'info');
      }
    });

    document.getElementById('btn-save-list')?.addEventListener('click', () => {
      if (!currentImovel) return;
      const added = toggleFavorite(currentImovel);
      updateFavButtonUI(added);
      if (typeof mostrarToast === 'function') {
        mostrarToast(added ? 'Adicionado à Lista de interesse.' : 'Removido da Lista de interesse.', 'info');
      }
    });

    document.getElementById('prev-img-btn')?.addEventListener('click', () => updateGallery(currentImgIndex - 1));
    document.getElementById('next-img-btn')?.addEventListener('click', () => updateGallery(currentImgIndex + 1));

    document.getElementById('formProposta')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!currentImovel) return;

      const mensagem = document.getElementById('propMensagem')?.value?.trim();
      const valorProp = document.getElementById('propValor')?.value?.trim();
      const btn = document.getElementById('btnEnviarProposta');
      const feedback = document.getElementById('propostaFeedback');

      if (!mensagem) return;
      if (btn) btn.disabled = true;

      try {
        const resp = await apiCall('POST', `/imoveis/${currentImovel.id}/propostas`, {
          tipo_proposta: 'visita',
          valor_proposta: valorProp ? Number(valorProp) : Number(currentImovel.preco),
          mensagem,
        });

        const okMsg = resp?.mensagem || 'Proposta enviada com sucesso! O anunciante responderá no chat interno da ByClick.';
        if (feedback) {
          feedback.textContent = okMsg;
          feedback.classList.remove('hidden');
        }
        if (typeof mostrarToast === 'function') mostrarToast(okMsg, 'success');
        document.getElementById('formProposta')?.reset();
      } catch (err) {
        if (typeof mostrarToast === 'function') {
          mostrarToast(err?.message || 'Erro ao enviar proposta. Inicie sessão para continuar.', 'error');
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  });
})();
