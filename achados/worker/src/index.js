/**
 * Achados AO – Cloudflare Worker (Phase 1 + Claims + signed Cloudinary)
 * Routes: /catalog, /submit, /items/public, /items/challenge, /claim, /partner/data,
 *         /partner/register, /admin/data, /cloudinary/sign, /donation-intent, /points/lookup,
 *         /auth/register, /auth/login, /auth/logout, /auth/me, /auth/forgot-password, /auth/change-password,
 *         /agents/register, /agents/login, /agents/logout, /agents/me, /agents/public
 * Phase 3: children/people categories, private_data_json, 7-day hold, donation intent
 * Auth: users + partners login with username|email + password (sessions in D1). Tokens removed.
 * BI ownership challenge: masked public preview + POST /items/challenge (finder contact never public)
 *
 * Secrets (set via wrangler secret put):
 *   - ADMIN_PASSWORD (required for admin)
 *   - CLOUDINARY_API_SECRET (required for signed photo uploads)
 *
 * Bindings (wrangler.toml):
 *   - DB → D1 database (sessions, rate limits, catalog all in D1)
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const ALLOWED_STATUSES = [
  'Entrega pendente',
  'Sem posto parceiro',
  'Ainda com o encontrador',
  'Recebido no posto',
  'Em validação',
  'Devolvido',
  'Encerrado'
];

const CLAIM_STATUSES = ['pendente', 'em_analise', 'aceite', 'rejeitado'];
const CLAIMABLE_ITEM_STATUSES = [
  'Recebido no posto',
  'Em validação',
  'Sem posto parceiro',
  'Ainda com o encontrador'
];
const MAX_ACTIVE_CLAIMS = 3;
const MAX_QUESTIONS = 3;
const POINTS_PER_CONFIRM = 10;
const PEOPLE_CATEGORIES = ['crianca', 'pessoa'];
const HOLD_DAYS = 7;
/** Placeholder external donation link – replace with real ONG account when available */
const DONATION_EXTERNAL_URL = 'https://achados.ao/apoiar.html';
const DONATION_IBAN_HINT = 'Multicaixa Express: entidade 10116 (PayPay África). Contacto: 973 434 122.';

const PARTNER_TYPES = [
  'esquadra', 'bombeiros', 'admin', 'hospital', 'uni', 'centro',
  'loja', 'multicaixa', 'igreja', 'other'
];
/** Max partner registration attempts per IP per 24h (D1 rate_limits) */
const PARTNER_REG_MAX_PER_DAY = 3;
const PARTNER_REG_WINDOW_HOURS = 24;
/** Max public points lookups per IP per hour */
const POINTS_LOOKUP_MAX = 10;
const POINTS_LOOKUP_WINDOW_HOURS = 1;
/** Max BI ownership challenges per IP per hour */
const CHALLENGE_MAX = 20;
const CHALLENGE_WINDOW_HOURS = 1;
/** Auth rate limits */
const AUTH_REG_MAX = 5;
const AUTH_REG_WINDOW_HOURS = 24;
const AUTH_LOGIN_MAX = 20;
const AUTH_LOGIN_WINDOW_HOURS = 1;
const AUTH_FORGOT_MAX = 5;
const AUTH_FORGOT_WINDOW_HOURS = 24;
const USERNAME_RE = /^[a-zA-Z0-9._]{3,20}$/;
const MIN_PASSWORD_LEN = 6;
const AGENT_ROLES = ['nacional', 'provincial', 'municipal', 'agente'];
const AGENT_REG_MAX = 5;
const AGENT_REG_WINDOW_HOURS = 24;
/** Categories that use masked public preview + ownership challenge */
const CHALLENGE_CATEGORIES = ['bi', 'passaporte', 'carta', 'cartoes', 'docs'];
/** Photo-ID categories: public photos are face-crop only */
const FACE_CROP_CATEGORIES = ['bi', 'passaporte', 'carta'];

/**
 * Light typo / alias groups for public keyword search (AND of tokens).
 * Tokens that appear in the same group are treated as equivalent.
 */
const SEARCH_TOKEN_GROUPS = [
  ['identidade', 'indentidade', 'identidae', 'identidad', 'identid'],
  ['bilhete', 'bilhet', 'bilhetede'],
  ['passaporte', 'pasaporte', 'passport', 'passaorte'],
  ['carta', 'conducao', 'condução'],
  ['cartao', 'cartão', 'cartoes', 'cartões', 'multicaixa'],
  ['documento', 'documentos', 'doc', 'docs'],
  ['crianca', 'criança', 'criancas', 'crianças', 'menor'],
  ['pessoa', 'pessoas', 'individuo', 'indivíduo']
];

/** Keyword tokens that also imply an item category filter (OR with field match). */
const SEARCH_CATEGORY_ALIASES = {
  bi: ['bi', 'bilhete', 'identidade', 'indentidade', 'identidae', 'identidad', 'identid'],
  passaporte: ['passaporte', 'pasaporte', 'passport', 'passaorte'],
  carta: ['carta', 'conducao', 'condução'],
  cartoes: ['cartao', 'cartão', 'cartoes', 'cartões', 'multicaixa'],
  docs: ['documento', 'documentos', 'doc', 'docs', 'diploma', 'certificado'],
  crianca: ['crianca', 'criança', 'criancas', 'crianças', 'menor'],
  pessoa: ['pessoa', 'pessoas', 'individuo', 'indivíduo']
};

/** Public Cloudinary identifiers (safe to expose). Secret stays in env only. */
const CLOUDINARY_CLOUD_NAME = 'cbr4gsjm';
const CLOUDINARY_API_KEY = '389414115195455';
const CLOUDINARY_FOLDER = 'achados';
/** Signature validity window (seconds). Cloudinary accepts up to 1h; we keep it short. */
const CLOUDINARY_SIGN_TTL = 120;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS }
  });
}

function error(msg, status = 400) {
  return json({ ok: false, error: msg }, status);
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'AO-';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function generateId() {
  return crypto.randomUUID();
}

/** Split keyword into search tokens (keep public codes like AO-XXXXXX intact). */
function tokenizeSearchQuery(q) {
  const raw = String(q || '').trim().toLowerCase();
  if (!raw) return [];
  return raw
    .split(/\s+/)
    .flatMap((part) => {
      if (/^[a-z0-9]{1,4}-[a-z0-9]{4,}$/i.test(part)) return [part];
      return part.split(/[,.;:/|+_+]+/).filter(Boolean);
    })
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
}

/** Expand a token with its typo/alias group (always includes the original). */
function expandSearchToken(token) {
  const t = String(token || '').toLowerCase();
  const out = new Set([t]);
  for (const group of SEARCH_TOKEN_GROUPS) {
    if (group.includes(t)) {
      for (const g of group) out.add(g);
      break;
    }
  }
  return [...out];
}

/** Categories implied by a keyword token (for OR with field matches). */
function categoriesForSearchToken(token) {
  const t = String(token || '').toLowerCase();
  const cats = [];
  for (const [cat, aliases] of Object.entries(SEARCH_CATEGORY_ALIASES)) {
    if (aliases.includes(t)) cats.push(cat);
  }
  return cats;
}

const TOKEN_HASH_PREFIX = 'sha256:';

function bytesToHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64Url(buf) {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hashToken(plain) {
  const data = new TextEncoder().encode(String(plain || ''));
  const dig = await crypto.subtle.digest('SHA-256', data);
  return TOKEN_HASH_PREFIX + bytesToHex(dig);
}

function isHashedToken(stored) {
  return typeof stored === 'string' && stored.startsWith(TOKEN_HASH_PREFIX);
}

async function generatePartnerToken() {
  const buf = new Uint8Array(24);
  crypto.getRandomValues(buf);
  return bytesToBase64Url(buf);
}

/**
 * Verify partner token against stored value (hashed or legacy plain).
 * @returns {{ ok: boolean, upgrade?: boolean }}
 */
async function verifyPartnerToken(presented, stored) {
  if (!presented || !stored) return { ok: false };
  if (isHashedToken(stored)) {
    const h = await hashToken(presented);
    const match = await timingSafeEqual(h, stored);
    return { ok: match };
  }
  // Legacy plain-text (Phase 1 demo tokens)
  if (presented === stored) return { ok: true, upgrade: true };
  return { ok: false };
}

const PW_HASH_PREFIX = 'pbkdf2:';
const PW_ITERATIONS = 100000;

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

async function hashPassword(plain) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(plain || '')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PW_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return PW_HASH_PREFIX + bytesToHex(salt) + ':' + bytesToHex(bits);
}

async function verifyPassword(plain, stored) {
  if (!plain || !stored || typeof stored !== 'string' || !stored.startsWith(PW_HASH_PREFIX)) return false;
  const parts = stored.split(':');
  if (parts.length !== 3) return false;
  const salt = hexToBytes(parts[1]);
  const expected = parts[2];
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(plain)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PW_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return timingSafeEqual(bytesToHex(bits), expected);
}

function validateUsername(u) {
  return USERNAME_RE.test(String(u || '').trim());
}

function normalizeEmail(e) {
  return String(e || '').trim().toLowerCase();
}

function isValidEmail(e) {
  const s = normalizeEmail(e);
  return s.length >= 5 && s.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    username: row.username,
    email: row.email,
    phone: row.phone,
    address: row.address || '',
    social: row.social || '',
    created_at: row.created_at
  };
}

async function getUserBySession(env, sessionId) {
  if (!sessionId) return null;
  const row = await env.DB.prepare(`
    SELECT u.id, u.full_name, u.username, u.email, u.phone, u.address, u.social, u.created_at
    FROM user_sessions s JOIN users u ON u.id = s.user_id
    WHERE s.session_id = ?
  `).bind(sessionId).first();
  return row || null;
}

async function getPartnerBySession(env, sessionId) {
  if (!sessionId) return null;
  const row = await env.DB.prepare(`
    SELECT p.id, p.name, p.type, p.municipio, p.address, p.status, p.username, p.email, p.contact_phone, p.contact_name
    FROM partner_sessions s JOIN partners p ON p.id = s.partner_id
    WHERE s.session_id = ?
  `).bind(sessionId).first();
  return row || null;
}

async function rateLimitCheck(env, key, max, windowHours) {
  const row = await env.DB.prepare(
    `SELECT count, window_start FROM rate_limits WHERE key = ?`
  ).bind(key).first();
  const now = new Date();
  let count = 0;
  let windowStart = now.toISOString();
  if (row) {
    const start = new Date(row.window_start);
    const hours = (now - start) / (1000 * 60 * 60);
    if (hours < windowHours) {
      count = row.count || 0;
      windowStart = row.window_start;
      if (count >= max) return { limited: true };
    }
  }
  await env.DB.prepare(
    `INSERT INTO rate_limits (key, count, window_start) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET count = ?, window_start = ?`
  ).bind(key, count + 1, windowStart, count + 1, windowStart).run();
  return { limited: false };
}

function normalizeQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((q) => String(q || '').trim())
    .filter(Boolean)
    .slice(0, MAX_QUESTIONS);
}

