# Achados AO

Plataforma angolana de perdidos e achados (documentos, bens, crianças e pessoas).

**Phase 1–3 + contas de utilizador + parceiros com password (2026-12-27)** – Site estático + Cloudflare Worker + D1 only (KV removed). Documentos/objectos + **crianças/pessoas**, carência de 7 dias, confirmação de propriedade, intenções de doação, prioridade a crianças, soft-delete, uploads Cloudinary assinados, **contas pessoais** (registo/login), **postos parceiros com username/email + palavra-passe** (tokens removidos), **desafio de titularidade** (nome + data de nascimento), fotos públicas de documentos de identidade só com recorte de face.

API: `https://achados-api.dioboss15.workers.dev` · Ver `HANDOFF.md` para ops, continuidade e próximos passos.

## O que está implementado

- Site estático (HTML/CSS/JS), sem framework
- Cloudflare Worker + D1 (sem KV)
- **Contas de utilizador** (`entrar.html`, `criar-conta.html`, `conta.html`, `js/user.js`)
  - Campos: nome completo, username, email, telefone, morada, redes sociais (opcional), palavra-passe
  - Painel: Perfil · Meus itens · Minhas reclamações · Recompensas
  - Sessão em D1 (`user_sessions`); password com PBKDF2-SHA256 (mín. 6 caracteres)
- **Área de parceiros** — login com **username ou email + palavra-passe** (já **não** usa token)
  - Registo em `parceiro-registo.html` → status `pending` até aprovação no painel admin
  - Campos do posto + email, username, palavra-passe; tipo opcional
  - No painel: Objectos, Reclamações, **Alterar palavra-passe**
  - Sessão em D1 (`partner_sessions`)
- **Esqueci a palavra-passe** (`recuperar.html`) — pedido manual (username/email + telefone + mensagem) → tabela `password_reset_requests`; equipa trata offline
- Painel admin (password + sessão D1 até logout)
- Claims (pedidos de devolução); itens/claims podem ficar ligados a `user_id` se o utilizador estiver autenticado
- Pontos atribuídos na confirmação de recepção pelo parceiro
- Soft-delete de itens + purge diário (cron) de itens eliminados há mais de 30 dias
- Upload de fotos assinado (Cloudinary) — o secret nunca sai do Worker
- Categorias **crianca** e **pessoa** com `private_data_json` (nunca público)
- Pesquisa pública; filtro de município também cruza `zone` / `deixei`
- Município **opcional** no registo de item
- Checkbox obrigatório de confirmação de propriedade (crime se falso)
- Carência de 7 dias (`hold_until`) após aceitar reclamação
- Intenção de doação + página **Apoiar**
- **Contacto do encontrador nunca é público**
- **Desafio de titularidade** (BI, passaporte, carta, cartões, docs): nome + data de nascimento privados; máscara pública; prova → cria reclamação
- Foto pública de documentos com foto: só recorte de face (`g_auto:face`)

## Quick start (recursos Cloudflare já existentes)

1. Confirmar o ID de D1 em `worker/wrangler.toml`.
2. **Schema em D1 já em produção:** **não** confiar só em `npx wrangler d1 execute … --file=./schema.sql`.  
   O ficheiro completo falha no primeiro `ALTER` de coluna que já existe (`duplicate column`) e **interrompe** o resto (incluindo tabelas de auth).  
   Correr os `CREATE`/`ALTER` **novos** com `--command=...` (ver `HANDOFF.md` → Deploy auth).
3. `npx wrangler secret put ADMIN_PASSWORD` ← obrigatório para o painel admin
4. `npx wrangler secret put CLOUDINARY_API_SECRET` ← obrigatório para uploads de fotos
5. `cd worker && npx wrangler deploy`
6. URL do Worker em `js/public.js`, `js/partner.js`, `js/admin.js`, `js/user.js` (`API_BASE` / `ACHADOS_API_BASE`).
7. Deploy estático (Cloudflare Pages ou outro), incluindo páginas de auth: `entrar.html`, `criar-conta.html`, `recuperar.html`, `conta.html`, `js/user.js`.

