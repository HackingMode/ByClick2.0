/**
 * Painel do Administrador — ByClick
 * Liga a nova interface administrativa aos endpoints reais (/api/v1/admin/*),
 * com gráficos SVG dinâmicos, mapa de províncias, moderação, aprovação documental e exportação CSV.
 */

const ANGOLA_BOUNDS = [
  [-18.05, 11.6],
  [-4.35, 24.1],
];

const adminState = {
  usuario: null,
  periodo: '30d',
  chartMode: 'line',
  ratingTab: 'empresas',
  provinciaSelecionada: '',
  regFilter: 'pendentes',
  activeView: 'painel',
  dashboard: null,
  utilizadores: [],
  denuncias: [],
  selectedDocUserId: null,
  growthChart: null,
  activityLeafletMap: null,
  activityMarkersLayer: null,
  leafletMap: null,
  leafletMarkersLayer: null,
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

function formatCurtaDataHora(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('pt-AO', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTempoRelativo(iso) {
  if (!iso) return 'agora';
  const diffMin = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `há ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `há ${diffD} d`;
}

function getInitials(name) {
  const parts = String(name || 'AD').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.classList.add('flex');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  el.classList.remove('flex');
}

function openMobileSidebar() {
  document.getElementById('sidebar')?.classList.add('active');
  document.getElementById('overlay')?.classList.remove('hidden');
}

function closeMobileSidebar() {
  document.getElementById('sidebar')?.classList.remove('active');
  document.getElementById('overlay')?.classList.add('hidden');
}

const VIEW_META = {
  painel: { title: 'Painel de Administrador', sub: 'Visão geral da plataforma' },
  utilizadores: { title: 'Gestão de Utilizadores', sub: 'Contas, permissões e bloqueios' },
  lojas: { title: 'Gestão de Lojas', sub: 'Lojas individuais e empresariais' },
  empresas: { title: 'Gestão de Empresas', sub: 'NIF, certidão comercial e verificação' },
  avaliacoes: { title: 'Avaliações e Reputação', sub: 'Empresas, lojas, produtos, serviços e imóveis' },
  registros: { title: 'Registros e Documentos', sub: 'Aprovação documental de vendedores' },
  localizacoes: { title: 'Localizações em Angola', sub: 'Distribuição geográfica de atividade' },
  denuncias: { title: 'Central de Denúncias', sub: 'Moderação e segurança da plataforma' },
  relatorios: { title: 'Relatórios e Exportação', sub: 'Métricas e ficheiros CSV' },
  configuracoes: { title: 'Configurações', sub: 'Perfil do administrador e segurança' },
  suporte: { title: 'Ajuda & Suporte', sub: 'Guias e páginas de suporte' },
};

function switchView(viewName) {
  const target = document.getElementById(`view-${viewName}`);
  if (!target) return;

  adminState.activeView = viewName;
  document.querySelectorAll('.admin-view').forEach((v) => {
    v.classList.add('hidden');
    v.classList.remove('flex');
  });
  target.classList.remove('hidden');
  target.classList.add('flex');

  document.querySelectorAll('[data-nav-view]').forEach((btn) => {
    const isActive = btn.dataset.navView === viewName;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.classList.remove('text-dark-on-surface-variant');
    } else {
      btn.classList.add('text-dark-on-surface-variant');
    }
  });

  const meta = VIEW_META[viewName] || VIEW_META.painel;
  const titleEl = document.getElementById('headerTitle');
  const subEl = document.getElementById('headerSubtitle');
  if (titleEl) titleEl.textContent = meta.title;
  if (subEl) subEl.textContent = meta.sub;

  if (viewName === 'painel') {
    setTimeout(() => adminState.activityLeafletMap?.invalidateSize(), 80);
  }
  if (viewName === 'localizacoes') {
    setTimeout(renderLeafletLocationsMap, 80);
  }
  if (viewName === 'avaliacoes') {
    renderRatingsView();
  }

  closeMobileSidebar();
}

function renderAdminProfileHeader(usuario) {
  if (!usuario) return;
  const initials = getInitials(usuario.nome_completo || 'Administrador');
  document.querySelectorAll('[data-user-name]').forEach((el) => {
    el.textContent = usuario.nome_completo || 'Administrador';
  });
  document.querySelectorAll('[data-user-email]').forEach((el) => {
    el.textContent = usuario.email || 'ByClick';
  });

  const sbInitials = document.getElementById('sidebarAdminInitials');
  const hdInitials = document.getElementById('headerAdminInitials');
  if (sbInitials) sbInitials.textContent = initials;
  if (hdInitials) {
    if (usuario.foto_perfil_url) {
      hdInitials.innerHTML = `<img src="${esc(resolveMediaUrl(usuario.foto_perfil_url))}" alt="Foto do administrador" referrerPolicy="no-referrer" class="w-full h-full object-cover" onerror="this.src='../../favicon.svg';this.className='w-6 h-6 object-contain'">`;
    } else {
      hdInitials.innerHTML = '<img src="../../favicon.svg" alt="ByClick" class="w-6 h-6 object-contain">';
    }
  }

  const sbAvatarWrap = document.getElementById('sidebarAdminAvatarWrap');
  if (sbAvatarWrap && usuario.foto_perfil_url) {
    sbAvatarWrap.innerHTML = `<img src="${esc(resolveMediaUrl(usuario.foto_perfil_url))}" alt="Foto do administrador" referrerPolicy="no-referrer" class="w-full h-full object-cover">`;
  }

  const previewImg = document.getElementById('previewPerfilAdmin');
  if (previewImg && usuario.foto_perfil_url) {
    previewImg.src = resolveMediaUrl(usuario.foto_perfil_url);
  }

  const editNome = document.getElementById('editNome');
  const editTelefone = document.getElementById('editTelefone');
  if (editNome) editNome.value = usuario.nome_completo || '';
  if (editTelefone) editTelefone.value = usuario.numero_telefone || '';
}

function renderOverviewGrowthChart(series) {
  const canvas = document.getElementById('overviewGrowthChart');
  if (!canvas || !series || typeof Chart === 'undefined') return;

  if (adminState.growthChart) {
    adminState.growthChart.destroy();
    adminState.growthChart = null;
  }

  const isBar = adminState.chartMode === 'bar';
  const labels = series.labels || [];
  const clientes = series.clientes || [];
  const vendedores = series.vendedores || [];
  const empresas = series.empresas || [];
  const novosClientes = series.novosClientes || [];
  const novosVendedores = series.novosVendedores || [];
  const novosEmpresas = series.novosEmpresas || [];

  adminState.growthChart = new Chart(canvas.getContext('2d'), {
    type: isBar ? 'bar' : 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Clientes',
          data: clientes,
          novosArr: novosClientes,
          borderColor: '#A13303',
          backgroundColor: isBar ? '#A13303' : 'rgba(161, 51, 3, 0.12)',
          pointBackgroundColor: '#A13303',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 1.5,
          pointRadius: isBar ? 0 : 4,
          pointHoverRadius: 6,
          borderWidth: isBar ? 0 : 2.5,
          borderRadius: isBar ? 4 : 0,
          tension: 0,
          fill: !isBar,
        },
        {
          label: 'Vendedores',
          data: vendedores,
          novosArr: novosVendedores,
          borderColor: '#005D90',
          backgroundColor: isBar ? '#005D90' : 'rgba(0, 93, 144, 0.10)',
          pointBackgroundColor: '#005D90',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 1.5,
          pointRadius: isBar ? 0 : 4,
          pointHoverRadius: 6,
          borderWidth: isBar ? 0 : 2.5,
          borderRadius: isBar ? 4 : 0,
          tension: 0,
          fill: !isBar,
        },
        {
          label: 'Empresas',
          data: empresas,
          novosArr: novosEmpresas,
          borderColor: '#141B29',
          backgroundColor: isBar ? '#141B29' : 'rgba(20, 27, 41, 0.08)',
          pointBackgroundColor: '#141B29',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 1.5,
          pointRadius: isBar ? 0 : 4,
          pointHoverRadius: 6,
          borderWidth: isBar ? 0 : 2.5,
          borderRadius: isBar ? 4 : 0,
          tension: 0,
          fill: !isBar,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#141B29',
          titleFont: { family: 'Red Hat Display', size: 12, weight: '600' },
          bodyFont: { family: 'Red Hat Mono', size: 11 },
          callbacks: {
            label(ctx) {
              const novos = ctx.dataset.novosArr?.[ctx.dataIndex] ?? 0;
              return `${ctx.dataset.label}: ${ctx.parsed.y} (+${novos} no período)`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: '#4B5565',
            font: { family: 'Red Hat Mono', size: 10 },
          },
        },
        y: {
          beginAtZero: true,
          ticks: {
            precision: 0,
            color: '#4B5565',
            font: { family: 'Red Hat Mono', size: 10 },
          },
          grid: {
            color: '#DCE1E9',
          },
        },
      },
    },
  });
}

function renderDonutChart(dist) {
  const svg = document.getElementById('overviewDonutSvg');
  if (!svg || !dist) return;

  const r = 40;
  const c = 2 * Math.PI * r; // ~251.3
  const cLen = (dist.clientesPct / 100) * c;
  const vLen = (dist.vendedoresPct / 100) * c;
  const eLen = (dist.empresasPct / 100) * c;

  svg.innerHTML = `
    <circle cx="55" cy="55" r="${r}" fill="none" stroke="#DCE1E9" stroke-width="14"></circle>
    <circle cx="55" cy="55" r="${r}" fill="none" stroke="#A13303" stroke-width="14" stroke-dasharray="${cLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="0" transform="rotate(-90 55 55)"></circle>
    <circle cx="55" cy="55" r="${r}" fill="none" stroke="#005D90" stroke-width="14" stroke-dasharray="${vLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="-${cLen.toFixed(1)}" transform="rotate(-90 55 55)"></circle>
    <circle cx="55" cy="55" r="${r}" fill="none" stroke="#141B29" stroke-width="14" stroke-dasharray="${eLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="-${(cLen + vLen).toFixed(1)}" transform="rotate(-90 55 55)"></circle>
    <text x="55" y="53" text-anchor="middle" fill="#141B29" font-size="13" font-weight="700" font-family="Red Hat Mono">${dist.total}</text>
    <text x="55" y="67" text-anchor="middle" fill="#4B5565" font-size="9" font-family="Red Hat Text">Total</text>
  `;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('donutClientesPct', `${dist.clientesPct}% (${dist.clientes})`);
  setText('donutVendedoresPct', `${dist.vendedoresPct}% (${dist.vendedores})`);
  setText('donutEmpresasPct', `${dist.empresasPct}% (${dist.empresas})`);
}

function getDispersedCoords(points) {
  const seen = new Map();
  return points.map((pt) => {
    const key = `${Number(pt.lat).toFixed(4)}:${Number(pt.lon).toFixed(4)}`;
    const count = seen.get(key) || 0;
    seen.set(key, count + 1);
    if (count === 0) return { ...pt, displayLat: pt.lat, displayLon: pt.lon };
    const angle = count * 2.39996; // golden angle
    const radius = 0.012 * Math.sqrt(count);
    return {
      ...pt,
      displayLat: pt.lat + Math.sin(angle) * radius,
      displayLon: pt.lon + Math.cos(angle) * radius,
    };
  });
}

function renderActivityMap(provincias, mapPoints) {
  const select = document.getElementById('filtroMapaProvincia');
  const listEl = document.getElementById('provinciasProgressList');
  const legendEl = document.getElementById('mapLegendSummary');
  const mapEl = document.getElementById('activityLeafletMap');
  if (!listEl) return;

  const allPoints = Array.isArray(mapPoints)
    ? mapPoints
    : adminState.dashboard?.mapPoints || adminState.dashboard?.summary?.mapPoints || [];

  const totalLojas = provincias.reduce((acc, p) => acc + p.total, 0);

  if (select) {
    const prev = adminState.provinciaSelecionada;
    const opts = [`<option value="">Todas as Províncias (${totalLojas})</option>`]
      .concat(
        provincias.map(
          (p) => `<option value="${esc(p.nome)}" ${p.nome === prev ? 'selected' : ''}>${esc(p.nome)} (${p.total} · ${p.percent}%)</option>`
        )
      )
      .join('');
    select.innerHTML = opts;
  }

  const visibleProvs = adminState.provinciaSelecionada
    ? provincias.filter((p) => p.nome === adminState.provinciaSelecionada)
    : provincias.slice(0, 5);

  if (visibleProvs.length === 0) {
    listEl.innerHTML = '<div class="font-body text-body-sm text-light-on-surface-variant">Nenhuma loja ou empresa registada nesta seleção.</div>';
  } else {
    listEl.innerHTML = visibleProvs
      .map((p) => {
        const selected = adminState.provinciaSelecionada === p.nome;
        const unitLabel = p.total === 1 ? 'loja/empresa' : 'lojas/empresas';
        return `
          <button type="button" data-prov-filter="${esc(p.nome)}" class="w-full text-left flex flex-col gap-1 rounded px-2 py-1.5 transition-colors ${selected ? 'bg-light-surface-container-low ring-1 ring-light-primary' : 'hover:bg-light-surface-container-low'}">
            <div class="flex items-center justify-between gap-2 font-label text-label-sm">
              <span class="text-light-on-surface font-semibold truncate">${esc(p.nome)}</span>
              <span class="font-mono text-light-on-surface tabular-nums shrink-0">${p.percent}%</span>
            </div>
            <div class="h-1.5 rounded-full bg-light-surface-container overflow-hidden">
              <div class="h-full bg-light-primary rounded-full" style="width:${Math.max(6, p.percent)}%"></div>
            </div>
            <div class="flex items-center justify-between gap-2 font-body text-[11px] text-light-on-surface-variant">
              <span class="font-mono text-light-on-surface tabular-nums">${p.total} ${unitLabel}</span>
              <span class="tabular-nums">${p.empresas} emp. · ${p.lojasIndividuais} loja</span>
            </div>
          </button>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-prov-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prov = btn.getAttribute('data-prov-filter') || '';
        adminState.provinciaSelecionada = adminState.provinciaSelecionada === prov ? '' : prov;
        renderActivityMap(provincias, allPoints);
      });
    });
  }

  const filteredPoints = adminState.provinciaSelecionada
    ? allPoints.filter((pt) => pt.provincia === adminState.provinciaSelecionada)
    : allPoints;

  if (legendEl) {
    const empCount = filteredPoints.filter((pt) => pt.tipo_vendedor === 'empresa').length;
    const indCount = filteredPoints.filter((pt) => pt.tipo_vendedor !== 'empresa').length;
    legendEl.innerHTML = `
      <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-light-secondary"></span> Empresas (${empCount})</span>
      <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-light-primary"></span> Lojas (${indCount})</span>
      <span class="font-mono text-label-sm text-light-on-surface tabular-nums ml-auto">${filteredPoints.length} em Angola</span>
    `;
  }

  if (!mapEl || typeof L === 'undefined') return;

  if (!adminState.activityLeafletMap) {
    adminState.activityLeafletMap = L.map('activityLeafletMap', {
      zoomControl: true,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(adminState.activityLeafletMap);
    adminState.activityMarkersLayer = L.layerGroup().addTo(adminState.activityLeafletMap);
    adminState.activityLeafletMap.fitBounds(ANGOLA_BOUNDS, { padding: [12, 12] });
  }

  adminState.activityLeafletMap.invalidateSize();
  adminState.activityMarkersLayer.clearLayers();

  const plotted = getDispersedCoords(filteredPoints);
  plotted.forEach((pt) => {
    const isEmpresa = pt.tipo_vendedor === 'empresa';
    const badge = isEmpresa ? 'Empresa' : 'Loja Individual';
    const status = pt.verificado ? 'Verificada' : 'Pendente';
    L.circleMarker([pt.displayLat, pt.displayLon], {
      radius: isEmpresa ? 7 : 6,
      color: '#FFFFFF',
      weight: 2,
      fillColor: isEmpresa ? '#141B29' : '#A13303',
      fillOpacity: 0.92,
    })
      .bindPopup(
        `<div style="min-width:160px"><strong>${esc(pt.nome_loja)}</strong><br><span style="font-size:12px;color:#4B5565">${badge} · ${status}</span><br><span style="font-size:12px">${esc(pt.municipio)}, ${esc(pt.provincia)}</span></div>`
      )
      .addTo(adminState.activityMarkersLayer);
  });

  if (adminState.provinciaSelecionada) {
    if (plotted.length > 0) {
      const latLngs = plotted.map((p) => [p.displayLat, p.displayLon]);
      const bounds = L.latLngBounds(latLngs);
      adminState.activityLeafletMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 11 });
    } else {
      const provInfo = provincias.find((p) => p.nome === adminState.provinciaSelecionada);
      if (provInfo) {
        adminState.activityLeafletMap.setView([provInfo.lat, provInfo.lon], 8);
      }
    }
  } else {
    adminState.activityLeafletMap.fitBounds(ANGOLA_BOUNDS, { padding: [12, 12] });
  }
}

