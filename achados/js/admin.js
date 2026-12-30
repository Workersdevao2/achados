/**
 * Achados AO – Platform admin (Phase 2)
 * Session token in sessionStorage only. Password never stored.
 */

const API_BASE = window.ACHADOS_API_BASE || 'https://achados-api.dioboss15.workers.dev';

const STATUS_OPTIONS = [
  'Entrega pendente',
  'Sem posto parceiro',
  'Ainda com o encontrador',
  'Recebido no posto',
  'Em validação',
  'Devolvido',
  'Encerrado'
];

const badgeClass = {
  'Entrega pendente': 'badge-pendente',
  'Sem posto parceiro': 'badge-sem-posto',
  'Ainda com o encontrador': 'badge-com-finder',
  'Recebido no posto': 'badge-recebido',
  'Em validação': 'badge-validacao',
  'Devolvido': 'badge-devolvido',
  'Encerrado': 'badge-encerrado'
};

const AdminApp = {
  session: null,
  _modalResolver: null,
  _partnersById: {},

  init() {
    this.session = sessionStorage.getItem('achados_admin_session');
    if (this.session) {
      this.showDashboard();
      this.loadItems();
      this.loadCounts();
    } else {
      this.showLogin();
    }

    document.getElementById('adminLoginForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.login();
    });
    document.getElementById('logoutBtn')?.addEventListener('click', () => this.logout());
    document.getElementById('statusFilter')?.addEventListener('change', () => this.loadItems());
    document.getElementById('includeDeleted')?.addEventListener('change', () => this.loadItems());
    document.getElementById('claimStatusFilter')?.addEventListener('change', () => this.loadClaims());
    document.getElementById('includeArchivedClaims')?.addEventListener('change', () => this.loadClaims());

    const wireCodeFilter = (inputId, loadFn) => {
      const el = document.getElementById(inputId);
      if (!el) return;
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          loadFn.call(this);
        }
      });
      el.addEventListener('search', () => loadFn.call(this)); // native clear (x) on type=search
      el.addEventListener('change', () => loadFn.call(this));
    };
    wireCodeFilter('itemCodeFilter', this.loadItems);
    wireCodeFilter('claimCodeFilter', this.loadClaims);

    document.querySelectorAll('.admin-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });
    document.getElementById('agentStatusFilter')?.addEventListener('change', () => this.loadAgents());

    document.getElementById('modalCancel')?.addEventListener('click', () => this._closeModal(false));
    document.getElementById('modalConfirm')?.addEventListener('click', () => this._closeModal(true));
    document.getElementById('appModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'appModal') this._closeModal(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this._modalResolver) this._closeModal(false);
    });
  },

  showLogin() {
    document.getElementById('loginView').style.display = 'block';
    document.getElementById('dashboardView').style.display = 'none';
    document.body.classList.remove('admin-open');
    document.documentElement.classList.remove('admin-open');
    document.body.classList.add('auth-login');
  },

  showDashboard() {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('dashboardView').style.display = 'flex';
    document.body.classList.add('admin-open');
    document.documentElement.classList.add('admin-open');
    document.body.classList.remove('auth-login');
  },

  switchTab(tab) {
    document.querySelectorAll('.admin-nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.getElementById('tabItems').style.display = tab === 'items' ? 'block' : 'none';
    document.getElementById('tabClaims').style.display = tab === 'claims' ? 'block' : 'none';
    document.getElementById('tabPartners').style.display = tab === 'partners' ? 'block' : 'none';
    const tabAgents = document.getElementById('tabAgents');
    if (tabAgents) tabAgents.style.display = tab === 'agents' ? 'block' : 'none';
    const tabPoints = document.getElementById('tabPoints');
    if (tabPoints) tabPoints.style.display = tab === 'points' ? 'block' : 'none';
    const tabDonations = document.getElementById('tabDonations');
    if (tabDonations) tabDonations.style.display = tab === 'donations' ? 'block' : 'none';
    if (tab === 'partners') this.loadPartners();
    if (tab === 'agents') this.loadAgents();
    if (tab === 'items') this.loadItems();
    if (tab === 'claims') this.loadClaims();
    if (tab === 'points') this.loadPoints();
    if (tab === 'donations') this.loadDonations();
    // Mobile uses document scroll: bring filters back into view
    if (window.matchMedia('(max-width: 768px)').matches) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const main = document.querySelector('.admin-main');
      if (main) main.scrollTop = 0;
    }
  },

  async loadCounts() {
    if (!this.session) return;
    try {
      const data = await this.api({ action: 'counts', session: this.session });
      const map = {
        items: data.items ?? 0,
        claims: data.claims ?? 0,
        partners: data.partners ?? 0,
        donations: data.donations ?? 0,
        agents: data.agents ?? 0
      };
      Object.keys(map).forEach((key) => {
        const el = document.querySelector(`.nav-badge[data-badge="${key}"]`);
        if (!el) return;
        const n = Number(map[key]) || 0;
        if (n > 0) {
          el.textContent = n > 99 ? '99+' : String(n);
          el.hidden = false;
        } else {
          el.textContent = '';
          el.hidden = true;
        }
      });
    } catch (_) {
      /* non-fatal: badges stay as-is */
    }
  },

  async api(payload) {
    const res = await fetch(`${API_BASE}/admin/data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      if (res.status === 401) {
        sessionStorage.removeItem('achados_admin_session');
        this.session = null;
        this.showLogin();
      }
      throw new Error(data.error || 'Erro na API');
    }
    return data;
  },

  async login() {
    const input = document.getElementById('password');
    const msg = document.getElementById('loginMessage');
    const btn = document.getElementById('loginBtn');
    const password = input.value;

    if (!password) {
      msg.innerHTML = `<div class="alert alert-danger">Introduza a password.</div>`;
      return;
    }

    btn.disabled = true;
    btn.textContent = 'A entrar...';
    msg.innerHTML = '';

    try {
      const data = await this.api({ action: 'auth', password });
      this.session = data.session;
      sessionStorage.setItem('achados_admin_session', data.session);
      input.value = '';
      this.showDashboard();
      this.loadItems();
      this.loadCounts();
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  },

  async logout() {
    try {
      if (this.session) await this.api({ action: 'logout', session: this.session });
    } catch (_) {}
    sessionStorage.removeItem('achados_admin_session');
    this.session = null;
    this.showLogin();
  },

  async loadItems() {
    const list = document.getElementById('itemsList');
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;
    const status = document.getElementById('statusFilter')?.value || '';
    const includeDeleted = !!document.getElementById('includeDeleted')?.checked;
    const public_code = (document.getElementById('itemCodeFilter')?.value || '').trim();

    try {
      const data = await this.api({
        action: 'list_items',
        session: this.session,
        data: { status, include_deleted: includeDeleted, public_code }
      });
      const items = data.items || [];
      if (items.length === 0) {
        const emptyMsg = public_code ? 'Código não encontrado' : 'Nenhum item encontrado.';
        list.innerHTML = `<div class="state-box"><div class="icon">${window.AchadosIcons ? AchadosIcons.svg('empty') : ''}</div><p>${emptyMsg}</p></div>`;
        return;
      }

      list.innerHTML = items.map((it) => {
        const isDeleted = !!it.deleted_at;
        const opts = STATUS_OPTIONS.map(
          (s) => `<option value="${escapeHtml(s)}" ${s === it.status ? 'selected' : ''}>${escapeHtml(s)}</option>`
        ).join('');
        const badge = isDeleted
          ? `<span class="badge badge-encerrado">Eliminado</span>`
          : `<span class="badge ${badgeClass[it.status] || ''}">${escapeHtml(it.status)}</span>`;
        const priority = it.is_priority
          ? '<span class="badge" style="background:#b91c1c;color:#fff;font-size:0.7rem;margin-left:0.35rem;">Prioridade – Criança</span>'
          : '';
        const holdInfo = it.hold_until
          ? `<div style="font-size:0.8rem;margin-top:0.2rem;color:${it.hold_active ? '#b45309' : '#047857'};">
               Hold: ${escapeHtml(it.hold_until)}${it.hold_active ? ' (activo)' : ' (expirado/libertado)'}
             </div>`
          : '';
        const pd = it.private_data || {};
        const peopleInfo = it.is_people
          ? `<div style="font-size:0.85rem;margin-top:0.2rem;color:#7f1d1d;">
               ${escapeHtml([pd.first_name, pd.last_name].filter(Boolean).join(' '))}
               ${pd.nickname ? ' (“' + escapeHtml(pd.nickname) + '”)' : ''}
             </div>`
          : '';
        const CHALLENGE_CATS = ['bi', 'passaporte', 'carta', 'cartoes', 'docs'];
        const biInfo = (CHALLENGE_CATS.includes(it.category) && (pd.full_name || pd.date_of_birth || pd.bi_number))
          ? `<div style="font-size:0.85rem;margin-top:0.2rem;color:#92400e;">
               Doc: <strong>${escapeHtml(pd.full_name || '—')}</strong>
               · DN <code>${escapeHtml(pd.date_of_birth || pd.bi_number || '—')}</code>
             </div>`
          : '';
        const contactInfo = adminContactBlock(it);
        const actions = isDeleted
          ? `<p style="font-size:0.8rem;color:var(--color-gray-500);margin:0;">Eliminado em ${it.deleted_at ? new Date(it.deleted_at + 'Z').toLocaleString('pt-AO') : '-'}</p>`
          : `
              <select class="form-control" style="max-width:200px;" data-status-for="${escapeHtml(it.id)}">
                ${opts}
              </select>
              <button class="btn btn-secondary" type="button" onclick="AdminApp.changeStatus('${escapeHtml(it.id)}')">
                Actualizar estado
              </button>
              ${it.hold_active ? `<button class="btn btn-secondary" type="button" onclick="AdminApp.releaseHold('${escapeHtml(it.id)}')">Libertar hold</button>` : ''}
              <button class="btn btn-secondary" type="button" style="border-color:#b91c1c;color:#b91c1c;" onclick="AdminApp.softDelete('${escapeHtml(it.id)}')">
                Eliminar
              </button>`;
        const photos = safePhotoThumbs(it.photo_urls);
        return `
          <div class="partner-item" data-id="${escapeHtml(it.id)}" style="${isDeleted ? 'opacity:0.75;' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(it.description_public || it.category)}</strong>${priority}
                <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                  <code>${escapeHtml(it.public_code)}</code>
                </div>
                ${peopleInfo}
                ${biInfo}
                ${contactInfo}
                ${holdInfo}
                <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                  Criado: ${it.created_at ? new Date(it.created_at + 'Z').toLocaleString('pt-AO') : '-'}
                </div>
                ${photos}
              </div>
              ${badge}
            </div>
            <div class="actions" style="align-items:center;">
              ${actions}
            </div>
          </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async releaseHold(itemId) {
    const confirmed = await this.showModal({
      title: 'Libertar hold (admin)',
      body: 'Forçar libertação do período de carência de 7 dias?',
      confirmLabel: 'Libertar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({
        action: 'release_hold',
        session: this.session,
        data: { item_id: itemId }
      });
      await this.loadItems();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message, confirmLabel: 'OK', showCancel: false });
    }
  },

  async loadDonations() {
    const list = document.getElementById('donationsList');
    if (!list) return;
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;
    try {
      const data = await this.api({ action: 'list_donations', session: this.session });
      const rows = data.donations || [];
      if (!rows.length) {
        list.innerHTML = `<div class="state-box"><p>Nenhuma intenção de doação registada.</p></div>`;
        return;
      }
      list.innerHTML = rows.map((d) => {
        const handled = !!d.handled_at;
        const contact = d.contact || '';
        const wa = whatsappHref(contact);
        return `
        <div class="partner-item">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(d.public_code || '-')}</strong>
              <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                ${escapeHtml(contact || 'sem contacto')} · ${escapeHtml(d.amount_note || '-')}
              </div>
              <div style="font-size:0.8rem;color:var(--color-gray-500);">
                ${d.created_at ? new Date(d.created_at + 'Z').toLocaleString('pt-AO') : ''}
                ${handled ? ' · tratado ' + new Date(d.handled_at + 'Z').toLocaleString('pt-AO') : ''}
              </div>
            </div>
            ${handled ? '<span class="badge badge-recebido">tratado</span>' : '<span class="badge badge-pendente">pendente</span>'}
          </div>
          <div class="actions" style="margin-top:0.6rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${contact ? `<button type="button" class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;" onclick="AdminApp.copyText(${JSON.stringify(contact)})">Copiar contacto</button>` : ''}
            ${wa ? `<a class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;" href="${wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
            <button type="button" class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
              onclick="AdminApp.markDonationHandled('${escapeHtml(d.id)}', ${handled ? 'false' : 'true'})">
              ${handled ? 'Desmarcar tratado' : 'Marcar tratado'}
            </button>
            <button type="button" class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;color:#b91c1c;"
              onclick="AdminApp.deleteDonation('${escapeHtml(d.id)}')">Eliminar</button>
          </div>
        </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async markDonationHandled(donationId, handled) {
    try {
      await this.api({
        action: 'mark_donation_handled',
        session: this.session,
        data: { donation_id: donationId, handled: !!handled }
      });
      this.loadDonations();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível actualizar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async deleteDonation(donationId) {
    const confirmed = await this.showModal({
      title: 'Eliminar intenção',
      body: 'Eliminar esta intenção de doação de forma permanente?',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({
        action: 'delete_donation',
        session: this.session,
        data: { donation_id: donationId }
      });
      this.loadDonations();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível eliminar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async softDelete(itemId) {
    const confirmed = await this.showModal({
      title: 'Eliminar item',
      body: 'Marcar este item como eliminado? Deixa de aparecer no site público e na área do parceiro. Purga definitiva após 30 dias.',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    try {
      await this.api({
        action: 'soft_delete',
        session: this.session,
        data: { item_id: itemId }
      });
      this.loadItems();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível eliminar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async loadPartners() {
    const list = document.getElementById('partnersList');
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;

    try {
      const data = await this.api({ action: 'list_partners', session: this.session });
      const partners = data.partners || [];
      this._partnersById = {};
      partners.forEach((p) => { this._partnersById[p.id] = p; });
      if (partners.length === 0) {
        list.innerHTML = `<div class="state-box"><p>Nenhum parceiro.</p></div>`;
        return;
      }

      list.innerHTML = partners.map((p) => {
        const statusBadge =
          p.status === 'active' ? 'badge-recebido' :
          p.status === 'pending' ? 'badge-validacao' : 'badge-encerrado';
        const contactLine = [p.contact_name, p.contact_phone].filter(Boolean).join(' · ');
        const isPending = p.status === 'pending';
        const pid = escapeHtml(p.id);
        const safeName = escapeHtml(p.name || '').replace(/'/g, '&#39;');
        return `
        <div class="partner-item">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(p.name)}</strong>
              <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                ${escapeHtml(p.type || '')} · ${escapeHtml(p.address || '')} · ${escapeHtml(p.municipio || '')}, ${escapeHtml(p.provincia || '')}
              </div>
              ${contactLine ? `<div style="font-size:0.85rem;margin-top:0.2rem;">Contacto: ${escapeHtml(contactLine)}</div>` : ''}
              ${p.application_note ? `<div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">Nota: ${escapeHtml(p.application_note)}</div>` : ''}
              ${p.admin_note ? `<div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">Admin: ${escapeHtml(p.admin_note)}</div>` : ''}
              <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                Login: <code>${escapeHtml(p.username || p.email || '—')}</code>
                ${p.applied_at ? ' · pedido ' + escapeHtml(p.applied_at) : ''}
              </div>
            </div>
            <span class="badge ${statusBadge}">${escapeHtml(p.status)}</span>
          </div>
          <div class="actions" style="margin-top:0.6rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${isPending ? `
              <button class="btn btn-success" type="button" onclick="AdminApp.approvePartner('${pid}', '${safeName}')">
                Aprovar
              </button>
              <button class="btn btn-secondary" type="button" onclick="AdminApp.rejectPartner('${pid}', '${safeName}')">
                Rejeitar
              </button>
            ` : `
              <button class="btn btn-secondary" type="button" onclick="AdminApp.setPartnerPassword('${pid}', '${safeName}')">
                Definir palavra-passe
              </button>
            `}
            <button class="btn btn-secondary" type="button" onclick="AdminApp.editPartner('${pid}')">Editar</button>
            <button class="btn btn-secondary" type="button" style="color:#b91c1c;"
              onclick="AdminApp.deletePartner('${pid}', '${safeName}')">Eliminar</button>
          </div>
        </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async approvePartner(partnerId, partnerName) {
    const confirmed = await this.showModal({
      title: 'Aprovar parceiro',
      body: `Activar “${partnerName || partnerId}”? O posto poderá entrar com o seu username e palavra-passe.`,
      confirmLabel: 'Aprovar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    try {
      const data = await this.api({
        action: 'approve_partner',
        session: this.session,
        data: { partner_id: partnerId }
      });
      await this.showModal({
        title: 'Parceiro activado',
        body: 'O posto pode entrar com username/email e palavra-passe.',
        confirmLabel: 'OK',
        showCancel: false
      });
      this.loadPartners();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível aprovar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async rejectPartner(partnerId, partnerName) {
    const note = window.prompt(`Motivo da rejeição (opcional) para “${partnerName || partnerId}”:`, '') || '';
    const confirmed = await this.showModal({
      title: 'Rejeitar pedido',
      body: `Rejeitar “${partnerName || partnerId}”? O estado passará a suspended.`,
      confirmLabel: 'Rejeitar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    try {
      await this.api({
        action: 'reject_partner',
        session: this.session,
        data: { partner_id: partnerId, admin_note: note }
      });
      this.loadPartners();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível rejeitar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async setPartnerPassword(partnerId, partnerName) {
    const pw = window.prompt(`Nova palavra-passe para “${partnerName || partnerId}” (mín. 6):`);
    if (!pw) return;
    if (pw.length < 6) {
      await this.showModal({ title: 'Erro', body: 'Mínimo 6 caracteres.', confirmLabel: 'OK', showCancel: false });
      return;
    }
    try {
      await this.api({
        action: 'set_partner_password',
        session: this.session,
        data: { partner_id: partnerId, new_password: pw }
      });
      await this.showModal({ title: 'OK', body: 'Palavra-passe definida. Informe o responsável de forma segura.', confirmLabel: 'OK', showCancel: false });
      this.loadPartners();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha', confirmLabel: 'OK', showCancel: false });
    }
  },

  async rotatePartnerToken(partnerId, partnerName) {
    const confirmed = await this.showModal({
      title: 'Rodar token',
      body: `Gerar um novo token para “${partnerName || partnerId}”? O token actual deixa de funcionar.`,
      confirmLabel: 'Gerar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    try {
      const data = await this.api({
        action: 'rotate_partner_token',
        session: this.session,
        data: { partner_id: partnerId }
      });
      const token = data.token || '';
      await this.showModal({
        title: 'Novo token (copie agora)',
        body: token
          ? `Guarde este token. Não será mostrado outra vez:\n\n${token}`
          : 'Token gerado, mas a resposta veio vazia.',
        confirmLabel: 'OK',
        showCancel: false
      });
      this.loadPartners();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível rodar o token.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async loadPoints() {
    const list = document.getElementById('pointsList');
    const summary = document.getElementById('pointsSummary');
    if (!list) return;
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;
    if (summary) summary.textContent = '';

    try {
      const data = await this.api({ action: 'list_points', session: this.session });
      const entries = data.entries || [];
      if (summary) {
        summary.textContent = `Total atribuído: ${data.total_points ?? 0} pts · ${data.entry_count ?? 0} registos (últimos 100)`;
      }
      if (entries.length === 0) {
        list.innerHTML = `<div class="state-box"><p>Nenhum ponto atribuído ainda.</p></div>`;
        return;
      }

      list.innerHTML = entries.map((e) => {
        const contact = e.finder_contact || '';
        return `
        <div class="partner-item">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>+${escapeHtml(String(e.points))} pts</strong>
              <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                <code>${escapeHtml(e.public_code || '-')}</code>
                · contacto: <code>${escapeHtml(contact || '-')}</code>
                · ${escapeHtml(e.partner_name || e.partner_id || '-')}
              </div>
              <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                ${e.created_at ? new Date(e.created_at + 'Z').toLocaleString('pt-AO') : '-'}
                · ${escapeHtml(e.reason || 'confirm_receipt')}
              </div>
            </div>
          </div>
          <div class="actions" style="margin-top:0.6rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${contact ? `<button type="button" class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;" onclick="AdminApp.copyText(${JSON.stringify(contact)})">Copiar contacto</button>` : ''}
            <button type="button" class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;color:#b91c1c;"
              onclick="AdminApp.deletePointsEntry('${escapeHtml(e.id)}')">Eliminar registo</button>
          </div>
        </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async deletePointsEntry(entryId) {
    const confirmed = await this.showModal({
      title: 'Eliminar registo de pontos',
      body: 'Remover este registo do ledger? O estado do item não é alterado.',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({
        action: 'delete_points_entry',
        session: this.session,
        data: { entry_id: entryId }
      });
      this.loadPoints();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível eliminar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async editPartner(partnerId) {
    const partner = this._partnersById[partnerId];
    if (!partner) {
      await this.showModal({
        title: 'Erro',
        body: 'Parceiro não encontrado na lista. Actualize e tente de novo.',
        confirmLabel: 'OK',
        showCancel: false
      });
      return;
    }
    const types = [
      ['loja', 'Loja / comércio'],
      ['multicaixa', 'Multicaixa / agente'],
      ['igreja', 'Igreja'],
      ['esquadra', 'Esquadra / polícia'],
      ['bombeiros', 'Bombeiros'],
      ['hospital', 'Hospital / clínica'],
      ['uni', 'Universidade / escola'],
      ['centro', 'Centro comunitário'],
      ['admin', 'Administração'],
      ['other', 'Outro']
    ];
    const typeOpts = types.map(([v, label]) =>
      `<option value="${v}" ${partner.type === v ? 'selected' : ''}>${label}</option>`
    ).join('');
    const html = `
      <div class="form-group" style="margin-bottom:0.75rem;">
        <label for="editPartnerName">Nome *</label>
        <input id="editPartnerName" class="form-control" maxlength="120" value="${escapeHtml(partner.name)}" />
      </div>
      <div class="form-group" style="margin-bottom:0.75rem;">
        <label for="editPartnerType">Tipo *</label>
        <select id="editPartnerType" class="form-control">${typeOpts}</select>
      </div>
      <div class="form-group" style="margin-bottom:0.75rem;">
        <label for="editPartnerAddress">Morada *</label>
        <input id="editPartnerAddress" class="form-control" maxlength="200" value="${escapeHtml(partner.address)}" />
      </div>
      <div class="form-group" style="margin-bottom:0.75rem;">
        <label for="editPartnerMunicipio">Município *</label>
        <input id="editPartnerMunicipio" class="form-control" maxlength="80" value="${escapeHtml(partner.municipio)}" />
      </div>
      <div class="form-group" style="margin-bottom:0;">
        <label for="editPartnerProvincia">Província</label>
        <input id="editPartnerProvincia" class="form-control" maxlength="80" value="${escapeHtml(partner.provincia || 'Luanda')}" />
      </div>`;

    const confirmed = await this.showModal({
      title: 'Editar parceiro',
      htmlBody: html,
      confirmLabel: 'Guardar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    const name = document.getElementById('editPartnerName')?.value?.trim() || '';
    const type = document.getElementById('editPartnerType')?.value?.trim() || '';
    const address = document.getElementById('editPartnerAddress')?.value?.trim() || '';
    const municipio = document.getElementById('editPartnerMunicipio')?.value?.trim() || '';
    const provincia = document.getElementById('editPartnerProvincia')?.value?.trim() || 'Luanda';
    if (!name || !type || !address || !municipio) {
      await this.showModal({
        title: 'Dados em falta',
        body: 'Nome, tipo, morada e município são obrigatórios.',
        confirmLabel: 'OK',
        showCancel: false
      });
      return;
    }
    try {
      await this.api({
        action: 'update_partner',
        session: this.session,
        data: { partner_id: partner.id, name, type, address, municipio, provincia }
      });
      this.loadPartners();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível guardar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },


  async loadAgents() {
    const list = document.getElementById('agentsList');
    if (!list) return;
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;
    const status = document.getElementById('agentStatusFilter')?.value || '';
    try {
      const data = await this.api({
        action: 'list_agents',
        session: this.session,
        data: status ? { status } : {}
      });
      const agents = data.agents || [];
      if (!agents.length) {
        list.innerHTML = `<div class="state-box"><p>Nenhum agente.</p></div>`;
        return;
      }
      const roleLabels = {
        nacional: 'Coordenador Nacional',
        provincial: 'Coordenador Provincial',
        municipal: 'Coordenador Municipal',
        agente: 'Agente de Cidadania'
      };
      list.innerHTML = agents.map((a) => {
        const statusBadge =
          a.status === 'active' ? 'badge-recebido' :
          a.status === 'pending' ? 'badge-validacao' : 'badge-encerrado';
        const aid = escapeHtml(a.id);
        const safeName = escapeHtml(a.full_name || '').replace(/'/g, '&#39;');
        const isPending = a.status === 'pending';
        const isActive = a.status === 'active';
        return `
        <div class="partner-item">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(a.full_name)}</strong>
              <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                ${escapeHtml(roleLabels[a.role] || a.role)} · ${escapeHtml(a.municipio || '')}, ${escapeHtml(a.province || '')}
                ${a.zona ? ' · ' + escapeHtml(a.zona) : ''}
              </div>
              <div style="font-size:0.85rem;margin-top:0.2rem;">
                ${escapeHtml(a.phone || '')} · ${escapeHtml(a.email || '')}
              </div>
              <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                Login: <code>${escapeHtml(a.username || '')}</code>
                ${a.credential_number ? ' · Cred. ' + escapeHtml(a.credential_number) : ''}
                ${a.created_at ? ' · ' + escapeHtml(a.created_at) : ''}
              </div>
              ${a.motivation ? `<div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">Motivação: ${escapeHtml(a.motivation)}</div>` : ''}
            </div>
            <span class="badge ${statusBadge}">${escapeHtml(a.status)}</span>
          </div>
          <div class="actions" style="margin-top:0.6rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${isPending ? `
              <button class="btn btn-success" type="button" onclick="AdminApp.approveAgent('${aid}', '${safeName}')">Aprovar</button>
              <button class="btn btn-secondary" type="button" onclick="AdminApp.rejectAgent('${aid}', '${safeName}')">Rejeitar</button>
            ` : ''}
            ${isActive ? `
              <button class="btn btn-secondary" type="button" onclick="AdminApp.suspendAgent('${aid}', '${safeName}')">Suspender</button>
            ` : ''}
            ${a.status === 'suspended' ? `
              <button class="btn btn-success" type="button" onclick="AdminApp.approveAgent('${aid}', '${safeName}')">Reactivar</button>
            ` : ''}
            <button class="btn btn-secondary" type="button" onclick="AdminApp.setAgentRole('${aid}', '${safeName}', '${escapeHtml(a.role || 'agente')}')">Papel</button>
            <button class="btn btn-secondary" type="button" onclick="AdminApp.setAgentCredential('${aid}', '${safeName}', '${escapeHtml(a.credential_number || '')}')">Credenciamento</button>
            <button class="btn btn-secondary" type="button" onclick="AdminApp.setAgentPassword('${aid}', '${safeName}')">Palavra-passe</button>
          </div>
        </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async approveAgent(agentId, name) {
    const confirmed = await this.showModal({
      title: 'Aprovar agente',
      body: `Activar “${name || agentId}”? Passará a poder entrar e aparecer no directório público.`,
      confirmLabel: 'Aprovar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({ action: 'approve_agent', session: this.session, data: { agent_id: agentId } });
      await this.showModal({ title: 'Agente activado', body: 'O agente pode entrar com username/email e palavra-passe.', confirmLabel: 'OK', showCancel: false });
      this.loadAgents();
      this.loadCounts();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha.', confirmLabel: 'OK', showCancel: false });
    }
  },

  async rejectAgent(agentId, name) {
    const confirmed = await this.showModal({
      title: 'Rejeitar candidatura',
      body: `Eliminar o pedido de “${name || agentId}”? Esta acção não pode ser desfeita.`,
      confirmLabel: 'Rejeitar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({ action: 'reject_agent', session: this.session, data: { agent_id: agentId } });
      this.loadAgents();
      this.loadCounts();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha.', confirmLabel: 'OK', showCancel: false });
    }
  },

  async suspendAgent(agentId, name) {
    const confirmed = await this.showModal({
      title: 'Suspender agente',
      body: `Suspender “${name || agentId}”? Deixa de poder entrar e sai do directório público.`,
      confirmLabel: 'Suspender',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({ action: 'suspend_agent', session: this.session, data: { agent_id: agentId } });
      this.loadAgents();
      this.loadCounts();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha.', confirmLabel: 'OK', showCancel: false });
    }
  },

  async setAgentRole(agentId, name, current) {
    const role = window.prompt(
      `Papel para “${name || agentId}”:\nnacional | provincial | municipal | agente`,
      current || 'agente'
    );
    if (role == null) return;
    const r = String(role).trim().toLowerCase();
    if (!['nacional', 'provincial', 'municipal', 'agente'].includes(r)) {
      await this.showModal({ title: 'Inválido', body: 'Use nacional, provincial, municipal ou agente.', confirmLabel: 'OK', showCancel: false });
      return;
    }
    try {
      await this.api({ action: 'set_agent_role', session: this.session, data: { agent_id: agentId, role: r } });
      this.loadAgents();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha.', confirmLabel: 'OK', showCancel: false });
    }
  },

  async setAgentCredential(agentId, name, current) {
    const cred = window.prompt(`Número de credenciamento para “${name || agentId}” (vazio para limpar):`, current || '');
    if (cred == null) return;
    try {
      await this.api({
        action: 'set_agent_credential',
        session: this.session,
        data: { agent_id: agentId, credential_number: String(cred).trim() }
      });
      this.loadAgents();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha.', confirmLabel: 'OK', showCancel: false });
    }
  },

  async setAgentPassword(agentId, name) {
    const pw = window.prompt(`Nova palavra-passe para “${name || agentId}” (mín. 6):`);
    if (pw == null) return;
    if (String(pw).length < 6) {
      await this.showModal({ title: 'Inválido', body: 'Mínimo 6 caracteres.', confirmLabel: 'OK', showCancel: false });
      return;
    }
    try {
      await this.api({
        action: 'set_agent_password',
        session: this.session,
        data: { agent_id: agentId, new_password: pw }
      });
      await this.showModal({ title: 'Actualizado', body: 'Palavra-passe definida.', confirmLabel: 'OK', showCancel: false });
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Falha.', confirmLabel: 'OK', showCancel: false });
    }
  },
  async deletePartner(partnerId, partnerName) {
    const confirmed = await this.showModal({
      title: 'Eliminar parceiro',
      body: `Eliminar permanentemente “${partnerName || partnerId}”? Itens ligados passam a sem posto parceiro.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({
        action: 'delete_partner',
        session: this.session,
        data: { partner_id: partnerId }
      });
      this.loadPartners();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível eliminar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async changeStatus(itemId) {
    const select = document.querySelector(`select[data-status-for="${itemId}"]`);
    const newStatus = select?.value;
    if (!newStatus) return;

    const confirmed = await this.showModal({
      title: 'Actualizar estado',
      body: `Alterar o estado deste item para “${newStatus}”?`,
      confirmLabel: 'Actualizar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    try {
      await this.api({
        action: 'set_status',
        session: this.session,
        data: { item_id: itemId, status: newStatus }
      });
      this.loadItems();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message,
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async loadClaims() {
    const list = document.getElementById('claimsList');
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;
    const status = document.getElementById('claimStatusFilter')?.value || '';
    const includeArchived = document.getElementById('includeArchivedClaims')?.checked === true;
    const public_code = (document.getElementById('claimCodeFilter')?.value || '').trim();

    try {
      const data = await this.api({
        action: 'list_claims',
        session: this.session,
        data: { status, include_archived: includeArchived, public_code }
      });
      const claims = data.claims || [];
      if (claims.length === 0) {
        const emptyMsg = public_code ? 'Código não encontrado' : 'Nenhuma reclamação.';
        list.innerHTML = `<div class="state-box"><div class="icon">${window.AchadosIcons ? AchadosIcons.svg('empty') : ''}</div><p>${emptyMsg}</p></div>`;
        return;
      }

      list.innerHTML = claims.map((c) => {
        const pairs = (c.validation_questions || []).map((q, i) =>
          `<div style="font-size:0.85rem;margin-top:0.25rem;"><strong>${escapeHtml(q)}</strong> → ${escapeHtml((c.answers || [])[i] || '-')}</div>`
        ).join('');
        const canAct = !c.archived_at && (c.status === 'pendente' || c.status === 'em_analise');
        const archived = !!c.archived_at;
        const pd = c.private_data || {};
        const CHALLENGE_CATS = ['bi', 'passaporte', 'carta', 'cartoes', 'docs'];
        const docLine = (CHALLENGE_CATS.includes(c.category) && (pd.full_name || pd.date_of_birth || pd.bi_number))
          ? `<div style="font-size:0.85rem;margin-top:0.35rem;color:#92400e;">
               Doc: <strong>${escapeHtml(pd.full_name || '—')}</strong>
               · DN <code>${escapeHtml(pd.date_of_birth || pd.bi_number || '—')}</code>
             </div>`
          : '';
        const peopleLine = (c.category === 'crianca' || c.category === 'pessoa') && (pd.first_name || pd.nickname)
          ? `<div style="font-size:0.85rem;margin-top:0.35rem;color:#7f1d1d;">
               ${escapeHtml([pd.first_name, pd.last_name].filter(Boolean).join(' '))}
               ${pd.nickname ? ' (“' + escapeHtml(pd.nickname) + '”)' : ''}
             </div>`
          : '';
        const photos = safePhotoThumbs(c.photo_urls);
        return `
          <div class="partner-item">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(c.description_public || c.category)}</strong>
                <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                  <code>${escapeHtml(c.public_code)}</code>
                  · ${escapeHtml(c.partner_name || '-')}
                  · Contacto: ${escapeHtml(c.claimant_contact)}
                </div>
                <div style="font-size:0.8rem;color:var(--color-gray-500);">Item: ${escapeHtml(c.item_status || '')}</div>
                ${docLine}
                ${peopleLine}
                ${photos}
                ${pairs || '<div style="font-size:0.85rem;margin-top:0.25rem;color:var(--color-gray-500);">Sem perguntas</div>'}
                ${c.partner_note ? `<div style="font-size:0.8rem;margin-top:0.35rem;">Nota: ${escapeHtml(c.partner_note)}</div>` : ''}
                ${archived ? `<div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.25rem;">Arquivada: ${new Date(c.archived_at + 'Z').toLocaleString('pt-AO')}</div>` : ''}
              </div>
              <span class="badge ${archived ? 'badge-encerrado' : c.status === 'aceite' ? 'badge-recebido' : c.status === 'rejeitado' ? 'badge-encerrado' : 'badge-validacao'}">${archived ? 'arquivada' : escapeHtml(c.status)}</span>
            </div>
            <div class="actions" style="margin-top:0.6rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
              ${canAct ? `
                <button class="btn btn-success" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="AdminApp.respondClaim('${escapeHtml(c.id)}','aceite')">Aceitar</button>
                <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="AdminApp.respondClaim('${escapeHtml(c.id)}','em_analise')">Em análise</button>
                <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="AdminApp.respondClaim('${escapeHtml(c.id)}','rejeitado')">Rejeitar</button>
              ` : ''}
              ${!archived ? `<button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                onclick="AdminApp.archiveClaim('${escapeHtml(c.id)}')">Arquivar</button>` : ''}
              <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;color:#b91c1c;"
                onclick="AdminApp.deleteClaim('${escapeHtml(c.id)}')">Eliminar</button>
            </div>
          </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async archiveClaim(claimId) {
    const confirmed = await this.showModal({
      title: 'Arquivar reclamação',
      body: 'Arquivar esta reclamação? Sai da lista por defeito (pode reaparecer com “Incluir arquivadas”).',
      confirmLabel: 'Arquivar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({
        action: 'archive_claim',
        session: this.session,
        data: { claim_id: claimId }
      });
      this.loadClaims();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível arquivar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async deleteClaim(claimId) {
    const confirmed = await this.showModal({
      title: 'Eliminar reclamação',
      body: 'Eliminar esta reclamação de forma permanente?',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;
    try {
      await this.api({
        action: 'delete_claim',
        session: this.session,
        data: { claim_id: claimId }
      });
      this.loadClaims();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message || 'Não foi possível eliminar.',
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async respondClaim(claimId, status) {
    const labels = { aceite: 'Aceitar', rejeitado: 'Rejeitar', em_analise: 'Marcar em análise' };
    const confirmed = await this.showModal({
      title: labels[status] || 'Actualizar',
      body: status === 'aceite'
        ? 'Aceitar esta reclamação? O item passará a “Em validação”.'
        : `Confirmar: ${labels[status]}?`,
      confirmLabel: labels[status] || 'Confirmar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    try {
      await this.api({
        action: 'respond_claim',
        session: this.session,
        data: { claim_id: claimId, status }
      });
      this.loadClaims();
      this.loadCounts();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message,
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  openPhotoLightbox(url) {
    if (typeof url !== 'string' || !url.startsWith('https://')) return;
    try {
      const host = new URL(url).hostname;
      if (host !== 'res.cloudinary.com' && !host.endsWith('.cloudinary.com')) return;
    } catch {
      return;
    }
    const safe = url.replace(/"/g, '');
    return this.showModal({
      title: 'Fotografia',
      htmlBody: `<div style="text-align:center;">
        <img src="${safe}" alt="" style="max-width:100%;max-height:70vh;border-radius:8px;border:1px solid #e2e8f0;" />
        <p style="margin-top:0.75rem;font-size:0.85rem;">
          <a href="${safe}" target="_blank" rel="noopener noreferrer">Abrir original noutro separador</a>
        </p>
      </div>`,
      confirmLabel: 'Fechar',
      showCancel: false
    });
  },

  showModal({ title, body, htmlBody, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', showCancel = true }) {
    return new Promise((resolve) => {
      this._modalResolver = resolve;
      const overlay = document.getElementById('appModal');
      document.getElementById('modalTitle').textContent = title;
      const bodyEl = document.getElementById('modalBody');
      if (htmlBody) {
        bodyEl.innerHTML = htmlBody;
      } else {
        bodyEl.textContent = body || '';
      }
      const confirmBtn = document.getElementById('modalConfirm');
      const cancelBtn = document.getElementById('modalCancel');
      confirmBtn.textContent = confirmLabel;
      cancelBtn.textContent = cancelLabel;
      cancelBtn.style.display = showCancel ? '' : 'none';
      overlay.hidden = false;
      overlay.setAttribute('aria-hidden', 'false');
      confirmBtn.focus();
    });
  },

  _closeModal(confirmed) {
    const overlay = document.getElementById('appModal');
    if (!overlay || overlay.hidden) return;
    // Keep form field values readable until after the resolver runs (editPartner)
    const resolver = this._modalResolver;
    this._modalResolver = null;
    if (resolver) resolver(confirmed);
    if (!confirmed) {
      overlay.hidden = true;
      overlay.setAttribute('aria-hidden', 'true');
      const bodyEl = document.getElementById('modalBody');
      if (bodyEl) bodyEl.textContent = '';
    } else {
      // Defer hide so callers can still read inputs in the same tick after await
      queueMicrotask(() => {
        overlay.hidden = true;
        overlay.setAttribute('aria-hidden', 'true');
        const bodyEl = document.getElementById('modalBody');
        if (bodyEl) bodyEl.textContent = '';
      });
    }
  },

  async copyText(text) {
    const value = String(text || '');
    if (!value) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch {
      await this.showModal({
        title: 'Contacto',
        body: value,
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  }
};

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Build wa.me link when contact looks like a phone number. */
function whatsappHref(contact) {
  if (!contact) return null;
  const digits = String(contact).replace(/\D/g, '');
  if (digits.length < 8) return null;
  let n = digits;
  if (n.startsWith('0') && n.length === 9) n = '244' + n.slice(1);
  else if (n.length === 9) n = '244' + n;
  if (n.length < 11 || n.length > 15) return null;
  return `https://wa.me/${n}`;
}

function adminCopyBtn(value) {
  if (!value) return '';
  const safe = escapeHtml(value).replace(/'/g, '&#39;');
  return `<button type="button" class="btn btn-secondary" style="padding:0.15rem 0.45rem;font-size:0.7rem;margin-left:0.35rem;"
    onclick="navigator.clipboard.writeText('${safe}').catch(()=>{})">Copiar</button>`;
}

function adminContactBlock(it) {
  const rows = [];
  if (it.finder_contact) {
    const wa = whatsappHref(it.finder_whatsapp || it.finder_contact);
    rows.push(`<div>Encontrador: <strong>${escapeHtml(it.finder_contact)}</strong>${adminCopyBtn(it.finder_contact)}
      ${wa ? ` · <a href="${wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}</div>`);
  }
  if (it.finder_whatsapp && it.finder_whatsapp !== it.finder_contact) {
    const wa = whatsappHref(it.finder_whatsapp);
    rows.push(`<div>WhatsApp: <strong>${escapeHtml(it.finder_whatsapp)}</strong>${adminCopyBtn(it.finder_whatsapp)}
      ${wa ? ` · <a href="${wa}" target="_blank" rel="noopener noreferrer">Abrir</a>` : ''}</div>`);
  }
  if (it.holder_contact) {
    const wa = whatsappHref(it.holder_contact);
    rows.push(`<div>Guarda (local): <strong>${escapeHtml(it.holder_contact)}</strong>${adminCopyBtn(it.holder_contact)}
      ${wa ? ` · <a href="${wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}</div>`);
  }
  if (it.zone) {
    rows.push(`<div class="admin-meta-row"><span class="admin-meta-label">Onde foi encontrado</span><span class="admin-meta-value">${escapeHtml(it.zone)}</span></div>`);
  }
  if (it.municipio) {
    rows.push(`<div class="admin-meta-row"><span class="admin-meta-label">Município</span><span class="admin-meta-value">${escapeHtml(it.municipio)}</span></div>`);
  }
  if (it.partner_name) {
    rows.push(`<div class="admin-meta-row"><span class="admin-meta-label">Posto</span><span class="admin-meta-value">${escapeHtml(it.partner_name)}</span></div>`);
  }
  if (it.modelo) {
    rows.push(`<div class="admin-meta-row"><span class="admin-meta-label">Modelo</span><span class="admin-meta-value">${escapeHtml(it.modelo)}</span></div>`);
  }
  if (it.deixei) {
    rows.push(`<div class="admin-meta-row"><span class="admin-meta-label">Onde foi deixado</span><span class="admin-meta-value">${escapeHtml(it.deixei)}</span></div>`);
  }
  const qs = Array.isArray(it.validation_questions) ? it.validation_questions : [];
  if (qs.length) {
    rows.push(`<div style="color:var(--color-gray-500);">Validação: ${qs.map((q) => escapeHtml(q)).join(' · ')}</div>`);
  }
  if (!rows.length) return '';
  return `<div style="font-size:0.82rem;margin-top:0.35rem;line-height:1.45;">${rows.join('')}</div>`;
}

/** Only allow https image URLs; prefer Cloudinary hosts used by this project. */
function safePhotoThumbs(urls) {
  const list = Array.isArray(urls) ? urls : [];
  const safe = list.filter((u) => {
    if (typeof u !== 'string' || !u.startsWith('https://')) return false;
    try {
      const host = new URL(u).hostname;
      return host === 'res.cloudinary.com' || host.endsWith('.cloudinary.com');
    } catch {
      return false;
    }
  });
  if (!safe.length) return '';
  return `<div class="item-photo-row">${safe
    .map((u) => {
      const src = u.replace(/"/g, '');
      return `<button type="button" class="item-photo-link" style="border:none;background:none;padding:0;cursor:zoom-in;"
          onclick="AdminApp.openPhotoLightbox('${src.replace(/'/g, "\\'")}')"
          aria-label="Ver foto em tamanho completo">
          <img class="item-photo-thumb" src="${src}" alt="" loading="lazy" width="96" height="96" />
        </button>`;
    })
    .join('')}</div>`;
}

document.addEventListener('DOMContentLoaded', () => AdminApp.init());
window.AdminApp = AdminApp;
