# Achados AO

Plataforma angolana de perdidos e achados (documentos, bens, crianças e pessoas).

**Phase 1–3 + partner self-registration + BI ownership challenge (live as of 2026-12-25)** – Site estático + Cloudflare Worker + D1 only (KV removed). Documentos/objectos + **crianças/pessoas**, carência de 7 dias, confirmação de propriedade, intenções de doação, prioridade a crianças, soft-delete, tokens hashed, uploads Cloudinary assinados, **candidatura pública a postos parceiros**, **desafio de titularidade para BI** (pré-visualização mascarada + prova de nome/nº), fotos públicas de BI só com recorte de face.  
API: `https://achados-api.dioboss15.workers.dev` · See `HANDOFF.md` for ops log, continuity rules and next steps.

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
- Pesquisa pública por nome/alcunha (só campos seguros); filtro de município também cruza `zone` / `deixei`
- Município **opcional** no registo de item
- Checkbox obrigatório de confirmação de propriedade (crime se falso)
- Carência de 7 dias (`hold_until`) após aceitar reclamação — libertável por parceiro, admin ou cron automático
- Confirmar devolução só após hold expirado/libertado
- Intenção de doação (`POST /donation-intent`) + página **Apoiar** (`apoiar.html`: Express 10116 + PayPay + formulário); painel admin lista intenções
- Listagens parceiro/admin priorizam crianças
- **Contacto do encontrador nunca é público** (só admin / mediação)
- **BI (Bilhete de Identidade):**
  - No registo: nome completo + nº do BI guardados em `private_data_json`
  - Na pesquisa pública: nome e nº **mascarados** + botão “Sou o titular – completar dados”
  - `POST /items/challenge`: o titular prova nome + nº completos + o seu contacto → cria reclamação para a equipa
  - Foto pública: só recorte de face (Cloudinary `g_auto:face`); imagem completa só no admin/parceiro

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
- Para categoria **bi**, a pesquisa pública mostra apenas um thumb centrado no rosto (`c_thumb,g_auto:face,...`). A foto completa continua disponível no painel admin e na área de parceiro.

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
- Vê contacto do encontrador, dados privados de BI e reclamações criadas pelo desafio de titularidade

## Rotas da API (Worker)

| Método | Rota | Função |
|--------|------|--------|
| GET | `/catalog` | Catálogo (categorias + parceiros) |
| POST | `/submit` | Registo de item encontrado |
| GET | `/items/public` | Listagem / pesquisa pública de itens |
| POST | `/items/challenge` | Desafio de titularidade (BI): prova nome + nº → cria claim |
| POST | `/claim` | Pedido de devolução (claim) |
| POST | `/partner/data` | Dados e acções da área de parceiro |
| POST | `/partner/register` | Candidatura pública a posto parceiro |
| POST | `/admin/data` | Dados e acções do painel admin |
| POST | `/cloudinary/sign` | Assinatura de upload (Cloudinary) |
| POST | `/donation-intent` | Regista intenção de apoio + devolve link externo |
| GET/POST | `/points/lookup` | Consulta de pontos (com rate limit) |

## Privacidade

- As vistas públicas **nunca** expõem contacto do encontrador, números de documento completos, nomes completos nem `private_data_json`.
- **BI:** nome e nº mascarados na pesquisa; foto só com recorte de face; desafio de titularidade cria reclamação interna (equipa media).
- **Crianças/pessoas:** só primeiro nome + alcunha (limitado), sem foto de face, sem contacto do responsável.
- O match do desafio de BI é exacto (normalizado); itens BI antigos sem dados privados não têm desafio até serem re-registados ou actualizados.

## App instalável (PWA)

O site é uma Progressive Web App (online-only). Quando o site em Cloudflare Pages é actualizado, a versão instalada também recebe as alterações (network-first no service worker).

### Ficheiros PWA
- `manifest.webmanifest` — nome, ícones, `start_url` / `scope` relativos
- `sw.js` — network-first + `cache: 'no-store'` para HTML e JS; cache curto só para CSS/imagens; `SW_VERSION = achados-ao-v5`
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
- HTML e JS: sempre da rede (`cache: 'no-store'` — não ficam presos a uma versão antiga).  
- CSS e imagens: cache local; limpam-se quando o `SW_VERSION` em `sw.js` muda.  
- Após um deploy no Pages, fechar e reabrir a app instalada (ou um hard refresh uma vez) mostra o conteúdo novo. Não é preciso reinstalar.

### Verificação rápida
1. Chrome DevTools → Application → Manifest e Service Workers OK.  
2. Lighthouse → “Installable”.  
3. Instalar → alterar texto visível no Pages → reabrir a app → conteúdo novo sem reinstalar.  
4. Admin e área parceiro funcionam dentro da janela standalone.

## Continuidade entre sessões de AI

Este projecto é desenvolvido em várias contas free-tier. A memória fiável é o código + **`HANDOFF.md`**.  
Qualquer AI nova deve ler `HANDOFF.md` primeiro e actualizar o estado actual depois de cada alteração importante.
