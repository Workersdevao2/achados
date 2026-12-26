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

## Current status (2026-12-27)

| Item | State |
|------|--------|
| **Phase** | Auth: user accounts + partner password login (tokens removed) |
| **Stack** | Static HTML/CSS/JS + Cloudflare Pages + Worker + D1 |
| **Live API** | `https://achados-api.dioboss15.workers.dev` |
| **Code location** | `/home/workdir/artifacts/achados/` |
| **Last major features** | User register/login; partner username/email+password; forgot-password requests; user panel (perfil, itens, reclamações, recompensas) |
| **Deploy note** | **Must** run new schema SQL on remote D1, then redeploy Worker + static. |

### Auth notes
- Partner register → status `active` immediately; login with username/email + password (session in D1 `partner_sessions`).
- Users: `users` table; session in `user_sessions`; pages `entrar.html`, `criar-conta.html`, `recuperar.html`, `conta.html`, `js/user.js`.
- Password: PBKDF2-SHA256 (`pbkdf2:salt:hash`). Min length 6.
- Forgot password: manual form → `password_reset_requests` (admin can list/handle).
- GPS / facade photo: deferred.

### Deploy checklist
1. `wrangler d1 execute … --file=./schema.sql` (ignore duplicate column/table errors).
2. `npx wrangler deploy` (worker).
3. Deploy static (all HTML + js/user.js + updated partner.js/public.js/admin.js).
4. Smoke: criar conta → conta.html; registar posto → partner login; esqueci palavra-passe form.

---

## Current status (2026-12-25)

| Item | State |
|------|--------|
| **Phase** | 1–3 complete + partner self-registration + BI ownership challenge |
| **Stack** | Static HTML/CSS/JS + Cloudflare Pages + Worker + D1 only (KV removed 2026-12-13) |
| **Live API** | `https://achados-api.dioboss15.workers.dev` |
| **Code location** | `/home/workdir/artifacts/achados/` |
| **Last major features** | Challenge = name + DOB; validation Qs públicas; admin Reclamações shows Doc/DN + photo; photo lightbox on Itens & claims |
| **Deploy note** | **Worker + static** must both be redeployed (`worker/src/index.js`, `js/admin.js`, and prior static files if not yet live). |

### What is live and working

- Public search with AND filters; município filter also matches `zone` / `deixei` (token-split on `,; / |`)
- Finder contact **never** returned on public endpoints
- Challenge categories: `bi`, `passaporte`, `carta`, `cartoes`, `docs` — private `full_name` + `date_of_birth` (ISO); public **per-word** name mask + DOB mask always `**/**/****` + challenge UI
- Claimer challenge form: full name + DOB + answers to finder’s validation questions + contact
- Validation questions labelled **públicas** on Encontrei; shown only inside challenge form (not on search cards)
- Successful `POST /items/challenge` stores **real answers aligned to questions** in `answers_json` (admin Reclamações Q→A pairing fixed)
- Face-crop public photos only for `bi` / `passaporte` / `carta`; `cartoes` / `docs` keep normal public photos
- Challenge name compare is accent-insensitive (`Inácio` ≡ `Inacio`) via NFD strip; DOB exact ISO match
- Município optional on Encontrei registration
- PWA: `SW_VERSION = achados-ao-v5`, network-first + `cache: 'no-store'` for HTML/JS
- Children/people, 7-day hold, partner self-registration, donation intent, soft-delete purge — all as before

### Known limitations / open points

- Any pre-DOB challenge items (with `bi_number` only) will show as “sem dados de validação” until re-registered (owner confirmed no live registrations at change time)
- Challenge match is exact after accent-strip + upper + collapsed spaces — no fuzzy/typo tolerance; DOB exact only
- Face crop can still miss on some angles/rotations (Cloudinary falls back to centre crop)
- Real PayPay API (donation Phase B) still pending owner credentials

### Immediate next action for a new AI

1. Confirm deploy of Worker + static after this session.
2. Smoke-test: register a BI with name+DOB + 1–2 validation Qs → search → challenge with correct name/DOB + answers → admin Reclamações shows real Q→A.
3. Always: clarify → plan minimal diffs → wait for approval → implement → **update this HANDOFF in the same session**.

---

## Recent work log (2026-12-24 → 2026-12-25)

| Change | Files | Notes |
|--------|--------|------|
| Admin: search Itens + Reclamações by exact public_code (Código de registo) | `worker/src/index.js`, `js/admin.js`, `admin.html` | Owner request 2026-12-26; deploy Worker + static |
| Admin Reclamações: show Doc name+DN + item photo; photo thumbs open lightbox (Itens + claims) | `worker/src/index.js` (list_claims), `js/admin.js` | Owner request 2026-12-26; deploy Worker + static |
| Challenge private field: BI number → **date of birth**; validation Qs públicas; claimer answers stored for admin Reclamações | `worker/src/index.js`, `js/public.js`, `js/admin.js`, `encontrei.html` | Owner request 2026-12-25; deploy Worker + static |
| Challenge+mask extended to passaporte, carta, cartoes, docs (same private fields, dynamic labels, face-crop only for photo-IDs) | `worker/src/index.js`, `js/public.js`, `encontrei.html` | Owner request 2026-12-25; deploy Worker + static |
| BI public name mask: first 2 letters of **each** word + length-based stars; short-name rules; accent-insensitive challenge match | `worker/src/index.js` only | Owner request 2026-12-25; deploy Worker |
| Public search município also matches zone/deixei; form hint + empty-state tip | `worker/src/index.js`, `pesquisar.html`, `js/public.js` | Fixed false negatives when user pastes full address into município |
| BI ownership challenge (masked name/BI + prove full data) | Worker + `encontrei.html` + `js/public.js` + `js/admin.js` | Owner audio requirement |
| Challenge success creates claim with claimant contact | Worker + `public.js` | So admin Reclamações is not empty after challenge |
| Município optional on register | `encontrei.html`, `public.js`, Worker submit | — |
| Public BI photos = face-only Cloudinary crop | Worker `publicBiPhotoUrls` | `g_auto:face` + zoom; full image still admin-only |
| Face crop tuning | Worker | Switched to `g_auto:face` + `z_1.2` after `g_face` missed faces |
| SW stale JS fix | `sw.js` | `cache: 'no-store'` for HTML/JS; `SW_VERSION = achados-ao-v5` |
| README brought in line with live features | `README.md` | BI challenge, face crop, finder contact private, município optional, SW v5, `/items/challenge` route |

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
**API_BASE** is set in `js/public.js`, `js/partner.js`, `js/admin.js`.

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
