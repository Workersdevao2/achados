# HANDOFF – Achados AO (Perdidos e Achados)

**Any new AI / new session: READ THIS FILE FIRST before diagnosing or writing code.**

---

## Continuity rules (free-tier safe)

This project is built across multiple free-tier AI accounts/sessions. Chat history is **not** reliable memory.

1. **Start of every session** → Read this entire `HANDOFF.md` (and project memory) first.
2. **After every approved implementation or important diagnosis** → Update the **Current status** and **Recent work log** sections **in the same turn** (or the immediate next turn). Never leave a meaningful change without a handoff note.
3. **Human can force a handoff anytime** by saying: `Update HANDOFF now` or `Write current status to HANDOFF`.
4. **Do not rely on “I’ll update later”** — free-tier limits can cut the session with no warning. The AI has **no reliable signal** of remaining quota.
5. Code lives only in `/home/workdir/artifacts/achados/`. This file + the code are the only durable memory.

---

## Current status (2027-01-02)

| Item | State |
|------|--------|
| **Phase** | Auth live + **Agentes de Cidadania (Voluntariado)** + partner approval gate |
| **Stack** | Static HTML/CSS/JS + Cloudflare Pages + Worker + D1 only |
| **Live API** | `https://achados-api.dioboss15.workers.dev` |
| **Code location** | `/home/workdir/artifacts/achados/` |
| **Last major features** | Full item edit (admin + partner modal) · VOLUNTARIADO / agents · partner approval gate |
| **Deploy** | **Worker + static + D1 agents tables must be applied/redeployed**. Use `--command` for additive DDL on existing D1. |

### What is implemented (auth)

- **Users:** `users` + `user_sessions`. Pages: `entrar.html`, `criar-conta.html`, `recuperar.html`, `conta.html`, `js/user.js`.
- **Partners:** `partners.username`, `email`, `password_hash` + `partner_sessions`. Login on `partner.html`; register on `parceiro-registo.html` → **status `pending`** until admin Aprovar (no auto session). Login blocked while pending/suspended.
- **Password:** PBKDF2-SHA256 (`pbkdf2:<salt_hex>:<hash_hex>`), min length **6**. Username: `^[a-zA-Z0-9._]{3,20}$`, unique across users and partners.
- **Forgot password:** `POST /auth/forgot-password` → `password_reset_requests` (manual handling). Shared UI for user + partner.
- **User panel:** left sidebar — Perfil, Meus itens, Minhas reclamações, Recompensas.
- **Linking:** optional `session` on submit/claim/challenge sets `items.user_id` / `claims.user_id`; my-items/claims also match phone digits on contact fields.
- **Admin:** activate partner without issuing token; `set_partner_password`; list/handle password reset requests. UI: “Definir palavra-passe” instead of “Rodar token”.
- **Deferred:** GPS + facade photo on partner form; automated email/SMS reset.

### Still live (pre-auth product)

- Public search (now light typo-tolerant on `q`), BI/docs challenge (name + DOB), face-crop public photos (`g_auto:face`), 7-day hold, donations intent, soft-delete purge, PWA (`SW_VERSION = achados-ao-v5`), finder contact never public.

### Known limitations / open points

- Face crop still fails when the ID is photographed from far away (Cloudinary falls back to centre crop). UX hint on register form; transform itself unchanged.
- Keyword typo map is a **fixed alias list** (not full edit-distance). Unknown misspellings still miss.
- Full `schema.sql` **cannot** be applied blindly on existing remote D1 (stops at `duplicate column: private_data_json`). Use per-statement `--command` for additive auth DDL (see below).
- Phone matching for historical finder_contact ↔ user.phone is digit-suffix based (not perfect for all formats).
- Challenge match still exact (accent-stripped); no fuzzy typo tolerance.
- Real PayPay API (donation Phase B) still pending owner credentials.
- GPS / facade photo for partners: **later** (owner confirmed).

### Deploy auth (D1) — do this if tables missing

Do **not** rely on `npx wrangler d1 execute achados-db --remote --file=./schema.sql` alone on an already-migrated DB.

From `worker/`:

