# HANDOFF – Achados AO (Perdidos e Achados)

**Last updated:** 2026-12-23  
**Status:** Phase 3 **fully complete and live**. Partner self-registration **also live** (2026-12-05). **KV fully removed** (2026-12-13). **PWA installable** (2026-12-13): full-site, online-only, network-first SW so installed app tracks Pages deploys. **D1 free-tier hardening** (2026-12-23): public search requires a filter or ≥3-char query; composite indexes; partners lists capped at 200. Remaining Phase 4 items are product decisions only.

### D1 free-tier (monitor as Angola traffic grows)
- Free limits: **5M rows read/day**, **100k rows written/day**, **5 GB** storage (500 MB/DB). Hard fail when exceeded until 00:00 UTC.
- Dashboard: Cloudflare → D1 → `achados-db` → Metrics. Watch rows read; alert near ~80%.
- Public `/items/public` refuses empty/near-empty searches (no full-table scan).
- After deploy: run new indexes on remote D1 once:
  `npx wrangler d1 execute achados-db --remote --command="CREATE INDEX IF NOT EXISTS idx_items_deleted_status ON items(deleted_at, status); CREATE INDEX IF NOT EXISTS idx_items_category_status ON items(category, status); CREATE INDEX IF NOT EXISTS idx_items_municipio ON items(municipio);"`
- Soft-delete purge (30 days) + hold release + rate_limits cleanup remain in daily cron.

This file exists so another AI (or human) can pick up exactly where the previous session stopped, without losing context.

---

## 1. What this project is

**Achados AO** is an Angolan lost-and-found platform (documents, objects, and now children/people).  
Target: non-profit / ONG model with eventual government support.  
Language: Portuguese (Angola). Primary market: Angola / Portuguese-speaking Africa.

**Current live stack (Phase 1–3 + partner registration, working):**
- Static site: pure HTML/CSS/JS (no framework, no hydration)
- Cloudflare Pages (static) + Cloudflare Worker + D1 only (KV removed 2026-12-13)
- Signed Cloudinary photo uploads (secret never leaves Worker)
- Partner area (token auth, hashed) + **public self-registration** (`parceiro-registo.html` → pending → admin approve/reject)
- Admin panel (password + session until logout in D1); partners tab approve/reject + one-time token
- Active partners can self-rotate token (`rotate_token`)
- Claims flow + points ledger (10 pts to finder on partner `confirm_receipt`)
- Soft-delete + daily 30-day purge cron; rate_limits cleanup in same cron
- Categories **crianca** / **pessoa** with `private_data_json` (server-side privacy)
- 7-day hold (`hold_until`) on claim accept; release by partner, admin, or cron
- Donation intent (`POST /donation-intent`) + external link; admin Doações tab
- Partner/admin listings prioritise children
- Homepage hero cycles four images (A–D)

**Location of code:** `/home/workdir/artifacts/achados/`  
**Live API:** `https://achados-api.dioboss15.workers.dev`  
**API_BASE** in `js/public.js`, `js/partner.js`, `js/admin.js` points to that URL.

---

## 2. Owner’s vision (extracted from audio – do not invent)

Primary goal: one app that helps recover **lost documents**, **lost children**, and **lost people**.

### Main modules requested

1. **Document recovery** (already largely implemented)
   - Finder registers found document + location (“deixei no sítio X”)
   - Owner searches → system shows matching location/point
   - Owner fills description of what they lost
   - Match validation + confirmation flow
   - **7-day waiting/carência period** before final handover
   - Explicit warning: if it is not yours → police will be notified (crime)
   - Ownership confirmation required

2. **Lost children** (new – high priority)
   - First + last name + photo + child’s data + father’s number + nickname/alcunha
   - Search primarily by name + nickname
   - Priority treatment (“crianças vão estar também primeiro”)

3. **Lost people (adults)** – same overall system as children/documents

4. **Registration / Points / Map**
   - Cadastro of fixed points (esquadras / police stations and other drop-off locations)
   - Map view (owner later said **No map** for this increment)

