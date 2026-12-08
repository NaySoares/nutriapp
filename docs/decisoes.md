# Decisões do projeto

## S0

- O pnpm workspace é a única ferramenta de orquestração de pacotes; não foi adicionado Turborepo para manter o custo e a complexidade mínimos.
- O Caddy serve `apps/web/out` montado como volume e encaminha `/api/*` para o serviço Fastify.
- O Fastify executa `prisma migrate deploy` antes de iniciar em Docker. Em desenvolvimento, as migrações versionadas continuam sendo aplicadas explicitamente.
- O schema Prisma usa `@map`/`@@map` para manter os nomes de domínio em português no banco sem perder convenções TypeScript.
- O endpoint de saúde não consulta o banco: ele informa disponibilidade do processo. A saúde da dependência do banco é controlada pelo healthcheck do Compose.

## S1

- A autenticação usa sessão opaca persistida em `sessoes`: o cookie de acesso assinado expira em 15 minutos e o refresh token expira em 30 dias, é armazenado apenas como SHA-256 e é substituído atomicamente a cada refresh. O cadastro e o login usam Argon2id para a senha.
- O cookie de refresh usa `Path=/api/auth`, que é o caminho público das rotas quando o Caddy encaminha `/api` para o Fastify.
- A recuperação de senha usa o SES v2, guarda somente o hash SHA-256 do token por uma hora, não revela se um e-mail existe e revoga as sessões após a redefinição.
- O perfil é protegido pela sessão autenticada: o cookie identifica a sessão, e a API resolve o `nutricionista_id` no banco antes de consultar ou alterar os dados.
- Logos são validadas no backend (PNG, JPEG ou WebP, até 5 MB), enviadas para o S3 no prefixo `logos/{nutricionista_id}/` e apenas a chave do objeto é persistida em `logo_path`. O bucket é separado da configuração de backups por `S3_BUCKET`.
- Pacientes arquivados são excluídos da listagem padrão por `arquivado_em`, mas não são apagados fisicamente. Todas as operações de paciente resolvem o `nutricionista_id` a partir de uma sessão ativa e filtram por ele.

## Correção do CI — PR #1 (2026-12-06)

- O contexto de medições (api + `components/measurement-panel.tsx`) foi desativado apenas comentando o código, com `TODO(medições)` e instruções de reativação, porque está inacabado e será substituído.
- O `build` da api ganhou `"prebuild": "prisma generate"` em `apps/api/package.json`: o Prisma Client nunca era gerado no CI e o `tsc` falhava com `has no exported member`.
- `dataNascimento` é `String` no banco e no `PatientRecord`, mas `calculateAgeByDate` recebe `Date`: a página do paciente passa `new Date(...)` na chamada.
- `email` e `telefone` são anuláveis no tipo e o `Field` aceita `string | undefined`: a página usa `?? undefined`.
- `profissao`, `objetivo`, `rotina` e `anamnese` viraram campos opcionais de `PatientRecord`. `anamnese` está prevista na especificação (§4, S2), mas o modelo `Paciente` do Prisma ainda não a tem; os outros três não estão na especificação e ficam opcionais até o backend passar a retorná-los.

## Testes unitários da API — PR #2 (2026-12-06)

- Os métodos dos repositórios devolvem `Promise<T>` simples (funções `async`), nunca a promise do Prisma Client (`Prisma__XClient`): a promise do Prisma não aceita um `Promise<T>` simples no lugar, o que impedia mockar os repositórios nos testes com funções `async` comuns. O `createPatient` declara o retorno como `Promise<PatientRecord>`, como já fazia o `findPatient`.

## Rate limit nas rotas de auth (2026-12-06)

- `@fastify/rate-limit` (v10, store em memória — uma única instância, sem Redis) com `global: false`: só as rotas de auth têm `config.rateLimit` — login 10/15min, cadastro 5/1h, recuperação de senha 5/1h, redefinição 10/15min, refresh 60/15min, por IP e por rota (baldes independentes). Logout e demais rotas não são limitados.
- O 429 segue o formato `{ codigo, mensagem }` com código `LIMITE_REQUISICOES_EXCEDIDO` e header `retry-after`; o handler global de erro passou a respeitar `error.codigo` quando presente (nenhum erro existente carrega `codigo`, então nada muda para os demais fluxos).
- `trustProxy: ["loopback", "uniquelocal"]` no Fastify: a API roda atrás do Caddy, que preenche `X-Forwarded-For`; sem confiar no proxy, `request.ip` seria sempre o Caddy e o limite viraria um balde único. Só endereços de rede privada/loopback são confiáveis como proxy, então um `X-Forwarded-For` forjado por cliente direto é ignorado. Atenção: `trustProxy: <número>` NÃO funciona no Fastify 5.12 — o runtime ignora o número (falha fechada) e os tipos nem o aceitam.
- `buildApp` virou `async`: o plugin instala um hook `onRoute` que lê o `config.rateLimit` no momento em que cada rota é declarada; sem `await app.register(...)`, o plugin só carregaria no `ready()` — depois das rotas — e o limite seria silenciosamente ignorado. `server.ts` passou a aguardar `buildApp()` dentro de `main()` (sem top-level await, pois o pacote é CommonJS).