function getCategoriaTag(cat) {
  if (cat === 'empresa') {
    return '<span class="px-2 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">Empresa</span>';
  }
  if (cat === 'vendedor') {
    return '<span class="px-2 py-0.5 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-sm">Vendedor</span>';
  }
  if (cat === 'admin') {
    return '<span class="px-2 py-0.5 rounded bg-light-surface-container-high text-light-on-surface font-label text-label-sm">Admin</span>';
  }
  return '<span class="px-2 py-0.5 rounded bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">Cliente</span>';
}

function getEstadoTag(u) {
  if (!u.ativo) {
    return '<span class="px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">Bloqueado</span>';
  }
  if (u.perfil_vendedor && !u.perfil_vendedor.verificado) {
    return '<span class="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm">Pendente</span>';
  }
  return '<span class="px-2 py-0.5 rounded bg-success-container text-on-success-container font-label text-label-sm">Aprovado</span>';
}

function renderRecentRegistrations(lista) {
  const tbody = document.getElementById('recentUsersTable');
  if (!tbody) return;

  if (!lista || lista.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="py-4 text-center text-light-on-surface-variant">Nenhum registo encontrado.</td></tr>';
    return;
  }

  tbody.innerHTML = lista
    .slice(0, 5)
    .map((u) => {
      const titulo = u.perfil_vendedor?.nome_loja || u.nome_completo;
      return `
        <tr class="hover:bg-light-surface-container-low">
          <td class="py-2 pr-2">
            <div class="font-label text-light-on-surface truncate max-w-[160px]">${esc(titulo)}</div>
            <div class="font-mono text-label-sm text-light-on-surface-variant tabular-nums">${esc(formatCurtaDataHora(u.criado_em))}</div>
          </td>
          <td class="py-2 pr-2">${getCategoriaTag(u.conta_categoria)}</td>
          <td class="py-2 pr-2">${getEstadoTag(u)}</td>
          <td class="py-2 text-right">
            <button type="button" class="doc-review-btn px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary" data-user-id="${u.id}">Ver</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.doc-review-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = Number(btn.getAttribute('data-user-id'));
      const u = adminState.utilizadores.find((x) => x.id === uid) || lista.find((x) => x.id === uid);
      if (!u) return;
      adminState.selectedDocUserId = u.id;
      const bar = document.getElementById('doc-preview-bar');
      const txt = document.getElementById('doc-preview-text');
      if (bar && txt) {
        const docSummary = u.perfil_vendedor
          ? `${u.perfil_vendedor.nome_loja} · ${u.endereco?.nif ? `NIF ${u.endereco.nif}` : u.perfil_vendedor.numero_bi ? `BI ${u.perfil_vendedor.numero_bi}` : u.email}`
          : `${u.nome_completo} (${u.email})`;
        txt.textContent = docSummary;
        bar.classList.remove('hidden');
      }
      abrirDetalhesUtilizador(u.id);
    });
  });
}

function renderAlertsFeed(alertas) {
  const list = document.getElementById('alertsFeedList');
  if (!list) return;

  if (!alertas || alertas.length === 0) {
    list.innerHTML = '<div class="py-4 font-body text-body-sm text-light-on-surface-variant">Sem alertas pendentes neste momento.</div>';
    return;
  }

  const iconCfg = {
    warning: { icon: 'error', cls: 'text-light-primary' },
    info: { icon: 'info', cls: 'text-light-tertiary' },
    error: { icon: 'report', cls: 'text-light-error' },
    success: { icon: 'check_circle', cls: 'text-success' },
  };

  list.innerHTML = alertas
    .slice(0, 5)
    .map((a) => {
      const cfg = iconCfg[a.tipo] || iconCfg.info;
      return `
        <button type="button" data-alert-target="${esc(a.targetView || 'registros')}" class="w-full text-left py-2.5 flex items-start justify-between gap-gutter-sm hover:bg-light-surface-container-low rounded px-1 transition-colors">
          <div class="flex items-start gap-2 min-w-0">
            <span class="material-symbols-outlined text-body-lg ${cfg.cls} shrink-0" aria-hidden="true">${cfg.icon}</span>
            <span class="font-body text-body-sm text-light-on-surface text-pretty">${esc(a.mensagem)}</span>
          </div>
          <span class="font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap shrink-0 tabular-nums">${esc(formatTempoRelativo(a.criado_em))}</span>
        </button>
      `;
    })
    .join('');

  list.querySelectorAll('[data-alert-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-alert-target');
      if (view) switchView(view);
    });
  });
}

function renderUsersDirectoryTable() {
  const tbody = document.getElementById('tabelaUtilizadoresAdmin');
  if (!tbody) return;
  const q = (document.getElementById('pesquisaUtilizadores')?.value || '').trim().toLowerCase();
  const tipo = document.getElementById('filtroTipoUtilizador')?.value || '';
  const estado = document.getElementById('filtroEstadoUtilizador')?.value || '';

  const filtered = adminState.utilizadores.filter((u) => {
    if (q) {
      const hay = [
        u.nome_completo,
        u.email,
        u.numero_telefone,
        u.perfil_vendedor?.nome_loja || '',
        u.endereco?.provincia || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (tipo && u.conta_categoria !== tipo) return false;
    if (estado === 'ativo' && !u.ativo) return false;
    if (estado === 'bloqueado' && u.ativo) return false;
    if (estado === 'pendente' && (!u.perfil_vendedor || u.perfil_vendedor.verificado)) return false;
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="py-6 text-center text-light-on-surface-variant">Nenhum utilizador corresponde aos filtros.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((u) => {
      const loc = u.endereco ? `${u.endereco.municipio}, ${u.endereco.provincia}` : 'Não definida';
      return `
        <tr class="hover:bg-light-surface-container-low">
          <td class="py-2.5 pr-3 font-mono text-label-sm text-light-on-surface-variant tabular-nums">#${u.id}</td>
          <td class="py-2.5 pr-3">
            <div class="font-label text-light-on-surface">${esc(u.nome_completo)}</div>
            ${u.perfil_vendedor ? `<div class="font-body text-body-sm text-light-on-surface-variant">${esc(u.perfil_vendedor.nome_loja)}</div>` : ''}
          </td>
          <td class="py-2.5 pr-3">
            <div class="font-mono text-label-sm text-light-on-surface">${esc(u.email)}</div>
            <div class="font-mono text-label-sm text-light-on-surface-variant">${esc(u.numero_telefone)}</div>
          </td>
          <td class="py-2.5 pr-3">${getCategoriaTag(u.conta_categoria)}</td>
          <td class="py-2.5 pr-3 text-light-on-surface-variant">${esc(loc)}</td>
          <td class="py-2.5 pr-3">${getEstadoTag(u)}</td>
          <td class="py-2.5 text-right whitespace-nowrap">
            <div class="inline-flex items-center justify-end gap-1.5">
              ${
                u.conta_categoria !== 'admin'
                  ? `<button type="button" data-toggle-block-user="${u.id}" data-next-ativo="${u.ativo ? 'false' : 'true'}" class="px-2.5 py-1 rounded font-label text-label-sm ${u.ativo ? 'border border-light-error/40 text-light-error hover:bg-light-error-container' : 'bg-success text-on-success hover:opacity-90'}">${u.ativo ? 'Bloquear' : 'Desbloquear'}</button>`
                  : ''
              }
              <button type="button" data-open-user="${u.id}" class="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary">Gerir</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-toggle-block-user]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = Number(btn.getAttribute('data-toggle-block-user'));
      const nextAtivo = btn.getAttribute('data-next-ativo') === 'true';
      alternarEstadoUtilizador(uid, nextAtivo);
    });
  });

  tbody.querySelectorAll('[data-open-user]').forEach((btn) => {
    btn.addEventListener('click', () => abrirDetalhesUtilizador(Number(btn.getAttribute('data-open-user'))));
  });
}