5. **Reward + sustainability**
   - After successful recovery the receiver can leave a reward / contribution
   - Project will be non-profit / ONG
   - Separate donation account so the system can receive ongoing support

6. **Compliance & operations**
   - Start testing soon (target presentation window: January–February)
   - Database design that respects privacy / rights of the found items and people
   - Need a more secure way to store sensitive data
   - Later: real team + government support

---

## 3. Confirmed decisions from owner (2026-12-04)

From the clarifying questions, the owner answered:

1. **Priority:** No priorities – everything will be built.
2. **Data model for children/people:** Recommendation accepted → extend existing `items` table + private JSON fields (do **not** create a completely separate table).
3. **7-day hold release:** Admin **and** partners **and** automatic.
4. **Donation:** External link only for now (no payment gateway, no card data).
5. **Map:** **No map** work in this increment. Keep current list of partners/points.

Additional confirmed constraints:
- Stay 100% on current stack (Vanilla HTML/CSS/JS + Cloudflare Pages + Worker + D1). No Astro/Next/Remix, no Node-only APIs.
- Real payment gateway out of scope.
- Government/ONG branding is messaging only for now.
- Demo tokens and existing partners stay.

---

## 4. Full Implementation Plan (ready for approval)

**Project type:** Static Website + Partner/Admin panels  
**Stack (unchanged except KV removed):** Vanilla HTML/CSS/JS · Cloudflare Pages · Worker · D1 · Cloudinary signed uploads  
**Rules:** Minimal diffs only · Additive schema · Existing document flow must keep working · Secrets stay in Worker · Explicit UI states (loading / empty / error)

### 4.1 Data model (additive only)

**`items` table – new columns / conventions**
- Keep all existing columns.
- New/extended usage:
  - `category`: add `'crianca'` and `'pessoa'`.
  - New column: `private_data_json` TEXT  
    Example payload for children/people:
    ```json
    {
      "first_name": "...",
      "last_name": "...",
      "nickname": "...",
      "approx_age": "...",
      "father_contact": "...",
      "notes": "..."
    }
    ```
    (never returned on public list endpoints)
  - New column: `hold_until` TEXT (ISO datetime) – set when a claim is accepted; used for 7-day carência.
- Existing `validation_questions_json` continues to work for both objects and people.

**New table:** `donations_intent` (optional lightweight log)
```sql
id, item_id, public_code, contact, amount_note, created_at
```
Only records “I want to help the project” intent. No payment data.

**No structural change** to `partners`, `claims`, `points_ledger` (only new query filters).

### 4.2 Worker API changes (`worker/src/index.js`)

| Endpoint / action          | Change |
|---------------------------|--------|
| `POST /submit`            | Accept `category = crianca \| pessoa` + `private_data` object. Validate required name fields. Store private data only in `private_data_json`. Public description stays generic. |
| `GET /items/public`       | For crianca/pessoa: return only safe fields (public_code, category, zone, municipio, status, first name + nickname only, no photo face details, no private_data). Name/nickname search (case-insensitive partial). |
| `POST /claim`             | Stronger ownership confirmation required for people items. On accept → set `hold_until = now + 7 days` and status `Em validação` (or new sub-status). |
| Partner `/partner/data`   | New actions: `release_hold`, `confirm_return` (only after hold expired or manual release). List children with priority badge. |
| Admin `/admin/data`       | Same hold release + force override. Filter/priority for children. View donation intents. |
| Cron (existing 04:00 UTC) | Also auto-release holds where `hold_until < now` and status still under hold → move to releasable state. |
| New lightweight           | `POST /donation-intent` (public) – records intent + returns external donation link. |

Privacy rules enforced **server-side** (never trust client).

### 4.3 Frontend changes (minimal)

**`encontrei.html` + `js/public.js`**
- Category selector gains “Criança perdida” and “Pessoa perdida”.
- Conditional fields appear only for those categories (first name, last name, nickname/alcunha, approx age, optional private notes/father contact).
- Photo upload remains (Cloudinary signed). Public description still sanitised.
- Clear warning text about sensitive data.