function parseJsonArray(str) {
  try {
    const v = JSON.parse(str || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// ---------- Catalog (D1 only) ----------
async function getCatalog(env) {
  let partners = [];
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, name, type, address, municipio, provincia FROM partners WHERE status = 'active' LIMIT 200`
    ).all();
    partners = results || [];
  } catch (_) {}

  return {
    categories: [
      { id: 'bi', name: 'Bilhete de Identidade e documentos pessoais', icon: 'bi' },
      { id: 'passaporte', name: 'Passaporte', icon: 'passaporte' },
      { id: 'carta', name: 'Carta de condução', icon: 'carta' },
      { id: 'cartoes', name: 'Cartões bancários e carteiras', icon: 'cartoes' },
      { id: 'telemoveis', name: 'Telemóveis e electrónicos', icon: 'telemoveis' },
      { id: 'chaves', name: 'Chaves', icon: 'chaves' },
      { id: 'malas', name: 'Malas e mochilas', icon: 'malas' },
      { id: 'docs', name: 'Documentos académicos / profissionais', icon: 'docs' },
      { id: 'outros', name: 'Bens diversos e outros', icon: 'outros' },
      { id: 'crianca', name: 'Criança perdida', icon: 'crianca' },
      { id: 'pessoa', name: 'Pessoa perdida (adulto)', icon: 'pessoa' }
    ],
    partners
  };
}

// ---------- Public submit (found item) ----------
async function handleSubmit(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  if (body.type !== 'found') {
    return error('Tipo de submissão não suportado nesta fase');
  }

  const {
    category,
    description_public,
    zone,
    municipio,
    modelo = '',
    deixei = '',
    provincia = 'Luanda',
    found_date_approx,
    partner_id = null,
    delivery_mode = '',
    public_place_name = '',
    public_place_address = '',
    received_by = '',
    finder_contact,
    finder_whatsapp = '',
    holder_contact = '',
    photo_urls = [],
    validation_questions = [],
    private_data = null,
    session = null
  } = body;

  if (!category || !description_public || !zone || !finder_contact) {
    return error('Campos obrigatórios em falta');
  }

  let linkedUserId = null;
  if (session) {
    const u = await getUserBySession(env, session);
    if (u) linkedUserId = u.id;
  }

  const finderWhatsapp = String(finder_whatsapp || '').trim() || null;
  const holderContact = String(holder_contact || '').trim() || null;

  // Honest status from delivery situation (partner optional)
  const mode = String(delivery_mode || '').trim();
  let itemStatus = 'Ainda com o encontrador';
  let partnerIdValue = null;
  if (mode === 'partner') {
    partnerIdValue = partner_id ? String(partner_id).trim() : null;
    itemStatus = partnerIdValue ? 'Entrega pendente' : 'Sem posto parceiro';
  } else if (mode === 'public') {
    itemStatus = 'Sem posto parceiro';
  } else {
    // with_finder or unknown
    itemStatus = 'Ainda com o encontrador';
  }

  // Enrich deixei with public-place details when provided
  let deixeiValue = String(deixei || '').trim();
  if (mode === 'public' && !deixeiValue) {
    const parts = ['Local público'];
    if (public_place_name) parts.push(String(public_place_name).trim());
    if (public_place_address) parts.push(String(public_place_address).trim());
    if (received_by) parts.push('Recebido por: ' + String(received_by).trim());
    deixeiValue = parts.join(' · ');
  }

  const isPeople = PEOPLE_CATEGORIES.includes(category);
  const isChallengeCategory = CHALLENGE_CATEGORIES.includes(category);

  // For people categories, require basic name fields inside private_data
  // For challenge docs: store full_name + date_of_birth privately (masked on public search)
  let privatePayload = {};
  if (isPeople) {
    const pd = private_data && typeof private_data === 'object' ? private_data : {};
    const first = String(pd.first_name || '').trim();
    const last = String(pd.last_name || '').trim();
    const nick = String(pd.nickname || '').trim();
    if (!first && !nick) {
      return error('Para criança/pessoa indique pelo menos o primeiro nome ou a alcunha.');
    }
    privatePayload = {
      first_name: first,
      last_name: last,
      nickname: nick,
      approx_age: String(pd.approx_age || '').trim(),
      father_contact: String(pd.father_contact || '').trim(),
      notes: String(pd.notes || '').trim()
    };
  } else if (isChallengeCategory) {
    const pd = private_data && typeof private_data === 'object' ? private_data : {};
    const fullName = String(pd.full_name || '').trim();
    const dob = normalizeDob(pd.date_of_birth);
    if (!fullName || fullName.length < 3) {
      return error('Indique o nome completo que aparece no documento.');
    }
    if (!dob) {
      return error('Indique a data de nascimento que aparece no documento (AAAA-MM-DD).');
    }
    privatePayload = {
      full_name: fullName.slice(0, 120),
      date_of_birth: dob
    };
  }

  const sensitive = /\b\d{6,}\b|BI\s*\d|passaporte\s*\d/i;
  if (sensitive.test(description_public)) {
    return error('A descrição pública não pode conter números de documentos. Use apenas descrição genérica.');
  }

  const questions = normalizeQuestions(validation_questions);

  const id = generateId();
  let public_code = generateCode();
  let attempts = 0;
  while (attempts < 5) {
    const exists = await env.DB.prepare('SELECT 1 FROM items WHERE public_code = ?').bind(public_code).first();
    if (!exists) break;
    public_code = generateCode();
    attempts++;
  }

  await env.DB.prepare(`
    INSERT INTO items (
      id, public_code, category, description_public, zone, municipio, modelo, deixei, provincia,
      found_date_approx, photo_urls_json, status, partner_id, finder_contact,
      validation_questions_json, private_data_json, finder_whatsapp, holder_contact, user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, public_code, category, description_public.trim(), zone.trim(),
    (municipio || '').trim() || null,
    (modelo || '').trim() || null, deixeiValue || null,
    provincia.trim(), found_date_approx || null, JSON.stringify(photo_urls),
    itemStatus, partnerIdValue, finder_contact.trim(), JSON.stringify(questions),
    JSON.stringify(privatePayload), finderWhatsapp, holderContact, linkedUserId
  ).run();

  const messages = {
    'Entrega pendente': isPeople
      ? 'Registo criado. Entregue a informação / fotografia no posto escolhido se aplicável.'
      : 'Registo criado. Entregue o objecto físico no posto escolhido.',
    'Sem posto parceiro': 'Registo criado. Objecto em local público (sem posto parceiro).',
    'Ainda com o encontrador': 'Registo criado. Objecto ainda consigo. Deixe-o num local público quando puder.'
  };

  return json({
    ok: true,
    public_code,
    status: itemStatus,
    message: messages[itemStatus] || 'Registo criado.'
  });
}

// ---------- Public search (safe fields only) ----------
async function handlePublicItems(url, env) {
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const category = url.searchParams.get('category') || '';
  const municipio = (url.searchParams.get('municipio') || '').trim().toLowerCase();
  const descricao = (url.searchParams.get('descricao') || '').trim().toLowerCase();
  const modelo = (url.searchParams.get('modelo') || '').trim().toLowerCase();
  const deixei = (url.searchParams.get('deixei') || '').trim().toLowerCase();

  // Free-tier guard: refuse empty / near-empty searches so we never full-scan items.
  const hasSelectiveFilter = !!(category || municipio || descricao || modelo || deixei);
  if (!hasSelectiveFilter && q.length < 3) {
    return error(
      'Indique pelo menos um filtro (categoria, município, descrição, modelo ou local) ou um texto de pesquisa com 3 ou mais caracteres.',
      400
    );
  }

  let sql = `
    SELECT i.id, i.public_code, i.category, i.description_public, i.zone, i.municipio,
           i.modelo, i.deixei, i.provincia, i.found_date_approx, i.status, i.photo_urls_json,
           i.validation_questions_json, i.private_data_json, i.hold_until,
           i.finder_contact, i.finder_whatsapp, i.holder_contact,
           p.name AS partner_name
    FROM items i
    LEFT JOIN partners p ON p.id = i.partner_id
    WHERE i.deleted_at IS NULL
      AND i.status IN ('Entrega pendente', 'Sem posto parceiro', 'Ainda com o encontrador', 'Recebido no posto', 'Em validação')
  `;
  const params = [];

  if (category) {
    sql += ` AND i.category = ?`;
    params.push(category);
  }
  if (municipio) {
    // Split on commas so "No Táxi do Golfe 2, Kilamba Kiaxi" matches zone OR município
    const parts = municipio.split(/[,;/|]+/).map((p) => p.trim()).filter((p) => p.length >= 2);
    const tokens = parts.length ? parts : [municipio];
    const orClauses = [];
    for (const t of tokens) {
      orClauses.push(
        `lower(i.municipio) LIKE ?`,
        `lower(COALESCE(i.zone, '')) LIKE ?`,
        `lower(COALESCE(i.deixei, '')) LIKE ?`
      );
      const like = '%' + t + '%';
      params.push(like, like, like);
    }
    sql += ` AND (${orClauses.join(' OR ')})`;
  }
  if (descricao) {
    sql += ` AND lower(i.description_public) LIKE ?`;
    params.push('%' + descricao + '%');
  }
  if (modelo) {
    sql += ` AND lower(COALESCE(i.modelo, '')) LIKE ?`;
    params.push('%' + modelo + '%');
  }
  if (deixei) {
    sql += ` AND lower(COALESCE(i.deixei, '')) LIKE ?`;
    params.push('%' + deixei + '%');
  }
  if (q) {
    // Light typo-tolerant search: tokenize, expand aliases, AND tokens together.
    // Each token matches public fields OR (for people) private name JSON OR implied category.
    const tokens = tokenizeSearchQuery(q);
    const effectiveTokens = tokens.length ? tokens : (q.length >= 3 ? [q] : []);

    for (const token of effectiveTokens) {
      const variants = expandSearchToken(token);
      const impliedCats = new Set();
      for (const v of variants) {
        for (const c of categoriesForSearchToken(v)) impliedCats.add(c);
      }

      const fieldClauses = [];
      for (const v of variants) {
        const like = '%' + v + '%';
        fieldClauses.push(
          `lower(i.description_public) LIKE ?`,
          `lower(i.zone) LIKE ?`,
          `lower(i.public_code) LIKE ?`,
          `lower(COALESCE(i.modelo, '')) LIKE ?`,
          `lower(COALESCE(i.deixei, '')) LIKE ?`,
          `lower(COALESCE(json_extract(i.private_data_json, '$.first_name'), '')) LIKE ?`,
          `lower(COALESCE(json_extract(i.private_data_json, '$.nickname'), '')) LIKE ?`,
          `lower(COALESCE(json_extract(i.private_data_json, '$.last_name'), '')) LIKE ?`
        );
        params.push(like, like, like, like, like, like, like, like);
      }

      const catList = [...impliedCats];
      let catSql = '';
      if (catList.length) {
        catSql = ` OR i.category IN (${catList.map(() => '?').join(', ')})`;
        params.push(...catList);
      }

      sql += ` AND (${fieldClauses.join(' OR ')}${catSql})`;
    }
  }

  sql += ` ORDER BY
    CASE WHEN i.category = 'crianca' THEN 0 ELSE 1 END,
    i.created_at DESC
    LIMIT 50`;

  const stmt = env.DB.prepare(sql);
  const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();

  const items = (results || []).map((row) => {
    const questions = parseJsonArray(row.validation_questions_json);
    const claimable = CLAIMABLE_ITEM_STATUSES.includes(row.status);
    const isPeople = PEOPLE_CATEGORIES.includes(row.category);
    const isChallengeCategory = CHALLENGE_CATEGORIES.includes(row.category);

    // Parse private data only server-side; never expose full object or sensitive fields
    let safeName = null;
    let nickname = null;
    let biMasked = null;
    let nameMasked = null;
    let challengeAvailable = false;
    if (isPeople) {
      try {
        const pd = JSON.parse(row.private_data_json || '{}');
        safeName = (pd.first_name || '').trim() || null;
        nickname = (pd.nickname || '').trim() || null;
      } catch (_) {}
    } else if (isChallengeCategory) {
      try {
        const pd = JSON.parse(row.private_data_json || '{}');
        const fullName = (pd.full_name || '').trim();
        const dob = normalizeDob(pd.date_of_birth);
        if (fullName && dob) {
          nameMasked = maskName(fullName);
          biMasked = '**/**/****'; // dob_masked (no leak)
          challengeAvailable = true;
        }
      } catch (_) {}
    }

    const has_validation_questions = questions.length > 0;

    // Finder / holder contacts are NEVER public (owner rule 2026-12-24)
    const base = {
      id: row.id,
      public_code: row.public_code,
      category: row.category,
      zone: row.zone,
      municipio: row.municipio,
      modelo: row.modelo || null,
      deixei: row.deixei || null,
      provincia: row.provincia,
      found_date_approx: row.found_date_approx,
      status: row.status,
      partner_name: row.partner_name,
      claimable,
      has_validation_questions,
      is_priority: row.category === 'crianca',
      hold_until: row.hold_until || null,
      finder_contact: null,
      finder_whatsapp: null,
      holder_contact: null
    };

    if (isPeople) {
      // Limited public surface for children/people
      return {
        ...base,
        description_public: safeName
          ? (nickname ? `${safeName} (“${nickname}”)` : safeName)
          : (nickname || 'Pessoa / criança registada'),
        first_name: safeName,
        nickname,
        // Never return face photos publicly for people; keep empty list
        photo_urls: [],
        validation_questions: claimable ? questions : [],
        is_people: true,
        challenge_required: false,
        challenge_available: false
      };
    }

    if (isChallengeCategory && challengeAvailable) {
      const useFaceCrop = FACE_CROP_CATEGORIES.includes(row.category);
      return {
        ...base,
        description_public: row.description_public || row.category,
        name_masked: nameMasked,
        bi_masked: biMasked, // always **/**/**** for DOB (field name kept for client compat)
        dob_masked: biMasked,
        // Photo-ID cats: face crop only. cartoes/docs: normal public photos.
        photo_urls: useFaceCrop
          ? publicBiPhotoUrls(row.photo_urls_json)
          : parseJsonArray(row.photo_urls_json),
        // Returned so challenge form can render answer fields; search card does not display them
        validation_questions: questions,
        is_people: false,
        challenge_required: true,
        challenge_available: true,
        // Challenge gates contact path; open claim still allowed only after match via UI
        claimable: false
      };
    }

    // Objects / documents without challenge data – existing behaviour (no public contacts)
    // Photo-ID without private data still gets face-only photos if any were uploaded
    const useFaceCropFallback = FACE_CROP_CATEGORIES.includes(row.category);
    return {
      ...base,
      description_public: row.description_public,
      photo_urls: useFaceCropFallback
        ? publicBiPhotoUrls(row.photo_urls_json)
        : parseJsonArray(row.photo_urls_json),
      validation_questions: claimable ? questions : [],
      is_people: false,
      challenge_required: false,
      challenge_available: isChallengeCategory ? false : undefined
    };
  });

  return json({ ok: true, items });
}

// ---------- Ownership challenge (masked preview → prove full name + date of birth) ----------
async function handleChallenge(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  const public_code = String(body.public_code || '').trim().toUpperCase();
  const full_name = String(body.full_name || '').trim();
  const date_of_birth = normalizeDob(body.date_of_birth);
  const claimant_contact = String(body.claimant_contact || '').trim();
  const rawAnswers = Array.isArray(body.answers) ? body.answers : [];

  if (!public_code || !full_name || !date_of_birth) {
    return error('Código, nome completo e data de nascimento são obrigatórios.');
  }
  if (!claimant_contact || claimant_contact.length < 5) {
    return error('Indique o seu contacto (telefone / WhatsApp) para a equipa o contactar.');
  }
  if (claimant_contact.length > 120) {
    return error('Contacto inválido.');
  }

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    const rl = await checkRateLimit(env, `challenge:${ip}`, CHALLENGE_MAX, CHALLENGE_WINDOW_HOURS);
    if (rl.limited) {
      return error('Demasiadas tentativas. Tente dentro de uma hora.', 429);
    }
  }

  const row = await env.DB.prepare(`
    SELECT id, public_code, category, description_public, zone, municipio, modelo, deixei,
           provincia, found_date_approx, status, partner_id, private_data_json, hold_until,
           validation_questions_json, deleted_at
    FROM items
    WHERE public_code = ? AND deleted_at IS NULL
  `).bind(public_code).first();

  if (!row) {
    return json({ ok: true, matched: false });
  }

  if (!CHALLENGE_CATEGORIES.includes(row.category)) {
    return error('Este item não usa validação por nome/data de nascimento do documento.');
  }

  if (!CLAIMABLE_ITEM_STATUSES.includes(row.status)) {
    return error('Este item não está disponível para reclamação neste momento.');
  }

  let pd = {};
  try {
    pd = JSON.parse(row.private_data_json || '{}');
  } catch (_) {}

  const storedName = normalizeName(pd.full_name || '');
  const storedDob = normalizeDob(pd.date_of_birth);
  if (!storedName || !storedDob) {
    return error('Este registo não tem dados de validação. Contacte a equipa Achados AO.');
  }

  const givenName = normalizeName(full_name);

  // Exact match after normalize (name accent-insensitive; DOB exact ISO)
  const nameOk = givenName.length === storedName.length && givenName === storedName;
  const dobOk = date_of_birth === storedDob;

  if (!nameOk || !dobOk) {
    return json({ ok: true, matched: false });
  }

  // Cap concurrent open claims (same guard as normal claim path)
  const active = await env.DB.prepare(
    `SELECT COUNT(*) AS c FROM claims
     WHERE item_id = ? AND status IN ('pendente', 'em_analise')`
  ).bind(row.id).first();
  if ((active?.c || 0) >= MAX_ACTIVE_CLAIMS) {
    return error('Este item já tem o máximo de reclamações em aberto. Contacte a equipa Achados AO.', 409);
  }

  // Align answers to the item's real validation questions (fixes admin Q→A pairing)
  const questions = parseJsonArray(row.validation_questions_json);
  const answers = questions.map((_, i) => {
    const a = rawAnswers[i];
    return typeof a === 'string' ? a.trim().slice(0, 200) : '';
  });

  let challengeUserId = null;
  if (body.session) {
    const u = await getUserBySession(env, body.session);
    if (u) challengeUserId = u.id;
  }

  const claimId = generateId();
  await env.DB.prepare(`
    INSERT INTO claims (id, item_id, public_code, claimant_contact, answers_json, status, user_id)
    VALUES (?, ?, ?, ?, ?, 'pendente', ?)
  `).bind(claimId, row.id, row.public_code, claimant_contact, JSON.stringify(answers), challengeUserId).run();

  let partner_name = null;
  if (row.partner_id) {
    const p = await env.DB.prepare(`SELECT name FROM partners WHERE id = ?`).bind(row.partner_id).first();
    partner_name = p?.name || null;
  }

  // Success: safe fields only — never finder contact
  return json({
    ok: true,
    matched: true,
    claim_id: claimId,
    message: 'Correspondência confirmada. Reclamação enviada à equipa — serão contactados pelo contacto indicado.',
    item: {
      public_code: row.public_code,
      category: row.category,
      description_public: row.description_public,
      zone: row.zone,
      municipio: row.municipio,
      modelo: row.modelo || null,
      deixei: row.deixei || null,
      provincia: row.provincia,
      found_date_approx: row.found_date_approx,
      status: row.status,
      partner_name,
      hold_until: row.hold_until || null
    }
  });
}

// ---------- Public claim ----------
async function handleClaim(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  const public_code = String(body.public_code || '').trim().toUpperCase();
  const claimant_contact = String(body.claimant_contact || '').trim();
  const answers = Array.isArray(body.answers) ? body.answers.map((a) => String(a || '').trim()) : [];
  const ownership_confirmed = body.ownership_confirmed === true;

  if (!public_code || !claimant_contact) {
    return error('Código público e contacto são obrigatórios');
  }
  if (claimant_contact.length < 5) {
    return error('Contacto inválido');
  }

  const item = await env.DB.prepare(
    `SELECT id, public_code, status, partner_id, category, validation_questions_json, deleted_at
     FROM items WHERE public_code = ?`
  ).bind(public_code).first();

  if (!item || item.deleted_at) return error('Código não encontrado', 404);
  if (!CLAIMABLE_ITEM_STATUSES.includes(item.status)) {
    return error('Este item ainda não está disponível para reclamação (aguarda confirmação de recepção no posto, se aplicável).');
  }

  // Stronger ownership confirmation required for people / children
  if (PEOPLE_CATEGORIES.includes(item.category) && !ownership_confirmed) {
    return error('Deve confirmar explicitamente que é o responsável / dono legítimo. Declaração falsa é crime.');
  }

  const questions = parseJsonArray(item.validation_questions_json);
  if (questions.length > 0 && answers.length !== questions.length) {
    return error('Responda a todas as perguntas de validação');
  }

  const active = await env.DB.prepare(
    `SELECT COUNT(*) AS c FROM claims
     WHERE item_id = ? AND status IN ('pendente', 'em_analise')`
  ).bind(item.id).first();

  if ((active?.c || 0) >= MAX_ACTIVE_CLAIMS) {
    return error('Este item já tem o máximo de reclamações em aberto. Contacte o posto.', 409);
  }

  let claimUserId = null;
  if (body.session) {
    const u = await getUserBySession(env, body.session);
    if (u) claimUserId = u.id;
  }

  const id = generateId();
  await env.DB.prepare(`
    INSERT INTO claims (id, item_id, public_code, claimant_contact, answers_json, status, user_id)
    VALUES (?, ?, ?, ?, ?, 'pendente', ?)
  `).bind(id, item.id, item.public_code, claimant_contact, JSON.stringify(answers), claimUserId).run();

  return json({
    ok: true,
    message: 'Reclamação registada. O posto irá analisar e poderá contactá-lo.',
    requires_hold: PEOPLE_CATEGORIES.includes(item.category)
  });
}

// ---------- Partner self-registration (public) ----------
function clientIp(request) {
  const cf = request.headers.get('CF-Connecting-IP');
  if (cf) return cf.trim();
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return 'unknown';
}

function clip(str, max) {
  return String(str || '').trim().slice(0, max);
}

/** Strip combining diacritical marks (Inácio → Inacio, João → Joao). Workers-safe. */
function stripDiacritics(s) {
  return String(s || '').normalize('NFD').replace(/\p{M}/gu, '');
}

/** Normalize full name for challenge compare: strip accents, upper, collapse spaces */
function normalizeName(s) {
  return stripDiacritics(String(s || ''))
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

/** Normalize BI number: upper, strip spaces and common separators (legacy helper) */
function normalizeBiNumber(s) {
  return String(s || '')
    .trim()
    .toUpperCase()
    .replace(/[\s.\-\/]/g, '');
}

/** Normalize public registration code for exact admin lookup (AO-UKHUAH). */
function normalizePublicCode(s) {
  return String(s || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-');
}

/**
 * Normalize / validate date of birth as ISO YYYY-MM-DD.
 * Accepts only a real calendar date in a reasonable person range (1920–today).
 * Returns the ISO string or null if invalid.
 */
function normalizeDob(s) {
  const raw = String(s || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split('-').map(Number);
  if (y < 1920 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  if (raw > todayIso) return null;
  return raw;
}

/**
 * Public mask for name: first 2 letters of each word + stars for the rest.
 * Short words: len1 → X*, len2 → X**, len3 → X***.
 * Original casing kept on the visible prefix.
 */
function maskName(fullName) {
  const n = String(fullName || '').trim();
  if (!n) return null;
  return n
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const len = word.length;
      if (len <= 1) return word + '*';
      if (len === 2) return word[0] + '**';
      if (len === 3) return word[0] + '***';
      return word.slice(0, 2) + '*'.repeat(Math.max(3, len - 2));
    })
    .join(' ');
}

/** Public mask for BI: first 3 + **** + last 2 */
function maskBiNumber(bi) {
  const n = normalizeBiNumber(bi);
  if (!n || n.length < 5) return n ? n[0] + '****' : null;
  return n.slice(0, 3) + '****' + n.slice(-2);
}

/**
 * Public BI photo: Cloudinary face crop only (no full readable document).
 * Returns null for non-Cloudinary URLs so we never expose arbitrary hosts.
 * g_auto:face is more reliable than g_face on angled/rotated ID photos.
 * If no face is detected, Cloudinary falls back to a centre crop.
 */
function toPublicBiFaceUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== 'res.cloudinary.com' && !u.hostname.endsWith('.cloudinary.com')) {
      return null;
    }
    const marker = '/image/upload/';
    const idx = u.pathname.indexOf(marker);
    if (idx === -1) return null;
    let rest = u.pathname.slice(idx + marker.length);
    // Prefer path from version segment (v123/...) so existing transforms are dropped
    const versionMatch = rest.match(/(v\d+\/.+)$/);
    if (versionMatch) rest = versionMatch[1];
    // Higher z zooms into the face so printed fields stay out of the public thumb
    const transform = 'c_thumb,g_auto:face,w_200,h_200,z_1.2';
    return u.origin + u.pathname.slice(0, idx + marker.length) + transform + '/' + rest;
  } catch {
    return null;
  }
}

function publicBiPhotoUrls(photoUrlsJson) {
  return parseJsonArray(photoUrlsJson)
    .map(toPublicBiFaceUrl)
    .filter(Boolean);
}

async function checkRateLimit(env, key, max, windowHours) {
  try {
    const row = await env.DB.prepare(
      `SELECT count, window_start FROM rate_limits WHERE key = ?`
    ).bind(key).first();

    const now = new Date();
    let count = 0;
    let windowStart = now.toISOString();

    if (row) {
      const start = new Date(row.window_start);
      const hours = (now - start) / (1000 * 60 * 60);
      if (hours < windowHours) {
        count = row.count || 0;
        windowStart = row.window_start;
        if (count >= max) {
          return { limited: true };
        }
      }
    }

    await env.DB.prepare(
      `INSERT INTO rate_limits (key, count, window_start) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET count = ?, window_start = ?`
    ).bind(key, count + 1, windowStart, count + 1, windowStart).run();

    return { limited: false };
  } catch (e) {
    console.error('rate limit check failed', e);
    return { limited: false };
  }
}

async function handlePartnerRegister(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  // Honeypot: bots fill hidden fields; real users leave empty
  if (body.website || body.company_url) {
    return json({ ok: true }); // silent success
  }

  const name = clip(body.name, 120);
  const type = clip(body.type, 40);
  const address = clip(body.address, 200);
  const municipio = clip(body.municipio, 80);
  const provincia = clip(body.provincia, 80) || 'Luanda';
  const contact_name = clip(body.contact_name || body.full_name, 120);
  const contact_phone = clip(body.contact_phone, 30);
  const username = clip(body.username, 20).toLowerCase();
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');

  if (!name || !address || !municipio || !contact_name || !contact_phone || !username || !email || !password) {
    return error('Preencha todos os campos obrigatórios.');
  }
  if (type && !PARTNER_TYPES.includes(type)) {
    return error('Tipo de posto inválido.');
  }
  if (!validateUsername(username)) {
    return error('Username inválido (3–20 caracteres: letras, números, . ou _).');
  }
  if (!isValidEmail(email)) {
    return error('Email inválido.');
  }
  if (password.length < MIN_PASSWORD_LEN) {
    return error(`A palavra-passe deve ter pelo menos ${MIN_PASSWORD_LEN} caracteres.`);
  }

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    try {
      const rl = await rateLimitCheck(env, `partner_reg:${ip}`, PARTNER_REG_MAX_PER_DAY, PARTNER_REG_WINDOW_HOURS);
      if (rl.limited) return error('Demasiados pedidos deste endereço. Tente amanhã.', 429);
    } catch (e) {
      console.error('partner reg rate limit failed', e);
    }
  }

  // Username/email unique across partners and users
  const takenPartner = await env.DB.prepare(
    `SELECT id FROM partners WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenPartner) return error('Username ou email já em uso.');
  const takenUser = await env.DB.prepare(
    `SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenUser) return error('Username ou email já em uso.');
  const takenAgent = await env.DB.prepare(
    `SELECT id FROM agents WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenAgent) return error('Username ou email já em uso.');

  const id = generateId();
  const password_hash = await hashPassword(password);
  try {
    await env.DB.prepare(`
      INSERT INTO partners (
        id, name, type, address, municipio, provincia,
        contact_phone, contact_name, username, email, password_hash,
        status, api_token_hash, applied_at, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        'pending', NULL, datetime('now'), datetime('now'), datetime('now')
      )
    `).bind(
      id, name, type || null, address, municipio, provincia,
      contact_phone, contact_name, username, email, password_hash
    ).run();
  } catch (e) {
    console.error('partner register insert failed', e);
    if (String(e.message || '').includes('UNIQUE')) {
      return error('Username ou email já em uso.');
    }
    return error('Não foi possível registar. Tente novamente.', 500);
  }

  // No session until admin approves (status stays pending)
  return json({
    ok: true,
    message: 'Pedido enviado. Aguarde a aprovação da Achados AO. Depois poderá entrar com o seu username e palavra-passe.',
    partner: { id, name, type: type || null, municipio, address, status: 'pending', username, email }
  });
}

// ---------- Shared item update (admin any item; partner only own) ----------
const ITEM_CATEGORIES = [
  'bi', 'passaporte', 'carta', 'cartoes', 'telemoveis', 'chaves', 'malas', 'docs', 'outros', 'crianca', 'pessoa'
];

/**
 * Update item fields. data.item_id required.
 * ctx: { role: 'admin'|'partner', partner?: partnerRow }
 */
async function handleUpdateItem(env, data, ctx) {
  const itemId = data?.item_id;
  if (!itemId) return error('item_id obrigatório');

  const item = await env.DB.prepare(
    `SELECT id, partner_id, deleted_at, category FROM items WHERE id = ?`
  ).bind(itemId).first();
  if (!item) return error('Item não encontrado', 404);
  if (item.deleted_at) return error('Item eliminado: não é possível editar');

  if (ctx.role === 'partner') {
    if (!ctx.partner || item.partner_id !== ctx.partner.id) {
      return error('Este item não pertence a este posto', 403);
    }
  }

  const category = clip(data.category, 40) || item.category;
  if (!ITEM_CATEGORIES.includes(category)) return error('Categoria inválida');

  const description_public = clip(data.description_public, 500);
  const zone = clip(data.zone, 120);
  const finder_contact = clip(data.finder_contact, 40);
  if (!description_public || !zone || !finder_contact) {
    return error('Descrição pública, local e contacto do encontrador são obrigatórios.');
  }

  const sensitive = /\b\d{6,}\b|BI\s*\d|passaporte\s*\d/i;
  if (sensitive.test(description_public)) {
    return error('A descrição pública não pode conter números de documentos. Use apenas descrição genérica.');
  }

  const municipio = clip(data.municipio, 80) || null;
  const modelo = clip(data.modelo, 80) || null;
  const deixei = clip(data.deixei, 300) || null;
  const provincia = clip(data.provincia, 80) || 'Luanda';
  const found_date_approx = clip(data.found_date_approx, 40) || null;
  const finder_whatsapp = clip(data.finder_whatsapp, 40) || null;
  const holder_contact = clip(data.holder_contact, 40) || null;

  // partner_id: admin only
  let partnerIdValue = item.partner_id;
  if (ctx.role === 'admin' && Object.prototype.hasOwnProperty.call(data, 'partner_id')) {
    const rawPid = data.partner_id;
    if (rawPid === null || rawPid === '' || rawPid === undefined) {
      partnerIdValue = null;
    } else {
      const pid = String(rawPid).trim();
      const p = await env.DB.prepare(`SELECT id FROM partners WHERE id = ?`).bind(pid).first();
      if (!p) return error('Posto parceiro inválido');
      partnerIdValue = pid;
    }
  }

  // private_data
  let privatePayload = {};
  const isPeople = PEOPLE_CATEGORIES.includes(category);
  const isChallengeCategory = CHALLENGE_CATEGORIES.includes(category);
  const pd = data.private_data && typeof data.private_data === 'object' ? data.private_data : {};
  if (isPeople) {
    const first = String(pd.first_name || '').trim();
    const last = String(pd.last_name || '').trim();
    const nick = String(pd.nickname || '').trim();
    if (!first && !nick) {
      return error('Para criança/pessoa indique pelo menos o primeiro nome ou a alcunha.');
    }
    privatePayload = {
      first_name: first.slice(0, 80),
      last_name: last.slice(0, 80),
      nickname: nick.slice(0, 80),
      approx_age: String(pd.approx_age || '').trim().slice(0, 40),
      father_contact: String(pd.father_contact || '').trim().slice(0, 40),
      notes: String(pd.notes || '').trim().slice(0, 300)
    };
  } else if (isChallengeCategory) {
    const fullName = String(pd.full_name || '').trim();
    const dob = normalizeDob(pd.date_of_birth);
    if (!fullName || fullName.length < 3) {
      return error('Indique o nome completo que aparece no documento.');
    }
    if (!dob) {
      return error('Indique a data de nascimento que aparece no documento (AAAA-MM-DD).');
    }
    privatePayload = {
      full_name: fullName.slice(0, 120),
      date_of_birth: dob
    };
  }

  const questions = normalizeQuestions(data.validation_questions);

  // photo_urls: 0 or 1 URL
  let photoUrls = [];
  if (Array.isArray(data.photo_urls)) {
    photoUrls = data.photo_urls
      .map((u) => String(u || '').trim())
      .filter(Boolean)
      .slice(0, 1);
  }
  for (const u of photoUrls) {
    try {
      const host = new URL(u).hostname;
      if (host !== 'res.cloudinary.com' && !host.endsWith('.cloudinary.com')) {
        return error('URL de fotografia inválida');
      }
    } catch {
      return error('URL de fotografia inválida');
    }
  }

  await env.DB.prepare(`
    UPDATE items SET
      category = ?,
      description_public = ?,
      zone = ?,
      municipio = ?,
      modelo = ?,
      deixei = ?,
      provincia = ?,
      found_date_approx = ?,
      finder_contact = ?,
      finder_whatsapp = ?,
      holder_contact = ?,
      partner_id = ?,
      private_data_json = ?,
      validation_questions_json = ?,
      photo_urls_json = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).bind(
    category,
    description_public,
    zone,
    municipio,
    modelo,
    deixei,
    provincia,
    found_date_approx,
    finder_contact,
    finder_whatsapp,
    holder_contact,
    partnerIdValue,
    JSON.stringify(privatePayload),
    JSON.stringify(questions),
    JSON.stringify(photoUrls),
    itemId
  ).run();

  return json({
    ok: true,
    item_id: itemId,
    partner_id: partnerIdValue,
    category,
    photo_urls: photoUrls
  });
}

