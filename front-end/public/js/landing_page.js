/**
 * Landing Page - ByClick
 */

document.addEventListener('DOMContentLoaded', function () {
  // Menu móvel responsivo
  initMobileMenu();

  // Atualizar estado de autenticação na barra superior
  atualizarNavbarAuth();

  // Carregar novidades (Produto, Serviço e Imóvel) da API
  carregarNovidades();

  // Funcionalidade da barra de pesquisa (caso exista)
  const searchInput = document.getElementById('landingSearch');
  if (searchInput) {
    searchInput.addEventListener('keypress', function (e) {
      if (e.key === 'Enter') {
        const query = this.value.trim();
        if (query) {
          window.location.href = `vitrine/?q=${encodeURIComponent(query)}`;
        }
      }
    });
  }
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
    const isHidden = menu.classList.contains('hidden');
    setOpen(isHidden);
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
    loginBtns.forEach((el) => {
      if (el) el.style.display = 'none';
    });
    cadastroBtns.forEach((el) => {
      if (el) el.style.display = 'none';
    });

    let panelHref = 'paineis/painel_comprador/painel_comprador.html';
    try {
      const userData = JSON.parse(localStorage.getItem('usuario') || '{}');
      if (typeof resolverUrlPainelUsuario === 'function') {
        panelHref = resolverUrlPainelUsuario(userData, 'paineis/');
      } else {
        const tipoRaw = userData.tipo_utilizador || 'comprador';
        const isPureEmpresa =
          !userData.perfil_individual?.id &&
          (tipoRaw === 'empresa' || userData.tipo_vendedor === 'empresa' || userData.perfil_vendedor?.tipo_vendedor === 'empresa');
        const panelMap = {
          comprador: 'paineis/painel_comprador/painel_comprador.html',
          vendedor: 'paineis/painel_vendedor/painel_vendedor.html',
          anunciante: 'paineis/painel_vendedor/painel_vendedor.html',
          empresa: 'paineis/painel_empresa/painel_empresa.html',
          admin: 'paineis/painel_admin/painel_admin.html',
        };
        panelHref = isPureEmpresa ? panelMap.empresa : (panelMap[tipoRaw] || panelMap.comprador);
      }
    } catch {
      panelHref = 'paineis/painel_comprador/painel_comprador.html';
    }

    painelBtns.forEach((el) => {
      if (el) {
        el.style.display = 'inline-flex';
        el.href = panelHref;
      }
    });
  }
}

