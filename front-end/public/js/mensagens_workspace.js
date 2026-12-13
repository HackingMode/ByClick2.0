(function () {
  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatHoraCurta(iso) {
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const now = new Date();
    const sameDay =
      dt.getFullYear() === now.getFullYear() &&
      dt.getMonth() === now.getMonth() &&
      dt.getDate() === now.getDate();
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    if (sameDay) return `${hh}:${mm}`;

    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const isYest =
      dt.getFullYear() === yest.getFullYear() &&
      dt.getMonth() === yest.getMonth() &&
      dt.getDate() === yest.getDate();
    if (isYest) return 'Ontem';

    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    return `${String(dt.getDate()).padStart(2, '0')} ${months[dt.getMonth()]}`;
  }

  function formatHoraMsg(iso) {
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const now = new Date();
    const sameDay =
      dt.getFullYear() === now.getFullYear() &&
      dt.getMonth() === now.getMonth() &&
      dt.getDate() === now.getDate();
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    if (sameDay) return `${hh}:${mm}`;

    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const isYest =
      dt.getFullYear() === yest.getFullYear() &&
      dt.getMonth() === yest.getMonth() &&
      dt.getDate() === yest.getDate();
    if (isYest) return `Ontem, ${hh}:${mm}`;

    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    return `${String(dt.getDate()).padStart(2, '0')} ${months[dt.getMonth()]} ${hh}:${mm}`;
  }

  function categoryVisuals(categoria) {
    if (categoria === 'servico') {
      return {
        avatarClass: 'bg-light-tertiary-container text-light-on-tertiary-container',
        subtitleClass: 'text-light-tertiary',
      };
    }
    if (categoria === 'imovel') {
      return {
        avatarClass: 'bg-success-container text-on-success-container',
        subtitleClass: 'text-on-success-container',
      };
    }
    return {
      avatarClass: 'bg-light-primary-container text-light-on-primary-container',
      subtitleClass: 'text-light-primary',
    };
  }

  function cardBadgeClasses(variant) {
    if (variant === 'tertiary') return 'bg-light-tertiary-container text-light-on-tertiary-container';
    if (variant === 'success') return 'bg-success-container text-on-success-container';
    if (variant === 'warning') return 'bg-warning-container text-on-warning-container';
    return 'bg-light-primary-container text-light-on-primary-container';
  }

  function getQuickReplies(modo, categoria) {
    if (modo === 'comprador') {
      if (categoria === 'imovel') {
        return [
          { label: 'Agendar visita', text: 'Gostaria de agendar uma visita presencial ao imóvel. Qual o melhor horário?' },
          { label: 'Confirmar condições', text: 'Pode confirmar as condições de pagamento e disponibilidade do imóvel?' },
          { label: 'Confirmar localização', text: 'Pode partilhar o ponto de referência para chegar ao imóvel?' },
        ];
      }
      if (categoria === 'servico') {
        return [
          { label: 'Confirmar horário', text: 'Tenho disponibilidade amanhã entre as 09h00 e as 12h00.' },
          { label: 'Pedir orçamento', text: 'Pode confirmar o valor total do serviço e os materiais incluídos?' },
          { label: 'Enviar zona', text: 'Estou localizado em Luanda e gostaria de confirmar a deslocação.' },
        ];
      }
      return [
        { label: 'Solicitar entrega', text: 'Gostaria de confirmar a entrega ao domicílio para hoje ou amanhã.' },
        { label: 'Ponto de encontro', text: 'Podemos combinar um ponto de encontro público para a recolha?' },
        { label: 'Confirmar stock', text: 'O produto ainda está disponível para levantamento imediato?' },
      ];
    }

    if (categoria === 'imovel') {
      return [
        { label: 'Confirmar visita', text: 'Visita presencial confirmada! Estaremos à sua espera no horário combinado.' },
        { label: 'Enviar horários', text: 'Temos disponibilidade para visita de segunda a sábado entre 09h00 e 17h00.' },
        { label: 'Condições do imóvel', text: 'O imóvel está disponível de imediato. Posso esclarecer qualquer dúvida antes da visita.' },
      ];
    }
    if (categoria === 'servico') {
      return [
        { label: 'Confirmar técnico', text: 'Temos técnico disponível amanhã entre 09h00 e 12h00 para realizar o atendimento.' },
        { label: 'Confirmar orçamento', text: 'Valor base confirmado conforme o anúncio. Pagamento direto após conclusão do serviço.' },
        { label: 'Atendimento imediato', text: 'Podemos avançar hoje mesmo. Confirme por favor a sua morada.' },
      ];
    }
    return [
      { label: 'Confirmar entrega', text: 'Temos stock disponível e podemos confirmar a entrega para hoje às 15h00.' },
      { label: 'Sugerir ponto de encontro', text: 'Sugiro ponto de encontro em local público seguro hoje às 16h30.' },
      { label: 'Enviar horário', text: 'Tenho disponibilidade amanhã entre as 09h00 e as 12h00.' },
    ];
  }

  function resolveThumb(url) {
    if (!url) return '../../imagens/demo/phone.jpg';
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/')) {
      return url;
    }
    return `../../${url.replace(/^\.\//, '')}`;
  }

  function createWorkspace(opts) {
    const container = document.getElementById(opts.containerId);
    if (!container) return null;

    const uid = opts.containerId;
    const modo = opts.modo || 'vendedor';
    let empresaId = opts.empresaId || null;
    let conversas = [];
    let mensagensByConv = {};
    let activeConvId = opts.initialConvId ? Number(opts.initialConvId) : null;
    let currentFilter = 'all';
    let searchQuery = '';
    let mobileShowingThread = false;
    let isLoading = false;

    const pageTitle = modo === 'comprador' ? 'Minhas Mensagens' : 'Mensagens';
    const pageSubtitle =
      modo === 'comprador'
        ? 'Acompanhe os seus pedidos de entrega, pontos de encontro, agendamentos e visitas diretamente pela ByClick.'
        : 'Coordene entregas, pontos de encontro, horários de serviço e visitas a imóveis diretamente pela ByClick.';

    const extraActionHtml = opts.notificationsAction
      ? opts.notificationsAction.href
        ? `<a href="${escHtml(opts.notificationsAction.href)}" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary font-label text-label-sm transition-colors whitespace-nowrap">
             <span class="material-symbols-outlined text-body-md" aria-hidden="true">notifications</span>
             <span>${escHtml(opts.notificationsAction.label || 'Ver notificações')}</span>
           </a>`
        : `<button type="button" data-open-notifs class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary font-label text-label-sm transition-colors whitespace-nowrap">
             <span class="material-symbols-outlined text-body-md" aria-hidden="true">notifications</span>
             <span>${escHtml(opts.notificationsAction.label || 'Ver notificações')}</span>
           </button>`
      : '';

    container.innerHTML = `
      <div class="flex flex-col gap-gutter-md">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
          <div class="flex flex-col gap-0.5">
            <h1 class="font-headline text-headline-md text-light-on-surface">${escHtml(pageTitle)}</h1>
            <p class="font-body text-body-md text-light-on-surface-variant">${escHtml(pageSubtitle)}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <div class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">
              <span class="material-symbols-outlined text-body-md" aria-hidden="true">verified_user</span>
              <span>Comunicação intermediada • Sem pagamentos na plataforma</span>
            </div>
            ${extraActionHtml}
          </div>
        </div>

        <section class="grid grid-cols-1 lg:grid-cols-12 rounded-md border border-light-outline-variant bg-light-surface overflow-hidden min-h-[640px]" data-testid="mensagens-workspace-${escHtml(uid)}">
          <div id="conv-col-${escHtml(uid)}" class="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-light-outline-variant flex flex-col bg-light-surface">
            <div class="p-gutter-md border-b border-light-outline-variant flex flex-col gap-gutter-sm">
              <div class="relative">
                <span class="material-symbols-outlined text-body-lg text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">search</span>
                <input id="conv-search-${escHtml(uid)}" type="search" placeholder="Procurar conversa ou anúncio..." aria-label="Procurar conversa ou anúncio" class="w-full h-10 pl-10 pr-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-0">
              </div>
              <div id="conv-filters-${escHtml(uid)}" class="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar conversas">
                <button type="button" data-filter="all" class="conv-filter-btn px-2.5 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">Todas (0)</button>
                <button type="button" data-filter="unread" class="conv-filter-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface">Não lidas (0)</button>
                <button type="button" data-filter="produto" class="conv-filter-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface">Produtos</button>
                <button type="button" data-filter="servico" class="conv-filter-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface">Serviços</button>
                <button type="button" data-filter="imovel" class="conv-filter-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface">Imóveis</button>
              </div>
            </div>
            <div id="conversation-list-${escHtml(uid)}" class="flex-1 divide-y divide-light-outline-variant overflow-y-auto max-h-[560px]">
              <div class="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">A carregar conversas...</div>
            </div>
          </div>

          <div id="thread-col-${escHtml(uid)}" class="lg:col-span-8 hidden lg:flex flex-col bg-light-surface-container-low min-w-0">
            <div class="p-gutter-md bg-light-surface border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <div class="flex items-center gap-gutter-sm min-w-0">
                <button type="button" id="mobile-back-${escHtml(uid)}" class="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary shrink-0" aria-label="Voltar às conversas">
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
                </button>
                <div id="chat-avatar-${escHtml(uid)}" class="w-10 h-10 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-md flex items-center justify-center shrink-0">BC</div>
                <div class="flex flex-col min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <h2 id="chat-contact-name-${escHtml(uid)}" class="font-headline text-title-md text-light-on-surface">Selecione uma conversa</h2>
                    <span id="chat-verified-badge-${escHtml(uid)}" class="hidden inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      <span class="material-symbols-outlined text-label-sm" style="font-variation-settings: 'FILL' 1;" aria-hidden="true">verified</span>
                      <span>Conta verificada</span>
                    </span>
                  </div>
                  <span id="chat-contact-meta-${escHtml(uid)}" class="font-body text-body-sm text-light-on-surface-variant">—</span>
                </div>
              </div>

              <div class="flex items-center gap-gutter-xs shrink-0">
                <a id="chat-whatsapp-link-${escHtml(uid)}" href="#" target="_blank" rel="noopener noreferrer" class="hidden inline-flex items-center gap-1.5 h-9 px-3 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:border-success hover:text-success font-label text-label-sm transition-colors">
                  <span class="material-symbols-outlined text-body-md" aria-hidden="true">call</span>
                  <span>WhatsApp</span>
                </a>
                <a id="chat-report-btn-${escHtml(uid)}" href="../../denunciar/" class="inline-flex items-center gap-1.5 h-9 px-3 rounded border border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:border-light-error hover:text-light-error font-label text-label-sm transition-colors">
                  <span class="material-symbols-outlined text-body-md" aria-hidden="true">flag</span>
                  <span>Denunciar</span>
                </a>
              </div>
            </div>

            <div id="listing-bar-${escHtml(uid)}" class="px-gutter-md py-gutter-sm bg-light-surface border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <div class="flex items-center gap-gutter-sm min-w-0">
                <img id="listing-thumb-${escHtml(uid)}" src="../../imagens/demo/phone.jpg" alt="Anúncio" class="w-11 h-11 rounded object-cover border border-light-outline-variant shrink-0">
                <div class="flex flex-col min-w-0">
                  <span id="listing-title-${escHtml(uid)}" class="font-label text-label-md text-light-on-surface truncate">—</span>
                  <span id="listing-meta-${escHtml(uid)}" class="font-mono text-label-sm text-light-on-surface-variant truncate">—</span>
                </div>
              </div>
              <a id="listing-link-${escHtml(uid)}" href="../../vitrine/" class="inline-flex items-center gap-1 h-8 px-3 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:border-light-primary font-label text-label-sm transition-colors shrink-0">
                <span>Ver anúncio</span>
                <span class="material-symbols-outlined text-body-md" aria-hidden="true">open_in_new</span>
              </a>
            </div>

            <div id="chat-messages-${escHtml(uid)}" class="flex-1 p-gutter-md flex flex-col gap-gutter-md overflow-y-auto max-h-[420px]">
              <div class="my-auto text-center font-body text-body-md text-light-on-surface-variant py-8">Escolha uma conversa à esquerda para visualizar as mensagens.</div>
            </div>

            <div id="composer-wrap-${escHtml(uid)}" class="p-gutter-md bg-light-surface border-t border-light-outline-variant flex flex-col gap-gutter-sm">
              <div id="quick-replies-${escHtml(uid)}" class="flex flex-wrap items-center gap-1.5"></div>
              <form id="chat-composer-${escHtml(uid)}" class="flex items-center gap-gutter-sm">
                <label for="chat-input-${escHtml(uid)}" class="sr-only">Escrever mensagem</label>
                <input id="chat-input-${escHtml(uid)}" type="text" placeholder="Escreva uma mensagem sobre entrega, ponto de encontro ou horário..." class="flex-1 h-11 px-gutter-md rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-0">
                <button type="submit" id="chat-send-${escHtml(uid)}" class="inline-flex items-center justify-center gap-1.5 h-11 px-gutter-md rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-95 transition-opacity shrink-0">
                  <span>Enviar</span>
                  <span class="material-symbols-outlined text-body-lg" aria-hidden="true">send</span>
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>
    `;

    const convColEl = document.getElementById(`conv-col-${uid}`);
    const threadColEl = document.getElementById(`thread-col-${uid}`);
    const searchInput = document.getElementById(`conv-search-${uid}`);
    const filtersEl = document.getElementById(`conv-filters-${uid}`);
    const listEl = document.getElementById(`conversation-list-${uid}`);
    const mobileBackBtn = document.getElementById(`mobile-back-${uid}`);
    const avatarEl = document.getElementById(`chat-avatar-${uid}`);
    const nameEl = document.getElementById(`chat-contact-name-${uid}`);
    const verifiedBadgeEl = document.getElementById(`chat-verified-badge-${uid}`);
    const metaEl = document.getElementById(`chat-contact-meta-${uid}`);
    const whatsappEl = document.getElementById(`chat-whatsapp-link-${uid}`);
    const listingBarEl = document.getElementById(`listing-bar-${uid}`);
    const listingThumbEl = document.getElementById(`listing-thumb-${uid}`);
    const listingTitleEl = document.getElementById(`listing-title-${uid}`);
    const listingMetaEl = document.getElementById(`listing-meta-${uid}`);
    const listingLinkEl = document.getElementById(`listing-link-${uid}`);
    const messagesEl = document.getElementById(`chat-messages-${uid}`);
    const quickRepliesEl = document.getElementById(`quick-replies-${uid}`);
    const composerForm = document.getElementById(`chat-composer-${uid}`);
    const chatInput = document.getElementById(`chat-input-${uid}`);
    const sendBtn = document.getElementById(`chat-send-${uid}`);

    if (opts.notificationsAction?.onClick) {
      container.querySelector('[data-open-notifs]')?.addEventListener('click', opts.notificationsAction.onClick);
    }

    function syncMobileResponsiveColumns() {
      if (!convColEl || !threadColEl) return;
      if (mobileShowingThread) {
        convColEl.classList.add('hidden', 'lg:flex');
        threadColEl.classList.remove('hidden');
        threadColEl.classList.add('flex');
      } else {
        convColEl.classList.remove('hidden', 'lg:flex');
        threadColEl.classList.add('hidden', 'lg:flex');
      }
    }

    function notifyUnreadTotal() {
      const total = conversas.reduce((acc, c) => acc + Number(c.nao_lidas || 0), 0);
      if (typeof opts.onUnreadChange === 'function') {
        opts.onUnreadChange(total, conversas.length);
      }
    }

    function updateFilterButtons() {
      if (!filtersEl) return;
      const total = conversas.length;
      const unreadCount = conversas.filter((c) => Number(c.nao_lidas || 0) > 0).length;

      filtersEl.querySelectorAll('.conv-filter-btn').forEach((btn) => {
        const f = btn.dataset.filter;
        if (f === 'all') btn.textContent = `Todas (${total})`;
        else if (f === 'unread') btn.textContent = `Não lidas (${unreadCount})`;

        const active = f === currentFilter;
        btn.className = active
          ? 'conv-filter-btn px-2.5 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm'
          : 'conv-filter-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant font-label text-label-sm hover:text-light-on-surface';
      });
    }

    function getFilteredConversas() {
      const q = searchQuery.trim().toLowerCase();
      return conversas.filter((c) => {
        const matchesFilter =
          currentFilter === 'all' ||
          (currentFilter === 'unread' && Number(c.nao_lidas || 0) > 0) ||
          c.categoria === currentFilter;
        if (!matchesFilter) return false;
        if (!q) return true;
        const hay = `${c.contraparte_nome || ''} ${c.titulo_anuncio || ''} ${c.ultima_mensagem || ''}`.toLowerCase();
        return hay.includes(q);
      });
    }

    function renderConversationList() {
      if (!listEl) return;
      updateFilterButtons();
      const filtered = getFilteredConversas();

      if (isLoading && conversas.length === 0) {
        listEl.innerHTML = '<div class="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant">A carregar conversas...</div>';
        return;
      }

      if (filtered.length === 0) {
        const emptyMsg =
          conversas.length === 0
            ? (modo === 'comprador'
                ? 'Ainda não iniciou conversas com lojas ou anunciantes.'
                : 'Ainda não recebeu mensagens de clientes.')
            : 'Nenhuma conversa encontrada para este filtro.';
        const cta =
          conversas.length === 0 && modo === 'comprador'
            ? '<a href="../../vitrine/" class="mt-2 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">Explorar Vitrine</a>'
            : '';
        listEl.innerHTML = `<div class="p-gutter-lg text-center flex flex-col items-center gap-1 font-body text-body-md text-light-on-surface-variant"><p>${escHtml(emptyMsg)}</p>${cta}</div>`;
        return;
      }

      listEl.replaceChildren();
      filtered.forEach((c) => {
        const vis = categoryVisuals(c.categoria);
        const isActive = Number(c.id) === Number(activeConvId);
        const unread = Number(c.nao_lidas || 0);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.convId = String(c.id);
        btn.className = `conv-item w-full text-left p-gutter-md ${
          isActive ? 'bg-light-primary-container/40 border-light-primary' : 'bg-light-surface border-transparent'
        } hover:bg-light-surface-container-low transition-colors flex items-start gap-gutter-sm border-l-4`;

        const subtitle = [c.titulo_anuncio, c.modalidade_resumo].filter(Boolean).join(' • ');
        btn.innerHTML = `
          <div class="w-10 h-10 rounded-full ${vis.avatarClass} font-label text-label-md flex items-center justify-center shrink-0">${escHtml(c.contraparte_iniciais || 'BC')}</div>
          <div class="flex-1 min-w-0 flex flex-col gap-0.5">
            <div class="flex items-center justify-between gap-2">
              <span class="font-label text-label-lg text-light-on-surface truncate">${escHtml(c.contraparte_nome)}</span>
              <span class="font-mono text-label-sm text-light-on-surface-variant shrink-0">${escHtml(formatHoraCurta(c.ultima_mensagem_em))}</span>
            </div>
            <span class="font-label text-label-sm ${vis.subtitleClass} truncate">${escHtml(subtitle)}</span>
            <div class="flex items-center justify-between gap-2 mt-0.5">
              <span class="conv-preview font-body text-body-sm ${unread > 0 ? 'text-light-on-surface font-medium' : 'text-light-on-surface-variant'} truncate">${escHtml(c.ultima_mensagem || 'Conversa iniciada')}</span>
              ${unread > 0 ? `<span class="conv-unread-dot px-1.5 py-0.5 rounded-full bg-light-primary text-light-on-primary font-mono text-label-sm tabular-nums shrink-0">${unread}</span>` : ''}
            </div>
          </div>
        `;
        btn.addEventListener('click', () => {
          mobileShowingThread = true;
          syncMobileResponsiveColumns();
          selectConversation(c.id);
        });
        listEl.appendChild(btn);
      });
    }

    function renderQuickReplies(categoria) {
      if (!quickRepliesEl) return;
      const presets = getQuickReplies(modo, categoria);
      quickRepliesEl.replaceChildren();
      const lbl = document.createElement('span');
      lbl.className = 'font-label text-label-sm text-light-on-surface-variant mr-1';
      lbl.textContent = 'Respostas rápidas:';
      quickRepliesEl.appendChild(lbl);

      presets.forEach((p) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'quick-reply-btn px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-label text-label-sm hover:border-light-primary transition-colors';
        b.textContent = p.label;
        b.addEventListener('click', () => {
          if (chatInput) {
            chatInput.value = p.text;
            chatInput.focus();
          }
        });
        quickRepliesEl.appendChild(b);
      });
    }

    function renderActiveThread() {
      const conv = conversas.find((c) => Number(c.id) === Number(activeConvId));
      if (!conv) {
        if (nameEl) nameEl.textContent = 'Sem conversa selecionada';
        if (metaEl) metaEl.textContent = 'Selecione um contacto à esquerda para iniciar o atendimento.';
        if (verifiedBadgeEl) verifiedBadgeEl.classList.add('hidden');
        if (whatsappEl) whatsappEl.classList.add('hidden');
        if (listingBarEl) listingBarEl.classList.add('hidden');
        if (messagesEl) {
          messagesEl.innerHTML = '<div class="my-auto text-center font-body text-body-md text-light-on-surface-variant py-8">Nenhuma mensagem para apresentar.</div>';
        }
        renderQuickReplies('produto');
        return;
      }

      const vis = categoryVisuals(conv.categoria);
      if (avatarEl) {
        avatarEl.textContent = conv.contraparte_iniciais || 'BC';
        avatarEl.className = `w-10 h-10 rounded-full ${vis.avatarClass} font-label text-label-md flex items-center justify-center shrink-0`;
      }
      if (nameEl) nameEl.textContent = conv.contraparte_nome || 'Contacto ByClick';
      if (metaEl) metaEl.textContent = conv.contraparte_meta || conv.contraparte_local || 'Luanda, Angola';
      if (verifiedBadgeEl) {
        verifiedBadgeEl.classList.toggle('hidden', !conv.contraparte_verificada);
      }
      if (whatsappEl) {
        if (conv.whatsapp_url) {
          whatsappEl.href = conv.whatsapp_url;
          whatsappEl.classList.remove('hidden');
          whatsappEl.classList.add('inline-flex');
        } else {
          whatsappEl.classList.add('hidden');
        }
      }

      if (listingBarEl) listingBarEl.classList.remove('hidden');
      if (listingThumbEl) {
        listingThumbEl.src = resolveThumb(conv.imagem_anuncio_url);
        listingThumbEl.alt = conv.titulo_anuncio || 'Anúncio';
        listingThumbEl.onerror = () => {
          listingThumbEl.src = '../../imagens/demo/phone.jpg';
        };
      }
      if (listingTitleEl) listingTitleEl.textContent = conv.titulo_anuncio || 'Anúncio';
      if (listingMetaEl) {
        listingMetaEl.textContent = [conv.preco_resumo, conv.modalidade_resumo].filter(Boolean).join(' • ') || 'ByClick';
      }
      if (listingLinkEl) listingLinkEl.href = conv.anuncio_url || '../../vitrine/';

      renderQuickReplies(conv.categoria);

      if (!messagesEl) return;
      const msgs = mensagensByConv[conv.id];
      if (!msgs) {
        messagesEl.innerHTML = '<div class="my-auto text-center font-body text-body-md text-light-on-surface-variant py-8">A carregar histórico...</div>';
        return;
      }

      messagesEl.replaceChildren();
      if (msgs.length === 0) {
        messagesEl.innerHTML = '<div class="my-auto text-center font-body text-body-md text-light-on-surface-variant py-8">Envie a primeira mensagem abaixo para iniciar a conversa.</div>';
        return;
      }

      msgs.forEach((msg) => {
        const timeStr = formatHoraMsg(msg.criado_em);
        if (msg.sender === 'card' && msg.card_meta) {
          const card = document.createElement('div');
          card.className = 'self-center w-full max-w-lg rounded-md border border-light-outline-variant bg-light-surface p-gutter-sm flex flex-col gap-1';
          const badgeCls = cardBadgeClasses(msg.card_meta.badgeVariant);
          card.innerHTML = `
            <div class="flex items-center justify-between gap-2">
              <span class="px-2 py-0.5 rounded-full font-label text-label-sm ${badgeCls}">${escHtml(msg.card_meta.badge || 'Solicitação ByClick')}</span>
              <span class="font-mono text-label-sm text-light-on-surface-variant">${escHtml(timeStr)}</span>
            </div>
            <span class="font-label text-label-md text-light-on-surface">${escHtml(msg.card_meta.titulo || 'Detalhes da solicitação')}</span>
            <p class="font-body text-body-sm text-light-on-surface-variant">${escHtml(msg.card_meta.detalhes || msg.texto)}</p>
          `;
          messagesEl.appendChild(card);
        } else if (msg.sender === 'me') {
          const wrap = document.createElement('div');
          wrap.className = 'self-end max-w-md flex flex-col items-end gap-1';
          wrap.innerHTML = `
            <div class="rounded-md rounded-br-sm bg-light-primary text-light-on-primary px-gutter-md py-gutter-sm font-body text-body-md">${escHtml(msg.texto)}</div>
            <span class="font-mono text-label-sm text-light-on-surface-variant">${escHtml(timeStr)} • Enviado</span>
          `;
          messagesEl.appendChild(wrap);
        } else {
          const wrap = document.createElement('div');
          wrap.className = 'self-start max-w-md flex flex-col items-start gap-1';
          wrap.innerHTML = `
            <div class="rounded-md rounded-bl-sm border border-light-outline-variant bg-light-surface text-light-on-surface px-gutter-md py-gutter-sm font-body text-body-md">${escHtml(msg.texto)}</div>
            <span class="font-mono text-label-sm text-light-on-surface-variant">${escHtml(timeStr)}</span>
          `;
          messagesEl.appendChild(wrap);
        }
      });
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    async function selectConversation(convId) {
      activeConvId = Number(convId);
      const localConv = conversas.find((c) => Number(c.id) === activeConvId);
      if (localConv && localConv.nao_lidas > 0) {
        localConv.nao_lidas = 0;
        notifyUnreadTotal();
      }
      renderConversationList();
      renderActiveThread();

      if (typeof obterConversaMensagens === 'function') {
        const res = await obterConversaMensagens(activeConvId, modo);
        if (res && res.conversa && Array.isArray(res.mensagens)) {
          const idx = conversas.findIndex((c) => Number(c.id) === activeConvId);
          if (idx >= 0) conversas[idx] = res.conversa;
          mensagensByConv[activeConvId] = res.mensagens;
          renderConversationList();
          renderActiveThread();
          notifyUnreadTotal();
        }
      }
    }

    async function load(newOpts = {}) {
      if (newOpts.empresaId !== undefined) empresaId = newOpts.empresaId;
      if (newOpts.selectConvId) activeConvId = Number(newOpts.selectConvId);

      isLoading = true;
      renderConversationList();

      if (typeof listarConversasMensagens !== 'function') {
        isLoading = false;
        return;
      }

      const data = await listarConversasMensagens(modo, empresaId);
      isLoading = false;
      conversas = Array.isArray(data?.conversas) ? data.conversas : [];
      notifyUnreadTotal();

      if (conversas.length > 0) {
        if (!activeConvId || !conversas.some((c) => Number(c.id) === Number(activeConvId))) {
          activeConvId = conversas[0].id;
        }
        renderConversationList();
        await selectConversation(activeConvId);
      } else {
        activeConvId = null;
        renderConversationList();
        renderActiveThread();
      }
    }

    if (filtersEl) {
      filtersEl.querySelectorAll('.conv-filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentFilter = btn.dataset.filter || 'all';
          renderConversationList();
        });
      });
    }

    searchInput?.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      renderConversationList();
    });

    mobileBackBtn?.addEventListener('click', () => {
      mobileShowingThread = false;
      syncMobileResponsiveColumns();
    });

    composerForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeConvId || !chatInput) return;
      const text = chatInput.value.trim();
      if (!text) return;

      if (sendBtn) sendBtn.disabled = true;
      try {
        const res = await enviarMensagemChat(activeConvId, text, modo);
        if (res && res.mensagem) {
          if (!Array.isArray(mensagensByConv[activeConvId])) {
            mensagensByConv[activeConvId] = [];
          }
          mensagensByConv[activeConvId].push(res.mensagem);
          const idx = conversas.findIndex((c) => Number(c.id) === Number(activeConvId));
          if (idx >= 0 && res.conversa) {
            conversas[idx] = res.conversa;
          }
          chatInput.value = '';
          renderConversationList();
          renderActiveThread();
          notifyUnreadTotal();
        } else if (typeof showToast === 'function') {
          showToast(res?.error || 'Não foi possível enviar a mensagem.', 'error');
        }
      } finally {
        if (sendBtn) sendBtn.disabled = false;
      }
    });

    return {
      load,
      selectConversation,
      getUnreadCount: () => conversas.reduce((acc, c) => acc + Number(c.nao_lidas || 0), 0),
    };
  }

  window.ByClickMensagens = {
    createWorkspace,
  };
})();
