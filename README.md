# SalgaApp

O **SalgaApp** é o escritório digital da nutricionista: pacientes com
histórico de saúde e anamnese, medições e evolução, planos alimentares
a partir de uma base de alimentos (TACO), agenda de consultas e o
financeiro do consultório — tudo em um só lugar, com assinatura única
de R$ 35/mês e 15 dias de teste gratuito.

## O que o sistema faz

- **Pacientes** — cadastro com anamnese e prontuário, busca,
  arquivamento (soft delete) e ficha com resumo, medições, planos e
  dados. Alérgicos têm catálogo compartilhado com busca.
- **Medições e evolução** — registro por data (peso, altura,
  circunferências, dobras cutâneas e bioimpedância) com cálculo
  automático de IMC, RCQ, % de gordura, massas magra/gorda, TMB e GET
  (fórmula e fatores de atividade configuráveis). Histórico, gráfico
  de evolução, meta de peso e comparação de duas medições.
- **Alimentos, receitas e medidas caseiras** — catálogo compartilhado
  (TACO importada pelo admin), criação livre, aviso de duplicado,
  arquivamento e mesclagem de duplicados. Alimento da TACO só o admin
  edita. Medidas caseiras são pessoais por nutricionista (tag "Criada
  por você") com padrões do sistema promovidos pelo admin a partir dos
  cadastros (tag "Padrão do sistema"); as duas podem ser usadas lado a
  lado. Receitas e planos guardam snapshot: editar ou apagar a origem
  nunca quebra um plano existente.
- **Planos alimentares** — modelos compartilhados (só quem criou ou o
  admin edita/apaga; os demais duplicam) e planos do paciente, privados
  de quem criou. Dois PDFs exportáveis: o do nutricionista, completo
  com macros, e o do paciente, simplificado com alimento, gramas e
  medida caseira. O plano pode ser enviado ao paciente por e-mail com
  o PDF simplificado em anexo.
- **Agenda** — visões de dia, semana e mês, trilha do dia no topo,
  sugestão dos próximos horários livres ao agendar, confirmação,
  cancelamento e conclusão da consulta.
- **Financeiro do consultório** — lançamentos manuais e automáticos
  (concluir consulta particular gera a receita), despesas recorrentes,
  recibo verificável em PDF (código + QR code e página pública de
  conferência, com referência opcional de NFS-e emitida por fora) e
  exportação CSV/PDF. "Vencido" é derivado na leitura, nunca gravado.
- **Relatórios e Dashboard** — consultório e financeiro por período,
  pacientes em risco, relatório por paciente em PDF e cartões ligados
  aos dados reais.
- **Notificações e e-mails** — sino com avisos automáticos e do admin
  (entrega por polling), lembretes de consulta e e-mails transacionais
  no template SalgaApp: verificação de e-mail, recuperação de senha,
  troca de e-mail, plano do paciente e comunicados do admin.
- **Conta e assinatura** — cadastro com verificação de e-mail, teste
  gratuito de 15 dias, assinatura única via Asaas (cartão ou Pix por
  ciclo), VIP concedido pelo admin, exclusão de conta com restauração
  pelo e-mail e listas do admin de contas apagadas e inativas.
- **Admin** — usuários, assinatura/VIP, persona, e-mail individual e
  para todos, curadoria de medidas caseiras, contas apagadas/inativas
  e auditoria de eventos.
- **Configurações** — expediente, valores de consulta, formas de
  pagamento, fórmula e fatores de atividade, fuso horário, lembretes,
  dados da conta (nome com prefixo Dr./Dra., CRN, dados de cadastro
  com CPF/endereço para a cobrança, senha) e logo do
  consultório com recorte antes do upload, exibida nos PDFs.

Tema claro e escuro na área logada; login e cadastro ficam fora do
tema escuro.

## Stack e estrutura

Monorepo pnpm com TypeScript em tudo:

```
/
├─ apps/
│  ├─ web/            # Next.js (output: 'export', estático) + React + Tailwind
│  ├─ mobile/         # aplicativo do paciente (em construção; ver o README dele)
│  └─ api/            # Fastify + Zod + Prisma (PostgreSQL)
│     ├─ src/         # controllers, services, repositories
│     └─ prisma/      # schema, migrations e seeds
├─ packages/
│  └─ shared/         # schemas Zod, tipos e nutri-calc (fórmulas e totais)
├─ scripts/
│  └─ import-taco/    # importação reproduzível da TACO
├─ docker/            # Dockerfile da API, Caddyfile (dev e produção)
├─ skills/            # skills de design consultadas ao construir telas
├─ docs/decisoes.md   # decisões de produto e de implementação
├─ docker-compose.yml       # desenvolvimento/local
└─ docker-compose.prod.yml  # override de produção (HTTPS)
```

Regras de cálculo ficam em `packages/shared` e nunca são duplicadas em
`apps/web` ou `apps/api`. Toda consulta a pacientes, medições, planos
e financeiro filtra pelo nutricionista da sessão. Web e API
reconstruem `@salgaapp/shared` antes de dev/build/teste
(`predev`/`prebuild`/`pretest`), para nunca validar contra um `dist`
desatualizado.

## Pré-requisitos

- Node.js 22 (versão do CI) e pnpm 11.24.0 (campo `packageManager`)
- Docker com Compose, para o caminho completo local
- PostgreSQL 16, se for rodar a API fora do Docker

## Como rodar local

### Com Docker (caminho completo)

```bash
pnpm install
cp .env.example .env   # preencha POSTGRES_PASSWORD e SESSION_SECRET
pnpm --filter @salgaapp/web build   # gera apps/web/out, servido pelo Caddy
docker compose up --build
```

Sobe PostgreSQL, API (que aplica as migrations na subida) e Caddy
servindo o web estático e fazendo proxy de `/api/*`. A aplicação fica
em `http://localhost`; a API também responde direto em
`http://localhost:3001/health` (só local). As portas do banco (5432) e
da API (3001) só escutam em `127.0.0.1`.

Nenhum segredo fica no repositório: senha do Postgres e
`SESSION_SECRET` vêm do `.env` da raiz (gere valores próprios, ex.:
`openssl rand -hex 24` e `openssl rand -hex 32`) e o compose recusa
subir sem eles.

### Sem Docker (desenvolvimento)

```bash
pnpm install
cp .env.example .env   # DATABASE_URL apontando para o seu PostgreSQL
pnpm --filter @salgaapp/api exec prisma migrate deploy
pnpm dev               # API e web em paralelo
```

O Next em `http://localhost:3000` encaminha `/api/*` para a API em
`http://localhost:3001`; não configure URL absoluta no cliente, pois
quebraria os cookies de sessão e a mesma origem usada em produção.

### Qual `.env` vale

- **Docker**: só o `.env` da raiz (`env_file` do compose). Dentro do
  compose, a API monta a própria `DATABASE_URL` a partir de
  `POSTGRES_*` e ignora a do arquivo; a `DATABASE_URL` do `.env` serve
  às ferramentas rodando no host (Prisma, seeds).
- **Sem Docker**: a API lê o `.env` do diretório de onde é iniciada
  (dotenv pelo cwd). Rodando da raiz, vale o da raiz.
- Variáveis `NEXT_PUBLIC_*` são embutidas no build do web (export
  estático): trocar exige rebuild.

## Variáveis de ambiente

Todas estão documentadas em [`.env.example`](.env.example), sem valores
reais. Por grupo:

| Grupo | Variáveis | Observações |
|---|---|---|
| Banco e sessão | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `SESSION_SECRET`, `SESSION_SECRET_PREVIOUS` | `SESSION_SECRET` com 32+ caracteres; a API não sobe sem ele. Rotação sem deslogar: novo em `SESSION_SECRET`, atual em `SESSION_SECRET_PREVIOUS` por 15 min |
| Aplicação | `APP_URL`, `NEXT_PUBLIC_APP_URL`, `SALGAAPP_DOMAIN`, `NODE_ENV`, `PORT`, `HOST` | `APP_URL` é a base dos links dos e-mails; em produção, `https://<domínio>` |
| Seeds | `ALLOW_SEED`, `SEED_DEMO_PASSWORD`, `SEED_ADMIN_PASSWORD` | Só desenvolvimento/teste; ver seção de seeds |
| E-mail (SES) | `SES_REGION`, `SES_FROM`, `EMAIL_SUPORTE`, `NEXT_PUBLIC_EMAIL_SUPORTE` | Sem `SES_FROM`, nenhum e-mail é enviado. Suporte padrão: `suporte@axioslab.com.br`; manter os dois `*_SUPORTE` iguais |
| Arquivos (S3) | `S3_BUCKET`, `S3_BUCKET_PACIENTES`, `AWS_REGION`, `AWS_DEFAULT_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `BACKUP_BUCKET` | Buckets privados separados: logos em `S3_BUCKET`, arquivos de paciente (exames/documentos e fotos de refeição) em `S3_BUCKET_PACIENTES`; o banco guarda só a chave e a API serve o arquivo autenticado. Em produção, IAM Role no lugar das chaves |
| Arquivos (S3) | `S3_BUCKET` (logos), `S3_BUCKET_PACIENTES` (exames/fotos de paciente), `AWS_REGION`, `AWS_DEFAULT_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `BACKUP_BUCKET` | Buckets privados separados; o banco guarda só a chave e a API serve o arquivo autenticado. Em produção, IAM Role no lugar das chaves |
| Assinatura (Asaas) | `ASAAS_API_KEY`, `ASAAS_API_URL`, `ASAAS_WEBHOOK_TOKEN` | Sem `ASAAS_API_KEY`, a aba Plano mostra "A cobrança ainda não foi configurada" e nada é cobrado |
| Outros | `USDA_API_KEY` | Reservada para fallback futuro de alimentos fora da TACO; nenhum código lê a chave ainda |

## Banco, migrations e seeds

As migrations vivem em `apps/api/prisma/migrations` e são aplicadas
com `prisma migrate deploy` (automático na subida do contêiner da API).
Mudança de schema entra sempre com migration nova; o deploy roda as
acumuladas.

### Seed de demonstração

```bash
ALLOW_SEED=true NODE_ENV=development pnpm --filter @salgaapp/api seed
```

Cria contas demo (`demo@salgaapp.local`, `demo2@salgaapp.local`) e o
administrador (`admin@salgaapp.local`) com dados de exemplo. Só roda
com `ALLOW_SEED=true` e `NODE_ENV=development` ou `test`. Não existe
senha fixa: as senhas vêm de `SEED_DEMO_PASSWORD`/`SEED_ADMIN_PASSWORD`
ou são geradas aleatórias e impressas uma única vez, só para contas
criadas naquela execução; conta existente nunca tem a senha redefinida.

## Testes e CI

```bash
pnpm lint        # lint de todos os pacotes
pnpm typecheck   # tipos de todos os pacotes
pnpm test        # testes de todos os pacotes (Vitest)
pnpm build       # build de todos os pacotes
```

O CI (`.github/workflows/ci.yml`) roda em todo push e PR: install com
lockfile congelado, lint, testes e build, em Node 22 + pnpm 11.24.0.
PR só é liberada para merge com o CI verde nas duas runs (push e PR);
os merges são manuais.

## E-mails (SES), logo (S3) e assinatura (Asaas)

- **SES**: envio pela Amazon SES (`SES_REGION`/`SES_FROM`, domínio
  verificado). Em produção, a instância usa IAM Role com permissão só
  de envio, sem chaves fixas no servidor; chave local é só para teste.
  Bounces e reclamações via SNS entram no pacote de deploy.
- **Logo**: upload com recorte no navegador (PNG/JPEG/WebP até 5 MB,
  transparência preservada), arquivo em bucket S3 privado
  (`S3_BUCKET`, região em `AWS_REGION`) e proxy pela API
  (`GET /me/logo`). Sem bucket configurado, o upload falha com erro
  genérico e detalhe só no log do servidor.
- **Arquivos de paciente**: exames/documentos e fotos de refeição do
  aplicativo vão para bucket privado próprio (`S3_BUCKET_PACIENTES`,
  separado do bucket de logos) e só são servidos pela API autenticada
  (paciente dono ou nutricionista vinculada) — nunca URL pública.
  Sem o bucket configurado, o envio responde indisponível e nada é
  gravado.
- **Arquivos de paciente**: exames/documentos do aplicativo (e fotos
  de refeição) vivem em bucket privado próprio
  (`S3_BUCKET_PACIENTES`), separado do bucket de logos, com download
  só pela API autenticada. Apagar a conta (retenção ou começar do
  zero) enfileira as chaves em `arquivos_pendentes_exclusao` e a
  rotina diária de retenção remove os objetos de cada bucket.
- **Asaas**: assinatura única de R$ 35/mês, cartão ou Pix comum por
  ciclo (QR de cada mês; Pix Automático não é usado). Teste primeiro
  no sandbox: só a chave do ambiente de testes em `ASAAS_API_KEY` —
  sem `ASAAS_API_URL`, o padrão embutido no código já é o sandbox
  (`https://api-sandbox.asaas.com/v3`).
  Em produção, chave de produção com
  `ASAAS_API_URL=https://api.asaas.com/v3`. O webhook
  (`<APP_URL>/api/webhooks/asaas`, token em `ASAAS_WEBHOOK_TOKEN`) só
  valida com URL pública, ou seja, no deploy; sem ele, o histórico de
  cobranças não é alimentado.

## Produção e deploy

Estado: o caminho de produção está desenhado e parcialmente pronto no
repositório; o deploy em si é o último pacote da V1.

Pronto no repo: override `docker-compose.prod.yml` com Caddy em HTTPS
(TLS automático Let's Encrypt, redirect HTTP→HTTPS, cabeçalhos de
segurança HSTS/CSP/`nosniff`/anti-frame/referrer), volumes
`caddy_data`/`caddy_config` para o certificado, API com
`NODE_ENV=production` (cookies `Secure`) e banco/API sem porta no host.

```bash
SALGAAPP_DOMAIN=app.exemplo.com.br \
  docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Pré-requisitos: DNS do domínio apontando para a VM antes de subir,
portas 80/443 abertas, `APP_URL=https://<domínio>`, export do web
gerado (`apps/web/out`) e segredos de produção no `.env`. Sem
`SALGAAPP_DOMAIN` o compose de produção recusa subir.

Planejado para o pacote de deploy: EC2 com IAM Role (SES/S3 sem chaves
fixas), hospedagem do banco, backups diários com restauração testada,
SNS de bounces/reclamações, monitoramento e alertas, validação do
webhook do Asaas em produção, limpeza dos dados de demonstração e o
vídeo com a interface real.

## Segurança e LGPD

Já implementado: sessões com cookies `httpOnly` (refresh só como hash
no banco, rotacionado a cada uso, `Secure` em produção), política de
senha (mínimo 8 caracteres com número e símbolo), anti-enumeração em
cadastro/login/recuperação, verificação de e-mail, troca de e-mail com
senha atual + revogação de sessões + reversão pelo endereço antigo,
rate limiting, CSRF, cabeçalhos de segurança, auditoria, soft delete
de conta com restauração só após provar posse do e-mail e retenção
de dados automática (conta deletada é restaurável por 1 ano e depois
apagada de verdade, com financeiro/auditoria anonimizados por 5 anos
e logs de acesso por 6 meses — ver `docs/decisoes.md`).

Em andamento no pacote de pagamento: imposição da assinatura para
inadimplentes e a LGPD completa (exportação de dados a pedido,
registros de consentimento, política de privacidade e termos).

## Roadmap

- **V1**: pacote de pagamento (Asaas real, imposição da assinatura,
  e-mails de assinatura, LGPD), reanálise das páginas públicas,
  onboarding guiado no primeiro login e pacote de deploy por último.
- **V2**: micro animações e acabamentos de interação.

## Skills de design

Toda construção de tela consulta as duas skills de design do
repositório:

- [`skills/revenue-centric-design/`](skills/revenue-centric-design/SKILL.md)
  — hierarquia, escaneabilidade, conversão/retenção e o que a tela
  precisa fazer pelo negócio (origem, licença e o que ficou de fora
  da cópia em
  [`ORIGEM.md`](skills/revenue-centric-design/ORIGEM.md));
- [`skills/apple-design/`](skills/apple-design/SKILL.md) — interação,
  movimento e acabamento.

Uma não substitui a outra. O padrão visual real do site continua em
`skills/salgaapp-design/SKILL.md`.

## Como contribuir

1. Branch a partir da `main` atualizada, uma PR por assunto.
2. Antes de abrir: `pnpm lint`, `pnpm typecheck`, `pnpm test` e
   `pnpm build` verdes localmente.
3. Descrição da PR em pt-BR com o que muda, como testar e as
   ressalvas (o que não foi verificado).
4. CI verde nas duas runs antes do merge; merges são manuais.
5. Comportamento documentado em
   [`docs/decisoes.md`](docs/decisoes.md) só muda com decisão registrada
   lá — leia antes de alterar.
