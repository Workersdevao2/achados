/**
 * Achados AO – User auth + account panel
 * Session in sessionStorage only. Password never stored.
 */
const API_BASE = window.ACHADOS_API_BASE || 'https://achados-api.dioboss15.workers.dev';

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const UserApp = {
  session: null,
  user: null,

  getSession() {
    return sessionStorage.getItem('achados_user_session');
  },

  setSession(s, user) {
    this.session = s;
    this.user = user || null;
    if (s) sessionStorage.setItem('achados_user_session', s);
    else sessionStorage.removeItem('achados_user_session');
    if (user && user.full_name) sessionStorage.setItem('achados_user_name', user.full_name);
  },

  async login() {
    const msg = document.getElementById('loginMessage');
    const btn = document.getElementById('loginBtn');
    const identifier = (document.getElementById('identifier')?.value || '').trim();
    const password = document.getElementById('password')?.value || '';
    if (!identifier || !password) {
      msg.innerHTML = '<div class="alert alert-danger">Preencha os campos.</div>';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'A entrar...';
    msg.innerHTML = '';
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Falha no login');
      this.setSession(data.session, data.user);
      location.href = 'conta.html';
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  },

  async register() {
    const msg = document.getElementById('formMessage');
    const btn = document.getElementById('submitBtn');
    const full_name = (document.getElementById('full_name')?.value || '').trim();
    const username = (document.getElementById('username')?.value || '').trim();
    const email = (document.getElementById('email')?.value || '').trim();
    const phone = (document.getElementById('phone')?.value || '').trim();
    const address = (document.getElementById('address')?.value || '').trim();
    const social = (document.getElementById('social')?.value || '').trim();
    const password = document.getElementById('password')?.value || '';
    const password2 = document.getElementById('password2')?.value || '';
    const website = document.getElementById('website')?.value || '';

    if (password !== password2) {
      msg.innerHTML = '<div class="alert alert-danger">As palavras-passe não coincidem.</div>';
      return;
    }
    if (password.length < 6) {
      msg.innerHTML = '<div class="alert alert-danger">Palavra-passe: mínimo 6 caracteres.</div>';
      return;
    }
    if (!/^[a-zA-Z0-9._]{3,20}$/.test(username)) {
      msg.innerHTML = '<div class="alert alert-danger">Username inválido.</div>';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'A criar...';
    msg.innerHTML = '';
    try {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name, username, email, phone, address, social, password, website })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Não foi possível criar a conta');
      this.setSession(data.session, data.user);
      location.href = 'conta.html';
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = 'Criar conta';
    }
  },

  async forgotPassword() {
    const msg = document.getElementById('formMessage');
    const btn = document.getElementById('submitBtn');
    const role = document.getElementById('role')?.value || 'user';
    const identifier = (document.getElementById('identifier')?.value || '').trim();
    const phone = (document.getElementById('phone')?.value || '').trim();
    const message = (document.getElementById('message')?.value || '').trim();
    const website = document.getElementById('website')?.value || '';
    btn.disabled = true;
    msg.innerHTML = '';
    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, identifier, phone, message, website })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro ao enviar');
      msg.innerHTML = `<div class="alert alert-success">${escapeHtml(data.message || 'Pedido enviado.')}</div>`;
      btn.style.display = 'none';
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
    }
  },

  async logout() {
    const s = this.getSession();
    try {
      if (s) {
        await fetch(`${API_BASE}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session: s })
        });
      }
    } catch (_) {}
    this.setSession(null, null);
    sessionStorage.removeItem('achados_user_name');
    location.href = 'entrar.html';
  },

  async initAccountPage() {
    this.session = this.getSession();
    if (!this.session) {
      location.replace('entrar.html');
      return;
    }
    document.body.classList.add('admin-open');
    document.documentElement.classList.add('admin-open');
    document.getElementById('accountShell').style.display = 'flex';

    try {
      const res = await fetch(`${API_BASE}/auth/me`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error('Sessão inválida');
      this.user = data.user;
      this._fillProfile(data.user);
    } catch (_) {
      this.logout();
      return;
    }

    document.getElementById('logoutBtn')?.addEventListener('click', () => this.logout());
    document.getElementById('profileForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveProfile();
    });
    document.getElementById('changePwBtn')?.addEventListener('click', () => this.changePassword());
    document.querySelectorAll('#accountTabs .admin-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
    });
  },

  _fillProfile(u) {
    document.getElementById('sideName').textContent = u.full_name || u.username || 'Conta';
    document.getElementById('sideMeta').textContent = '@' + (u.username || '');
    document.getElementById('pf_username').value = u.username || '';
    document.getElementById('pf_email').value = u.email || '';
    document.getElementById('pf_full_name').value = u.full_name || '';
    document.getElementById('pf_phone').value = u.phone || '';
    document.getElementById('pf_address').value = u.address || '';
    document.getElementById('pf_social').value = u.social || '';
  },

  switchTab(tab) {
    document.querySelectorAll('#accountTabs .admin-nav-item').forEach((b) =>
      b.classList.toggle('active', b.dataset.tab === tab)
    );
    ['profile', 'items', 'claims', 'points'].forEach((t) => {
      const el = document.getElementById('tab' + t.charAt(0).toUpperCase() + t.slice(1));
      if (el) el.style.display = t === tab ? 'block' : 'none';
    });
    if (tab === 'items') this.loadMyItems();
    if (tab === 'claims') this.loadMyClaims();
    if (tab === 'points') this.loadMyPoints();
  },

  async saveProfile() {
    const msg = document.getElementById('profileMessage');
    const btn = document.getElementById('profileSaveBtn');
    btn.disabled = true;
    msg.innerHTML = '';
    try {
      const res = await fetch(`${API_BASE}/auth/update-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.session,
          full_name: document.getElementById('pf_full_name').value.trim(),
          phone: document.getElementById('pf_phone').value.trim(),
          address: document.getElementById('pf_address').value.trim(),
          social: document.getElementById('pf_social').value.trim()
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro');
      this.user = data.user;
      this._fillProfile(data.user);
      msg.innerHTML = '<div class="alert alert-success">Perfil actualizado.</div>';
    } catch (err) {
      msg.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
    }
  },

  async changePassword() {
    const current = window.prompt('Palavra-passe actual:');
    if (current == null) return;
    const next = window.prompt('Nova palavra-passe (mín. 6):');
    if (next == null) return;
    if (next.length < 6) {
      alert('Mínimo 6 caracteres.');
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session: this.session,
          current_password: current,
          new_password: next
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro');
      alert('Palavra-passe actualizada.');
    } catch (err) {
      alert(err.message || 'Erro');
    }
  },

  async loadMyItems() {
    const list = document.getElementById('myItemsList');
    list.innerHTML = '<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>';
    try {
      const res = await fetch(`${API_BASE}/auth/my-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro');
      const items = data.items || [];
      if (!items.length) {
        list.innerHTML = '<div class="state-box"><p>Ainda não registou itens encontrados.</p></div>';
        return;
      }
      list.innerHTML = items.map((it) => `
        <div class="partner-item" style="margin-bottom:0.75rem;">
          <strong>${escapeHtml(it.public_code)}</strong>
          <span class="badge">${escapeHtml(it.status || '')}</span>
          <p style="margin:0.35rem 0;font-size:0.9rem;">${escapeHtml(it.description_public || '')}</p>
          <small style="color:var(--color-gray-500);">${escapeHtml(it.category || '')} · ${escapeHtml(it.municipio || it.zone || '')}</small>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async loadMyClaims() {
    const list = document.getElementById('myClaimsList');
    list.innerHTML = '<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>';
    try {
      const res = await fetch(`${API_BASE}/auth/my-claims`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro');
      const claims = data.claims || [];
      if (!claims.length) {
        list.innerHTML = '<div class="state-box"><p>Nenhuma reclamação ainda.</p></div>';
        return;
      }
      list.innerHTML = claims.map((c) => `
        <div class="partner-item" style="margin-bottom:0.75rem;">
          <strong>${escapeHtml(c.public_code)}</strong>
          <span class="badge">${escapeHtml(c.status || '')}</span>
          <p style="margin:0.35rem 0;font-size:0.9rem;">${escapeHtml(c.description_public || '')}</p>
          <small style="color:var(--color-gray-500);">Item: ${escapeHtml(c.item_status || '—')}</small>
        </div>
      `).join('');
    } catch (err) {
      list.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async loadMyPoints() {
    const box = document.getElementById('myPointsBox');
    box.innerHTML = '<div class="state-box"><div class="spinner"></div><p>A carregar...</p></div>';
    try {
      const res = await fetch(`${API_BASE}/auth/my-points`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Erro');
      const entries = data.entries || [];
      box.innerHTML = `
        <div class="form-card" style="margin-bottom:1rem;">
          <p style="font-size:1.5rem;font-weight:800;margin:0;">${data.total || 0} <span style="font-size:0.9rem;font-weight:500;">pontos</span></p>
        </div>
        ${entries.length ? entries.map((e) => `
          <div class="partner-item" style="margin-bottom:0.5rem;">
            <strong>+${e.points}</strong> · ${escapeHtml(e.public_code || '')}
            <small style="color:var(--color-gray-500);display:block;">${escapeHtml(e.reason || '')} · ${escapeHtml(e.created_at || '')}</small>
          </div>
        `).join('') : '<div class="state-box"><p>Ainda sem pontos. Confirme a entrega de objectos encontrados para ganhar recompensas.</p></div>'}
      `;
    } catch (err) {
      box.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  }
};

window.UserApp = UserApp;