function renderStoresTable() {
  const tbody = document.getElementById('tabelaLojasAdmin');
  if (!tbody) return;
  const q = (document.getElementById('pesquisaLojas')?.value || '').trim().toLowerCase();

  const stores = adminState.utilizadores.filter((u) => {
    if (!u.perfil_vendedor) return false;
    if (!q) return true;
    return [
      u.perfil_vendedor.nome_loja,
      u.nome_completo,
      u.endereco?.provincia || '',
      u.endereco?.municipio || '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  if (stores.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-light-on-surface-variant">Nenhuma loja encontrada.</td></tr>';
    return;
  }

  tbody.innerHTML = stores
    .map((u) => {
      const p = u.perfil_vendedor;
      const loc = u.endereco ? `${u.endereco.municipio}, ${u.endereco.provincia}` : 'Sem endereço';
      return `
        <tr class="hover:bg-light-surface-container-low">
          <td class="py-2.5 pr-3 font-label text-light-on-surface">${esc(p.nome_loja)}</td>
          <td class="py-2.5 pr-3 text-light-on-surface-variant">${esc(u.nome_completo)}</td>
          <td class="py-2.5 pr-3">${getCategoriaTag(u.conta_categoria)} <span class="font-body text-body-sm text-light-on-surface-variant">· ${esc(p.tipo_loja)}</span></td>
          <td class="py-2.5 pr-3 text-light-on-surface-variant">${esc(loc)}</td>
          <td class="py-2.5 pr-3">${getEstadoTag(u)}</td>
          <td class="py-2.5 text-right">
            <button type="button" data-open-store="${u.id}" class="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary">Ver / Aprovar</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-open-store]').forEach((btn) => {
    btn.addEventListener('click', () => abrirDetalhesUtilizador(Number(btn.getAttribute('data-open-store'))));
  });
}

function renderCompaniesTable() {
  const tbody = document.getElementById('tabelaEmpresasAdmin');
  if (!tbody) return;
  const companies = adminState.utilizadores.filter(
    (u) => u.perfil_vendedor?.tipo_vendedor === 'empresa'
  );

  if (companies.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-light-on-surface-variant">Nenhuma empresa registada até ao momento.</td></tr>';
    return;
  }

  tbody.innerHTML = companies
    .map((u) => {
      const p = u.perfil_vendedor;
      const loc = u.endereco ? `${u.endereco.municipio}, ${u.endereco.provincia}` : 'Não definida';
      const certLink = p.certidao_comercial_url
        ? `<a href="${esc(resolveMediaUrl(p.certidao_comercial_url))}" target="_blank" rel="noopener" class="font-label text-label-sm text-light-primary hover:underline">Abrir PDF</a>`
        : '<span class="text-light-on-surface-variant">Não enviada</span>';
      return `
        <tr class="hover:bg-light-surface-container-low">
          <td class="py-2.5 pr-3">
            <div class="font-label text-light-on-surface">${esc(p.nome_loja)}</div>
            <div class="font-mono text-label-sm text-light-on-surface-variant">${esc(u.email)}</div>
          </td>
          <td class="py-2.5 pr-3 font-mono text-label-sm">${esc(u.endereco?.nif || '—')}</td>
          <td class="py-2.5 pr-3 text-light-on-surface-variant">${esc(loc)}</td>
          <td class="py-2.5 pr-3">${certLink}</td>
          <td class="py-2.5 pr-3">${getEstadoTag(u)}</td>
          <td class="py-2.5 text-right">
            <button type="button" data-open-company="${u.id}" class="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary">Analisar</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-open-company]').forEach((btn) => {
    btn.addEventListener('click', () => abrirDetalhesUtilizador(Number(btn.getAttribute('data-open-company'))));
  });
}

function renderRegistrosQueue() {
  const grid = document.getElementById('registrosCardsGrid');
  if (!grid) return;

  const sellers = adminState.utilizadores.filter((u) => Boolean(u.perfil_vendedor));
  const list =
    adminState.regFilter === 'pendentes'
      ? sellers.filter((u) => !u.perfil_vendedor.verificado)
      : sellers;

  if (list.length === 0) {
    grid.innerHTML = `
      <div class="md:col-span-2 rounded-md border border-light-outline-variant bg-light-surface p-gutter-xl text-center flex flex-col items-center gap-2">
        <span class="material-symbols-outlined text-headline-md text-success" aria-hidden="true">verified</span>
        <h3 class="font-headline text-title-md text-light-on-surface">Nenhum registo pendente</h3>
        <p class="font-body text-body-md text-light-on-surface-variant">Todas as lojas e empresas nesta vista já se encontram verificadas.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = list
    .map((u) => {
      const p = u.perfil_vendedor;
      const loc = u.endereco ? `${u.endereco.municipio}, ${u.endereco.provincia}` : 'Localização não definida';
      return `
        <article class="rounded-md border border-light-outline-variant bg-light-surface p-gutter-md flex flex-col gap-gutter-sm">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="font-headline text-title-md text-light-on-surface">${esc(p.nome_loja)}</h3>
              <p class="font-body text-body-sm text-light-on-surface-variant">${esc(u.nome_completo)} · ${esc(u.email)}</p>
            </div>
            ${getEstadoTag(u)}
          </div>
          <div class="grid grid-cols-2 gap-2 text-body-sm bg-light-surface-container-low rounded p-3 border border-light-outline-variant">
            <div><span class="text-light-on-surface-variant">Categoria:</span> <strong class="font-label">${esc(u.conta_categoria)}</strong></div>
            <div><span class="text-light-on-surface-variant">Local:</span> <strong class="font-label">${esc(loc)}</strong></div>
            <div><span class="text-light-on-surface-variant">BI / NIF:</span> <strong class="font-mono text-label-sm">${esc(u.endereco?.nif || p.numero_bi || '—')}</strong></div>
            <div><span class="text-light-on-surface-variant">Certidão:</span> ${p.certidao_comercial_url ? `<a href="${esc(resolveMediaUrl(p.certidao_comercial_url))}" target="_blank" rel="noopener" class="font-label text-light-primary hover:underline">Ver PDF</a>` : '—'}</div>
          </div>
          <div class="flex flex-wrap items-center justify-end gap-gutter-sm pt-1">
            <button type="button" data-doc-details="${u.id}" class="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary">Ver ficha completa</button>
            ${
              p.verificado
                ? `<button type="button" data-verify-perfil="${p.id}" data-verify-val="false" class="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-accent-ochre hover:border-accent-ochre">Colocar em Revisão</button>`
                : `<button type="button" data-verify-perfil="${p.id}" data-verify-val="true" class="px-3 py-1.5 rounded bg-success text-on-success font-label text-label-sm hover:opacity-90">Aprovar Registo</button>`
            }
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-doc-details]').forEach((btn) => {
    btn.addEventListener('click', () => abrirDetalhesUtilizador(Number(btn.getAttribute('data-doc-details'))));
  });

  grid.querySelectorAll('[data-verify-perfil]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const perfilId = Number(btn.getAttribute('data-verify-perfil'));
      const aprovado = btn.getAttribute('data-verify-val') === 'true';
      await alternarVerificacaoVendedor(perfilId, aprovado);
    });
  });
}

