# Achados AO

Plataforma angolana de perdidos e achados (documentos e bens).

**Phase 1–2** – Static site + Cloudflare Worker + D1 + partner confirmation, admin panel, claims, points, soft-delete, partner token hashing, and **signed Cloudinary photo uploads**.

## Quick start (after Cloudflare resources exist)

1. Update `worker/wrangler.toml` with your D1 and KV IDs.
2. `cd worker && npx wrangler d1 execute achados-db --remote --file=./schema.sql`
3. `npx wrangler secret put ADMIN_PASSWORD` ← required for admin panel
4. `npx wrangler secret put CLOUDINARY_API_SECRET` ← required for photo uploads
5. `npx wrangler deploy`
6. Put the Worker URL into `js/public.js`, `js/partner.js` and `js/admin.js` (`API_BASE`).
7. Deploy the static files to Cloudflare Pages (or any static host).

See **HANDOFF.md** for architecture rules, demo tokens, admin usage, Cloudinary flow, and remaining roadmap.

## Photo uploads

- Signed only: browser asks Worker for a short-lived signature (`POST /cloudinary/sign`), then uploads the file directly to Cloudinary.
- API secret never leaves the Worker. Do not put it in client code or git.

## Demo partner tokens

- `demo-token-talatona-2026`
- `demo-token-maianga-2026`
- `demo-token-viana-2026`

## Admin

- URL: `/admin.html` (or `/admin` if your host rewrites)
- Password: the value you set with `wrangler secret put ADMIN_PASSWORD`
- Session lasts 8 hours (KV)

## Privacy

Public views never expose document numbers, full names, contacts or legible ID photos.