```bash
npx wrangler d1 execute achados-db --remote --command="CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, full_name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, address TEXT, social TEXT, password_hash TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));"
npx wrangler d1 execute achados-db --remote --command="CREATE TABLE IF NOT EXISTS user_sessions (session_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));"
npx wrangler d1 execute achados-db --remote --command="CREATE TABLE IF NOT EXISTS partner_sessions (session_id TEXT PRIMARY KEY, partner_id TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));"
npx wrangler d1 execute achados-db --remote --command="CREATE TABLE IF NOT EXISTS password_reset_requests (id TEXT PRIMARY KEY, role TEXT NOT NULL, identifier TEXT NOT NULL, phone TEXT, message TEXT, status TEXT DEFAULT 'open', created_at TEXT DEFAULT (datetime('now')), handled_at TEXT);"
npx wrangler d1 execute achados-db --remote --command="ALTER TABLE partners ADD COLUMN username TEXT;"
npx wrangler d1 execute achados-db --remote --command="ALTER TABLE partners ADD COLUMN email TEXT;"
npx wrangler d1 execute achados-db --remote --command="ALTER TABLE partners ADD COLUMN password_hash TEXT;"
npx wrangler d1 execute achados-db --remote --command="ALTER TABLE items ADD COLUMN user_id TEXT;"
npx wrangler d1 execute achados-db --remote --command="ALTER TABLE claims ADD COLUMN user_id TEXT;"
```

Ignore individual “duplicate column” errors. Then:

```bash
npx wrangler deploy
```

Redeploy static (Pages): all HTML + `js/user.js` + updated `partner.js` / `public.js` / `admin.js`.

**Verify tables:**

```bash
npx wrangler d1 execute achados-db --remote --command="SELECT name FROM sqlite_master WHERE type='table' AND name IN ('users','user_sessions','partner_sessions','password_reset_requests');"
```


### Deploy agents (D1) — additive

```bash
npx wrangler d1 execute achados-db --remote --command="CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, full_name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE, phone TEXT NOT NULL, password_hash TEXT NOT NULL, province TEXT NOT NULL, municipio TEXT NOT NULL, zona TEXT, role TEXT NOT NULL DEFAULT 'agente', credential_number TEXT, status TEXT NOT NULL DEFAULT 'pending', user_id TEXT, photo_url TEXT, motivation TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')), approved_at TEXT);"
npx wrangler d1 execute achados-db --remote --command="CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status);"
npx wrangler d1 execute achados-db --remote --command="CREATE INDEX IF NOT EXISTS idx_agents_province ON agents(province);"
npx wrangler d1 execute achados-db --remote --command="CREATE TABLE IF NOT EXISTS agent_sessions (session_id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));"
npx wrangler d1 execute achados-db --remote --command="CREATE INDEX IF NOT EXISTS idx_agent_sessions_agent ON agent_sessions(agent_id);"
```

Then `npx wrangler deploy` and redeploy static (includes `voluntariado.html`, `agente.html`, `js/agents.js`, `js/geo-angola.js`).

### Smoke tests

1. `criar-conta.html` → account → `conta.html` (perfil / tabs).
2. `parceiro-registo.html` → register posto → `partner.html` login with password → Objectos tab.
3. `recuperar.html` → submit request (check D1 `password_reset_requests` or admin later).
4. Encontrei while logged in → item appears under Meus itens.
5. Partner **Alterar palavra-passe** works.

### Immediate next action for a new AI

1. Confirm remote D1 has auth + **agents** tables; Worker + static redeployed (Voluntariado).
2. Do not reintroduce partner tokens.
3. Always: clarify → plan minimal diffs → wait for approval → implement → **update this HANDOFF in the same session**.

---

## Recent work log