function renderDenunciasTable() {
  const tbody = document.getElementById('denunciasTableBody');
  if (!tbody) return;
  const list = adminState.denuncias || [];

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-light-on-surface-variant">Sem denúncias registadas.</td></tr>';
    return;
  }

  const badgeStatus = (st) => {
    if (st === 'resolvida') return '<span class="px-2 py-0.5 rounded bg-success-container text-on-success-container font-label text-label-sm">Resolvida</span>';
    if (st === 'arquivada') return '<span class="px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">Arquivada</span>';
    return '<span class="px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">Pendente</span>';
  };

  tbody.innerHTML = list
    .map(
      (d) => `
      <tr class="hover:bg-light-surface-container-low">
        <td class="py-2.5 pr-3">
          <div class="font-label text-light-on-surface">${esc(d.alvo_nome)}</div>
          <div class="font-body text-body-sm text-light-on-surface-variant">${esc(d.detalhes)}</div>
        </td>
        <td class="py-2.5 pr-3 text-light-on-surface">${esc(d.motivo)}</td>
        <td class="py-2.5 pr-3 font-mono text-label-sm text-light-on-surface-variant">${esc(d.autor_email)}</td>
        <td class="py-2.5 pr-3">${badgeStatus(d.status)}</td>
        <td class="py-2.5 text-right whitespace-nowrap">
          <button type="button" data-den-id="${d.id}" data-den-st="resolvida" class="px-2.5 py-1 rounded bg-success text-on-success font-label text-label-sm mr-1">Resolver</button>
          <button type="button" data-den-id="${d.id}" data-den-st="arquivada" class="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface">Arquivar</button>
        </td>
      </tr>
    `
    )
    .join('');

  tbody.querySelectorAll('[data-den-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-den-id'));
      const status = btn.getAttribute('data-den-st');
      try {
        const updated = await apiCall('PATCH', `/admin/denuncias/${id}`, { status });
        const idx = adminState.denuncias.findIndex((x) => x.id === id);
        if (idx >= 0) adminState.denuncias[idx] = updated;
        renderDenunciasTable();
        updateBadges();
        showToast('Denúncia atualizada com sucesso.', 'success');
      } catch (err) {
        showToast(err.message || 'Erro ao atualizar denúncia', 'error');
      }
    });
  });
}

