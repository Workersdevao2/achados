/**
 * Achados AO – Agentes de Cidadania (public register + directory + agent panel)
 */
const API_BASE = window.ACHADOS_API_BASE || 'https://achados-api.dioboss15.workers.dev';
const AGENT_SESSION_KEY = 'achados_agent_session';

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function roleLabel(role) {
  return (window.ACHADOS_GEO && window.ACHADOS_GEO.roleLabel(role)) || 'Agente de Cidadania';
}

const AgentsApp = {
  session: null,

  initVoluntariado() {
    this._fillProvinceSelects();
    document.getElementById('agentProvince')?.addEventListener('change', (e) => {
      this._fillMunicipioSelect(e.target.value, 'agentMunicipio');
    });
    document.getElementById('dirProvince')?.addEventListener('change', (e) => {
      this._fillMunicipioSelect(e.target.value, 'dirMunicipio', true);
      this.loadDirectory();
    });
    document.getElementById('dirMunicipio')?.addEventListener('change', () => this.loadDirectory());
    document.getElementById('agentRegisterForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.register();
    });
    document.getElementById('btnShowRegister')?.addEventListener('click', () => {
      const el = document.getElementById('registerSection');
      if (el) {
        el.hidden = false;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    this.loadDirectory();
  },

  initAgentePanel() {
    this.session = sessionStorage.getItem(AGENT_SESSION_KEY);
    const loginView = document.getElementById('agentLoginView');
    const panelView = document.getElementById('agentPanelView');
    document.getElementById('agentLoginForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.login();
    });
    document.getElementById('agentLogoutBtn')?.addEventListener('click', () => this.logout());
    if (this.session) {
      this.me().then((ok) => {
        if (ok) {
          if (loginView) loginView.style.display = 'none';
          if (panelView) panelView.style.display = 'block';
        } else {
          sessionStorage.removeItem(AGENT_SESSION_KEY);
          this.session = null;
        }
      });
    }
  },

  _fillProvinceSelects() {
    const geo = window.ACHADOS_GEO;
    if (!geo) return;
    ['agentProvince', 'dirProvince'].forEach((id) => {
      const sel = document.getElementById(id);
      if (!sel) return;
      const first = sel.querySelector('option[value=""]');
      sel.innerHTML = '';
      if (first || id === 'dirProvince') {
        const o = document.createElement('option');
        o.value = '';
        o.textContent = id === 'dirProvince' ? 'Todas as províncias' : 'Seleccione a província…';
        sel.appendChild(o);
      }
      geo.provinces.forEach((p) => {
        const o = document.createElement('option');
        o.value = p;
        o.textContent = p;
        sel.appendChild(o);
      });
    });
  },

  _fillMunicipioSelect(province, selectId, allowEmpty) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    const geo = window.ACHADOS_GEO;
    const list = (geo && geo.municipalities[province]) || [];
    sel.innerHTML = '';
    const o0 = document.createElement('option');
    o0.value = '';
    o0.textContent = allowEmpty ? 'Todos os municípios' : 'Seleccione o município…';
    sel.appendChild(o0);
    list.forEach((m) => {
      const o = document.createElement('option');
      o.value = m;
      o.textContent = m;
      sel.appendChild(o);
    });
  },

  async register() {
    const form = document.getElementById('agentRegisterForm');
    const msg = document.getElementById('registerMsg');
    const btn = form?.querySelector('[type="submit"]');
    if (!form || !msg) return;

    const payload = {
      full_name: form.full_name.value.trim(),
      username: form.username.value.trim(),
      email: form.email.value.trim(),
      phone: form.phone.value.trim(),
      province: form.province.value.trim(),
      municipio: form.municipio.value.trim(),
      zona: form.zona.value.trim(),
      motivation: form.motivation.value.trim(),
      password: form.password.value,
      website: form.website?.value || ''
    };

    msg.className = 'alert';
    msg.hidden = true;
    if (btn) btn.disabled = true;

    try {
      const res = await fetch(`${API_BASE}/agents/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Não foi possível registar.');
      msg.className = 'alert alert-success';
      msg.textContent = data.message || 'Pedido enviado. Aguarde aprovação.';
      msg.hidden = false;
      form.reset();
      this._fillMunicipioSelect('', 'agentMunicipio');
    } catch (err) {
      msg.className = 'alert alert-danger';
      msg.textContent = err.message || 'Erro de rede.';
      msg.hidden = false;
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  async loadDirectory() {
    const box = document.getElementById('directoryList');
    if (!box) return;
    const province = document.getElementById('dirProvince')?.value || '';
    const municipio = document.getElementById('dirMunicipio')?.value || '';
    box.innerHTML = `<div class="state-box"><div class="spinner"></div><p>A carregar agentes…</p></div>`;

    try {
      const qs = new URLSearchParams();
      if (province) qs.set('province', province);
      if (municipio) qs.set('municipio', municipio);
      const res = await fetch(`${API_BASE}/agents/public?${qs.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao carregar.');
      const agents = data.agents || [];
      if (!agents.length) {
        box.innerHTML = `<div class="state-box"><p>Ainda não há Agentes de Cidadania activos${province ? ' nesta zona' : ''}. Seja o primeiro a candidatar-se.</p></div>`;
        return;
      }

      // Group by province → municipio
      const byProv = {};
      agents.forEach((a) => {
        const p = a.province || '—';
        const m = a.municipio || '—';
        if (!byProv[p]) byProv[p] = {};
        if (!byProv[p][m]) byProv[p][m] = [];
        byProv[p][m].push(a);
      });

      let html = '';
      Object.keys(byProv).sort().forEach((p) => {
        html += `<section class="agent-prov-block"><h3 class="agent-prov-title">${escapeHtml(p)}</h3>`;
        Object.keys(byProv[p]).sort().forEach((m) => {
          html += `<h4 class="agent-mun-title">${escapeHtml(m)}</h4><div class="agent-grid">`;
          byProv[p][m].forEach((a) => {
            const photo = a.photo_url
              ? `<img src="${escapeHtml(a.photo_url)}" alt="" class="agent-photo" loading="lazy" />`
              : `<div class="agent-photo agent-photo--placeholder" aria-hidden="true"><span class="agent-photo-icon">AC</span></div>`;
            html += `
              <article class="agent-card">
                ${photo}
                <div class="agent-card-body">
                  <strong class="agent-name">${escapeHtml(a.full_name)}</strong>
                  <div class="agent-role">${escapeHtml(roleLabel(a.role))}</div>
                  ${a.credential_number ? `<div class="agent-cred">N.º ${escapeHtml(a.credential_number)}</div>` : ''}
                  ${a.zona ? `<div class="agent-zona">${escapeHtml(a.zona)}</div>` : ''}
                </div>
              </article>`;
          });
          html += `</div>`;
        });
        html += `</section>`;
      });
      box.innerHTML = html;
    } catch (err) {
      box.innerHTML = `<div class="alert alert-danger">${escapeHtml(err.message)}</div>`;
    }
  },

  async login() {
    const form = document.getElementById('agentLoginForm');
    const msg = document.getElementById('loginMsg');
    if (!form) return;
    const identifier = form.identifier.value.trim();
    const password = form.password.value;
    if (msg) { msg.hidden = true; }
    try {
      const res = await fetch(`${API_BASE}/agents/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha no login.');
      this.session = data.session;
      sessionStorage.setItem(AGENT_SESSION_KEY, this.session);
      document.getElementById('agentLoginView').style.display = 'none';
      document.getElementById('agentPanelView').style.display = 'block';
      this.renderProfile(data.agent);
    } catch (err) {
      if (msg) {
        msg.className = 'alert alert-danger';
        msg.textContent = err.message;
        msg.hidden = false;
      }
    }
  },

  async me() {
    try {
      const res = await fetch(`${API_BASE}/agents/me`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return false;
      this.renderProfile(data.agent);
      return true;
    } catch {
      return false;
    }
  },

  renderProfile(agent) {
    const el = document.getElementById('agentProfile');
    if (!el || !agent) return;
    el.innerHTML = `
      <div class="form-card">
        <h2 style="font-size:1.15rem;margin-bottom:0.75rem;">O meu perfil</h2>
        <div class="meta-row"><span class="meta-label">Nome</span><span class="meta-value">${escapeHtml(agent.full_name)}</span></div>
        <div class="meta-row"><span class="meta-label">Papel</span><span class="meta-value">${escapeHtml(roleLabel(agent.role))}</span></div>
        <div class="meta-row"><span class="meta-label">Província</span><span class="meta-value">${escapeHtml(agent.province)}</span></div>
        <div class="meta-row"><span class="meta-label">Município</span><span class="meta-value">${escapeHtml(agent.municipio)}</span></div>
        ${agent.zona ? `<div class="meta-row"><span class="meta-label">Zona</span><span class="meta-value">${escapeHtml(agent.zona)}</span></div>` : ''}
        <div class="meta-row"><span class="meta-label">Credenciamento</span><span class="meta-value">${escapeHtml(agent.credential_number || 'Atribuído pela equipa após formação')}</span></div>
        <div class="meta-row"><span class="meta-label">Username</span><span class="meta-value">${escapeHtml(agent.username)}</span></div>
        <div class="meta-row"><span class="meta-label">Email</span><span class="meta-value">${escapeHtml(agent.email)}</span></div>
        <div class="meta-row"><span class="meta-label">Telefone</span><span class="meta-value">${escapeHtml(agent.phone)}</span></div>
        <p style="margin-top:1rem;font-size:0.9rem;color:var(--color-gray-500);">
          Identificação oficial (colete, boné, passe com QR) é entregue após formação e aprovação.
        </p>
      </div>`;
  },

  async logout() {
    try {
      await fetch(`${API_BASE}/agents/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: this.session })
      });
    } catch (_) { /* ignore */ }
    sessionStorage.removeItem(AGENT_SESSION_KEY);
    this.session = null;
    location.reload();
  }
};

window.AgentsApp = AgentsApp;