| When | Change | Files | Notes |
|------|--------|--------|------|
| 2027-01-02 | **SW v7: CSS network-first** | `sw.js` | CSS was cache-first → soft reload kept old styles (nav wrap / Conta glitches until hard reload). Bumped `achados-ao-v7`; HTML/JS/CSS all network-first + `no-store`. Images still cache-first. **Needs static deploy.** |
| 2027-01-02 | **Hamburger nav below 1100px; Conta dropdown on desktop** | `css/styles.css`, `js/public.js`, 8 public HTML pages | Horizontal nav ≥1100px. Below: pure hamburger (scrollable). Conta = desktop dropdown; in hamburger Conta is flattened (3 links always visible, no nested expand). Fixes SE/Moto G4 clip. **Needs static deploy.** |
| 2027-01-02 | **Social icons in footer + about contact** | `css/styles.css`, 8 public HTML pages, `sobre.html` | Replaced Instagram/TikTok/Facebook text links with circular icon buttons (inline SVG, aria-label). Footer: light icons on dark; about “Contacto e redes”: primary icons. Email/phone/WhatsApp remain text. **Needs static deploy.** |
| 2026-12-31 | **Postos by província → município** | `pontos.html`, `encontrei.html`, `js/public.js` | Pontos: province + município filters, cards grouped by município. Encontrei partner delivery: cascade (província → município → posto). Uses `geo-angola.js`. **Needs static deploy.** |
| 2026-12-31 | **Full item edit (admin + partner)** | `worker/src/index.js`, `js/admin.js`, `js/partner.js` | `update_item`: category, description, location, contacts, private_data (BI/people), questions, photo (0–1 add/replace/remove), partner_id (admin only). Modal “Editar” on item cards. Partner `list_items` expanded. **Needs Worker + static deploy.** |
| 2026-12-31 | **Partner register success: public copy + stacked buttons** | `parceiro-registo.html`, `worker/src/index.js` | Removed “no painel admin” from intro + API message. Success buttons stacked full-width (`btn-block`), secondary “Ir para o login” then primary “Voltar ao início”. **Needs Worker + static deploy.** |
| 2026-12-30 | **Fix: desktop logo collapsed by dense nav** | `css/styles.css` | `.logo-link` / `.logo-img` → `flex-shrink: 0`; logo-img `max-width: none` so global `img { max-width:100% }` doesn’t squash it when Área Agente added. **Needs static deploy.** |
| 2026-12-30 | **Nav CTAs: Área Parceiro + Área Agente + Instalar on all public pages** | `index.html`, `pesquisar.html`, `encontrei.html`, `pontos.html`, `apoiar.html`, `sobre.html`, `recompensas.html`, `voluntariado.html` | Full parity: Instalar app · Entrar/Criar conta · Área Parceiro · Área Agente. Mobile drawer = same links. **Needs static deploy.** |
| 2026-12-30 | **Fix: mobile hamburger on Voluntariado** | `voluntariado.html` | Button used empty `<span>`s; CSS only styles `.nav-toggle svg`. Replaced with same SVG as other public pages. Drawer JS already present. **Needs static deploy.** |
| 2026-12-30 | **Nav: Voluntariado on all public pages** | `pesquisar.html`, `encontrei.html`, `pontos.html`, `apoiar.html`, `sobre.html`, `recompensas.html` | Link after “Pontos de entrega”, same order as `index.html` / `voluntariado.html`. Auth/inline navs untouched. **Needs static deploy.** |
| 2026-12-30 | **Agentes de Cidadania / VOLUNTARIADO** | `worker/schema.sql`, `worker/src/index.js`, `voluntariado.html`, `agente.html`, `js/agents.js`, `js/geo-angola.js`, `js/admin.js`, `admin.html`, `css/styles.css`, `index.html`, HANDOFF | Register → pending; admin approve/suspend/role/credential; login `agente.html`; public directory by 21 provinces + municípios; optional `user_id` link. **Needs D1 DDL + Worker + static deploy.** |
| 2026-12-29 | **Partner register requires admin approval** | `worker/src/index.js`, `parceiro-registo.html` | Register → `pending`, no session; login/session reject pending; success copy awaits approval. Admin Aprovar/Rejeitar already existed. **Needs Worker + static deploy.** |
| 2026-12-29 | **Modelo field only for telemoveis** | `js/public.js` | `MODELO_CATEGORIES = ['telemoveis']`. Register (`#objectOnlyFields`) and search filter both hide unless category is telemoveis; value cleared on hide. **Needs static deploy.** |
| 2026-12-29 | **Location labels + stacked meta (everywhere)** | `js/public.js`, `js/admin.js`, `js/partner.js`, `css/styles.css` | Passive PT: **Onde foi encontrado** / **Onde foi deixado**; label-above-value rows; challenge success panel aligned. **Needs static deploy.** |
| 2026-12-29 | **Public search cards: labeled meta fields** | `js/public.js` | Superseded by stacked + passive labels pass. |
| 2026-12-29 | **Admin item card: labeled location fields** | `js/admin.js`, `worker/src/index.js` | Subtitle = public_code only. Labeled rows: Onde encontrou (zone), Município, Posto, Modelo (if any), Onde deixou. Admin list_items selects `modelo`. **Needs Worker + static deploy.** |
| 2026-12-29 | **Public search: light typo tolerance** | `worker/src/index.js` | Tokenize `q` (AND tokens ≥3); alias groups (indentidade↔identidade, etc.); category shortcuts for BI/docs; public codes kept whole. **Needs Worker deploy.** |
| 2026-12-29 | **BI photo hint on register form** | `js/public.js` | `COPY.bi.photoHint`: fill frame with whole document (not face-only zoom). Staff still see original. **Needs static deploy.** |
| 2026-12-27 | **Header: compact single back-link nav** | `css/styles.css`, `parceiro-registo.html`, `partner.html`, `entrar.html`, `criar-conta.html`, `recuperar.html`, `admin.html` | Owner: tall white bar hid text; `.main-nav--inline` keeps link top-right same row as logo (no mobile dropdown strip) |
| 2026-12-27 | **Auth: users + partner password; tokens removed** | `worker/schema.sql`, `worker/src/index.js`, `partner.html`, `parceiro-registo.html`, `js/partner.js`, `js/public.js`, `js/admin.js`, `js/user.js`, `entrar.html`, `criar-conta.html`, `recuperar.html`, `conta.html`, nav on public pages, `README.md`, this HANDOFF | Owner audio + written spec; login immediate; forgot-password manual; user panel sidebar |
| 2026-12-24→25 | Admin search by public_code; Reclamações Doc/DN + lightbox; challenge DOB + mask extensions | Worker, admin.js, public.js, encontrei.html | See older rows below |