function renderRatingsView() {
  const thead = document.getElementById('avaliacoesTableHead');
  const tbody = document.getElementById('avaliacoesTableBody');
  const resumo = adminState.dashboard?.avaliacoesResumo;
  if (!thead || !tbody) return;

  if (!resumo) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-light-on-surface-variant">A carregar avaliações...</td></tr>';
    return;
  }

  const tab = adminState.ratingTab || 'empresas';

  const renderStars = (nota) => {
    const val = Number(nota || 0);
    return `<span class="inline-flex items-center gap-1 font-mono text-label-sm text-light-on-surface tabular-nums"><span class="material-symbols-outlined text-body-md text-accent-ochre" aria-hidden="true">star</span>${val.toFixed(1)}</span>`;
  };

  if (tab === 'comentarios') {
    thead.innerHTML = `
      <tr class="border-b border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">
        <th class="py-2.5 pr-3">Alvo Avaliado</th>
        <th class="py-2.5 pr-3">Cliente</th>
        <th class="py-2.5 pr-3">Nota</th>
        <th class="py-2.5 pr-3">Comentário</th>
        <th class="py-2.5 text-right">Data</th>
      </tr>
    `;
    const comments = resumo.comentarios || [];
    if (comments.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-light-on-surface-variant">Sem comentários de avaliação registados até ao momento.</td></tr>';
      return;
    }
    tbody.innerHTML = comments
      .map(
        (c) => `
          <tr class="hover:bg-light-surface-container-low">
            <td class="py-2.5 pr-3">
              <div class="font-label text-light-on-surface">${esc(c.alvo_nome)}</div>
              <div class="font-body text-body-sm text-light-on-surface-variant capitalize">${esc(c.alvo_categoria)}</div>
            </td>
            <td class="py-2.5 pr-3 text-light-on-surface">${esc(c.avaliador_nome)}</td>
            <td class="py-2.5 pr-3">${renderStars(c.nota)}</td>
            <td class="py-2.5 pr-3 text-light-on-surface-variant max-w-md">${esc(c.comentario)}</td>
            <td class="py-2.5 text-right font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">${esc(formatCurtaDataHora(c.criado_em))}</td>
          </tr>
        `
      )
      .join('');
    return;
  }

  let items = [];
  if (tab === 'empresas') {
    items = [...(resumo.empresas || []), ...(resumo.lojas || [])];
  } else if (tab === 'produtos') {
    items = resumo.produtos || [];
  } else if (tab === 'servicos') {
    items = resumo.servicos || [];
  } else if (tab === 'imoveis') {
    items = resumo.imoveis || [];
  }

  items = [...items].sort((a, b) => b.nota_media - a.nota_media || b.total_avaliacoes - a.total_avaliacoes);

  const labelCat = {
    empresa: 'Empresa',
    loja: 'Loja Individual',
    produto: 'Produto',
    servico: 'Serviço',
    imovel: 'Imóvel',
  };

  thead.innerHTML = `
    <tr class="border-b border-light-outline-variant font-label text-label-sm text-light-on-surface-variant">
      <th class="py-2.5 pr-3">Nome</th>
      <th class="py-2.5 pr-3">Categoria</th>
      <th class="py-2.5 pr-3">Empresa / Loja Responsável</th>
      <th class="py-2.5 pr-3">Nota Média</th>
      <th class="py-2.5 text-right">Total Avaliações</th>
    </tr>
  `;

  if (items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-light-on-surface-variant">Nenhum item encontrado nesta categoria.</td></tr>';
    return;
  }

  tbody.innerHTML = items
    .map(
      (item) => `
        <tr class="hover:bg-light-surface-container-low">
          <td class="py-2.5 pr-3 font-label text-light-on-surface">${esc(item.nome)}</td>
          <td class="py-2.5 pr-3"><span class="px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface font-label text-label-sm">${esc(labelCat[item.categoria] || item.categoria)}</span></td>
          <td class="py-2.5 pr-3 text-light-on-surface-variant">${esc(item.proprietario)}</td>
          <td class="py-2.5 pr-3">${renderStars(item.nota_media)}</td>
          <td class="py-2.5 text-right font-mono text-label-sm text-light-on-surface tabular-nums">${item.total_avaliacoes}</td>
        </tr>
      `
    )
    .join('');
}

