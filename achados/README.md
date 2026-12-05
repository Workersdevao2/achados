# Achados AO

Plataforma angolana de perdidos e achados (documentos e bens).

**Phase 1–3 (live as of 2026-12-05)** – Site estático + Cloudflare Worker + D1 + KV. Documentos/objectos + **crianças/pessoas**, carência de 7 dias, confirmação de propriedade, intenções de doação, prioridade a crianças, soft-delete, tokens hashed, uploads Cloudinary assinados.  
API: `https://achados-api.dioboss15.workers.dev` · See `HANDOFF.md` for ops log and Phase 4 candidates.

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
- Categorias **crianca** e **pessoa** com `private_data_json` (nome, alcunha, contacto do responsável — nunca público)
- Pesquisa pública por nome/alcunha (só campos seguros)
- Checkbox obrigatório de confirmação de propriedade (crime se falso)
- Carência de 7 dias (`hold_until`) após aceitar reclamação — libertável por parceiro, admin ou cron automático
- Confirmar devolução só após hold expirado/libertado
- Intenção de doação (`POST /donation-intent`) + link externo; painel admin lista intenções
- Listagens parceiro/admin priorizam crianças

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

## Registo de novos parceiros

1. Público: `parceiro-registo.html` → `POST /partner/register` (status `pending`, sem token).
2. Admin (separador Parceiros): **Aprovar** gera token (mostrar uma vez) ou **Rejeitar** → `suspended`.
3. Parceiro activo: botão **Rodar o meu token** na área parceiro.
4. Anti-spam: honeypot + limite 3 pedidos / IP / 24 h (KV).
5. Migração D1: colunas `contact_name`, `application_note`, `admin_note`, `applied_at` em `worker/schema.sql`.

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
| POST | `/partner/register` | Candidatura pública a posto parceiro |
| POST | `/admin/data` | Dados e acções do painel admin |
| POST | `/cloudinary/sign` | Assinatura de upload (Cloudinary) |
| POST | `/donation-intent` | Regista intenção de apoio + devolve link externo |

## Privacidade

As vistas públicas nunca expõem números de documento, nomes completos, contactos nem fotos legíveis de BI/ID.
Para crianças/pessoas: só primeiro nome + alcunha (limitado), sem foto de face, sem contacto do responsável, sem `private_data_json`.
