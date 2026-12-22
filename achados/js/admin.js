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

    document.querySelectorAll('.admin-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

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
  },

  showDashboard() {
    document.getElementById('loginView').style.display = 'none';
    document.getElementById('dashboardView').style.display = 'flex';
    document.body.classList.add('admin-open');
  },

  switchTab(tab) {
    document.querySelectorAll('.admin-nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.getElementById('tabItems').style.display = tab === 'items' ? 'block' : 'none';
    document.getElementById('tabClaims').style.display = tab === 'claims' ? 'block' : 'none';
    document.getElementById('tabPartners').style.display = tab === 'partners' ? 'block' : 'none';
    const tabPoints = document.getElementById('tabPoints');
    if (tabPoints) tabPoints.style.display = tab === 'points' ? 'block' : 'none';
    const tabDonations = document.getElementById('tabDonations');
    if (tabDonations) tabDonations.style.display = tab === 'donations' ? 'block' : 'none';
    if (tab === 'partners') this.loadPartners();
    if (tab === 'items') this.loadItems();
    if (tab === 'claims') this.loadClaims();
    if (tab === 'points') this.loadPoints();
    if (tab === 'donations') this.loadDonations();
  },

  async loadCounts() {
    if (!this.session) return;
    try {
      const data = await this.api({ action: 'counts', session: this.session });
      const map = {
        items: data.items ?? 0,
        claims: data.claims ?? 0,
        partners: data.partners ?? 0,
        donations: data.donations ?? 0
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

    try {
      const data = await this.api({
        action: 'list_items',
        session: this.session,
        data: { status, include_deleted: includeDeleted }
      });
      const items = data.items || [];
      if (items.length === 0) {
        list.innerHTML = `<div class="state-box"><div class="icon">📭</div><p>Nenhum item encontrado.</p></div>`;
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
        const actions = isDeleted
          ? `<p style="font-size:0.8rem;color:var(--color-gray-500);margin:0;">Eliminado em ${it.deleted_at ? new Date(it.deleted_at + 'Z').toLocaleString('pt-AO') : '—'}</p>`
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
                  · ${escapeHtml(it.zone || '')}, ${escapeHtml(it.municipio || '')}
                  · ${escapeHtml(it.partner_name || '—')}
                </div>
                ${peopleInfo}
                ${holdInfo}
                <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                  Criado: ${it.created_at ? new Date(it.created_at + 'Z').toLocaleString('pt-AO') : '—'}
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
      list.innerHTML = rows.map((d) => `
        <div class="partner-item">
          <strong>${escapeHtml(d.public_code || '—')}</strong>
          <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
            ${escapeHtml(d.contact || 'sem contacto')} · ${escapeHtml(d.amount_note || '—')}
          </div>
          <div style="font-size:0.8rem;color:var(--color-gray-500);">${d.created_at ? new Date(d.created_at + 'Z').toLocaleString('pt-AO') : ''}</div>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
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
                Token: <code>${escapeHtml(p.token_hint || '—')}</code>
                · ${p.token_hashed ? 'hash' : (p.api_token_hash ? 'legado' : 'sem token')}
                ${p.applied_at ? ' · pedido ' + escapeHtml(p.applied_at) : ''}
              </div>
            </div>
            <span class="badge ${statusBadge}">${escapeHtml(p.status)}</span>
          </div>
          <div class="actions" style="margin-top:0.6rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
            ${isPending ? `
              <button class="btn btn-success" type="button" onclick="AdminApp.approvePartner('${escapeHtml(p.id)}', '${escapeHtml(p.name || '')}')">
                Aprovar
              </button>
              <button class="btn btn-secondary" type="button" onclick="AdminApp.rejectPartner('${escapeHtml(p.id)}', '${escapeHtml(p.name || '')}')">
                Rejeitar
              </button>
            ` : `
              <button class="btn btn-secondary" type="button" onclick="AdminApp.rotatePartnerToken('${escapeHtml(p.id)}', '${escapeHtml(p.name || '')}')">
                Rodar token
              </button>
            `}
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
      body: `Aprovar “${partnerName || partnerId}”? Será gerado um token de acesso (mostre-o uma vez).`,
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
      const token = data.token || '';
      await this.showModal({
        title: 'Aprovado — copie o token agora',
        body: token
          ? `Envie este token ao responsável (ex.: WhatsApp). Não será mostrado outra vez:\n\n${token}`
          : 'Parceiro aprovado, mas o token não veio na resposta.',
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

      list.innerHTML = entries.map((e) => `
        <div class="partner-item">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>+${escapeHtml(String(e.points))} pts</strong>
              <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                <code>${escapeHtml(e.public_code || '—')}</code>
                · contacto: <code>${escapeHtml(e.finder_contact_hint || '—')}</code>
                · ${escapeHtml(e.partner_name || e.partner_id || '—')}
              </div>
              <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                ${e.created_at ? new Date(e.created_at + 'Z').toLocaleString('pt-AO') : '—'}
                · ${escapeHtml(e.reason || 'confirm_receipt')}
              </div>
            </div>
          </div>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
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

    try {
      const data = await this.api({
        action: 'list_claims',
        session: this.session,
        data: { status }
      });
      const claims = data.claims || [];
      if (claims.length === 0) {
        list.innerHTML = `<div class="state-box"><div class="icon">📭</div><p>Nenhuma reclamação.</p></div>`;
        return;
      }

      list.innerHTML = claims.map((c) => {
        const pairs = (c.validation_questions || []).map((q, i) =>
          `<div style="font-size:0.85rem;margin-top:0.25rem;"><strong>${escapeHtml(q)}</strong> → ${escapeHtml((c.answers || [])[i] || '—')}</div>`
        ).join('');
        const canAct = c.status === 'pendente' || c.status === 'em_analise';
        return `
          <div class="partner-item">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(c.description_public || c.category)}</strong>
                <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                  <code>${escapeHtml(c.public_code)}</code>
                  · ${escapeHtml(c.partner_name || '—')}
                  · Contacto: ${escapeHtml(c.claimant_contact)}
                </div>
                <div style="font-size:0.8rem;color:var(--color-gray-500);">Item: ${escapeHtml(c.item_status || '')}</div>
                ${pairs || '<div style="font-size:0.85rem;margin-top:0.25rem;color:var(--color-gray-500);">Sem perguntas</div>'}
                ${c.partner_note ? `<div style="font-size:0.8rem;margin-top:0.35rem;">Nota: ${escapeHtml(c.partner_note)}</div>` : ''}
              </div>
              <span class="badge ${c.status === 'aceite' ? 'badge-recebido' : c.status === 'rejeitado' ? 'badge-encerrado' : 'badge-validacao'}">${escapeHtml(c.status)}</span>
            </div>
            ${canAct ? `
              <div class="actions" style="flex-wrap:wrap;">
                <button class="btn btn-success" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="AdminApp.respondClaim('${escapeHtml(c.id)}','aceite')">Aceitar</button>
                <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="AdminApp.respondClaim('${escapeHtml(c.id)}','em_analise')">Em análise</button>
                <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="AdminApp.respondClaim('${escapeHtml(c.id)}','rejeitado')">Rejeitar</button>
              </div>
            ` : ''}
          </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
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

  showModal({ title, body, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', showCancel = true }) {
    return new Promise((resolve) => {
      this._modalResolver = resolve;
      const overlay = document.getElementById('appModal');
      document.getElementById('modalTitle').textContent = title;
      document.getElementById('modalBody').textContent = body;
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
    overlay.hidden = true;
    overlay.setAttribute('aria-hidden', 'true');
    const resolver = this._modalResolver;
    this._modalResolver = null;
    if (resolver) resolver(confirmed);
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
    .map(
      (u) =>
        `<a href="${u.replace(/"/g, '')}" target="_blank" rel="noopener noreferrer" class="item-photo-link">
          <img class="item-photo-thumb" src="${u.replace(/"/g, '')}" alt="" loading="lazy" width="96" height="96" />
        </a>`
    )
    .join('')}</div>`;
}

document.addEventListener('DOMContentLoaded', () => AdminApp.init());
window.AdminApp = AdminApp;
