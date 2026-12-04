# Achados AO

Plataforma angolana de perdidos e achados (documentos e bens).

**Phase 1–2** – Site estático + Cloudflare Worker + D1 + KV, confirmação de parceiros, painel admin, claims, pontos, soft-delete, hash de tokens de parceiro e **uploads de fotos assinados (Cloudinary)**.

## O que está implementado

- Site estático (HTML/CSS/JS), sem framework
- Cloudflare Worker + D1 + KV
- Área de parceiros (autenticação por token)
- Painel admin (password + sessão KV de 8 h)
- Claims (pedidos de devolução)
- Pontos atribuídos na confirmação de recepção pelo parceiro
- Soft-delete de itens + purge diário (cron) de itens eliminados há mais de 30 dias
- Hash de tokens de parceiro (`sha256:`; tokens em texto simples são actualizados no primeiro uso)
- Upload de fotos assinado (Cloudinary) — o secret nunca sai do Worker

## Quick start (recursos Cloudflare já existentes)

1. Confirmar os IDs de D1 e KV em `worker/wrangler.toml`.
2. `cd worker && npx wrangler d1 execute achados-db --remote --file=./schema.sql`
3. `npx wrangler secret put ADMIN_PASSWORD` ← obrigatório para o painel admin
4. `npx wrangler secret put CLOUDINARY_API_SECRET` ← obrigatório para uploads de fotos
5. `npx wrangler deploy`
6. Colocar o URL do Worker em `js/public.js`, `js/partner.js` e `js/admin.js` (`API_BASE`).
7. Fazer deploy dos ficheiros estáticos no Cloudflare Pages (ou outro host estático).

## Upload de fotos

- Apenas com assinatura: o browser pede uma assinatura de curta duração ao Worker (`POST /cloudinary/sign`) e depois envia o ficheiro directamente para o Cloudinary.
- O API secret nunca sai do Worker. Não o coloque em código de cliente nem em repositórios públicos.

## Tokens de parceiro (demo)

- `demo-token-talatona-2026`
- `demo-token-maianga-2026`
- `demo-token-viana-2026`

## Admin

- URL: `/admin.html` (ou `/admin` se o host fizer rewrite)
- Password: o valor definido com `wrangler secret put ADMIN_PASSWORD`
- Sessão: 8 horas (KV)

## Rotas da API (Worker)

| Método | Rota | Função |
|--------|------|--------|
| GET | `/catalog` | Catálogo (categorias + parceiros) |
| POST | `/submit` | Registo de item encontrado |
| GET | `/items/public` | Listagem / pesquisa pública de itens |
| POST | `/claim` | Pedido de devolução (claim) |
| POST | `/partner/data` | Dados e acções da área de parceiro |
| POST | `/admin/data` | Dados e acções do painel admin |
| POST | `/cloudinary/sign` | Assinatura de upload (Cloudinary) |

## Privacidade

As vistas públicas nunca expõem números de documento, nomes completos, contactos nem fotos legíveis de BI/ID.
