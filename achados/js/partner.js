/**
 * Achados AO – Partner portal
 * Session id in sessionStorage only. Password never stored.
 */

const API_BASE = window.ACHADOS_API_BASE || 'https://achados-api.dioboss15.workers.dev';

const PartnerApp = {
  session: null,
  partner: null,
  _itemsById: {},
  _modalResolver: null,
  _modalMode: 'confirm', // 'confirm' | 'questions'

  init() {
    this.session = sessionStorage.getItem('achados_partner_session');
    if (this.session) {
      this.showDashboard();
      this.loadItems();
      this.refreshMe();
    } else {
      this.showLogin();
    }

    document.getElementById('partnerLoginForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.login();
    });

    document.getElementById('logoutBtn')?.addEventListener('click', () => this.logout());
    document.getElementById('changePasswordBtn')?.addEventListener('click', () => this.changePassword());

    document.querySelectorAll('#partnerTabs .admin-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });

    // Modal wiring (once)
    document.getElementById('modalCancel')?.addEventListener('click', () => this._closeModal(false));
    document.getElementById('modalConfirm')?.addEventListener('click', () => this._closeModal(true));
    document.getElementById('appModal')?.addEventListener('click', (e) => {
      if (e.target.id === 'appModal') this._closeModal(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this._modalResolver) this._closeModal(false);
    });
  },

  switchTab(tab) {
    document.querySelectorAll('#partnerTabs .admin-nav-item').forEach((b) =>
      b.classList.toggle('active', b.dataset.tab === tab)
    );
    document.getElementById('tabItems').style.display = tab === 'items' ? 'block' : 'none';
    document.getElementById('tabClaims').style.display = tab === 'claims' ? 'block' : 'none';
    if (tab === 'claims') this.loadClaims();
    if (tab === 'items') this.loadItems();
    if (window.matchMedia('(max-width: 768px)').matches) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      const main = document.querySelector('.admin-main');
      if (main) main.scrollTop = 0;
    }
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
    // Restore labels from memory or sessionStorage
    if (this.partner) {
      this._setPartnerLabels(this.partner);
    } else {
      this._setPartnerLabels({
        name: sessionStorage.getItem('achados_partner_name') || 'Posto',
        municipio: ''
      });
    }
  },

  _setPartnerLabels(partner) {
    const name = (partner && partner.name) || 'Posto parceiro';
    const meta = (partner && partner.municipio) || '';
    const sideName = document.getElementById('partnerName');
    const sideMeta = document.getElementById('partnerMeta');
    const mainName = document.getElementById('partnerNameMain');
    const mainMeta = document.getElementById('partnerMetaMain');
    if (sideName) sideName.textContent = name;
    if (sideMeta) sideMeta.textContent = meta;
    if (mainName) mainName.textContent = name;
    if (mainMeta) mainMeta.textContent = meta;
  },

  async login() {
    const idInput = document.getElementById('identifier') || document.getElementById('token');
    const pwInput = document.getElementById('password');
    const msg = document.getElementById('loginMessage');
    const btn = document.getElementById('loginBtn');
    const identifier = (idInput?.value || '').trim();
    const password = (pwInput?.value != null ? pwInput.value : '');

    // Password login: identifier + password. (Legacy token-only forms: identifier field only.)
    if (!identifier || (pwInput && !password)) {
      if (msg) msg.innerHTML = `<div class="alert alert-danger">Introduza username/email e palavra-passe.</div>`;
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'A entrar...';
    }
    if (msg) msg.innerHTML = '';

    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', identifier, password })
      });
      let data = {};
      try { data = await res.json(); } catch (_) { /* empty body */ }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || ('Erro HTTP ' + res.status));
      }
      if (!data.session) {
        throw new Error('Resposta sem sessão. Actualize a página (Ctrl+Shift+R) e tente de novo.');
      }

      this.session = data.session;
      this.partner = data.partner;
      sessionStorage.setItem('achados_partner_session', data.session);
      if (data.partner) {
        sessionStorage.setItem('achados_partner_name', data.partner.name || '');
      }

      this.showDashboard();
      this._setPartnerLabels(data.partner);
      this.loadItems();
    } catch (err) {
      console.error('partner login', err);
      if (msg) {
        msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message || 'Falha no login')}</div>`;
      } else {
        alert(err.message || 'Falha no login');
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Entrar';
      }
    }
  },

  async refreshMe() {
    if (!this.session) return;
    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session, action: 'me' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        this.logout();
        return;
      }
      this.partner = data.partner;
      this._setPartnerLabels(data.partner);
    } catch (_) {
      /* keep cached labels */
    }
  },

  async logout() {
    try {
      if (this.session) {
        await fetch(`${API_BASE}/partner/data`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session: this.session, action: 'logout' })
        });
      }
    } catch (_) { /* ignore */ }
    sessionStorage.removeItem('achados_partner_session');
    sessionStorage.removeItem('achados_partner_name');
    this.session = null;
    this.partner = null;
    this.showLogin();
    const id = document.getElementById('identifier');
    const pw = document.getElementById('password');
    if (id) id.value = '';
    if (pw) pw.value = '';
  },

  async changePassword() {
    const current = window.prompt('Palavra-passe actual:');
    if (current == null) return;
    const next = window.prompt('Nova palavra-passe (mín. 6 caracteres):');
    if (next == null) return;
    if (next.length < 6) {
      await this.showModal({ title: 'Erro', body: 'A nova palavra-passe deve ter pelo menos 6 caracteres.', confirmLabel: 'OK', showCancel: false });
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.session,
          action: 'change_password',
          data: { current_password: current, new_password: next }
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Não foi possível alterar.');
      await this.showModal({ title: 'Sucesso', body: 'Palavra-passe actualizada.', confirmLabel: 'OK', showCancel: false });
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message || 'Erro', confirmLabel: 'OK', showCancel: false });
    }
  },

  async loadItems() {
    const list = document.getElementById('itemsList');
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;

    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session, action: 'list_items' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro ao carregar');

      const items = data.items || [];
      this._itemsById = {};
      items.forEach((it) => {
        if (it?.id) this._itemsById[it.id] = it;
      });
      if (items.length === 0) {
        list.innerHTML = `
          <div class="state-box">
            <div class="icon">${window.AchadosIcons ? AchadosIcons.svg('empty') : ''}</div>
            <p>Nenhum objecto pendente neste posto de momento.</p>
          </div>`;
        return;
      }

      list.innerHTML = items.map(it => {
        const qs = (it.validation_questions || []).join(' · ') || '-';
        const badgeCls =
          it.status === 'Entrega pendente' ? 'badge-pendente' :
          it.status === 'Em validação' ? 'badge-validacao' :
          it.status === 'Devolvido' ? 'badge-devolvido' : 'badge-recebido';
        const photos = safePhotoThumbs(it.photo_urls);
        const pd = it.private_data || {};
        const peopleInfo = it.is_people
          ? `<div style="font-size:0.85rem;margin-top:0.25rem;color:#7f1d1d;">
               ${escapeHtml([pd.first_name, pd.last_name].filter(Boolean).join(' '))}
               ${pd.nickname ? ' (“' + escapeHtml(pd.nickname) + '”)' : ''}
               ${pd.approx_age ? ' · ' + escapeHtml(pd.approx_age) : ''}
             </div>`
          : '';
        const holdInfo = it.hold_until
          ? `<div style="font-size:0.8rem;margin-top:0.25rem;color:${it.hold_active ? '#b45309' : '#047857'};">
               Hold até: ${escapeHtml(it.hold_until)}${it.hold_active ? ' (activo)' : ' (expirado)'}
             </div>`
          : '';
        const priority = it.is_priority
          ? '<span class="badge" style="background:#b91c1c;color:#fff;font-size:0.7rem;">Prioridade – Criança</span>'
          : '';
        let actions = '';
        if (it.status === 'Entrega pendente') {
          actions = `<div class="actions">
              <button class="btn btn-success" onclick="PartnerApp.confirmReceipt('${escapeHtml(it.id)}')">
                Confirmar recepção física
              </button>
            </div>`;
        } else if (it.status !== 'Devolvido' && it.status !== 'Encerrado') {
          actions = `<div class="actions" style="flex-wrap:wrap;">
              <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                onclick="PartnerApp.editQuestions('${escapeHtml(it.id)}')">Editar perguntas</button>
              ${it.hold_active ? `<button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                onclick="PartnerApp.releaseHold('${escapeHtml(it.id)}')">Libertar hold</button>` : ''}
              <button class="btn btn-success" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                onclick="PartnerApp.confirmReturn('${escapeHtml(it.id)}')">Confirmar devolução</button>
            </div>`;
        }
        return `
        <div class="partner-item" data-id="${escapeHtml(it.id)}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>${escapeHtml(it.description_public || it.category)}</strong> ${priority}
              <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                <div class="admin-meta-row"><span class="admin-meta-label">Código</span><span class="admin-meta-value"><code>${escapeHtml(it.public_code)}</code></span></div>
                ${it.zone ? `<div class="admin-meta-row"><span class="admin-meta-label">Onde foi encontrado</span><span class="admin-meta-value">${escapeHtml(it.zone)}</span></div>` : ''}
                ${it.municipio ? `<div class="admin-meta-row"><span class="admin-meta-label">Município</span><span class="admin-meta-value">${escapeHtml(it.municipio)}</span></div>` : ''}
              </div>
              ${peopleInfo}
              <div style="font-size:0.8rem;color:var(--color-gray-500);margin-top:0.2rem;">
                Perguntas: ${escapeHtml(qs)}
              </div>
              ${holdInfo}
              ${photos}
            </div>
            <span class="badge ${badgeCls}">${escapeHtml(it.status)}</span>
          </div>
          ${it.status !== 'Entrega pendente' && it.received_at ? `
            <p style="font-size:0.85rem;color:var(--color-success);margin-top:0.5rem;">
              Recebido em ${new Date(it.received_at + (String(it.received_at).endsWith('Z') ? '' : 'Z')).toLocaleString('pt-AO')}
            </p>` : ''}
          ${actions}
        </div>`;
      }).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async loadClaims() {
    const list = document.getElementById('claimsList');
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>`;

    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session, action: 'list_claims' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro ao carregar');

      const claims = data.claims || [];
      if (claims.length === 0) {
        list.innerHTML = `<div class="state-box"><div class="icon">${window.AchadosIcons ? AchadosIcons.svg('empty') : ''}</div><p>Nenhuma reclamação neste posto.</p></div>`;
        return;
      }

      list.innerHTML = claims.map((c) => {
        const pairs = (c.validation_questions || []).map((q, i) =>
          `<div style="font-size:0.85rem;margin-top:0.25rem;"><strong>${escapeHtml(q)}</strong> → ${escapeHtml((c.answers || [])[i] || '-')}</div>`
        ).join('');
        const canAct = c.status === 'pendente' || c.status === 'em_analise';
        return `
          <div class="partner-item">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;flex-wrap:wrap;">
              <div>
                <strong>${escapeHtml(c.description_public || c.category)}</strong>
                <div style="font-size:0.85rem;color:var(--color-gray-500);margin-top:0.25rem;">
                  <code>${escapeHtml(c.public_code)}</code> · Contacto: ${escapeHtml(c.claimant_contact)}
                </div>
                ${pairs || '<div style="font-size:0.85rem;margin-top:0.25rem;color:var(--color-gray-500);">Sem perguntas</div>'}
                ${c.partner_note ? `<div style="font-size:0.8rem;margin-top:0.35rem;">Nota: ${escapeHtml(c.partner_note)}</div>` : ''}
              </div>
              <span class="badge ${c.status === 'aceite' ? 'badge-recebido' : c.status === 'rejeitado' ? 'badge-encerrado' : 'badge-validacao'}">${escapeHtml(c.status)}</span>
            </div>
            ${canAct ? `
              <div class="actions" style="flex-wrap:wrap;">
                <button class="btn btn-success" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="PartnerApp.respondClaim('${escapeHtml(c.id)}','aceite')">Aceitar</button>
                <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="PartnerApp.respondClaim('${escapeHtml(c.id)}','em_analise')">Em análise</button>
                <button class="btn btn-secondary" style="padding:0.4rem 0.9rem;font-size:0.85rem;"
                  onclick="PartnerApp.respondClaim('${escapeHtml(c.id)}','rejeitado')">Rejeitar</button>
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
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.session,
          action: 'respond_claim',
          data: { claim_id: claimId, status }
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Falha');
      this.loadClaims();
    } catch (err) {
      await this.showModal({
        title: 'Erro',
        body: err.message,
        confirmLabel: 'OK',
        showCancel: false
      });
    }
  },

  async editQuestions(itemId) {
    const item = this._itemsById[itemId];
    let draft = Array.isArray(item?.validation_questions) ? item.validation_questions.slice() : [];
    const code = item?.public_code ? ` (${item.public_code})` : '';
    const title = `Perguntas de validação${code}`;

    while (true) {
      const questions = await this.showQuestionsForm({ title, questions: draft });
      if (questions === null) return;
      draft = questions;

      const confirmBtn = document.getElementById('modalConfirm');
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'A guardar...';
      }

      try {
        const res = await fetch(`${API_BASE}/partner/data`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session: this.session,
            action: 'set_questions',
            data: { item_id: itemId, validation_questions: questions }
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Falha ao guardar perguntas');
        this._forceCloseModal();
        this.loadItems();
        return;
      } catch (err) {
        this._showModalError(err.message || 'Erro ao guardar');
        if (confirmBtn) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Guardar';
        }
        // Loop again: form stays / rebuilds with last draft
      }
    }
  },

  /**
   * Form modal: up to 3 validation questions. Resolves to string[] or null if cancelled.
   */
  showQuestionsForm({ title, questions = [] }) {
    return new Promise((resolve) => {
      this._modalMode = 'questions';
      this._modalResolver = resolve;
      const overlay = document.getElementById('appModal');
      const errEl = document.getElementById('modalError');
      const body = document.getElementById('modalBody');
      document.getElementById('modalTitle').textContent = title;
      errEl.hidden = true;
      errEl.textContent = '';

      const q = [questions[0] || '', questions[1] || '', questions[2] || ''];
      body.innerHTML = `
        <p class="modal-hint">Máximo 3 perguntas curtas para o reclamante provar que é o dono. Deixe todas vazias para remover.</p>
        <div class="questions-form">
          <div class="form-group">
            <label for="qInput1">Pergunta 1</label>
            <input type="text" id="qInput1" class="form-control" maxlength="120" autocomplete="off" value="${escapeHtml(q[0])}" placeholder="Ex: Qual a cor da capa?" />
          </div>
          <div class="form-group">
            <label for="qInput2">Pergunta 2 <span class="optional">(opcional)</span></label>
            <input type="text" id="qInput2" class="form-control" maxlength="120" autocomplete="off" value="${escapeHtml(q[1])}" placeholder="Opcional" />
          </div>
          <div class="form-group">
            <label for="qInput3">Pergunta 3 <span class="optional">(opcional)</span></label>
            <input type="text" id="qInput3" class="form-control" maxlength="120" autocomplete="off" value="${escapeHtml(q[2])}" placeholder="Opcional" />
          </div>
        </div>`;

      const confirmBtn = document.getElementById('modalConfirm');
      const cancelBtn = document.getElementById('modalCancel');
      confirmBtn.textContent = 'Guardar';
      confirmBtn.disabled = false;
      cancelBtn.textContent = 'Cancelar';
      cancelBtn.style.display = '';
      overlay.hidden = false;
      overlay.setAttribute('aria-hidden', 'false');
      document.getElementById('qInput1')?.focus();
    });
  },

  /**
   * Promise-based branded modal.
   * @param {{ title: string, body: string, confirmLabel?: string, cancelLabel?: string, showCancel?: boolean }} opts
   * @returns {Promise<boolean>} true if confirmed
   */
  async releaseHold(itemId) {
    const ok = await this.showModal({
      title: 'Libertar hold',
      body: 'Confirma que quer libertar o período de carência de 7 dias para este item?',
      confirmLabel: 'Libertar'
    });
    if (!ok) return;
    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session, action: 'release_hold', data: { item_id: itemId } })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Falha');
      await this.loadItems();
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message, confirmLabel: 'OK', showCancel: false });
    }
  },

  async confirmReturn(itemId) {
    const ok = await this.showModal({
      title: 'Confirmar devolução',
      body: 'Confirma que o objecto / pessoa foi entregue ao legítimo responsável? Isto marca o item como Devolvido.',
      confirmLabel: 'Confirmar devolução'
    });
    if (!ok) return;
    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session, action: 'confirm_return', data: { item_id: itemId } })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Falha');
      await this.loadItems();
      if (data.show_donation_cta) {
        await this.showModal({
          title: 'Devolvido',
          body: 'Item marcado como Devolvido. O reclamante pode agora ver a opção de apoiar o projecto.',
          confirmLabel: 'OK',
          showCancel: false
        });
      }
    } catch (err) {
      await this.showModal({ title: 'Erro', body: err.message, confirmLabel: 'OK', showCancel: false });
    }
  },

  showModal({ title, body, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', showCancel = true }) {
    return new Promise((resolve) => {
      this._modalMode = 'confirm';
      this._modalResolver = resolve;
      const overlay = document.getElementById('appModal');
      const errEl = document.getElementById('modalError');
      const bodyEl = document.getElementById('modalBody');
      const titleEl = document.getElementById('modalTitle');
      if (titleEl) titleEl.textContent = title;
      if (bodyEl) bodyEl.textContent = body;
      if (errEl) {
        errEl.hidden = true;
        errEl.textContent = '';
      }
      const confirmBtn = document.getElementById('modalConfirm');
      const cancelBtn = document.getElementById('modalCancel');
      confirmBtn.textContent = confirmLabel;
      confirmBtn.disabled = false;
      cancelBtn.textContent = cancelLabel;
      cancelBtn.style.display = showCancel ? '' : 'none';
      overlay.hidden = false;
      overlay.style.display = '';
      overlay.setAttribute('aria-hidden', 'false');
      if (confirmBtn) confirmBtn.focus();
    });
  },

  _readQuestionsFromForm() {
    return [1, 2, 3]
      .map((i) => (document.getElementById(`qInput${i}`)?.value || '').trim())
      .filter(Boolean)
      .slice(0, 3);
  },

  _forceCloseModal() {
    const overlay = document.getElementById('appModal');
    if (!overlay) return;
    overlay.hidden = true;
    overlay.style.display = 'none';
    overlay.setAttribute('aria-hidden', 'true');
    const bodyEl = document.getElementById('modalBody');
    if (bodyEl) bodyEl.textContent = '';
    const errEl = document.getElementById('modalError');
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }
    this._modalMode = 'confirm';
    this._modalResolver = null;
  },

  _closeModal(confirmed) {
    const overlay = document.getElementById('appModal');
    if (!overlay || overlay.hidden) return;

    if (this._modalMode === 'questions' && confirmed) {
      // Keep modal open; editQuestions handles save + close
      const resolver = this._modalResolver;
      this._modalResolver = null;
      if (resolver) resolver(this._readQuestionsFromForm());
      return;
    }

    const mode = this._modalMode;
    const resolver = this._modalResolver;
    this._forceCloseModal();
    if (resolver) resolver(mode === 'questions' ? null : confirmed);
  },

  _showModalError(message) {
    const errEl = document.getElementById('modalError');
    if (!errEl) {
      console.warn(message);
      return;
    }
    errEl.textContent = message;
    errEl.hidden = false;
  },

  async confirmReceipt(itemId) {
    const confirmed = await this.showModal({
      title: 'Confirmar recepção',
      body: 'Confirma que recebeu fisicamente este objecto no posto? (Pode editar as perguntas de validação a seguir na lista.)',
      confirmLabel: 'Confirmar',
      cancelLabel: 'Cancelar'
    });
    if (!confirmed) return;

    const list = document.getElementById('itemsList');
    const prevHtml = list.innerHTML;
    list.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A confirmar recepção...</p></div>`;

    try {
      const res = await fetch(`${API_BASE}/partner/data`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.session,
          action: 'confirm_receipt',
          data: { item_id: itemId }
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Falha ao confirmar');

      const pts = Number(data.points_awarded) || 0;
      if (pts > 0) {
        await this.showModal({
          title: 'Recepção confirmada',
          body: `Objecto registado como recebido. +${pts} pontos atribuídos ao encontrador.`,
          confirmLabel: 'OK',
          showCancel: false
        });
      }

      this.loadItems();
    } catch (err) {
      list.innerHTML = prevHtml;
      await this.showModal({
        title: 'Não foi possível confirmar',
        body: err.message || 'Ocorreu um erro. Tente novamente.',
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

document.addEventListener('DOMContentLoaded', () => PartnerApp.init());
window.PartnerApp = PartnerApp;
