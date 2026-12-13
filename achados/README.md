# Achados AO

Plataforma angolana de perdidos e achados (documentos e bens).

**Phase 1–3 + partner self-registration (live as of 2026-12-05)** – Site estático + Cloudflare Worker + D1 only (KV removed). Documentos/objectos + **crianças/pessoas**, carência de 7 dias, confirmação de propriedade, intenções de doação, prioridade a crianças, soft-delete, tokens hashed, uploads Cloudinary assinados, **candidatura pública a postos parceiros** (pending → admin aprova/rejeita).  
API: `https://achados-api.dioboss15.workers.dev` · See `HANDOFF.md` for ops log and Phase 4 candidates.

## O que está implementado

- Site estático (HTML/CSS/JS), sem framework
- Cloudflare Worker + D1 (sem KV)
- Área de parceiros (autenticação por token)
- **Registo público de postos** (`parceiro-registo.html`) → `pending` → admin aprova (token uma vez) ou rejeita (`suspended`); parceiro activo pode rodar o próprio token
- Painel admin (password + sessão D1 até logout)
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
- Intenção de doação (`POST /donation-intent`) + página **Apoiar** (`apoiar.html`: Express 10116 + PayPay + formulário); painel admin lista intenções
- Listagens parceiro/admin priorizam crianças

## Quick start (recursos Cloudflare já existentes)

1. Confirmar o ID de D1 em `worker/wrangler.toml`.
2. `cd worker && npx wrangler d1 execute achados-db --remote --file=./schema.sql`  
   Em D1 já migrado, `ALTER` de colunas existentes falha com *duplicate column* e pode interromper o ficheiro — nesse caso corra só os `CREATE TABLE` novos (`admin_sessions`, `rate_limits`) ou os `ALTER` em falta com `--command=...`.
3. `npx wrangler secret put ADMIN_PASSWORD` ← obrigatório para o painel admin
4. `npx wrangler secret put CLOUDINARY_API_SECRET` ← obrigatório para uploads de fotos
5. `npx wrangler deploy`
6. Colocar o URL do Worker em `js/public.js`, `js/partner.js` e `js/admin.js` (`API_BASE`).
7. Fazer deploy dos ficheiros estáticos no Cloudflare Pages (ou outro host estático), incluindo `parceiro-registo.html`.

## Upload de fotos

- Apenas com assinatura: o browser pede uma assinatura de curta duração ao Worker (`POST /cloudinary/sign`) e depois envia o ficheiro directamente para o Cloudinary.
- O API secret nunca sai do Worker. Não o coloque em código de cliente nem em repositórios públicos.

## Tokens de parceiro (demo)

- `demo-token-talatona-2026`
- `demo-token-maianga-2026`
- `demo-token-viana-2026`

## Registo de novos parceiros (live)

1. Público: `parceiro-registo.html` → `POST /partner/register` (status `pending`, sem token; não entra no catálogo).
2. Admin (separador Parceiros): **Aprovar** gera token (mostrar uma vez; partilhar ex. via WhatsApp) ou **Rejeitar** → `suspended` + nota opcional.
3. Parceiro activo: botão **Rodar o meu token** na área parceiro (o token antigo deixa de funcionar).
4. Anti-spam: honeypot + limite 3 pedidos / IP / 24 h (D1 `rate_limits`).
5. D1: colunas `contact_name`, `application_note`, `admin_note`, `applied_at` (já aplicadas no remoto em 2026-12-05); tabelas `admin_sessions` e `rate_limits` (migração KV → D1).

## Admin

- URL: `/admin.html` (ou `/admin` se o host fizer rewrite)
- Password: o valor definido com `wrangler secret put ADMIN_PASSWORD`
- Sessão: até logout (D1 `admin_sessions`)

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

## App instalável (PWA)

O site é uma Progressive Web App (online-only). Quando o site em Cloudflare Pages é actualizado, a versão instalada também recebe as alterações (network-first no service worker).

### Ficheiros PWA
- `manifest.webmanifest` — nome, ícones, `start_url` / `scope` relativos
- `sw.js` — network-first para HTML e JS; cache curto só para CSS/imagens
- `js/pwa.js` — registo do service worker em todas as páginas
- `assets/icon-192.png`, `assets/icon-512.png` — gerados a partir de `assets/logo.jpeg`

### Como instalar

No site: menu **Instalar app** (hambúrguer e navegação desktop) abre um modal com os passos. Na página inicial há também a secção **Instalar a app Achados AO** (com mockup iOS).

**iOS (Safari)** — obrigatório usar Safari  
1. Abrir o site no Safari.  
2. Botão **Partilhar** (quadrado com seta para cima).  
3. **Adicionar ao Ecrã Principal** → confirmar.  
(Safari não mostra o banner de instalação automático.)

**Android (Chrome)**  
Menu ⋮ → “Instalar aplicação” / “Adicionar ao ecrã principal”.

**Desktop (Chrome / Edge)**  
Ícone de instalação na barra de endereço, ou Menu → “Instalar Achados AO”.

Quando a app já está instalada e a correr em modo standalone, os botões “Instalar app” ficam ocultos.

### Actualizações
- HTML e JS: sempre da rede (não ficam presos a uma versão antiga).  
- CSS e imagens: cache local; limpam-se quando o `SW_VERSION` em `sw.js` muda.  
- Após um deploy no Pages, fechar e reabrir a app instalada (ou um refresh) mostra o conteúdo novo. Não é preciso reinstalar.

### Verificação rápida
1. Chrome DevTools → Application → Manifest e Service Workers OK.  
2. Lighthouse → “Installable”.  
3. Instalar → alterar texto visível no Pages → reabrir a app → conteúdo novo sem reinstalar.  
4. Admin e área parceiro funcionam dentro da janela standalone.
