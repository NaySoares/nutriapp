# SalgaApp

O **SalgaApp** é o consultório digital do nutricionista: cadastro de
pacientes com anamnese, medições e evolução, planos alimentares a partir
de uma base de alimentos (TACO), agenda, financeiro do consultório e
relatórios — tudo em um só lugar.

## Apresentação

https://drive.google.com/file/d/1WVXCwoE5R0g7oiNgvIGe25mD6m6ig111/view?usp=sharing


Integrantes:
```bash
Elienai Soares - 04166442
Luisa Nunes - 04172874
Willi Noeding  - 04225625
```

## O que o sistema faz

- **Pacientes** — cadastro com anamnese, busca, arquivamento (soft
  delete) e ficha com abas de dados, medições, planos e resumo.
- **Medições** — registro por data (peso, altura, circunferências,
  dobras cutâneas e bioimpedância) com cálculo automático de IMC, RCQ,
  % de gordura, massas magra/gorda, TMB e GET. A TMB usa a fórmula
  padrão das Configurações (Mifflin-St Jeor ou Harris-Benedict) e o GET
  os fatores de atividade editáveis. Histórico, gráfico de evolução,
  meta de peso com progresso e comparação lado a lado de duas medições.
- **Alimentos e receitas** — catálogo compartilhado (importação TACO
  pelo admin), criação livre pelos nutricionistas, aviso de duplicado,
  arquivamento e mesclagem de duplicados. Receitas viram snapshot ao
  entrar num plano: editar ou apagar a receita nunca quebra planos
  existentes.
- **Planos alimentares** — modelos compartilhados (qualquer
  nutricionista cria; só quem criou ou o admin edita/apaga; os demais
  duplicam) e planos do paciente, privados de quem criou e visíveis só
  na ficha do paciente. O plano guarda cópia das receitas e mostra o
  alvo calórico (meta do plano ou GET da última medição).
- **Agenda** — visões de dia, semana e mês, com agendamento, retorno,
  confirmação, cancelamento e conclusão da consulta. Agendamento fora
  do expediente e cancelamento muito próximo pedem confirmação, sem
  bloquear.
- **Financeiro** — lançamentos manuais e automáticos (concluir uma
  consulta particular gera a receita com o valor base das
  Configurações), despesas recorrentes, recibo verificável em PDF (código + QR code e página pública de conferência, com referência opcional de NFS-e emitida por fora) e exportação
  CSV/PDF.
- **Relatórios** — consultório por período, financeiro por período,
  pacientes em risco, evolução clínica média e relatório por paciente
  em PDF, com exportação CSV/PDF.
- **Dashboard** — cartões ligados aos dados reais (consultas,
  pacientes, financeiro, evolução).
- **Configurações** — valor base da consulta e do retorno, expediente,
  duração e intervalo entre consultas, formas de pagamento, fórmula e
  fatores de atividade, fuso horário, lembretes e dados da conta
  (nome, CRN, senha e logo do consultório, que aparece nos PDFs).
- **Auditoria** — registro de eventos de autenticação e de pacientes,
  visível só para administradores.

## Estrutura do repositório

Monorepo pnpm com TypeScript em tudo:

```
/
├─ apps/
│  ├─ web/            # Next.js com `output: 'export'` (estático) + Tailwind
│  └─ api/            # Fastify + Zod + Prisma
│     ├─ src/         # controllers, services, repositories
│     └─ prisma/      # schema, migrations e seed de demonstração
├─ packages/
│  └─ shared/         # schemas Zod, tipos e nutri-calc (fórmulas e totais)
├─ scripts/
│  └─ import-taco/    # importação reproduzível da TACO
├─ docker/            # Dockerfile da API, Caddyfile
├─ docs/decisoes.md   # decisões de produto e de implementação
└─ docker-compose.yml
```

Regras de cálculo ficam em `packages/shared` e nunca são duplicadas
em `apps/web` ou `apps/api`. Toda consulta a pacientes, medições,
planos e financeiro filtra pelo `nutricionista_id` da sessão.

## Desenvolvimento

```bash
pnpm install
cp .env.example .env
pnpm web
```

Para iniciar o Frontend:

```bash
pnpm install
cp .env.example .env
pnpm web
```

Para iniciar PostgreSQL, API e Caddy:

```bash
cp .env.example .env   # preencha POSTGRES_PASSWORD e SESSION_SECRET
docker compose up --build
```

Nenhum segredo fica no repositório: a senha do Postgres e o
`SESSION_SECRET` vêm do `.env` (gere valores próprios, ex.:
`openssl rand -hex 24` e `openssl rand -hex 32`) e o compose recusa
subir sem eles. As portas do banco (5432) e da API (3001) só escutam
em `127.0.0.1` — acessíveis da própria máquina para desenvolvimento,
nunca da rede; em produção o override remove até essas portas.

A API responde em `http://localhost/api/health` quando acessada pelo
Caddy e diretamente em `http://localhost:3001/health` (só local).

(Esse caminho é usado em `pnpm web`.) Para desenvolvimento separado,
mantenha o Compose com o serviço `api` ativo e execute
`pnpm --filter @salgaapp/web dev`. O Next em `http://localhost:3000`
encaminha internamente `/api/*` para `http://localhost:3001`; por isso
o navegador mostra a origem `3000`, mas a API recebe a requisição na
porta `3001`. Não configure uma URL absoluta no cliente, pois isso
quebraria os cookies de sessão e a mesma origem usada em produção.