function renderLeafletLocationsMap() {
  const container = document.getElementById('adminLocationsMap');
  const listEl = document.getElementById('locationsProvinceList');
  const summary = adminState.dashboard?.summary;
  if (listEl && summary?.provinciasAtividade) {
    listEl.innerHTML = summary.provinciasAtividade
      .map(
        (p) => `
        <div class="p-2.5 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2">
          <div>
            <div class="font-label text-label-md text-light-on-surface">${esc(p.nome)}</div>
            <div class="font-body text-body-sm text-light-on-surface-variant">${p.empresas} emp. · ${p.lojasIndividuais} loja(s)</div>
          </div>
          <span class="font-mono text-label-md text-light-primary tabular-nums">${p.total} (${p.percent}%)</span>
        </div>
      `
      )
      .join('');
  }

  if (!container || typeof L === 'undefined') return;
  if (!adminState.leafletMap) {
    adminState.leafletMap = L.map('adminLocationsMap');
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18 }).addTo(adminState.leafletMap);
    adminState.leafletMarkersLayer = L.layerGroup().addTo(adminState.leafletMap);
    adminState.leafletMap.fitBounds(ANGOLA_BOUNDS, { padding: [16, 16] });
  }
  adminState.leafletMap.invalidateSize();
  adminState.leafletMarkersLayer.clearLayers();

  const points = getDispersedCoords(adminState.dashboard?.mapPoints || []);
  points.forEach((pt) => {
    const isEmpresa = pt.tipo_vendedor === 'empresa';
    L.circleMarker([pt.displayLat, pt.displayLon], {
      radius: 7,
      color: '#FFFFFF',
      weight: 2,
      fillColor: isEmpresa ? '#141B29' : '#A13303',
      fillOpacity: 0.9,
    })
      .bindPopup(`<strong>${esc(pt.nome_loja)}</strong><br>${isEmpresa ? 'Empresa' : 'Loja Individual'}<br>${esc(pt.municipio)}, ${esc(pt.provincia)}`)
      .addTo(adminState.leafletMarkersLayer);
  });
}

function updateBadges() {
  const summary = adminState.dashboard?.summary;
  const pendingCount = summary?.kpis?.registrosPendentes ?? 0;
  const openDenuncias = (adminState.denuncias || []).filter((d) => d.status === 'pendente').length;

  const pBadge = document.getElementById('sidebarPendingBadge');
  const dBadge = document.getElementById('sidebarDenunciasBadge');
  const hBadge = document.getElementById('headerAlertBadge');
  if (pBadge) pBadge.textContent = String(pendingCount);
  if (dBadge) dBadge.textContent = String(openDenuncias);
  if (hBadge) hBadge.textContent = String(pendingCount + openDenuncias);
}

function renderDashboardData(data) {
  if (!data || !data.summary) return;
  adminState.dashboard = data;
  if (Array.isArray(data.denuncias)) {
    adminState.denuncias = data.denuncias;
  }

  const k = data.summary.kpis;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setText('kpiTotalUsers', k.totalUtilizadores.toLocaleString('pt-AO'));
  setText('kpiUsersGrowth', `+${k.crescimentoUtilizadoresPct}%`);
  setText('kpiActiveStores', k.lojasAtivas.toLocaleString('pt-AO'));
  setText('kpiCompanies', k.empresasCadastradas.toLocaleString('pt-AO'));
  setText('kpiPendingRegs', k.registrosPendentes.toLocaleString('pt-AO'));

  setText('repProdutosCount', k.produtosAtivos);
  setText('repServicosCount', k.servicosAtivos);
  setText('repImoveisCount', k.imoveisAtivos);

  renderOverviewGrowthChart(data.summary.series);
  renderDonutChart(data.summary.distribuicaoContas);
  renderActivityMap(data.summary.provinciasAtividade || [], data.mapPoints || data.summary.mapPoints || []);
  renderRecentRegistrations(data.registrosRecentes || []);
  renderAlertsFeed(data.alertas || []);
  renderDenunciasTable();
  renderRatingsView();
  updateBadges();
}