## Renomeação NutriApp → SalgaApp (2026-12-06)

- O produto se chama SalgaApp (README e web já usavam "Salga App"), mas o código ainda dizia NutriApp/nutriapp. Renomeado em todo o repo: escopo dos pacotes `@nutriapp/*` → `@salgaapp/*` (package.json, imports, Dockerfile, README), nome raiz `nutriapp` → `salgaapp`, strings visíveis ("NutriApp" → "SalgaApp", assunto do e-mail de redefinição de senha, "do Nutri" → "do SalgaApp" em configurações), banco/usuário/senha de desenvolvimento no `docker-compose.yml` e `.env.example` (`nutriapp` → `salgaapp`), conta de demonstração `demo@nutriapp.local`/`NutriApp123!` → `demo@salgaapp.local`/`SalgaApp123!` (seed e README) e os `idExterno` dos alimentos de demonstração (`nutriapp-demo-*` → `salgaapp-demo-*`). O `pnpm-lock.yaml` foi regenerado.
- Deliberadamente NÃO renomeado: o repositório no GitHub (`NaySoares/nutriapp` — não muda via PR) e os nomes das tabelas do Prisma (já em português, sem "nutriapp"). Atenção: quem já tem banco local de desenvolvimento precisa recriá-lo ou renomear o banco, pois o nome mudou de `nutriapp` para `salgaapp`.

## Logout no web (2026-12-06)

- O botão "Sair" fica no rodapé da sidebar (mesmo estilo `nav-item` do "Configurações"). Clicar chama `POST /auth/logout` (API já existente: revoga a sessão pelo access token ou pelo refresh token e limpa os cookies), limpa o usuário da `auth-store` (`clearUser`) e redireciona para `/login`.
- Se a chamada à API falhar, o estado local é limpo mesmo assim para o usuário não ficar preso logado; a sessão do servidor expira sozinha (access token em 15 min). A API nunca precisou de ajuste: `POST /auth/logout` já existia e é rota pública, sem rate limit.

## Auditoria com perfil administrador (2026-12-06)

- Perfil administrador: coluna `papel` (enum `PapelNutricionista`: `NUTRICIONISTA` | `ADMINISTRADOR`, padrão `NUTRICIONISTA`) na tabela `nutricionistas`, migration `20261206210000_add_papel_administrador_e_auditoria`. O cadastro (`POST /auth/register`) nunca define papel — contas novas nascem nutricionista; só o seed cria o admin (`admin@salgaapp.local` / `SalgaAppAdmin123!`, demonstração). Não há endpoint de promoção de papel nesta PR.
- O papel circula na API e no web como `role` (ver `User` no shared); `GET /me` e `POST /auth/login` o devolvem. A sidebar mostra o item "Auditoria" só quando `user.role === "ADMINISTRADOR"`.
- Auditoria: a tabela `auditoria_acessos` já existia mas nunca era escrita nem lida. A migration tornou `nutricionista_id` e `entidade_id` anuláveis (falha de login de e-mail desconhecido não tem ator), adicionou `sucesso` (padrão true) e `detalhes` (texto curto, sem senhas nem hashes) e um índice em `acao`.
- Eventos registrados (best-effort — `auditService.record` engole erros para nunca quebrar login/cadastro): `LOGIN_SUCESSO`, `LOGIN_FALHA` (com o e-mail tentado em `detalhes`, nunca a senha), `LOGOUT`, `CADASTRO`, `SENHA_RECUPERACAO_SOLICITADA`, `SENHA_REDEFINIDA`, `SENHA_RESET_FALHA`, `PACIENTE_CRIADO`, `PACIENTE_ATUALIZADO`, `PACIENTE_ARQUIVADO`. Leituras (listagens) não são auditadas. O `authService` e o `patientService` recebem o gravador como dependência opcional (`audit?: AuditRecorder`).
- Leitura: `GET /admin/auditoria` (paginação, filtros por ação, resultado, usuário e período `de`/`ate` como AAAA-MM-DD, dia inteiro em UTC), com `resumo` (total de eventos, logins com sucesso/falha e usuários ativos no período — o resumo ignora os filtros de ação e resultado para os KPIs continuarem fazendo sentido). Protegido pela guarda `requireAdmin` (403 `ACESSO_NEGADO` para não-admin), aplicada como `preHandler` depois do `authenticate`.
- Tela `/app/auditoria`: KPIs no topo (total de eventos, logins com falha, logins com sucesso, usuários ativos), filtros que estreitam a lista, tabela com paginação e estado vazio quando não há eventos. Se o usuário não é admin, a tela mostra "Acesso restrito" sem chamar a API.
- A migration foi escrita à mão (o `prisma generate`/`migrate` não roda neste ambiente) e só é validada pelo CI.