### Older log (2026-12-24 → 2026-12-25)

| Change | Files | Notes |
|--------|--------|------|
| Admin: search Itens + Reclamações by exact public_code | `worker/src/index.js`, `js/admin.js`, `admin.html` | Owner request |
| Admin Reclamações: Doc name+DN + photo lightbox | Worker, `js/admin.js` | Owner request |
| Challenge: BI number → **date of birth**; validation Qs públicas | Worker, public.js, admin.js, encontrei.html | Owner request |
| Challenge+mask: passaporte, carta, cartoes, docs | Worker, public.js, encontrei.html | — |
| BI name mask per-word; accent-insensitive match | Worker | — |
| Município search also zone/deixei | Worker, pesquisar, public.js | — |
| Face-only public photos for photo-IDs | Worker | `g_auto:face` |
| SW stale JS fix | `sw.js` | `achados-ao-v5` |

---

## 1. What this project is

**Achados AO** — Angolan lost-and-found platform (documents, objects, children, people).  
Non-profit / ONG model; Portuguese (Angola); primary market Angola / Portuguese-speaking Africa.

**Stack (do not change without explicit owner decision):**
- Pure static HTML/CSS/JS (no framework, no hydration)
- Cloudflare Pages (static) + Worker + **D1 only**
- Signed Cloudinary uploads (secret never leaves Worker)

**Location:** `/home/workdir/artifacts/achados/`  
**Live API:** `https://achados-api.dioboss15.workers.dev`  
**API_BASE** is set in `js/public.js`, `js/partner.js`, `js/admin.js`, `js/user.js` (or `window.ACHADOS_API_BASE`).

---

## 2. Owner’s vision (from audio — do not invent)

Primary goal: recover **lost documents**, **lost children**, and **lost people**.

Key product rules already implemented or confirmed:
- Finder phone **never public** — admin (mediation) only
- For BI: register full name + number privately → public shows **masked** preview → claimant must **complete** the missing pieces (challenge) → then team mediates
- 7-day carência after claim accept
- Ownership confirmation required; false claim = crime / police
- Children prioritized in listings
- No interactive map in current increment
- Donations: external link / Multicaixa Express for now (no card gateway)