async function carregarPainelAdmin() {
  try {
    const [meRes, dashRes, usersRes] = await Promise.allSettled([
      obterMeuPerfil(),
      apiCall('GET', `/admin/dashboard?periodo=${encodeURIComponent(adminState.periodo)}`),
      apiCall('GET', '/admin/utilizadores'),
    ]);

    if (meRes.status === 'fulfilled' && meRes.value?.success && meRes.value.data) {
      adminState.usuario = meRes.value.data;
      localStorage.setItem('usuario', JSON.stringify(adminState.usuario));
      if (adminState.usuario.tipo_utilizador !== 'admin') {
        window.location.href = '../../';
        return;
      }
      renderAdminProfileHeader(adminState.usuario);
    }

    if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value)) {
      adminState.utilizadores = usersRes.value;
    }

    if (dashRes.status === 'fulfilled' && dashRes.value) {
      renderDashboardData(dashRes.value);
    }

    renderUsersDirectoryTable();
    renderStoresTable();
    renderCompaniesTable();
    renderRegistrosQueue();
  } catch (err) {
    console.error('Erro ao carregar painel admin:', err);
    showToast('Erro ao sincronizar dados administrativos', 'error');
  }
}

async function alternarVerificacaoVendedor(perfilId, verificado) {
  try {
    await apiCall('PATCH', `/admin/vendedores/${perfilId}/verificacao`, { verificado });
    showToast(
      verificado ? 'Conta verificada e aprovada com sucesso.' : 'Conta colocada em revisão.',
      'success'
    );
    closeModal('modalDetalhesUtilizador');
    await carregarPainelAdmin();
  } catch (err) {
    showToast(err.message || 'Erro ao atualizar verificação', 'error');
  }
}

async function alternarEstadoUtilizador(userId, novoEstado) {
  try {
    await apiCall('PATCH', `/admin/utilizadores/${userId}/estado`, { ativo: novoEstado });
    showToast(
      novoEstado ? 'Utilizador ativado com sucesso.' : 'Utilizador bloqueado com sucesso.',
      'success'
    );
    closeModal('modalDetalhesUtilizador');
    await carregarPainelAdmin();
  } catch (err) {
    showToast(err.message || 'Erro ao alterar estado do utilizador', 'error');
  }
}

function abrirDetalhesUtilizador(id) {
  const u =
    adminState.utilizadores.find((x) => x.id === id) ||
    adminState.dashboard?.registrosRecentes?.find((x) => x.id === id);
  if (!u) return;

  const conteudo = document.getElementById('conteudoDetalhesUtilizador');
  const btnAcao = document.getElementById('btnAcaoUtilizador');
  const btnAprovar = document.getElementById('btnModalAprovarVendedor');

  const p = u.perfil_vendedor;
  const e = u.endereco;

  conteudo.innerHTML = `
    <div class="flex items-center gap-gutter-md">
      <div class="w-14 h-14 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-title-lg shrink-0">
        ${esc(getInitials(p?.nome_loja || u.nome_completo))}
      </div>
      <div class="min-w-0">
        <h4 class="font-headline text-title-md text-light-on-surface truncate">${esc(u.nome_completo)}</h4>
        <div class="font-mono text-label-sm text-light-on-surface-variant truncate">${esc(u.email)} · ${esc(u.numero_telefone)}</div>
        <div class="mt-1 flex flex-wrap gap-1.5">${getCategoriaTag(u.conta_categoria)} ${getEstadoTag(u)}</div>
      </div>
    </div>

    <div class="rounded border border-light-outline-variant bg-light-surface-container-low p-gutter-md flex flex-col gap-2 font-body text-body-sm">
      <div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">ID Utilizador:</span><strong class="font-mono">#${u.id}</strong></div>
      <div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">Localização:</span><strong>${esc(e ? `${e.municipio}, ${e.provincia}` : 'Não definida')}</strong></div>
      ${e?.endereco_completo ? `<div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">Endereço:</span><strong class="text-right">${esc(e.endereco_completo)}</strong></div>` : ''}
      ${e?.nif ? `<div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">NIF:</span><strong class="font-mono">${esc(e.nif)}</strong></div>` : ''}
      ${p ? `<div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">Loja / Empresa:</span><strong>${esc(p.nome_loja)} (${esc(p.tipo_loja)})</strong></div>` : ''}
      ${p?.numero_bi ? `<div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">Nº BI:</span><strong class="font-mono">${esc(p.numero_bi)}</strong></div>` : ''}
      ${p?.certidao_comercial_url ? `<div class="flex justify-between gap-2"><span class="text-light-on-surface-variant">Certidão Comercial:</span><a href="${esc(resolveMediaUrl(p.certidao_comercial_url))}" target="_blank" rel="noopener" class="font-label text-light-primary hover:underline">Abrir Documento PDF</a></div>` : ''}
    </div>
  `;

  if (btnAprovar) {
    if (p) {
      btnAprovar.classList.remove('hidden');
      btnAprovar.textContent = p.verificado ? 'Colocar em Revisão' : 'Aprovar Verificação';
      btnAprovar.onclick = () => alternarVerificacaoVendedor(p.id, !p.verificado);
    } else {
      btnAprovar.classList.add('hidden');
    }
  }

  if (btnAcao) {
    if (u.conta_categoria === 'admin') {
      btnAcao.classList.add('hidden');
    } else {
      btnAcao.classList.remove('hidden');
      btnAcao.textContent = u.ativo ? 'Bloquear Utilizador' : 'Desbloquear Utilizador';
      btnAcao.className = u.ativo
        ? 'px-gutter-md py-2 min-h-10 rounded bg-light-error text-light-on-error font-label text-label-md hover:opacity-90'
        : 'px-gutter-md py-2 min-h-10 rounded bg-success text-on-success font-label text-label-md hover:opacity-90';
      btnAcao.onclick = () => alternarEstadoUtilizador(u.id, !u.ativo);
    }
  }

  openModal('modalDetalhesUtilizador');
}

function exportarCsvUtilizadores() {
  const escCsv = (val) => {
    const str = String(val ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = ['ID', 'Nome', 'Email', 'Telefone', 'Categoria', 'Loja', 'Provincia', 'Municipio', 'Estado', 'Verificado', 'CriadoEm'];
  const rows = adminState.utilizadores.map((u) => [
    u.id,
    u.nome_completo,
    u.email,
    u.numero_telefone,
    u.conta_categoria,
    u.perfil_vendedor?.nome_loja || '-',
    u.endereco?.provincia || '-',
    u.endereco?.municipio || '-',
    u.ativo ? 'Ativo' : 'Bloqueado',
    u.perfil_vendedor ? (u.perfil_vendedor.verificado ? 'Sim' : 'Pendente') : 'N/A',
    u.criado_em,
  ]);
  const csv = [header, ...rows].map((r) => r.map(escCsv).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `byclick-relatorio-admin-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Relatório CSV transferido com sucesso.', 'success');
}

