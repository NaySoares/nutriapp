# NutriApp

Aplicação web completa para Nutricionista

## Link APRESENTAÇÃO: https://drive.google.com/file/d/11IsbJqmXdTHCKjlkBvKvYW0hbKn3J2wd/view?usp=sharing



--------------

# TESTE É COISA DE QUEM TEM TEMPO. EU TENHO PRAZO.


## Desenvolvimento

```bash
pnpm install
cp .env.example .env
pnpm dev
```

Para iniciar PostgreSQL, API e Caddy:

```bash
docker compose up --build
```

A API responde em `http://localhost/api/health` quando acessada pelo Caddy e diretamente em `http://localhost:3001/health`.

Para desenvolvimento separado, mantenha o Compose com o serviço `api` ativo e execute `pnpm --filter @nutriapp/web dev`. O Next em `http://localhost:3000` encaminha internamente `/api/*` para `http://localhost:3001`; por isso o navegador mostra a origem `3000`, mas a API recebe a requisição na porta `3001`. Não configure uma URL absoluta no cliente, pois isso quebraria os cookies de sessão e a mesma origem usada em produção.

## Autenticação

A S1 fornece:

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/auth/refresh`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

O cadastro e o login criam uma sessão. O token de acesso é um cookie `httpOnly` de curta duração; o refresh token também é `httpOnly`, armazenado somente como hash no banco e rotacionado a cada uso. Em produção, os cookies recebem `Secure` e `SameSite=Lax`.

A recuperação responde de forma igual para e-mails existentes e inexistentes. O token enviado por e-mail expira em uma hora, pode ser usado uma única vez e revoga as sessões existentes após a troca da senha.

O perfil autenticado usa:

- `GET /api/me`
- `PATCH /api/me` com `{ "nome": "...", "crn": "..." }`
- `POST /api/me/logo` como `multipart/form-data`, campo `logo`

Logos aceitas são PNG, JPEG ou WebP com até 5 MB. A API envia o arquivo para o bucket configurado em `S3_BUCKET` e armazena apenas a chave no campo `logoPath`.

As telas estáticas correspondentes estão disponíveis em `/login/`, `/cadastro/`, `/recuperar-senha/`, `/redefinir-senha/` e `/app/perfil/`.

## Pacientes

A API autenticada fornece:

- `GET /api/patients?q=&incluirArquivados=true`
- `POST /api/patients`
- `GET /api/patients/:id`
- `PATCH /api/patients/:id`
- `POST /api/patients/:id/archive`

O cadastro aceita `nome`, `dataNascimento` no formato `YYYY-MM-DD`, `sexo` (`M` ou `F`), `contato` e `anamnese`. O arquivamento é lógico: o paciente não aparece na listagem padrão e permanece no banco.

As telas de pacientes estão disponíveis em `/app/pacientes/` (lista e busca) e `/app/paciente/` (cadastro e detalhe). O detalhe usa `?id=<uuid>` para funcionar no export estático.

Medições usam:

- `GET/POST /api/patients/:id/measurements`
- `PATCH/DELETE /api/measurements/:id`

Ao criar ou atualizar uma medição, a API calcula e grava na mesma operação o snapshot de TMB, GET, IMC, fórmula e fator de atividade, usando a configuração do nutricionista e a idade do paciente na data informada.

No detalhe de um paciente, o painel de medições permite registrar peso, altura e atividade, exibe os indicadores calculados após salvar e mostra a evolução de peso e IMC em um gráfico.

As configurações de cálculo ficam em `/app/configuracoes/`, com edição da fórmula padrão de TMB e dos fatores de atividade.

## Dados de demonstração

Com o PostgreSQL ativo e as migrações aplicadas, popule o banco local com um nutricionista, pacientes, medições calculadas, agendamentos, alimentos, medidas caseiras, refeições e um plano:

```bash
pnpm --filter @nutriapp/api seed
```

O comando é idempotente para os registros de demonstração e não apaga os demais dados. A conta de demonstração é `demo@nutriapp.local` com senha `NutriApp123!`. Use somente em desenvolvimento; o script recusa execução quando `NODE_ENV=production`.

## Sprints

- S0: fundação do monorepo, API, web, banco, Compose e CI.