async function carregarNovidades() {
  const grid = document.getElementById('novidadesGrid');
  if (!grid) return;

  try {
    let lat = null;
    let lon = null;
    try {
      const userData = JSON.parse(localStorage.getItem('usuario') || '{}');
      if (userData.endereco && userData.endereco.latitude) {
        lat = userData.endereco.latitude;
        lon = userData.endereco.longitude;
      }
    } catch {
      // ignora erro de parse
    }

    const queryLoc = lat && lon ? `&lat=${lat}&lon=${lon}` : '';

    const [ofertasResp, imoveisResp] = await Promise.all([
      apiCall('GET', `/vitrine/pesquisa?limit=20${queryLoc}`).catch(() => []),
      apiCall('GET', '/imoveis').catch(() => []),
    ]);

    const ofertas = Array.isArray(ofertasResp) ? ofertasResp : [];
    const imoveis = Array.isArray(imoveisResp) ? imoveisResp : [];

    const produto = ofertas.find((o) => o.tipo === 'produto');
    const servico = ofertas.find((o) => o.tipo === 'servico');
    const imovel = imoveis[0];

    const cards = [];

    if (produto) {
      const dist =
        produto.distancia_km != null
          ? `${Number(produto.distancia_km).toFixed(1).replace('.', ',')} km • Retirada hoje`
          : `${produto.vendedor_municipio || 'Luanda'} • Disponível hoje`;
      const img =
        produto.imagem_url ||
        produto.imagens?.[0]?.url ||
        'images/landing/novidade_produto.jpg';
      const preco = Number(produto.preco || 0).toLocaleString('pt-AO');
      cards.push(`
        <a href="produto/?id=${produto.id}" class="group rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col transition-all duration-surface-enter hover:border-light-outline hover:-translate-y-0.5">
          <div class="relative aspect-[4/3] bg-light-surface-container overflow-hidden">
            <img src="${img}" alt="${escapeHtml(produto.nome)}" class="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-surface-enter" onerror="this.src='images/landing/novidade_produto.jpg'">
            <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-light-surface text-light-on-surface font-label text-label-sm border border-light-outline-variant">Produto</span>
          </div>
          <div class="p-gutter-md flex-1 flex flex-col justify-between gap-gutter-md">
            <div class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-md text-light-primary tabular-nums">${escapeHtml(dist)}</span>
              <h3 class="font-headline text-title-lg text-light-on-surface group-hover:text-light-primary transition-colors">${escapeHtml(produto.nome)}</h3>
              <p class="font-body text-body-sm text-light-on-surface-variant">${escapeHtml(produto.vendedor_nome || 'Loja ByClick')}</p>
            </div>
            <div class="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between">
              <span class="font-mono text-mono-lg text-light-on-surface tabular-nums">Kz ${preco}</span>
              <span class="font-label text-label-md text-light-primary">Ver oferta</span>
            </div>
          </div>
        </a>
      `);
    }

    if (servico) {
      const dist =
        servico.distancia_km != null
          ? `${Number(servico.distancia_km).toFixed(1).replace('.', ',')} km • Disponível hoje`
          : `${servico.vendedor_municipio || 'Luanda'} • Profissional verificado`;
      const img =
        servico.imagem_url ||
        servico.imagens?.[0]?.url ||
        'images/landing/novidade_servico.jpg';
      const preco = Number(servico.preco || 0).toLocaleString('pt-AO');
      cards.push(`
        <a href="servico/?id=${servico.id}" class="group rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col transition-all duration-surface-enter hover:border-light-outline hover:-translate-y-0.5">
          <div class="relative aspect-[4/3] bg-light-surface-container overflow-hidden">
            <img src="${img}" alt="${escapeHtml(servico.nome)}" class="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-surface-enter" onerror="this.src='images/landing/novidade_servico.jpg'">
            <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">Serviço</span>
          </div>
          <div class="p-gutter-md flex-1 flex flex-col justify-between gap-gutter-md">
            <div class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-md text-light-tertiary tabular-nums">${escapeHtml(dist)}</span>
              <h3 class="font-headline text-title-lg text-light-on-surface group-hover:text-light-primary transition-colors">${escapeHtml(servico.nome)}</h3>
              <p class="font-body text-body-sm text-light-on-surface-variant">${escapeHtml(servico.vendedor_nome || 'Prestador Verificado')}</p>
            </div>
            <div class="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between">
              <span class="font-mono text-mono-lg text-light-on-surface tabular-nums">Kz ${preco}</span>
              <span class="font-label text-label-md text-light-primary">Agendar</span>
            </div>
          </div>
        </a>
      `);
    }

    if (imovel) {
      const localLabel = [imovel.municipio, imovel.bairro].filter(Boolean).join(' • ') || 'Angola';
      const img =
        imovel.imagens?.[0]?.url ||
        'images/landing/novidade_imovel.jpg';
      const preco = Number(imovel.preco || 0).toLocaleString('pt-AO');
      const precoSufixo = imovel.finalidade === 'aluguer' ? '/mês' : '';
      cards.push(`
        <a href="imovel/index.html?id=${imovel.id}" class="group rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col transition-all duration-surface-enter hover:border-light-outline hover:-translate-y-0.5">
          <div class="relative aspect-[4/3] bg-light-surface-container overflow-hidden">
            <img src="${img}" alt="${escapeHtml(imovel.titulo)}" class="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-surface-enter" onerror="this.src='images/landing/novidade_imovel.jpg'">
            <span class="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">Imóvel</span>
          </div>
          <div class="p-gutter-md flex-1 flex flex-col justify-between gap-gutter-md">
            <div class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-md text-light-primary tabular-nums">${escapeHtml(localLabel)}</span>
              <h3 class="font-headline text-title-lg text-light-on-surface group-hover:text-light-primary transition-colors">${escapeHtml(imovel.titulo)}</h3>
              <p class="font-body text-body-sm text-light-on-surface-variant">${escapeHtml(imovel.endereco_completo || imovel.provincia || 'Angola')}</p>
            </div>
            <div class="pt-gutter-sm border-t border-light-outline-variant flex items-center justify-between">
              <span class="font-mono text-mono-lg text-light-on-surface tabular-nums">Kz ${preco}${precoSufixo}</span>
              <span class="font-label text-label-md text-light-primary">Agendar visita</span>
            </div>
          </div>
        </a>
      `);
    }

    if (cards.length > 0) {
      grid.innerHTML = cards.join('');
    }
  } catch (error) {
    console.error('Erro ao carregar novidades:', error);
  }
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
