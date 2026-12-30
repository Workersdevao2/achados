-- Achados AO – Phase 1 + Claims (Phase 2)
-- Safe to re-run: CREATE IF NOT EXISTS + INSERT OR IGNORE
-- For existing D1: also run the ALTER / claims block below once.

CREATE TABLE IF NOT EXISTS partners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT,                    -- esquadra | bombeiros | admin | hospital | uni | centro | loja | multicaixa | igreja | other
  address TEXT,
  municipio TEXT,
  provincia TEXT DEFAULT 'Luanda',
  lat REAL,
  lng REAL,
  contact_phone TEXT,
  contact_name TEXT,            -- applicant name (partner self-registration)
  application_note TEXT,        -- optional note from applicant
  admin_note TEXT,              -- reject reason / internal note
  applied_at TEXT,              -- when application was submitted
  status TEXT DEFAULT 'active', -- active | pending | suspended
  api_token_hash TEXT,          -- sha256:<hex> preferred; legacy plain upgraded on first login
  hours_json TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  public_code TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  description_public TEXT NOT NULL,
  zone TEXT,
  municipio TEXT,
  modelo TEXT,
  deixei TEXT,
  provincia TEXT DEFAULT 'Luanda',
  found_date_approx TEXT,
  photo_urls_json TEXT DEFAULT '[]',
  status TEXT DEFAULT 'Entrega pendente',  -- Entrega pendente | Sem posto parceiro | Ainda com o encontrador | Recebido no posto | Em validação | Devolvido | Encerrado
  partner_id TEXT,                  -- optional; null when no partner chosen
  finder_contact TEXT,          -- private
  validation_questions_json TEXT DEFAULT '[]',  -- private; array of short strings
  private_data_json TEXT DEFAULT '{}',      -- Phase 3: children/people private fields (never public)
  hold_until TEXT,                          -- Phase 3: ISO datetime for 7-day carência
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  received_at TEXT,
  deleted_at TEXT,                  -- soft-delete; NULL = active
  FOREIGN KEY (partner_id) REFERENCES partners(id)
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  public_code TEXT NOT NULL,
  claimant_contact TEXT NOT NULL,   -- private
  answers_json TEXT DEFAULT '[]',   -- private; parallel to validation_questions
  status TEXT DEFAULT 'pendente',   -- pendente | em_analise | aceite | rejeitado
  partner_note TEXT,
  archived_at TEXT,                 -- admin archive; hidden from default list
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (item_id) REFERENCES items(id)
);

CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_partner ON items(partner_id);
CREATE INDEX IF NOT EXISTS idx_items_public_code ON items(public_code);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_deleted ON items(deleted_at);
CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_public_code ON claims(public_code);