// ---------- Partner endpoints ----------
async function handlePartner(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  const { action, data, session, identifier, password } = body;

  if (action === 'auth' || action === 'login') {
    const idRaw = clip(identifier || body.username || body.email, 120);
    const pw = String(password || '');
    if (!idRaw || !pw) return error('Introduza username/email e palavra-passe.', 401);

    const ip = clientIp(request);
    if (ip !== 'unknown') {
      try {
        const rl = await rateLimitCheck(env, `partner_login:${ip}`, AUTH_LOGIN_MAX, AUTH_LOGIN_WINDOW_HOURS);
        if (rl.limited) return error('Demasiadas tentativas. Aguarde e tente de novo.', 429);
      } catch (_) { /* ignore */ }
    }

    const idLower = idRaw.toLowerCase();
    const row = await env.DB.prepare(`
      SELECT id, name, type, municipio, address, status, username, email, password_hash
      FROM partners
      WHERE lower(username) = ? OR lower(email) = ?
      LIMIT 1
    `).bind(idLower, idLower).first();

    if (!row || !row.password_hash) return error('Credenciais inválidas.', 401);
    if (row.status === 'pending') {
      return error('Conta à espera de aprovação da Achados AO. Tente mais tarde.', 403);
    }
    if (row.status === 'suspended') return error('Posto suspenso. Contacte a Achados AO.', 403);
    if (row.status !== 'active') return error('Posto não activo. Contacte a Achados AO.', 403);
    const okPw = await verifyPassword(pw, row.password_hash);
    if (!okPw) return error('Credenciais inválidas.', 401);

    const sessionId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO partner_sessions (session_id, partner_id) VALUES (?, ?)`
    ).bind(sessionId, row.id).run();

    return json({
      ok: true,
      session: sessionId,
      partner: {
        id: row.id,
        name: row.name,
        type: row.type,
        municipio: row.municipio,
        address: row.address,
        status: row.status,
        username: row.username,
        email: row.email
      }
    });
  }

  if (!session) return error('Sessão em falta', 401);
  const partnerRow = await getPartnerBySession(env, session);
  if (!partnerRow) return error('Sessão inválida ou expirada', 401);
  if (partnerRow.status === 'pending') {
    return error('Conta à espera de aprovação da Achados AO.', 403);
  }
  if (partnerRow.status === 'suspended') return error('Posto suspenso.', 403);
  if (partnerRow.status !== 'active') return error('Posto não activo.', 403);

  const partner = {
    id: partnerRow.id,
    name: partnerRow.name,
    type: partnerRow.type,
    municipio: partnerRow.municipio,
    address: partnerRow.address,
    status: partnerRow.status,
    username: partnerRow.username,
    email: partnerRow.email
  };

  if (action === 'me') {
    return json({ ok: true, partner });
  }

  if (action === 'logout') {
    await env.DB.prepare(`DELETE FROM partner_sessions WHERE session_id = ?`).bind(session).run();
    return json({ ok: true });
  }

  if (action === 'change_password') {
    const current = String(data?.current_password || '');
    const next = String(data?.new_password || '');
    if (!current || !next) return error('Indique a palavra-passe actual e a nova.');
    if (next.length < MIN_PASSWORD_LEN) {
      return error(`A nova palavra-passe deve ter pelo menos ${MIN_PASSWORD_LEN} caracteres.`);
    }
    const full = await env.DB.prepare(
      `SELECT password_hash FROM partners WHERE id = ?`
    ).bind(partner.id).first();
    if (!full || !(await verifyPassword(current, full.password_hash))) {
      return error('Palavra-passe actual incorrecta.', 401);
    }
    const password_hash = await hashPassword(next);
    await env.DB.prepare(
      `UPDATE partners SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(password_hash, partner.id).run();
    return json({ ok: true, message: 'Palavra-passe actualizada.' });
  }

  if (action === 'list_items') {
    const { results } = await env.DB.prepare(`
      SELECT id, public_code, category, description_public, zone, municipio, modelo, deixei,
             provincia, found_date_approx, status, received_at, created_at, hold_until, partner_id,
             validation_questions_json, photo_urls_json, private_data_json,
             finder_contact, finder_whatsapp, holder_contact
      FROM items
      WHERE partner_id = ?
        AND deleted_at IS NULL
        AND status IN ('Entrega pendente', 'Recebido no posto', 'Em validação', 'Devolvido')
      ORDER BY
        CASE WHEN category = 'crianca' THEN 0 ELSE 1 END,
        created_at DESC
      LIMIT 100
    `).bind(partner.id).all();

    const items = (results || []).map((row) => {
      let private_data = {};
      try { private_data = JSON.parse(row.private_data_json || '{}'); } catch (_) {}
      const holdActive = row.hold_until
        ? (Date.parse(String(row.hold_until).replace(' ', 'T') + 'Z') > Date.now())
        : false;
      return {
        id: row.id,
        public_code: row.public_code,
        category: row.category,
        description_public: row.description_public,
        zone: row.zone,
        municipio: row.municipio,
        modelo: row.modelo,
        deixei: row.deixei,
        provincia: row.provincia,
        found_date_approx: row.found_date_approx,
        status: row.status,
        received_at: row.received_at,
        created_at: row.created_at,
        hold_until: row.hold_until,
        hold_active: holdActive,
        partner_id: row.partner_id,
        is_priority: row.category === 'crianca',
        is_people: PEOPLE_CATEGORIES.includes(row.category),
        validation_questions: parseJsonArray(row.validation_questions_json),
        photo_urls: parseJsonArray(row.photo_urls_json),
        finder_contact: row.finder_contact,
        finder_whatsapp: row.finder_whatsapp,
        holder_contact: row.holder_contact,
        // Partner may see private fields for mediation / correction
        private_data: (PEOPLE_CATEGORIES.includes(row.category) || CHALLENGE_CATEGORIES.includes(row.category))
          ? private_data
          : undefined
      };
    });
    return json({ ok: true, items });
  }

  if (action === 'update_item') {
    return handleUpdateItem(env, data, { role: 'partner', partner });
  }

  if (action === 'confirm_receipt') {
    const itemId = data?.item_id;
    if (!itemId) return error('item_id em falta');

    const item = await env.DB.prepare(
      `SELECT id, status, partner_id, public_code, finder_contact, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();

    if (!item || item.deleted_at) return error('Item não encontrado', 404);
    if (item.partner_id !== partner.id) return error('Este item não pertence a este posto', 403);
    if (item.status !== 'Entrega pendente') return error('Item já não está pendente de entrega');

    const questions = normalizeQuestions(data?.validation_questions);
    if (questions.length) {
      await env.DB.prepare(`
        UPDATE items
        SET status = 'Recebido no posto',
            received_at = datetime('now'),
            updated_at = datetime('now'),
            validation_questions_json = ?
        WHERE id = ?
      `).bind(JSON.stringify(questions), itemId).run();
    } else {
      await env.DB.prepare(`
        UPDATE items
        SET status = 'Recebido no posto', received_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).bind(itemId).run();
    }

    // Award points once per item (idempotent via UNIQUE item_id)
    let pointsAwarded = 0;
    const contact = (item.finder_contact || '').trim();
    if (contact) {
      const existing = await env.DB.prepare(
        `SELECT id FROM points_ledger WHERE item_id = ?`
      ).bind(itemId).first();
      if (!existing) {
        try {
          await env.DB.prepare(`
            INSERT INTO points_ledger (id, item_id, public_code, finder_contact, points, reason, partner_id)
            VALUES (?, ?, ?, ?, ?, 'confirm_receipt', ?)
          `).bind(
            generateId(),
            itemId,
            item.public_code || null,
            contact,
            POINTS_PER_CONFIRM,
            partner.id
          ).run();
          pointsAwarded = POINTS_PER_CONFIRM;
        } catch (e) {
          // UNIQUE race or missing table – do not fail the confirmation
          console.error('points_ledger insert failed', e);
        }
      }
    }

    return json({ ok: true, status: 'Recebido no posto', points_awarded: pointsAwarded });
  }

  if (action === 'set_questions') {
    const itemId = data?.item_id;
    if (!itemId) return error('item_id em falta');
    const item = await env.DB.prepare(
      `SELECT id, partner_id, status, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();
    if (!item || item.deleted_at) return error('Item não encontrado', 404);
    if (item.partner_id !== partner.id) return error('Este item não pertence a este posto', 403);

    const questions = normalizeQuestions(data?.validation_questions);
    await env.DB.prepare(`
      UPDATE items SET validation_questions_json = ?, updated_at = datetime('now') WHERE id = ?
    `).bind(JSON.stringify(questions), itemId).run();
    return json({ ok: true, validation_questions: questions });
  }

  if (action === 'list_claims') {
    const { results } = await env.DB.prepare(`
      SELECT c.id, c.item_id, c.public_code, c.claimant_contact, c.answers_json, c.status,
             c.partner_note, c.created_at,
             i.description_public, i.category, i.status AS item_status,
             i.validation_questions_json
      FROM claims c
      JOIN items i ON i.id = c.item_id
      WHERE i.partner_id = ?
      ORDER BY c.created_at DESC
      LIMIT 100
    `).bind(partner.id).all();

    const claims = (results || []).map((row) => ({
      id: row.id,
      item_id: row.item_id,
      public_code: row.public_code,
      claimant_contact: row.claimant_contact,
      answers: parseJsonArray(row.answers_json),
      validation_questions: parseJsonArray(row.validation_questions_json),
      status: row.status,
      partner_note: row.partner_note,
      created_at: row.created_at,
      description_public: row.description_public,
      category: row.category,
      item_status: row.item_status
    }));
    return json({ ok: true, claims });
  }

  if (action === 'respond_claim') {
    const claimId = data?.claim_id;
    const newStatus = data?.status;
    const note = data?.partner_note != null ? String(data.partner_note).trim() : null;

    if (!claimId || !newStatus) return error('claim_id e status obrigatórios');
    if (!CLAIM_STATUSES.includes(newStatus)) return error('Estado de reclamação inválido');

    const claim = await env.DB.prepare(`
      SELECT c.id, c.item_id, c.status, i.partner_id, i.status AS item_status
      FROM claims c
      JOIN items i ON i.id = c.item_id
      WHERE c.id = ?
    `).bind(claimId).first();

    if (!claim) return error('Reclamação não encontrada', 404);
    if (claim.partner_id !== partner.id) return error('Esta reclamação não pertence a este posto', 403);

    await env.DB.prepare(`
      UPDATE claims SET status = ?, partner_note = COALESCE(?, partner_note), updated_at = datetime('now')
      WHERE id = ?
    `).bind(newStatus, note, claimId).run();

    if (newStatus === 'aceite' && claim.item_status !== 'Devolvido' && claim.item_status !== 'Encerrado') {
      // Start 7-day carência
      await env.DB.prepare(`
        UPDATE items
        SET status = 'Em validação',
            hold_until = datetime('now', '+7 days'),
            updated_at = datetime('now')
        WHERE id = ?
      `).bind(claim.item_id).run();
    }

    return json({ ok: true, status: newStatus });
  }

  // ---- Phase 3: release_hold (partner) ----
  if (action === 'release_hold') {
    const itemId = data?.item_id;
    if (!itemId) return error('item_id em falta');
    const item = await env.DB.prepare(
      `SELECT id, partner_id, status, hold_until, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();
    if (!item || item.deleted_at) return error('Item não encontrado', 404);
    if (item.partner_id !== partner.id) return error('Este item não pertence a este posto', 403);
    await env.DB.prepare(`
      UPDATE items SET hold_until = NULL, updated_at = datetime('now') WHERE id = ?
    `).bind(itemId).run();
    return json({ ok: true, hold_until: null, message: 'Hold libertado. Pode confirmar a devolução.' });
  }

  // ---- Phase 3: confirm_return (partner) – only if hold expired or cleared ----
  if (action === 'confirm_return') {
    const itemId = data?.item_id;
    if (!itemId) return error('item_id em falta');
    const item = await env.DB.prepare(
      `SELECT id, partner_id, status, hold_until, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();
    if (!item || item.deleted_at) return error('Item não encontrado', 404);
    if (item.partner_id !== partner.id) return error('Este item não pertence a este posto', 403);
    if (item.status === 'Devolvido' || item.status === 'Encerrado') {
      return error('Item já está devolvido ou encerrado');
    }
    if (item.hold_until) {
      const holdTs = Date.parse(item.hold_until.replace(' ', 'T') + 'Z');
      if (!Number.isNaN(holdTs) && holdTs > Date.now()) {
        return error('Ainda em período de carência (7 dias). Liberte o hold ou aguarde o prazo.', 409);
      }
    }
    await env.DB.prepare(`
      UPDATE items SET status = 'Devolvido', hold_until = NULL, updated_at = datetime('now') WHERE id = ?
    `).bind(itemId).run();
    return json({ ok: true, status: 'Devolvido', show_donation_cta: true });
  }

  return error('Acção desconhecida');
}

// ---------- Admin endpoints ----------
async function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.byteLength !== bufB.byteLength) {
    await crypto.subtle.digest('SHA-256', bufA);
    return false;
  }
  return crypto.subtle.timingSafeEqual(bufA, bufB);
}

async function handleAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) {
    return error('Admin não configurado. Defina o secret ADMIN_PASSWORD.', 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  const { action, password, session, data } = body;

  if (action === 'auth') {
    if (!password) return error('Password em falta', 401);
    const ok = await timingSafeEqual(password, env.ADMIN_PASSWORD);
    if (!ok) return error('Password incorrecta', 401);

    const sessionId = crypto.randomUUID();
    try {
      await env.DB.prepare(
        `INSERT INTO admin_sessions (session_id) VALUES (?)`
      ).bind(sessionId).run();
    } catch (e) {
      console.error('admin session insert failed', e);
      return error('Não foi possível criar sessão', 500);
    }
    return json({ ok: true, session: sessionId });
  }

  if (!session) return error('Sessão em falta', 401);
  try {
    const row = await env.DB.prepare(
      `SELECT session_id FROM admin_sessions WHERE session_id = ?`
    ).bind(session).first();
    if (!row) return error('Sessão inválida', 401);
  } catch (e) {
    console.error('admin session check failed', e);
    return error('Erro ao validar sessão', 500);
  }

  if (action === 'list_partners') {
    const { results } = await env.DB.prepare(`
      SELECT id, name, type, address, municipio, provincia, status,
             contact_phone, contact_name, application_note, admin_note,
             applied_at, username, email, created_at
      FROM partners
      ORDER BY
        CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
        COALESCE(applied_at, created_at) DESC
      LIMIT 200
    `).all();
    const partners = (results || []).map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type,
      address: p.address,
      municipio: p.municipio,
      provincia: p.provincia,
      status: p.status,
      contact_phone: p.contact_phone || null,
      contact_name: p.contact_name || null,
      application_note: p.application_note || null,
      admin_note: p.admin_note || null,
      applied_at: p.applied_at || null,
      created_at: p.created_at,
      username: p.username || null,
      email: p.email || null
    }));
    return json({ ok: true, partners });
  }

  if (action === 'rotate_partner_token') {
    const partnerId = data?.partner_id;
    if (!partnerId) return error('partner_id obrigatório');

    const row = await env.DB.prepare(
      `SELECT id FROM partners WHERE id = ?`
    ).bind(partnerId).first();
    if (!row) return error('Parceiro não encontrado', 404);

    const plain = await generatePartnerToken();
    const hashed = await hashToken(plain);
    await env.DB.prepare(
      `UPDATE partners SET api_token_hash = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(hashed, partnerId).run();

    return json({ ok: true, token: plain, partner_id: partnerId });
  }

  if (action === 'approve_partner') {
    const partnerId = data?.partner_id;
    if (!partnerId) return error('partner_id obrigatório');

    const row = await env.DB.prepare(
      `SELECT id, status FROM partners WHERE id = ?`
    ).bind(partnerId).first();
    if (!row) return error('Parceiro não encontrado', 404);
    if (row.status !== 'pending' && row.status !== 'suspended') {
      return error('Só é possível activar pedidos pending ou suspended.', 409);
    }

    await env.DB.prepare(`
      UPDATE partners
      SET status = 'active', updated_at = datetime('now')
      WHERE id = ?
    `).bind(partnerId).run();

    return json({ ok: true, partner_id: partnerId, status: 'active' });
  }

  if (action === 'list_password_resets') {
    const { results } = await env.DB.prepare(`
      SELECT id, role, identifier, phone, message, status, created_at, handled_at
      FROM password_reset_requests
      ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, created_at DESC
      LIMIT 100
    `).all();
    return json({ ok: true, requests: results || [] });
  }

  if (action === 'handle_password_reset') {
    const reqId = data?.id;
    if (!reqId) return error('id obrigatório');
    await env.DB.prepare(`
      UPDATE password_reset_requests
      SET status = 'handled', handled_at = datetime('now')
      WHERE id = ?
    `).bind(reqId).run();
    return json({ ok: true });
  }

  if (action === 'set_partner_password') {
    const partnerId = data?.partner_id;
    const newPw = String(data?.new_password || '');
    if (!partnerId || newPw.length < MIN_PASSWORD_LEN) {
      return error('partner_id e nova palavra-passe (mín. 6) obrigatórios.');
    }
    const password_hash = await hashPassword(newPw);
    await env.DB.prepare(
      `UPDATE partners SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(password_hash, partnerId).run();
    return json({ ok: true });
  }

  if (action === 'reject_partner') {
    const partnerId = data?.partner_id;
    if (!partnerId) return error('partner_id obrigatório');
    const note = clip(data?.admin_note, 500);

    const row = await env.DB.prepare(
      `SELECT id, status FROM partners WHERE id = ?`
    ).bind(partnerId).first();
    if (!row) return error('Parceiro não encontrado', 404);
    if (row.status !== 'pending') {
      return error('Só é possível rejeitar pedidos em estado pending.', 409);
    }

    await env.DB.prepare(`
      UPDATE partners
      SET status = 'suspended', admin_note = ?, updated_at = datetime('now')
      WHERE id = ?
    `).bind(note || null, partnerId).run();

    return json({ ok: true, partner_id: partnerId, status: 'suspended' });
  }

  if (action === 'list_items') {
    const statusFilter = data?.status || '';
    const includeDeleted = data?.include_deleted === true;
    const publicCode = normalizePublicCode(data?.public_code);
    let sql = `
      SELECT i.id, i.public_code, i.category, i.description_public, i.zone, i.municipio,
             i.modelo, i.status, i.created_at, i.received_at, i.partner_id, i.deleted_at,
             i.photo_urls_json, i.hold_until, i.private_data_json,
             i.finder_contact, i.finder_whatsapp, i.holder_contact, i.deixei,
             i.provincia, i.found_date_approx,
             i.validation_questions_json, p.name AS partner_name
      FROM items i
      LEFT JOIN partners p ON p.id = i.partner_id
    `;
    const params = [];
    const where = [];
    if (!includeDeleted) {
      where.push(`i.deleted_at IS NULL`);
    }
    if (statusFilter && ALLOWED_STATUSES.includes(statusFilter)) {
      where.push(`i.status = ?`);
      params.push(statusFilter);
    }
    if (publicCode) {
      // Exact match after normalize (case/spaces/hyphen variants)
      where.push(`replace(upper(i.public_code), ' ', '') = ?`);
      params.push(publicCode);
    }
    if (where.length) sql += ` WHERE ` + where.join(' AND ');
    sql += ` ORDER BY CASE WHEN i.category = 'crianca' THEN 0 ELSE 1 END, i.created_at DESC LIMIT ${publicCode ? 10 : 100}`;
    const stmt = env.DB.prepare(sql);
    const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();
    const items = (results || []).map((row) => {
      let private_data = undefined;
      if (PEOPLE_CATEGORIES.includes(row.category) || CHALLENGE_CATEGORIES.includes(row.category)) {
        try { private_data = JSON.parse(row.private_data_json || '{}'); } catch (_) { private_data = {}; }
      }
      const holdActive = row.hold_until
        ? (Date.parse(String(row.hold_until).replace(' ', 'T') + 'Z') > Date.now())
        : false;
      return {
        ...row,
        photo_urls: parseJsonArray(row.photo_urls_json),
        validation_questions: parseJsonArray(row.validation_questions_json),
        private_data,
        hold_active: holdActive,
        is_priority: row.category === 'crianca',
        is_people: PEOPLE_CATEGORIES.includes(row.category),
        private_data_json: undefined,
        validation_questions_json: undefined
      };
    });
    return json({ ok: true, items });
  }

  if (action === 'soft_delete') {
    const itemId = data?.item_id;
    if (!itemId) return error('item_id obrigatório');

    const item = await env.DB.prepare(
      `SELECT id, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();
    if (!item) return error('Item não encontrado', 404);

    if (!item.deleted_at) {
      await env.DB.prepare(`
        UPDATE items SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?
      `).bind(itemId).run();
    }
    return json({ ok: true, deleted: true });
  }

  if (action === 'set_status') {
    const itemId = data?.item_id;
    const newStatus = data?.status;
    if (!itemId || !newStatus) return error('item_id e status obrigatórios');
    if (!ALLOWED_STATUSES.includes(newStatus)) return error('Estado inválido');

    const item = await env.DB.prepare(
      `SELECT id, status, hold_until, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();
    if (!item) return error('Item não encontrado', 404);
    if (item.deleted_at) return error('Item eliminado: não é possível alterar o estado');

    // Block Devolvido while 7-day hold is still active (unless admin also clears hold first)
    if (newStatus === 'Devolvido' && item.hold_until) {
      const holdTs = Date.parse(String(item.hold_until).replace(' ', 'T') + 'Z');
      if (!Number.isNaN(holdTs) && holdTs > Date.now()) {
        return error('Item ainda em carência de 7 dias. Liberte o hold primeiro ou aguarde o prazo.', 409);
      }
    }

    const extra =
      newStatus === 'Recebido no posto' && item.status === 'Entrega pendente'
        ? `, received_at = datetime('now')`
        : '';
    const clearHold = newStatus === 'Devolvido' ? `, hold_until = NULL` : '';

    await env.DB.prepare(`
      UPDATE items SET status = ?, updated_at = datetime('now')${extra}${clearHold} WHERE id = ?
    `).bind(newStatus, itemId).run();

    return json({ ok: true, status: newStatus });
  }

  if (action === 'update_item') {
    return handleUpdateItem(env, data, { role: 'admin' });
  }

  if (action === 'list_claims') {
    const statusFilter = data?.status || '';
    const includeArchived = data?.include_archived === true;
    const publicCode = normalizePublicCode(data?.public_code);
    let sql = `
      SELECT c.id, c.item_id, c.public_code, c.claimant_contact, c.answers_json, c.status,
             c.partner_note, c.created_at, c.archived_at,
             i.description_public, i.category, i.status AS item_status,
             i.validation_questions_json, i.private_data_json, i.photo_urls_json,
             p.name AS partner_name
      FROM claims c
      JOIN items i ON i.id = c.item_id
      LEFT JOIN partners p ON p.id = i.partner_id
    `;
    const params = [];
    const where = [];
    if (statusFilter && CLAIM_STATUSES.includes(statusFilter)) {
      where.push(`c.status = ?`);
      params.push(statusFilter);
    }
    if (!includeArchived) {
      where.push(`c.archived_at IS NULL`);
    }
    if (publicCode) {
      where.push(`replace(upper(c.public_code), ' ', '') = ?`);
      params.push(publicCode);
    }
    if (where.length) sql += ` WHERE ` + where.join(' AND ');
    sql += ` ORDER BY c.created_at DESC LIMIT ${publicCode ? 20 : 100}`;
    const stmt = env.DB.prepare(sql);
    const { results } = params.length ? await stmt.bind(...params).all() : await stmt.all();

    const claims = (results || []).map((row) => {
      let private_data = {};
      try { private_data = JSON.parse(row.private_data_json || '{}'); } catch (_) {}
      const isSensitive =
        PEOPLE_CATEGORIES.includes(row.category) || CHALLENGE_CATEGORIES.includes(row.category);
      return {
        id: row.id,
        item_id: row.item_id,
        public_code: row.public_code,
        claimant_contact: row.claimant_contact,
        answers: parseJsonArray(row.answers_json),
        validation_questions: parseJsonArray(row.validation_questions_json),
        status: row.status,
        partner_note: row.partner_note,
        created_at: row.created_at,
        archived_at: row.archived_at || null,
        description_public: row.description_public,
        category: row.category,
        item_status: row.item_status,
        partner_name: row.partner_name,
        // Admin-only: identity context + full photos for the claimed item
        private_data: isSensitive ? private_data : {},
        photo_urls: parseJsonArray(row.photo_urls_json)
      };
    });
    return json({ ok: true, claims });
  }

  if (action === 'delete_claim') {
    const claimId = data?.claim_id;
    if (!claimId) return error('claim_id obrigatório');
    const row = await env.DB.prepare(`SELECT id FROM claims WHERE id = ?`).bind(claimId).first();
    if (!row) return error('Reclamação não encontrada', 404);
    await env.DB.prepare(`DELETE FROM claims WHERE id = ?`).bind(claimId).run();
    return json({ ok: true, deleted: true });
  }

  if (action === 'archive_claim') {
    const claimId = data?.claim_id;
    if (!claimId) return error('claim_id obrigatório');
    const row = await env.DB.prepare(`SELECT id, archived_at FROM claims WHERE id = ?`).bind(claimId).first();
    if (!row) return error('Reclamação não encontrada', 404);
    if (row.archived_at) return json({ ok: true, archived_at: row.archived_at });
    await env.DB.prepare(`
      UPDATE claims SET archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ?
    `).bind(claimId).run();
    return json({ ok: true, archived: true });
  }

  if (action === 'respond_claim') {
    const claimId = data?.claim_id;
    const newStatus = data?.status;
    const note = data?.partner_note != null ? String(data.partner_note).trim() : null;

    if (!claimId || !newStatus) return error('claim_id e status obrigatórios');
    if (!CLAIM_STATUSES.includes(newStatus)) return error('Estado de reclamação inválido');

    const claim = await env.DB.prepare(`
      SELECT c.id, c.item_id, i.status AS item_status
      FROM claims c
      JOIN items i ON i.id = c.item_id
      WHERE c.id = ?
    `).bind(claimId).first();

    if (!claim) return error('Reclamação não encontrada', 404);

    await env.DB.prepare(`
      UPDATE claims SET status = ?, partner_note = COALESCE(?, partner_note), updated_at = datetime('now')
      WHERE id = ?
    `).bind(newStatus, note, claimId).run();

    if (newStatus === 'aceite' && claim.item_status !== 'Devolvido' && claim.item_status !== 'Encerrado') {
      await env.DB.prepare(`
        UPDATE items
        SET status = 'Em validação',
            hold_until = datetime('now', '+7 days'),
            updated_at = datetime('now')
        WHERE id = ?
      `).bind(claim.item_id).run();
    }

    return json({ ok: true, status: newStatus });
  }

  // Admin force release hold
  if (action === 'release_hold') {
    const itemId = data?.item_id;
    if (!itemId) return error('item_id obrigatório');
    const item = await env.DB.prepare(
      `SELECT id, deleted_at FROM items WHERE id = ?`
    ).bind(itemId).first();
    if (!item || item.deleted_at) return error('Item não encontrado', 404);
    await env.DB.prepare(`
      UPDATE items SET hold_until = NULL, updated_at = datetime('now') WHERE id = ?
    `).bind(itemId).run();
    return json({ ok: true, hold_until: null });
  }

  if (action === 'list_donations') {
    const { results } = await env.DB.prepare(`
      SELECT id, item_id, public_code, contact, amount_note, handled_at, created_at
      FROM donations_intent
      ORDER BY created_at DESC
      LIMIT 100
    `).all();
    return json({ ok: true, donations: results || [] });
  }

  if (action === 'delete_donation') {
    const donationId = data?.donation_id;
    if (!donationId) return error('donation_id obrigatório');
    const row = await env.DB.prepare(
      `SELECT id FROM donations_intent WHERE id = ?`
    ).bind(donationId).first();
    if (!row) return error('Intenção não encontrada', 404);
    await env.DB.prepare(`DELETE FROM donations_intent WHERE id = ?`).bind(donationId).run();
    return json({ ok: true, deleted: true });
  }

  if (action === 'mark_donation_handled') {
    const donationId = data?.donation_id;
    const handled = data?.handled !== false;
    if (!donationId) return error('donation_id obrigatório');
    const row = await env.DB.prepare(
      `SELECT id FROM donations_intent WHERE id = ?`
    ).bind(donationId).first();
    if (!row) return error('Intenção não encontrada', 404);
    if (handled) {
      await env.DB.prepare(`
        UPDATE donations_intent SET handled_at = datetime('now') WHERE id = ?
      `).bind(donationId).run();
    } else {
      await env.DB.prepare(`
        UPDATE donations_intent SET handled_at = NULL WHERE id = ?
      `).bind(donationId).run();
    }
    return json({ ok: true, handled });
  }

  if (action === 'list_points') {
    const { results } = await env.DB.prepare(`
      SELECT pl.id, pl.item_id, pl.public_code, pl.finder_contact, pl.points,
             pl.reason, pl.partner_id, pl.created_at,
             p.name AS partner_name
      FROM points_ledger pl
      LEFT JOIN partners p ON p.id = pl.partner_id
      ORDER BY pl.created_at DESC
      LIMIT 100
    `).all();

    const entries = (results || []).map((row) => ({
      id: row.id,
      item_id: row.item_id,
      public_code: row.public_code,
      finder_contact: row.finder_contact || null,
      points: row.points,
      reason: row.reason,
      partner_id: row.partner_id,
      partner_name: row.partner_name || null,
      created_at: row.created_at
    }));

    const totalRow = await env.DB.prepare(
      `SELECT COALESCE(SUM(points), 0) AS total_points, COUNT(*) AS entry_count FROM points_ledger`
    ).first();

    return json({
      ok: true,
      entries,
      total_points: totalRow?.total_points ?? 0,
      entry_count: totalRow?.entry_count ?? 0
    });
  }

  if (action === 'delete_points_entry') {
    const entryId = data?.entry_id;
    if (!entryId) return error('entry_id obrigatório');
    const row = await env.DB.prepare(
      `SELECT id FROM points_ledger WHERE id = ?`
    ).bind(entryId).first();
    if (!row) return error('Registo de pontos não encontrado', 404);
    await env.DB.prepare(`DELETE FROM points_ledger WHERE id = ?`).bind(entryId).run();
    return json({ ok: true, deleted: true });
  }

  if (action === 'update_partner') {
    const partnerId = data?.partner_id;
    if (!partnerId) return error('partner_id obrigatório');
    const name = clip(data?.name, 120);
    const type = clip(data?.type, 40);
    const address = clip(data?.address, 200);
    const municipio = clip(data?.municipio, 80);
    const provincia = clip(data?.provincia, 80) || 'Luanda';
    if (!name || !type || !address || !municipio) {
      return error('name, type, address e municipio são obrigatórios');
    }
    if (!PARTNER_TYPES.includes(type)) return error('Tipo de parceiro inválido');
    const row = await env.DB.prepare(
      `SELECT id FROM partners WHERE id = ?`
    ).bind(partnerId).first();
    if (!row) return error('Parceiro não encontrado', 404);
    await env.DB.prepare(`
      UPDATE partners
      SET name = ?, type = ?, address = ?, municipio = ?, provincia = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).bind(name, type, address, municipio, provincia, partnerId).run();
    return json({ ok: true, partner_id: partnerId });
  }

  if (action === 'delete_partner') {
    const partnerId = data?.partner_id;
    if (!partnerId) return error('partner_id obrigatório');
    const row = await env.DB.prepare(
      `SELECT id FROM partners WHERE id = ?`
    ).bind(partnerId).first();
    if (!row) return error('Parceiro não encontrado', 404);
    // Detach items first (FK partner_id → partners.id)
    await env.DB.prepare(
      `UPDATE items SET partner_id = NULL WHERE partner_id = ?`
    ).bind(partnerId).run();
    await env.DB.prepare(`DELETE FROM partners WHERE id = ?`).bind(partnerId).run();
    return json({ ok: true, deleted: true });
  }


  if (action === 'list_agents') {
    const statusFilter = clip(data?.status, 20);
    let sql = `
      SELECT id, full_name, username, email, phone, province, municipio, zona,
             role, credential_number, status, user_id, photo_url, motivation,
             created_at, updated_at, approved_at
      FROM agents`;
    const binds = [];
    if (statusFilter && ['pending', 'active', 'suspended'].includes(statusFilter)) {
      sql += ` WHERE status = ?`;
      binds.push(statusFilter);
    }
    sql += ` ORDER BY
        CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
        created_at DESC
      LIMIT 300`;
    const stmt = env.DB.prepare(sql);
    const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    return json({ ok: true, agents: results || [] });
  }

  if (action === 'approve_agent') {
    const agentId = data?.agent_id;
    if (!agentId) return error('agent_id obrigatório');
    const row = await env.DB.prepare(`SELECT id, status FROM agents WHERE id = ?`).bind(agentId).first();
    if (!row) return error('Agente não encontrado', 404);
    if (row.status !== 'pending' && row.status !== 'suspended') {
      return error('Só é possível activar pedidos pending ou suspended.', 409);
    }
    await env.DB.prepare(`
      UPDATE agents
      SET status = 'active', approved_at = COALESCE(approved_at, datetime('now')), updated_at = datetime('now')
      WHERE id = ?
    `).bind(agentId).run();
    return json({ ok: true, agent_id: agentId, status: 'active' });
  }

  if (action === 'reject_agent') {
    const agentId = data?.agent_id;
    if (!agentId) return error('agent_id obrigatório');
    const row = await env.DB.prepare(`SELECT id, status FROM agents WHERE id = ?`).bind(agentId).first();
    if (!row) return error('Agente não encontrado', 404);
    if (row.status !== 'pending') {
      return error('Só é possível rejeitar pedidos em estado pending.', 409);
    }
    await env.DB.prepare(`DELETE FROM agent_sessions WHERE agent_id = ?`).bind(agentId).run();
    await env.DB.prepare(`DELETE FROM agents WHERE id = ?`).bind(agentId).run();
    return json({ ok: true, deleted: true });
  }

  if (action === 'suspend_agent') {
    const agentId = data?.agent_id;
    if (!agentId) return error('agent_id obrigatório');
    const row = await env.DB.prepare(`SELECT id FROM agents WHERE id = ?`).bind(agentId).first();
    if (!row) return error('Agente não encontrado', 404);
    await env.DB.prepare(`
      UPDATE agents SET status = 'suspended', updated_at = datetime('now') WHERE id = ?
    `).bind(agentId).run();
    await env.DB.prepare(`DELETE FROM agent_sessions WHERE agent_id = ?`).bind(agentId).run();
    return json({ ok: true, agent_id: agentId, status: 'suspended' });
  }

  if (action === 'set_agent_role') {
    const agentId = data?.agent_id;
    const role = clip(data?.role, 20);
    if (!agentId || !AGENT_ROLES.includes(role)) {
      return error('agent_id e role válidos obrigatórios (nacional|provincial|municipal|agente).');
    }
    await env.DB.prepare(`
      UPDATE agents SET role = ?, updated_at = datetime('now') WHERE id = ?
    `).bind(role, agentId).run();
    return json({ ok: true, agent_id: agentId, role });
  }

  if (action === 'set_agent_credential') {
    const agentId = data?.agent_id;
    const credential = clip(data?.credential_number, 40) || null;
    if (!agentId) return error('agent_id obrigatório');
    if (credential) {
      const taken = await env.DB.prepare(
        `SELECT id FROM agents WHERE credential_number = ? AND id != ? LIMIT 1`
      ).bind(credential, agentId).first();
      if (taken) return error('Número de credenciamento já em uso.');
    }
    await env.DB.prepare(`
      UPDATE agents SET credential_number = ?, updated_at = datetime('now') WHERE id = ?
    `).bind(credential, agentId).run();
    return json({ ok: true, agent_id: agentId, credential_number: credential });
  }

  if (action === 'set_agent_photo') {
    const agentId = data?.agent_id;
    const photo_url = clip(data?.photo_url, 500) || null;
    if (!agentId) return error('agent_id obrigatório');
    await env.DB.prepare(`
      UPDATE agents SET photo_url = ?, updated_at = datetime('now') WHERE id = ?
    `).bind(photo_url, agentId).run();
    return json({ ok: true, agent_id: agentId, photo_url });
  }

  if (action === 'set_agent_password') {
    const agentId = data?.agent_id;
    const newPw = String(data?.new_password || '');
    if (!agentId || newPw.length < MIN_PASSWORD_LEN) {
      return error('agent_id e nova palavra-passe (mín. 6) obrigatórios.');
    }
    const password_hash = await hashPassword(newPw);
    await env.DB.prepare(
      `UPDATE agents SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
    ).bind(password_hash, agentId).run();
    return json({ ok: true });
  }

  if (action === 'counts') {
    const [claimsRow, partnersRow, itemsRow, donationsRow, agentsRow] = await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM claims
         WHERE status IN ('pendente', 'em_analise') AND archived_at IS NULL`
      ).first(),
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM partners WHERE status = 'pending'`
      ).first(),
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM items WHERE status = 'Entrega pendente' AND deleted_at IS NULL`
      ).first(),
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM donations_intent WHERE handled_at IS NULL`
      ).first(),
      env.DB.prepare(
        `SELECT COUNT(*) AS n FROM agents WHERE status = 'pending'`
      ).first()
    ]);
    return json({
      ok: true,
      claims: claimsRow?.n ?? 0,
      partners: partnersRow?.n ?? 0,
      items: itemsRow?.n ?? 0,
      donations: donationsRow?.n ?? 0,
      agents: agentsRow?.n ?? 0
    });
  }

  if (action === 'logout') {
    if (session) {
      try {
        await env.DB.prepare(
          `DELETE FROM admin_sessions WHERE session_id = ?`
        ).bind(session).run();
      } catch (e) {
        console.error('admin logout failed', e);
      }
    }
    return json({ ok: true });
  }

  return error('Acção desconhecida');
}

// ---------- Public donation intent (no payment data) ----------
async function handleDonationIntent(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }
  const public_code = String(body.public_code || '').trim().toUpperCase() || null;
  const contact = String(body.contact || '').trim() || null;
  const amount_note = String(body.amount_note || '').trim() || null;
  let item_id = null;
  if (public_code) {
    const item = await env.DB.prepare(
      `SELECT id FROM items WHERE public_code = ? AND deleted_at IS NULL`
    ).bind(public_code).first();
    item_id = item?.id || null;
  }
  const id = generateId();
  await env.DB.prepare(`
    INSERT INTO donations_intent (id, item_id, public_code, contact, amount_note)
    VALUES (?, ?, ?, ?, ?)
  `).bind(id, item_id, public_code, contact, amount_note).run();

  return json({
    ok: true,
    message: 'Obrigado. A sua intenção de apoio foi registada.',
    donation_url: DONATION_EXTERNAL_URL,
    iban_hint: DONATION_IBAN_HINT
  });
}

/**
 * POST /points/lookup
 * Public: finder checks total points by the same phone/email used on submit.
 * Returns total only (no item list). Rate-limited per IP.
 */
async function handlePointsLookup(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('JSON inválido');
  }

  const raw = String(body.contact || '').trim();
  if (!raw || raw.length < 5) {
    return error('Indique o telefone ou e-mail usado no registo.');
  }
  if (raw.length > 120) {
    return error('Contacto inválido.');
  }

  // Rate limit by IP (1h window)
  const ip = clientIp(request);
  if (ip !== 'unknown') {
    const key = `points_lookup:${ip}`;
    try {
      const row = await env.DB.prepare(
        `SELECT count, window_start FROM rate_limits WHERE key = ?`
      ).bind(key).first();

      const now = new Date();
      let count = 0;
      let windowStart = now.toISOString();

      if (row) {
        const start = new Date(row.window_start);
        const hours = (now - start) / (1000 * 60 * 60);
        if (hours < POINTS_LOOKUP_WINDOW_HOURS) {
          count = row.count || 0;
          windowStart = row.window_start;
          if (count >= POINTS_LOOKUP_MAX) {
            return error('Demasiadas consultas. Tente dentro de uma hora.', 429);
          }
        }
      }

      await env.DB.prepare(
        `INSERT INTO rate_limits (key, count, window_start) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET count = ?, window_start = ?`
      ).bind(key, count + 1, windowStart, count + 1, windowStart).run();
    } catch (e) {
      console.error('points lookup rate limit failed', e);
    }
  }

  // Match exact trim or case-insensitive (emails). Phones stored as typed.
  const row = await env.DB.prepare(`
    SELECT COALESCE(SUM(points), 0) AS total_points
    FROM points_ledger
    WHERE finder_contact = ? OR lower(finder_contact) = lower(?)
  `).bind(raw, raw).first();

  return json({
    ok: true,
    total_points: Number(row?.total_points) || 0
  });
}

// ---------- Cloudinary signed upload (browser → Worker for signature → Cloudinary) ----------
async function sha1Hex(message) {
  const data = new TextEncoder().encode(message);
  const hash = await crypto.subtle.digest('SHA-1', data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Build Cloudinary upload signature.
 * Params to sign (sorted, joined with &, secret appended, SHA-1 hex).
 * Never include: file, cloud_name, resource_type, api_key.
 */
async function signCloudinaryParams(params, apiSecret) {
  const keys = Object.keys(params).sort();
  const toSign = keys.map((k) => `${k}=${params[k]}`).join('&') + apiSecret;
  return sha1Hex(toSign);
}

/**
 * POST /cloudinary/sign
 * Public endpoint: returns a short-lived signature so the browser can upload
 * directly to Cloudinary without the API secret.
 */
async function handleCloudinarySign(request, env) {
  const secret = env.CLOUDINARY_API_SECRET;
  if (!secret) {
    return error('Upload de fotografias temporariamente indisponível', 503);
  }

  // Optional body is ignored for now; fixed safe defaults only.
  // (Keeps the signed param set predictable and small.)
  if (request.method === 'POST' && request.headers.get('Content-Type')?.includes('application/json')) {
    try {
      await request.json();
    } catch {
      /* empty body is fine */
    }
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign = {
    folder: CLOUDINARY_FOLDER,
    timestamp: String(timestamp)
  };

  const signature = await signCloudinaryParams(paramsToSign, secret);

  return json({
    ok: true,
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    timestamp,
    signature,
    folder: CLOUDINARY_FOLDER,
    expires_in: CLOUDINARY_SIGN_TTL
  });
}

// ---------- Scheduled purge (soft-deleted items older than 30 days) ----------
async function purgeDeletedItems(env) {
  const old = await env.DB.prepare(`
    SELECT id FROM items
    WHERE deleted_at IS NOT NULL
      AND deleted_at < datetime('now', '-30 days')
    LIMIT 500
  `).all();
  const ids = (old.results || []).map((r) => r.id);
  if (!ids.length) {
    console.log('purgeDeletedItems: nothing to purge');
    return { purged_items: 0, purged_claims: 0 };
  }

  let purgedClaims = 0;
  for (const id of ids) {
    const claimsRes = await env.DB.prepare(`DELETE FROM claims WHERE item_id = ?`).bind(id).run();
    purgedClaims += claimsRes.meta?.changes || 0;
    await env.DB.prepare(`DELETE FROM items WHERE id = ?`).bind(id).run();
  }
  console.log(`purgeDeletedItems: items=${ids.length} claims=${purgedClaims}`);
  return { purged_items: ids.length, purged_claims: purgedClaims };
}

// ---------- User auth ----------
async function handleUserRegister(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  if (body.website || body.company_url) return json({ ok: true });

  const full_name = clip(body.full_name, 120);
  const username = clip(body.username, 20).toLowerCase();
  const email = normalizeEmail(body.email);
  const phone = clip(body.phone, 30);
  const address = clip(body.address, 200);
  const social = clip(body.social, 200);
  const password = String(body.password || '');

  if (!full_name || !username || !email || !phone || !password) {
    return error('Preencha nome, username, email, telefone e palavra-passe.');
  }
  if (!validateUsername(username)) {
    return error('Username inválido (3–20 caracteres: letras, números, . ou _).');
  }
  if (!isValidEmail(email)) return error('Email inválido.');
  if (password.length < MIN_PASSWORD_LEN) {
    return error(`A palavra-passe deve ter pelo menos ${MIN_PASSWORD_LEN} caracteres.`);
  }

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    try {
      const rl = await rateLimitCheck(env, `user_reg:${ip}`, AUTH_REG_MAX, AUTH_REG_WINDOW_HOURS);
      if (rl.limited) return error('Demasiados registos deste endereço. Tente amanhã.', 429);
    } catch (_) { /* ignore */ }
  }

  const takenU = await env.DB.prepare(
    `SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenU) return error('Username ou email já em uso.');
  const takenP = await env.DB.prepare(
    `SELECT id FROM partners WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenP) return error('Username ou email já em uso.');
  const takenA = await env.DB.prepare(
    `SELECT id FROM agents WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenA) return error('Username ou email já em uso.');

  const id = generateId();
  const password_hash = await hashPassword(password);
  try {
    await env.DB.prepare(`
      INSERT INTO users (id, full_name, username, email, phone, address, social, password_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(id, full_name, username, email, phone, address || null, social || null, password_hash).run();
  } catch (e) {
    console.error('user register failed', e);
    if (String(e.message || '').includes('UNIQUE')) return error('Username ou email já em uso.');
    return error('Não foi possível criar a conta.', 500);
  }

  const sessionId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO user_sessions (session_id, user_id) VALUES (?, ?)`
  ).bind(sessionId, id).run();

  const user = publicUser({
    id, full_name, username, email, phone, address, social, created_at: new Date().toISOString()
  });
  return json({ ok: true, session: sessionId, user });
}

async function handleUserLogin(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }

  const idRaw = clip(body.identifier || body.username || body.email, 120);
  const password = String(body.password || '');
  if (!idRaw || !password) return error('Introduza username/email e palavra-passe.');

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    try {
      const rl = await rateLimitCheck(env, `user_login:${ip}`, AUTH_LOGIN_MAX, AUTH_LOGIN_WINDOW_HOURS);
      if (rl.limited) return error('Demasiadas tentativas. Aguarde e tente de novo.', 429);
    } catch (_) { /* ignore */ }
  }

  const idLower = idRaw.toLowerCase();
  const row = await env.DB.prepare(`
    SELECT id, full_name, username, email, phone, address, social, password_hash, created_at
    FROM users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1
  `).bind(idLower, idLower).first();

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return error('Credenciais inválidas.', 401);
  }

  const sessionId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO user_sessions (session_id, user_id) VALUES (?, ?)`
  ).bind(sessionId, row.id).run();

  return json({ ok: true, session: sessionId, user: publicUser(row) });
}

async function handleUserLogout(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const session = body.session;
  if (session) {
    await env.DB.prepare(`DELETE FROM user_sessions WHERE session_id = ?`).bind(session).run();
  }
  return json({ ok: true });
}

async function handleUserMe(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const user = await getUserBySession(env, body.session);
  if (!user) return error('Sessão inválida', 401);
  return json({ ok: true, user: publicUser(user) });
}

async function handleUserUpdateProfile(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const user = await getUserBySession(env, body.session);
  if (!user) return error('Sessão inválida', 401);

  const full_name = clip(body.full_name, 120) || user.full_name;
  const phone = clip(body.phone, 30) || user.phone;
  const address = clip(body.address, 200);
  const social = clip(body.social, 200);

  await env.DB.prepare(`
    UPDATE users SET full_name = ?, phone = ?, address = ?, social = ?, updated_at = datetime('now')
    WHERE id = ?
  `).bind(full_name, phone, address || null, social || null, user.id).run();

  const updated = await env.DB.prepare(
    `SELECT id, full_name, username, email, phone, address, social, created_at FROM users WHERE id = ?`
  ).bind(user.id).first();
  return json({ ok: true, user: publicUser(updated) });
}

async function handleUserChangePassword(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const user = await getUserBySession(env, body.session);
  if (!user) return error('Sessão inválida', 401);

  const current = String(body.current_password || '');
  const next = String(body.new_password || '');
  if (!current || !next) return error('Indique a palavra-passe actual e a nova.');
  if (next.length < MIN_PASSWORD_LEN) {
    return error(`A nova palavra-passe deve ter pelo menos ${MIN_PASSWORD_LEN} caracteres.`);
  }

  const full = await env.DB.prepare(`SELECT password_hash FROM users WHERE id = ?`).bind(user.id).first();
  if (!full || !(await verifyPassword(current, full.password_hash))) {
    return error('Palavra-passe actual incorrecta.', 401);
  }
  const password_hash = await hashPassword(next);
  await env.DB.prepare(
    `UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`
  ).bind(password_hash, user.id).run();
  return json({ ok: true, message: 'Palavra-passe actualizada.' });
}

async function handleForgotPassword(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  if (body.website) return json({ ok: true });

  const role = body.role === 'partner' ? 'partner' : 'user';
  const identifier = clip(body.identifier, 120);
  const phone = clip(body.phone, 30);
  const message = clip(body.message, 1000);

  if (!identifier || !phone || !message) {
    return error('Indique username/email, telefone e uma mensagem.');
  }

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    try {
      const rl = await rateLimitCheck(env, `forgot:${ip}`, AUTH_FORGOT_MAX, AUTH_FORGOT_WINDOW_HOURS);
      if (rl.limited) return error('Demasiados pedidos. Tente amanhã.', 429);
    } catch (_) { /* ignore */ }
  }

  const id = generateId();
  await env.DB.prepare(`
    INSERT INTO password_reset_requests (id, role, identifier, phone, message, status)
    VALUES (?, ?, ?, ?, ?, 'open')
  `).bind(id, role, identifier, phone, message).run();

  return json({
    ok: true,
    message: 'Pedido enviado. A equipa Achados AO irá contactá-lo pelo telefone indicado.'
  });
}

async function handleUserMyItems(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const user = await getUserBySession(env, body.session);
  if (!user) return error('Sessão inválida', 401);

  const phoneDigits = String(user.phone || '').replace(/\D/g, '');
  const { results } = await env.DB.prepare(`
    SELECT id, public_code, category, description_public, zone, municipio, status,
           created_at, received_at, photo_urls_json, finder_contact
    FROM items
    WHERE deleted_at IS NULL
      AND (user_id = ? OR replace(replace(replace(finder_contact, ' ', ''), '+', ''), '-', '') LIKE ?)
    ORDER BY created_at DESC
    LIMIT 50
  `).bind(user.id, '%' + phoneDigits.slice(-9) + '%').all();

  return json({ ok: true, items: results || [] });
}

async function handleUserMyClaims(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const user = await getUserBySession(env, body.session);
  if (!user) return error('Sessão inválida', 401);

  const phoneDigits = String(user.phone || '').replace(/\D/g, '');
  const { results } = await env.DB.prepare(`
    SELECT c.id, c.public_code, c.status, c.created_at, c.claimant_contact,
           i.category, i.description_public, i.status AS item_status
    FROM claims c
    LEFT JOIN items i ON i.id = c.item_id
    WHERE c.user_id = ?
       OR replace(replace(replace(c.claimant_contact, ' ', ''), '+', ''), '-', '') LIKE ?
    ORDER BY c.created_at DESC
    LIMIT 50
  `).bind(user.id, '%' + phoneDigits.slice(-9) + '%').all();

  return json({ ok: true, claims: results || [] });
}

async function handleUserMyPoints(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const user = await getUserBySession(env, body.session);
  if (!user) return error('Sessão inválida', 401);

  const phoneDigits = String(user.phone || '').replace(/\D/g, '');
  const { results } = await env.DB.prepare(`
    SELECT id, public_code, points, reason, created_at
    FROM points_ledger
    WHERE replace(replace(replace(finder_contact, ' ', ''), '+', ''), '-', '') LIKE ?
    ORDER BY created_at DESC
    LIMIT 50
  `).bind('%' + phoneDigits.slice(-9) + '%').all();

  const total = (results || []).reduce((s, r) => s + (r.points || 0), 0);
  return json({ ok: true, total, entries: results || [] });
}


// ---------- Agents (Agentes de Cidadania) ----------
function publicAgent(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    username: row.username,
    email: row.email,
    phone: row.phone,
    province: row.province,
    municipio: row.municipio,
    zona: row.zona || null,
    role: row.role || 'agente',
    credential_number: row.credential_number || null,
    status: row.status,
    photo_url: row.photo_url || null,
    motivation: row.motivation || null,
    created_at: row.created_at,
    approved_at: row.approved_at || null
  };
}

function publicAgentCard(row) {
  if (!row) return null;
  return {
    id: row.id,
    full_name: row.full_name,
    province: row.province,
    municipio: row.municipio,
    zona: row.zona || null,
    role: row.role || 'agente',
    credential_number: row.credential_number || null,
    photo_url: row.photo_url || null
  };
}

async function getAgentBySession(env, sessionId) {
  if (!sessionId) return null;
  return env.DB.prepare(`
    SELECT a.id, a.full_name, a.username, a.email, a.phone, a.province, a.municipio, a.zona,
           a.role, a.credential_number, a.status, a.user_id, a.photo_url, a.motivation,
           a.created_at, a.approved_at
    FROM agent_sessions s
    JOIN agents a ON a.id = s.agent_id
    WHERE s.session_id = ?
  `).bind(sessionId).first();
}

async function handleAgentRegister(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  if (body.website || body.company_url) return json({ ok: true });

  const full_name = clip(body.full_name, 120);
  const username = clip(body.username, 20).toLowerCase();
  const email = normalizeEmail(body.email);
  const phone = clip(body.phone, 30);
  const province = clip(body.province || body.provincia, 80);
  const municipio = clip(body.municipio, 80);
  const zona = clip(body.zona, 80) || null;
  const motivation = clip(body.motivation, 500) || null;
  const password = String(body.password || '');
  const user_id = clip(body.user_id, 40) || null;

  if (!full_name || !username || !email || !phone || !province || !municipio || !password) {
    return error('Preencha nome, username, email, telefone, província, município e palavra-passe.');
  }
  if (!validateUsername(username)) {
    return error('Username inválido (3–20 caracteres: letras, números, . ou _).');
  }
  if (!isValidEmail(email)) return error('Email inválido.');
  if (password.length < MIN_PASSWORD_LEN) {
    return error(`A palavra-passe deve ter pelo menos ${MIN_PASSWORD_LEN} caracteres.`);
  }

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    try {
      const rl = await rateLimitCheck(env, `agent_reg:${ip}`, AGENT_REG_MAX, AGENT_REG_WINDOW_HOURS);
      if (rl.limited) return error('Demasiados registos deste endereço. Tente amanhã.', 429);
    } catch (_) { /* ignore */ }
  }

  const takenU = await env.DB.prepare(
    `SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenU) return error('Username ou email já em uso.');
  const takenP = await env.DB.prepare(
    `SELECT id FROM partners WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenP) return error('Username ou email já em uso.');
  const takenA = await env.DB.prepare(
    `SELECT id FROM agents WHERE lower(username) = ? OR lower(email) = ? LIMIT 1`
  ).bind(username, email).first();
  if (takenA) return error('Username ou email já em uso.');

  let linkedUserId = null;
  if (user_id) {
    const u = await env.DB.prepare(`SELECT id FROM users WHERE id = ?`).bind(user_id).first();
    if (u) linkedUserId = u.id;
  }

  const id = generateId();
  const password_hash = await hashPassword(password);
  try {
    await env.DB.prepare(`
      INSERT INTO agents (
        id, full_name, username, email, phone, password_hash,
        province, municipio, zona, role, status, user_id, motivation,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, 'agente', 'pending', ?, ?,
        datetime('now'), datetime('now')
      )
    `).bind(
      id, full_name, username, email, phone, password_hash,
      province, municipio, zona, linkedUserId, motivation
    ).run();
  } catch (e) {
    console.error('agent register failed', e);
    if (String(e.message || '').includes('UNIQUE')) return error('Username ou email já em uso.');
    return error('Não foi possível registar. Tente novamente.', 500);
  }

  return json({
    ok: true,
    message: 'Pedido enviado. Aguarde a aprovação da Achados AO. Depois poderá entrar com o seu username e palavra-passe.',
    agent: { id, full_name, username, email, province, municipio, status: 'pending' }
  });
}

async function handleAgentLogin(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }

  const idRaw = clip(body.identifier || body.username || body.email, 120);
  const password = String(body.password || '');
  if (!idRaw || !password) return error('Introduza username/email e palavra-passe.');

  const ip = clientIp(request);
  if (ip !== 'unknown') {
    try {
      const rl = await rateLimitCheck(env, `agent_login:${ip}`, AUTH_LOGIN_MAX, AUTH_LOGIN_WINDOW_HOURS);
      if (rl.limited) return error('Demasiadas tentativas. Aguarde e tente de novo.', 429);
    } catch (_) { /* ignore */ }
  }

  const idLower = idRaw.toLowerCase();
  const row = await env.DB.prepare(`
    SELECT id, full_name, username, email, phone, province, municipio, zona,
           role, credential_number, status, user_id, photo_url, motivation,
           password_hash, created_at, approved_at
    FROM agents WHERE lower(username) = ? OR lower(email) = ? LIMIT 1
  `).bind(idLower, idLower).first();

  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return error('Credenciais inválidas.', 401);
  }
  if (row.status === 'pending') {
    return error('A sua candidatura ainda está pendente de aprovação.', 403);
  }
  if (row.status === 'suspended') {
    return error('Conta suspensa. Contacte a Achados AO.', 403);
  }
  if (row.status !== 'active') {
    return error('Conta não activa.', 403);
  }

  const sessionId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO agent_sessions (session_id, agent_id) VALUES (?, ?)`
  ).bind(sessionId, row.id).run();

  return json({ ok: true, session: sessionId, agent: publicAgent(row) });
}