---

## 3. Confirmed decisions (owner)

- Priority: build everything (no forced ranking)
- Children/people: extend `items` + `private_data_json` (no separate table)
- Hold release: admin **and** partners **and** automatic cron
- Donation: external link only for now
- Map: **no map** work in this increment
- Stay 100% on current stack
- BI challenge + face-only public photo: accepted by owner

---

## 4. Engineering rules (must follow)

Act as a Principal Full-Stack & Frontend Engineer specializing in static sites, admin panels, and Cloudflare deployments.

1. **CLARIFY BEFORE CODING** — do not guess missing requirements, API shapes, or UI states.
2. **PLAN FIRST** — outline minimal steps and wait for approval.
3. **MINIMAL DIFFS ONLY** — touch only what the task requires.
4. **STATIC & CLOUDFLARE-SAFE** — pure static pages; edge-runtime Worker; never expose secrets.
5. **UI RESILIENCE** — explicit loading / empty / error / offline states.
6. **SECURITY** — server-side privacy; sanitize inputs; no finder contact on public responses.
7. **SELF-AUDIT** — before concluding, state what you are least confident about and give exact verification steps.

---

## 5. Codebase snapshot

```
achados/
├── index.html, encontrei.html, pesquisar.html, pontos.html
├── partner.html, admin.html, parceiro-registo.html
├── apoiar.html, recompensas.html, sobre.html
├── css/styles.css
├── js/public.js, partner.js, admin.js, pwa.js, icons.js
├── sw.js                          # SW_VERSION = achados-ao-v5
├── manifest.webmanifest, manifest-admin.webmanifest
├── assets/                        # logo, heroes, icons, …
├── worker/
│   ├── wrangler.toml
│   ├── schema.sql
│   └── src/index.js               # all API routes
├── README.md
└── HANDOFF.md                     # this file
```

**Important API routes:**  
`/catalog`, `/submit`, `/items/public`, `/items/challenge`, `/claim`, `/partner/data`, `/partner/register`, `/admin/data`, `/cloudinary/sign`, `/donation-intent`, `/points/lookup`

**Demo partner tokens:**  
`demo-token-talatona-2026`, `demo-token-maianga-2026`, `demo-token-viana-2026`

**D1:** `achados-db` (id in `wrangler.toml`)  
**Secrets (set):** `ADMIN_PASSWORD`, `CLOUDINARY_API_SECRET`

---

## 6. Privacy rules (server-enforced)

- Public list **never** returns `finder_contact`, `finder_whatsapp`, `holder_contact`, or full `private_data_json`.
- `bi` with private data: public gets `name_masked`, `bi_masked`, `challenge_required`, face-crop photos only.
- Children/people: no face photos publicly; only safe name fragments.
- Challenge success still does **not** expose finder phone — only location/status + creates internal claim for staff.

---

## 7. Deploy & verification cheatsheet

```bash
# Worker
cd worker && npx wrangler deploy

# D1 (only when schema changes)
npx wrangler d1 execute achados-db --remote --file=./schema.sql
# or single commands for ALTER / CREATE INDEX IF NOT EXISTS

# Static: deploy whole site folder to Cloudflare Pages
```

After static deploy: hard-reload once (or reopen installed PWA) so new SW activates.

**Quick public checks:**
```bash
curl -s "https://achados-api.dioboss15.workers.dev/items/public?category=bi"
curl -s "https://achados-api.dioboss15.workers.dev/items/public?municipio=Kilamba%20Kiaxi"
```

---

## 8. Historical notes (keep for context)

- KV fully removed 2026-12-13; sessions + rate limits + catalog all in D1.
- PWA added 2026-12-13; SW later bumped to v5 with `no-store` for HTML/JS (2026-12-25).
- D1 free-tier hardening 2026-12-23: public search requires filter or ≥3-char `q`; indexes; list caps.
- Partner self-registration live since 2026-12-05.
- Donation Phase A (static `apoiar.html` + Multicaixa Express 10116) live; Phase B (PayPay API) blocked on credentials.

---

**End of handoff.**  
Update the **Current status** and **Recent work log** sections whenever work is done. That is how the next AI (or the same one after a free-tier reset) continues correctly.