**`pesquisar.html` + `js/public.js`**
- Search box supports name / nickname.
- Results for children/people show limited safe info + “Prioridade – Criança” badge.
- Claim panel: mandatory checkbox  
  `“Confirmo que sou o responsável / dono legítimo. Sei que declarar falsamente é crime e a polícia será acionada.”`

**Claim → recovery success screen**
- After successful claim / return: show “Ajudar o projecto Achados AO” block with external donation link + optional short intent form (name/contact/amount note → `/donation-intent`).

**`partner.html` + `js/partner.js`**
- List shows children first / with badge.
- Actions: Accept claim → starts 7-day hold.  
  “Libertar hold” (manual) and “Confirmar devolução” (only when hold expired or released).
- Display remaining hold time.

**`admin.html` + `js/admin.js`**
- Same hold controls + force release.
- Children priority view.
- Simple list of donation intents.
- Existing document management untouched.

**`pontos.html`**
- No map work (per owner). Keep current list of partners/points.

**Global**
- Loading / empty / error states on all new forms and lists.
- No global CSS rewrite – only additive classes if needed.

### 4.4 7-day carência logic (exact behaviour)

1. Claim accepted by partner/admin → `hold_until = now + 7 days`, status stays under validation.
2. During hold: item **cannot** be marked `Devolvido`.
3. Release paths:
   - Automatic: daily cron (or on next relevant request) when `hold_until` passed.
   - Partner: explicit “Libertar hold”.
   - Admin: explicit force release.
4. After release → partner can confirm physical return → status `Devolvido` → points (existing) + donation CTA shown to claimant.

### 4.5 Files that will be touched (complete list)

- `worker/schema.sql` (additive ALTER + new table)
- `worker/src/index.js` (submit, public list, claim, partner, admin, cron, donation-intent)
- `js/public.js`
- `js/partner.js`
- `js/admin.js`
- `encontrei.html`
- `pesquisar.html`
- `partner.html` / `admin.html` (small UI additions only)
- `README.md` (update features + demo notes)

No new frameworks, no new HTML pages unless strictly necessary, no unrelated refactors.

### 4.6 Edge cases & security (self-audit checklist)

- Public endpoints never return `private_data_json`, father contact, or full names beyond first + nickname.
- Children items always sorted/filtered with priority in partner/admin lists.
- Hold is enforced server-side; client cannot bypass.
- Donation endpoint stores only intent; external link is the only payment path.
- Existing document categories and flows continue to work exactly as today.
- Soft-delete + 30-day purge still apply.
- All new forms handle loading / empty / error / offline states.
- Relative paths and `API_BASE` remain consistent.
- Secrets never appear in client bundles.

### 4.7 Verification steps (after implementation)

1. `wrangler d1 execute ... --file=./schema.sql` (remote) succeeds.
2. Register a document item → existing flow still works.
3. Register a child (name + nickname + photo) → appears in public search only with safe fields.
4. Claim a child item → ownership checkbox required → `hold_until` set to +7 days.
5. Partner cannot mark `Devolvido` while hold active.
6. After 7 days (or manual release) → can confirm return.
7. Donation CTA appears and records intent + shows external link.
8. Admin can force-release hold and sees children first.
9. No secrets in client bundles; Cloudinary signature still Worker-only.
10. Mobile + desktop layouts remain usable.

### 4.8 Least confident items (need owner input)

- Exact wording of the legal/ownership warning text (needs final Portuguese phrasing).
- Whether `private_data_json` should be a new column or reuse/extend an existing JSON column (prefer clear new column).
- The precise external donation URL / IBAN text to display (placeholder until supplied).

---

## 5. Current codebase snapshot (what already exists)