async function handleAgentLogout(request, env) {
  let body;
  try { body = await request.json(); } catch { body = {}; }
  const session = body.session;
  if (session) {
    await env.DB.prepare(`DELETE FROM agent_sessions WHERE session_id = ?`).bind(session).run();
  }
  return json({ ok: true });
}

async function handleAgentMe(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('JSON inválido'); }
  const agent = await getAgentBySession(env, body.session);
  if (!agent) return error('Sessão inválida.', 401);
  if (agent.status !== 'active') return error('Conta não activa.', 403);
  return json({ ok: true, agent: publicAgent(agent) });
}

async function handleAgentsPublic(url, env) {
  const province = (url.searchParams.get('province') || url.searchParams.get('provincia') || '').trim();
  const municipio = (url.searchParams.get('municipio') || '').trim();
  let sql = `
    SELECT id, full_name, province, municipio, zona, role, credential_number, photo_url
    FROM agents
    WHERE status = 'active'`;
  const binds = [];
  if (province) {
    sql += ` AND lower(province) = lower(?)`;
    binds.push(province);
  }
  if (municipio) {
    sql += ` AND lower(municipio) = lower(?)`;
    binds.push(municipio);
  }
  sql += ` ORDER BY province, municipio, full_name LIMIT 500`;
  const stmt = env.DB.prepare(sql);
  const { results } = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
  const agents = (results || []).map(publicAgentCard);
  return json({ ok: true, agents, count: agents.length });
}