document.addEventListener('DOMContentLoaded', () => {
  if (!estaAutenticado()) {
    window.location.href = '../../login/';
    return;
  }

  const dateEl = document.getElementById('headerCurrentDate');
  if (dateEl) {
    dateEl.textContent = new Date().toLocaleDateString('pt-AO', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  try {
    const cached = JSON.parse(localStorage.getItem('usuario') || 'null');
    if (cached) {
      if (cached.tipo_utilizador !== 'admin') {
        window.location.href = '../../';
        return;
      }
      adminState.usuario = cached;
      renderAdminProfileHeader(cached);
    }
  } catch (_) {
    // ignore corrupted local cache
  }

  // Sidebar & quick navigation
  document.querySelectorAll('[data-nav-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.navView));
  });

  document.querySelectorAll('[data-quick-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-quick-action');
      if (target) switchView(target);
    });
  });

  document.getElementById('menuToggle')?.addEventListener('click', openMobileSidebar);
  document.getElementById('btnCloseSidebar')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('overlay')?.addEventListener('click', closeMobileSidebar);

  document.getElementById('btnHeaderNotifications')?.addEventListener('click', () => {
    switchView('registros');
  });

  document.getElementById('btnOpenDocModalFromBar')?.addEventListener('click', () => {
    if (adminState.selectedDocUserId) abrirDetalhesUtilizador(adminState.selectedDocUserId);
  });

  // Modals close buttons
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
  });

  // Chart mode selector buttons (Polígono / Barras)
  document.querySelectorAll('[data-chart-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-chart-mode') || 'line';
      adminState.chartMode = mode;
      document.querySelectorAll('[data-chart-mode]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('bg-light-surface', active);
        b.classList.toggle('text-light-on-surface', active);
        b.classList.toggle('shadow-sm', active);
        b.classList.toggle('text-light-on-surface-variant', !active);
      });
      renderOverviewGrowthChart(adminState.dashboard?.summary?.series);
    });
  });

  // Ratings tab switcher
  document.querySelectorAll('[data-rating-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      adminState.ratingTab = btn.getAttribute('data-rating-tab') || 'empresas';
      document.querySelectorAll('[data-rating-tab]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('bg-light-surface', active);
        b.classList.toggle('text-light-on-surface', active);
        b.classList.toggle('shadow-sm', active);
        b.classList.toggle('text-light-on-surface-variant', !active);
      });
      renderRatingsView();
    });
  });

  // Period selector buttons
  document.querySelectorAll('.period-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = btn.getAttribute('data-period') || '30d';
      adminState.periodo = p;
      document.querySelectorAll('.period-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('bg-light-primary', active);
        b.classList.toggle('text-light-on-primary', active);
        b.classList.toggle('text-light-on-surface-variant', !active);
        b.classList.toggle('hover:bg-light-surface-container-low', !active);
      });
      try {
        const dash = await apiCall('GET', `/admin/dashboard?periodo=${encodeURIComponent(p)}`);
        renderDashboardData(dash);
      } catch (err) {
        showToast(err.message || 'Erro ao atualizar período', 'error');
      }
    });
  });

  // Province map filter
  document.getElementById('filtroMapaProvincia')?.addEventListener('change', (e) => {
    adminState.provinciaSelecionada = e.target.value || '';
    renderActivityMap(
      adminState.dashboard?.summary?.provinciasAtividade || [],
      adminState.dashboard?.mapPoints || []
    );
  });

  // Users / Stores filters
  document.getElementById('pesquisaUtilizadores')?.addEventListener('input', renderUsersDirectoryTable);
  document.getElementById('filtroTipoUtilizador')?.addEventListener('change', renderUsersDirectoryTable);
  document.getElementById('filtroEstadoUtilizador')?.addEventListener('change', renderUsersDirectoryTable);
  document.getElementById('pesquisaLojas')?.addEventListener('input', renderStoresTable);
  document.getElementById('btnRefreshUsers')?.addEventListener('click', carregarPainelAdmin);

  // Registrations filter
  document.querySelectorAll('.reg-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      adminState.regFilter = btn.getAttribute('data-reg-filter') || 'pendentes';
      document.querySelectorAll('.reg-filter-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('bg-light-surface', active);
        b.classList.toggle('text-light-on-surface', active);
        b.classList.toggle('shadow-sm', active);
        b.classList.toggle('text-light-on-surface-variant', !active);
      });
      renderRegistrosQueue();
    });
  });

  // Export CSV
  document.getElementById('btnExportCsv')?.addEventListener('click', exportarCsvUtilizadores);

  // Open Criar Aviso Modal
  document.getElementById('btnOpenCriarAvisoQuick')?.addEventListener('click', () => openModal('modalCriarAviso'));
  document.getElementById('btnOpenAvisoFromReport')?.addEventListener('click', () => openModal('modalCriarAviso'));

  // Logout
  document.getElementById('btnLogout')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (typeof showConfirmModal === 'function') {
      showConfirmModal('Terminar Sessão', 'Tem certeza que deseja terminar a sua sessão?', logout, 'Terminar Sessão');
    } else {
      logout();
    }
  });

  // Admin Profile Photo Preview & Submit
  const imgInput = document.getElementById('imgPerfilAdmin');
  const imgPreview = document.getElementById('previewPerfilAdmin');
  imgInput?.addEventListener('change', function () {
    if (this.files && this.files[0] && imgPreview) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        imgPreview.src = ev.target.result;
      };
      reader.readAsDataURL(this.files[0]);
    }
  });

  document.getElementById('formEditarPerfil')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSubmitEditPerfil');
    btn.disabled = true;
    btn.textContent = 'A guardar...';
    try {
      let base64Img = null;
      if (imgInput && imgInput.files.length > 0) {
        base64Img = await new Promise((res) => {
          const r = new FileReader();
          r.onload = (ev) => res(ev.target.result);
          r.readAsDataURL(imgInput.files[0]);
        });
      }
      const payload = {
        nome_completo: document.getElementById('editNome').value.trim(),
        numero_telefone: document.getElementById('editTelefone').value.trim(),
      };
      if (base64Img) payload.foto_perfil = base64Img;

      await apiCall('PUT', '/admin/meu-perfil', payload);
      showToast('Perfil do administrador atualizado com sucesso!', 'success');
      await carregarPainelAdmin();
    } catch (err) {
      showToast(err.message || 'Erro ao atualizar perfil', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Guardar Alterações';
    }
  });

  // Change Password
  document.getElementById('formMudarSenha')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSubmitMudarSenha');
    btn.disabled = true;
    btn.textContent = 'A atualizar...';
    try {
      await apiCall('PUT', '/auth/mudar-senha', {
        senha_atual: document.getElementById('senhaAtualAdmin').value,
        nova_senha: document.getElementById('novaSenhaAdmin').value,
      });
      showToast('Palavra-passe atualizada com sucesso!', 'success');
      e.target.reset();
    } catch (err) {
      showToast(err.message || 'Erro ao alterar palavra-passe', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Atualizar Palavra-passe';
    }
  });

  // Send Global Announcement
  document.getElementById('formCriarAviso')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSubmitAviso');
    btn.disabled = true;
    btn.textContent = 'A enviar...';
    try {
      const res = await apiCall('POST', '/admin/avisos', {
        titulo: document.getElementById('avisoTitulo').value.trim(),
        mensagem: document.getElementById('avisoMensagem').value.trim(),
        publico: document.getElementById('avisoPublico').value,
      });
      showToast(res.mensagem || 'Aviso enviado com sucesso!', 'success');
      e.target.reset();
      closeModal('modalCriarAviso');
      await carregarPainelAdmin();
    } catch (err) {
      showToast(err.message || 'Erro ao enviar aviso', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enviar Aviso';
    }
  });

  carregarPainelAdmin();
});