## Produção (HTTPS)

Em produção o Caddy serve o web e a API em HTTPS com TLS automático
(certificado Let's Encrypt emitido e renovado pelo próprio Caddy),
redirecionando HTTP para HTTPS e aplicando os cabeçalhos de segurança
(HSTS, CSP, `nosniff`, anti-frame, referrer). O `docker/Caddyfile`
continua sendo o de desenvolvimento/local, sem TLS — não use ele em
produção.

O que o deploy precisa:

1. Um domínio (ex.: `app.exemplo.com.br`) com o DNS (registro A/AAAA)
   apontando para a VM **antes** de subir — a emissão do certificado
   valida o domínio pela internet.
2. Portas 80 e 443 abertas no firewall da VM (80 para a validação e o
   redirect, 443 para o HTTPS).
3. `.env` com `APP_URL=https://<domínio>` (links dos e-mails) e os
   demais segredos de produção; o export do web gerado em
   `apps/web/out`.
4. Subir com o override de produção, que troca o Caddyfile pelo
   `docker/Caddyfile.prod`, persiste o certificado nos volumes
   `caddy_data`/`caddy_config` e roda a API com
   `NODE_ENV=production` (cookies de sessão com `Secure`):

```bash
SALGAAPP_DOMAIN=app.exemplo.com.br \
  docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Sem `SALGAAPP_DOMAIN` o compose de produção recusa subir. Detalhes e
o porquê de cada cabeçalho estão em `docs/decisoes.md` (seção "HTTPS
e cabeçalhos de segurança").

Comandos úteis (na raiz):

```bash
pnpm lint          # lint de todos os pacotes
pnpm test          # testes de todos os pacotes
pnpm build         # build de todos os pacotes
pnpm --filter @salgaapp/api seed   # seed de demonstração (ver abaixo)
```

## Autenticação

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/auth/refresh`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

O cadastro e o login criam uma sessão. O token de acesso é um cookie
`httpOnly` de curta duração; o refresh token também é `httpOnly`,
armazenado somente como hash no banco e rotacionado a cada uso. Em
produção, os cookies recebem `Secure` e `SameSite=Lax`.

A recuperação responde de forma igual para e-mails existentes e
inexistentes. O token enviado por e-mail expira em uma hora, pode ser
usado uma única vez e revoga as sessões existentes após a troca da
senha.

Imagens aceitas pelo sistema são PNG, JPEG ou WebP com até 5 MB. A
logo do consultório vai para o bucket configurado em `S3_BUCKET` e o
banco guarda apenas a chave no campo `logo_path`; a API serve a imagem
em `GET /me/logo`.

As telas estáticas correspondentes estão disponíveis em `/login/`,
`/cadastro/`, `/recuperar-senha/` e `/redefinir-senha/`.

## Pacientes

A API autenticada fornece:

- `GET /api/patients?q=&incluirArquivados=true`
- `POST /api/patients`
- `GET /api/patients/:id`
- `PATCH /api/patients/:id`
- `POST /api/patients/:id/archive`

As telas de pacientes estão disponíveis em `/app/pacientes/` (lista e
busca) e `/app/paciente/` (cadastro e detalhe). O detalhe usa
`?id=<uuid>` para funcionar no export estático.

As configurações de cálculo ficam em `/app/configuracoes/`, com edição
da fórmula padrão de TMB e dos fatores de atividade.

## Dados de demonstração

Com o PostgreSQL ativo e as migrações aplicadas, popule o banco local
com nutricionista, pacientes, medições (completas, com circunferências,
dobras, bioimpedância e meta de peso), agendamentos, alimentos, medidas
caseiras, refeições, planos modelo, um plano de paciente, lançamentos
financeiros, despesas recorrentes e eventos de auditoria:

```bash
ALLOW_SEED=true NODE_ENV=development pnpm --filter @salgaapp/api seed
```

O seed só roda liberado explicitamente (`ALLOW_SEED=true`) e com
`NODE_ENV` igual a `development` ou `test` — sem a variável, em
produção ou com `NODE_ENV` ausente, ele recusa executar.

O comando é idempotente para os registros de demonstração e não apaga
os demais dados. As contas de demonstração são
`demo@salgaapp.local`, `demo2@salgaapp.local` e o administrador
`admin@salgaapp.local` (só ele acessa a tela de auditoria) — mas
**não existe mais senha fixa conhecida**: as senhas vêm de
`SEED_DEMO_PASSWORD` / `SEED_ADMIN_PASSWORD` no `.env` ou, sem as
variáveis, são geradas aleatórias na execução e impressas uma única
vez, só para as contas criadas naquela execução. Anote a senha
impressa na primeira execução; conta que já existe mantém a senha
que tem e o seed nunca a redefine. Quem já tinha um banco semeado
com as senhas fixas antigas precisa trocá-las manualmente — esta
mudança impede a redefinição futura, não troca senha já existente.

## Decisões

As decisões de produto e de implementação estão registradas em
[`docs/decisoes.md`](docs/decisoes.md) — leia antes de mudar um
comportamento documentado lá.