-- Points ledger (Phase 2): award only on partner confirm_receipt
CREATE TABLE IF NOT EXISTS points_ledger (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL UNIQUE,          -- one award per item (idempotent)
  public_code TEXT,
  finder_contact TEXT NOT NULL,          -- private
  points INTEGER NOT NULL,
  reason TEXT DEFAULT 'confirm_receipt',
  partner_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_points_finder ON points_ledger(finder_contact);
CREATE INDEX IF NOT EXISTS idx_points_created ON points_ledger(created_at);

-- No demo partners. Real partners are created via partner self-registration + admin approval.

-- ============================================================
-- Phase 3 additive migration (children / people / 7-day hold / donations)
-- Safe to re-run on a fresh DB (CREATE IF NOT EXISTS).
-- On an existing D1 that already has items/claims: run the ALTER block once.
-- If a column already exists, the ALTER will error — ignore that error and continue.
-- ============================================================

-- New columns on items (run once on existing D1)
-- ALTER TABLE items ADD COLUMN private_data_json TEXT DEFAULT '{}';
-- ALTER TABLE items ADD COLUMN hold_until TEXT;

-- Prefer creating a migration-friendly version that works on both fresh and existing:
-- D1 / SQLite: ADD COLUMN is additive; re-running fails only if column exists.

ALTER TABLE items ADD COLUMN private_data_json TEXT DEFAULT '{}';
ALTER TABLE items ADD COLUMN hold_until TEXT;

CREATE TABLE IF NOT EXISTS donations_intent (
  id TEXT PRIMARY KEY,
  item_id TEXT,
  public_code TEXT,
  contact TEXT,
  amount_note TEXT,
  handled_at TEXT,              -- admin marked as treated / contacted
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_hold_until ON items(hold_until);
CREATE INDEX IF NOT EXISTS idx_donations_created ON donations_intent(created_at);
CREATE INDEX IF NOT EXISTS idx_donations_item ON donations_intent(item_id);

-- ============================================================
-- Partner self-registration (additive)
-- Run once on existing D1. Ignore "duplicate column" errors.
-- ============================================================
ALTER TABLE partners ADD COLUMN contact_name TEXT;
ALTER TABLE partners ADD COLUMN application_note TEXT;
ALTER TABLE partners ADD COLUMN admin_note TEXT;
ALTER TABLE partners ADD COLUMN applied_at TEXT;
CREATE INDEX IF NOT EXISTS idx_partners_status ON partners(status);

-- ============================================================
-- KV → D1: admin sessions (infinite until logout) + rate limits
-- Safe to re-run (CREATE IF NOT EXISTS)
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_sessions (
  session_id TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start);

-- ============================================================
-- Modelo + Onde deixei (searchable public fields)
-- Run once on existing D1. Ignore "duplicate column" errors.
-- ============================================================
ALTER TABLE items ADD COLUMN modelo TEXT;
ALTER TABLE items ADD COLUMN deixei TEXT;

-- ============================================================
-- Admin actions: donation handled + claim archive
-- Run once on existing D1. Ignore "duplicate column" errors.
-- ============================================================
ALTER TABLE donations_intent ADD COLUMN handled_at TEXT;
ALTER TABLE claims ADD COLUMN archived_at TEXT;
CREATE INDEX IF NOT EXISTS idx_claims_archived ON claims(archived_at);
CREATE INDEX IF NOT EXISTS idx_donations_handled ON donations_intent(handled_at);

-- ============================================================
-- Public finder / holder contacts (phone + optional WhatsApp)
-- Run once on existing D1. Ignore "duplicate column" errors.
-- ============================================================
ALTER TABLE items ADD COLUMN finder_whatsapp TEXT;
ALTER TABLE items ADD COLUMN holder_contact TEXT;

-- ============================================================
-- D1 free-tier hardening (indexes for public/partner filters)
-- Safe to re-run (IF NOT EXISTS). Run once on remote D1.
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_items_deleted_status ON items(deleted_at, status);
CREATE INDEX IF NOT EXISTS idx_items_category_status ON items(category, status);
CREATE INDEX IF NOT EXISTS idx_items_municipio ON items(municipio);

-- ============================================================
-- Auth: users, partner credentials, sessions, password resets
-- Run once on remote D1. Ignore duplicate column / table errors.
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  address TEXT,
  social TEXT,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

ALTER TABLE partners ADD COLUMN username TEXT;
ALTER TABLE partners ADD COLUMN email TEXT;
ALTER TABLE partners ADD COLUMN password_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_partners_username ON partners(username);
CREATE UNIQUE INDEX IF NOT EXISTS idx_partners_email ON partners(email);

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS partner_sessions (
  session_id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (partner_id) REFERENCES partners(id)
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_partner_sessions_partner ON partner_sessions(partner_id);

CREATE TABLE IF NOT EXISTS password_reset_requests (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,              -- user | partner
  identifier TEXT NOT NULL,       -- username or email as typed
  phone TEXT,
  message TEXT,
  status TEXT DEFAULT 'open',     -- open | handled
  created_at TEXT DEFAULT (datetime('now')),
  handled_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pwreset_status ON password_reset_requests(status);

ALTER TABLE items ADD COLUMN user_id TEXT;
ALTER TABLE claims ADD COLUMN user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_items_user ON items(user_id);
CREATE INDEX IF NOT EXISTS idx_claims_user ON claims(user_id);

-- ============================================================
-- Agentes de Cidadania (Voluntariado)
-- Additive; run with --command on existing remote D1 if needed.
-- ============================================================

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  province TEXT NOT NULL,
  municipio TEXT NOT NULL,
  zona TEXT,
  role TEXT NOT NULL DEFAULT 'agente',  -- nacional | provincial | municipal | agente
  credential_number TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | active | suspended
  user_id TEXT,
  photo_url TEXT,
  motivation TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  approved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status);
CREATE INDEX IF NOT EXISTS idx_agents_province ON agents(province);
CREATE INDEX IF NOT EXISTS idx_agents_municipio ON agents(municipio);
CREATE INDEX IF NOT EXISTS idx_agents_username ON agents(username);
CREATE INDEX IF NOT EXISTS idx_agents_email ON agents(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_agents_credential ON agents(credential_number) WHERE credential_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS agent_sessions (
  session_id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (agent_id) REFERENCES agents(id)
);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_agent ON agent_sessions(agent_id);