```
achados/
├── index.html
├── encontrei.html          # Register found item
├── pesquisar.html          # Public search + claim
├── pontos.html             # List of partner points (no interactive map)
├── partner.html            # Partner dashboard
├── admin.html              # Admin panel
├── css/styles.css
├── js/
│   ├── public.js
│   ├── partner.js
│   └── admin.js
├── assets/
│   ├── logo.jpeg
│   └── character.jpeg
├── worker/
│   ├── wrangler.toml
│   ├── schema.sql          # partners, items, claims, points_ledger, donations_intent
│   └── src/index.js        # Phase 1–3 API (submit, claim, hold, donation-intent, …)
├── README.md
└── HANDOFF.md              # this file
```

**Key existing behaviour (Phase 1–3 live):**
- Categories: documents, objects, **crianca**, **pessoa**.
- Public views never expose document numbers, full names, contacts, face photos of people, or `private_data_json`.
- For crianca/pessoa public search returns only safe fields (e.g. first name + alcunha).
- Points awarded only on partner `confirm_receipt` (10 pts).
- Soft-delete + daily purge of items deleted > 30 days.
- Partner tokens hashed (`sha256:`); plain tokens upgraded on first use.
- Admin session: infinite until logout (D1 `admin_sessions`).
- Partner reg rate limit: 3 / IP / 24 h (D1 `rate_limits`).
- Catalog: always built from D1 (no KV cache).
- 7-day hold on accepted claims; gated `Devolvido` until release.
- Donation intent logging + external placeholder link.

**Cloudflare resources (live):**
- D1: `achados-db` — id `0c068221-efc5-419f-bb5b-cdae3f058916` (in wrangler.toml)
- KV: removed from code and `wrangler.toml` (namespace `912151a07a2f4480a2587c4eb9b732c4` can be deleted in dashboard)
- Secrets **set** (2026-12-05): `ADMIN_PASSWORD`, `CLOUDINARY_API_SECRET`
- Worker: `https://achados-api.dioboss15.workers.dev`

**Demo partner tokens:**
- `demo-token-talatona-2026`
- `demo-token-maianga-2026`
- `demo-token-viana-2026`

---

## 6. Immediate next action for the next AI

**Phase 3 is closed (2026-12-05). Partner self-registration is live (2026-12-05).** Do not re-run schema/deploy/verification unless the owner reports a regression.

### Done (ops log)
- Remote D1: `private_data_json`, `hold_until`, `donations_intent` + indexes present
- Remote D1 partners: `contact_name`, `application_note`, `admin_note`, `applied_at` + `idx_partners_status` (applied 2026-12-05; full `schema.sql` re-run fails on existing Phase 3 ALTERs — use per-column `--command` for additive migrations)
- Secrets set: `ADMIN_PASSWORD`, `CLOUDINARY_API_SECRET`
- Worker deployed (`/partner/register`, `approve_partner`, `reject_partner`, `rotate_token`); static redeployed including `parceiro-registo.html`
- Partner registration smoke-tested by owner (working)
- Verification checklist (section 4.7) walked by owner (Phase 3)

### Open product items (Phase 4 candidates — need owner decision)
1. **Donation details** – Replace placeholder `DONATION_EXTERNAL_URL` (`https://achados.ao/doar` in Worker) and any public CTA with real ONG URL / IBAN when available.
2. **Ownership warning text** – Current Portuguese in `js/public.js`:
   > “Confirmo que sou o responsável / dono legítimo. Sei que declarar falsamente é crime e a polícia será acionada.”
   Change only if the owner wants different legal wording.
3. **Partner / points cadastro** – **Closed (live).** Further work only if owner wants extra onboarding UX, production tokens beyond demos, or more partner types.
4. **Sensitive-data hardening** – Vision item: stronger storage/handling of private fields (later).
5. **Map** – Explicitly deferred; do not build unless the owner reverses that decision.
6. **Testing / presentation window** – Jan–Feb target; prep demo data and production tokens as needed.

Before coding any of the above: clarify scope with the owner, then plan minimal diffs and wait for approval.

---

## 7. Style / engineering rules that must be followed