## Contas e autenticação

| Quem | Entrar | Registo |
|------|--------|---------|
| Utilizador | `entrar.html` | `criar-conta.html` |
| Parceiro (posto) | `partner.html` | `parceiro-registo.html` |
| Recuperar acesso | `recuperar.html` (partilhado; escolher tipo de conta) | — |

- Login: **username ou email** + palavra-passe; toggle mostrar/ocultar.
- Username: 3–20 caracteres, `[a-zA-Z0-9._]`, único (utilizadores e parceiros).
- Parceiro após registo: **pending** até o admin aprovar (depois login com username/email + palavra-passe).
- Admin pode **activar** postos e **definir palavra-passe** de parceiro (sem emitir token).

## Upload de fotos

- Assinatura curta no Worker (`POST /cloudinary/sign`); upload directo para o Cloudinary.
- Secret nunca no cliente nem em repos públicos.
- Documentos de identidade com foto: pesquisa pública só com thumb centrado no rosto.

## Admin

- URL: `/admin.html`
- Password: `wrangler secret put ADMIN_PASSWORD`
- Sessão: D1 `admin_sessions` até logout
- Vê contacto do encontrador, dados privados, reclamações do desafio de titularidade
- Parceiros: activar / suspender / definir palavra-passe (já sem “rodar token”)

## Rotas da API (Worker)

| Método | Rota | Função |
|--------|------|--------|
| GET | `/catalog` | Catálogo (categorias + parceiros activos) |
| POST | `/submit` | Registo de item encontrado (opcional `session` de utilizador → `user_id`) |
| GET | `/items/public` | Pesquisa pública |
| POST | `/items/challenge` | Desafio de titularidade → claim |
| POST | `/claim` | Pedido de devolução |
| POST | `/partner/data` | Login parceiro (`action: login`) + acções com `session` |
| POST | `/partner/register` | Registo de posto + credenciais (fica `pending` até aprovação admin) |
| POST | `/admin/data` | Painel admin |
| POST | `/cloudinary/sign` | Assinatura de upload |
| POST | `/donation-intent` | Intenção de apoio |
| POST | `/points/lookup` | Consulta de pontos |
| POST | `/auth/register` | Registo de utilizador |
| POST | `/auth/login` | Login de utilizador |
| POST | `/auth/logout` | Logout utilizador |
| POST | `/auth/me` | Perfil da sessão |
| POST | `/auth/update-profile` | Actualizar perfil |
| POST | `/auth/change-password` | Alterar palavra-passe (utilizador) |
| POST | `/auth/forgot-password` | Pedido de recuperação (manual) |
| POST | `/auth/my-items` | Itens do utilizador |
| POST | `/auth/my-claims` | Reclamações do utilizador |
| POST | `/auth/my-points` | Pontos / recompensas |

## Privacidade

- Vistas públicas **nunca** expõem contacto do encontrador, números de documento completos, nomes completos nem `private_data_json`.
- Desafio de titularidade: prova privada → reclamação interna (equipa media).
- Passwords: apenas hash PBKDF2; sessões em D1; nada de tokens de parceiro em sessionStorage.

## App instalável (PWA)

O site é uma Progressive Web App (online-only). Ver `sw.js` (`SW_VERSION`), `manifest.webmanifest`, `js/pwa.js`.

**iOS (Safari):** Partilhar → Adicionar ao Ecrã Principal.  
**Android (Chrome):** Instalar aplicação / Adicionar ao ecrã principal.

HTML/JS: network-first + `cache: 'no-store'`. Após deploy no Pages, reabrir a app (ou hard refresh).

## Continuidade entre sessões de AI

Memória fiável: código + **`HANDOFF.md`**. Qualquer AI nova deve ler `HANDOFF.md` primeiro e actualizar o estado após cada alteração importante.