// ---------- Main ----------
export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';

    try {
      if (path === '/catalog' && request.method === 'GET') {
        const catalog = await getCatalog(env);
        return json(catalog);
      }

      if (path === '/submit' && request.method === 'POST') {
        return await handleSubmit(request, env);
      }

      if (path === '/items/public' && request.method === 'GET') {
        return await handlePublicItems(url, env);
      }

      if (path === '/items/challenge' && request.method === 'POST') {
        return await handleChallenge(request, env);
      }

      if (path === '/claim' && request.method === 'POST') {
        return await handleClaim(request, env);
      }

      if (path === '/partner/data' && request.method === 'POST') {
        return await handlePartner(request, env);
      }

      if (path === '/partner/register' && request.method === 'POST') {
        return await handlePartnerRegister(request, env);
      }

      if (path === '/admin/data' && request.method === 'POST') {
        return await handleAdmin(request, env);
      }

      if (path === '/cloudinary/sign' && request.method === 'POST') {
        return await handleCloudinarySign(request, env);
      }

      if (path === '/donation-intent' && request.method === 'POST') {
        return await handleDonationIntent(request, env);
      }

      if (path === '/points/lookup' && request.method === 'POST') {
        return await handlePointsLookup(request, env);
      }

      if (path === '/auth/register' && request.method === 'POST') {
        return await handleUserRegister(request, env);
      }
      if (path === '/auth/login' && request.method === 'POST') {
        return await handleUserLogin(request, env);
      }
      if (path === '/auth/logout' && request.method === 'POST') {
        return await handleUserLogout(request, env);
      }
      if (path === '/auth/me' && request.method === 'POST') {
        return await handleUserMe(request, env);
      }
      if (path === '/auth/forgot-password' && request.method === 'POST') {
        return await handleForgotPassword(request, env);
      }
      if (path === '/auth/change-password' && request.method === 'POST') {
        return await handleUserChangePassword(request, env);
      }
      if (path === '/auth/update-profile' && request.method === 'POST') {
        return await handleUserUpdateProfile(request, env);
      }
      if (path === '/auth/my-items' && request.method === 'POST') {
        return await handleUserMyItems(request, env);
      }
      if (path === '/auth/my-claims' && request.method === 'POST') {
        return await handleUserMyClaims(request, env);
      }
      if (path === '/auth/my-points' && request.method === 'POST') {
        return await handleUserMyPoints(request, env);
      }

      if (path === '/agents/register' && request.method === 'POST') {
        return await handleAgentRegister(request, env);
      }
      if (path === '/agents/login' && request.method === 'POST') {
        return await handleAgentLogin(request, env);
      }
      if (path === '/agents/logout' && request.method === 'POST') {
        return await handleAgentLogout(request, env);
      }
      if (path === '/agents/me' && request.method === 'POST') {
        return await handleAgentMe(request, env);
      }
      if (path === '/agents/public' && request.method === 'GET') {
        return await handleAgentsPublic(url, env);
      }

      return error('Not found', 404);
    } catch (err) {
      console.error(err);
      return error(err.message || 'Erro interno do servidor', 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await purgeDeletedItems(env);
      // Auto-release expired holds
      try {
        const res = await env.DB.prepare(`
          UPDATE items
          SET hold_until = NULL, updated_at = datetime('now')
          WHERE hold_until IS NOT NULL
            AND hold_until < datetime('now')
            AND deleted_at IS NULL
        `).run();
        console.log('autoReleaseHolds: changes=', res.meta?.changes || 0);
      } catch (e) {
        console.error('autoReleaseHolds failed', e);
      }
      // Clean rate_limits older than 48h (window is 24h; keep a buffer)
      try {
        const res = await env.DB.prepare(`
          DELETE FROM rate_limits
          WHERE window_start < datetime('now', '-48 hours')
        `).run();
        console.log('purgeRateLimits: changes=', res.meta?.changes || 0);
      } catch (e) {
        console.error('purgeRateLimits failed', e);
      }
    })());
  }
};