Act as a Principal Full-Stack & Frontend Engineer specializing in static sites, admin panels, and Cloudflare deployments.

1. **CLARIFY BEFORE CODING** – do not guess missing requirements.
2. **PLAN FIRST** – outline steps and wait for approval.
3. **MINIMAL DIFFS ONLY** – touch only what is required.
4. **STATIC & CLOUDFLARE-SAFE** – pure static pages, edge-runtime safe Worker code, never expose secrets.
5. **STRICT TYPING & UI RESILIENCE** – handle loading / empty / error / offline states.
6. **SECURITY & ADMIN GUARDRAILS** – XSS/CSRF protection, sanitize all inputs, server-side privacy enforcement.
7. **SELF-AUDIT & BUILD PROOF** – before concluding, audit relative paths, CORS, secrets, and state verification steps.

---

## 8. How to resume quickly

```bash
# Project root
cd /home/workdir/artifacts/achados

# Key files to inspect first
cat HANDOFF.md
cat worker/schema.sql
head -100 worker/src/index.js
ls js/ *.html
```

Phase 3 + partner self-registration are live. For any new work: read section 6 (open product items), clarify with the owner, plan minimal diffs, wait for approval, then implement. Section 4 remains the historical plan for Phase 3 (already executed).

---

**End of handoff.**  
Any new AI reading this should treat **section 6** as the current source of truth for what is open, subject only to explicit human corrections.
---

## Payment / Doações (2026-12-13)

- Phase A (static) live: `apoiar.html`
- Instructions: Multicaixa Express entidade **10116** (PayPay África) + PayPay + contacto **973 434 122**
- Form mandatory (contact + amount + method) → existing `POST /donation-intent`
- Nav link "Apoiar" on public pages; `DONATION_EXTERNAL_URL` → apoiar.html
- Real PayPay API integration (Phase B) pending owner credentials (Partner ID + RSA keys)

---

## PWA – App instalável (2026-12-13)

**Decision:** PWA only (no Capacitor / App Store / Play Store in this increment). Online-only. Full site (public + partner + admin). Name **Achados AO**, theme `#C8102E`, icons from `assets/logo.jpeg`.

### What was added
| File | Role |
|------|------|
| `manifest.webmanifest` | name, short_name, start_url `./`, scope `./`, display standalone, icons 192/512 |
| `sw.js` | Network-first for navigations + HTML + JS; cache-first only for `/css/`, `/assets/`; `skipWaiting` + `clients.claim`; versioned cache name `achados-ao-v1` |
| `js/pwa.js` | Registers `./sw.js` once on every page |
| `assets/icon-192.png`, `assets/icon-512.png` | Square PNGs generated from logo (white bg, logo centred) |
| All `*.html` | `link rel="manifest"`, theme-color, apple-touch-icon, `js/pwa.js` |

### Why this avoids the “web updates, installed app is stale” problem
- HTML and main JS are **never** served from a long-lived cache (network-first).
- New SW activates with `skipWaiting` + `clients.claim`.
- Bump `SW_VERSION` in `sw.js` when you need to force static-asset cache invalidation after a CSS/image change that must be immediate everywhere.

### How to verify after Pages deploy
1. Chrome → Application → Manifest + Service Worker registered.
2. Lighthouse → Installable.
3. Install on Android/desktop → change a visible string on Pages → reopen installed app → new content without reinstall.
4. iOS Safari → Partilhar → Adicionar ao Ecrã Principal → same.
5. Admin login + partner token flows still work inside the standalone window.

### Phase B (future only – not started)
If store presence is required later: Capacitor (or Android TWA) that loads the **live production URL** (or Capgo live update). Do **not** ship a locally bundled HTML/JS shell without a live-update channel — that recreates the stale-app failure mode.

### Least confident
- Icon quality from wide `logo.jpeg` (1600×533); a true square logo PNG would improve maskable icons.
- Relative `start_url`/`scope` work on both custom domain and `*.pages.dev`; confirm after first deploy.
