# SalgaApp

O **SalgaApp** é uma plataforma de gestão e atendimento nutricional cuja principal motivação é democratizar o acesso à tecnologia para profissionais de nutrição.
**Acessibilidade, Simplicidade, Gestão profissional e Atendimento nutricional** são as bases onde o SalgaApp se apoia.


## Link Apresentação:
https://drive.google.com/file/d/1WVXCwoE5R0g7oiNgvIGe25mD6m6ig111/view?usp=sharing

## Integrantes:
```bash
Elienai Soares - 04166442
Luisa Nunes - 04172874
Willi Noeding  - 04225625
```

# "TESTE É COISA DE QUEM TEM TEMPO. EU TENHO PRAZO." - O Manifesto


## Desenvolvimento

Para iniciar o Frontend:
```bash
pnpm install
cp .env.example .env
pnpm web
```

Para iniciar PostgreSQL, API e Caddy:

```bash
docker compose up --build
```

A API responde em `http://localhost/api/health` quando acessada pelo Caddy e diretamente em `http://localhost:3001/health`.

(Esse caminho é usado em "pnpm web")
Para desenvolvimento separado, mantenha o Compose com o serviço `api` ativo e execute `pnpm --filter @salgaapp/web dev`. O Next em `http://localhost:3000` encaminha internamente `/api/*` para `http://localhost:3001`; por isso o navegador mostra a origem `3000`, mas a API recebe a requisição na porta `3001`. Não configure uma URL absoluta no cliente, pois isso quebraria os cookies de sessão e a mesma origem usada em produção.

## Autenticação
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/auth/refresh`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

O cadastro e o login criam uma sessão. O token de acesso é um cookie `httpOnly` de curta duração; o refresh token também é `httpOnly`, armazenado somente como hash no banco e rotacionado a cada uso. Em produção, os cookies recebem `Secure` e `SameSite=Lax`.

A recuperação responde de forma igual para e-mails existentes e inexistentes. O token enviado por e-mail expira em uma hora, pode ser usado uma única vez e revoga as sessões existentes após a troca da senha.



Imagens aceitas pelo sistema são PNG, JPEG ou WebP com até 5 MB. A API envia o arquivo para o bucket configurado em `S3_BUCKET` e armazena apenas a chave no campo `imagePath`.

As telas estáticas correspondentes estão disponíveis em `/login/`, `/cadastro/`, `/recuperar-senha/` e `/redefinir-senha/`.

## Pacientes

A API autenticada fornece:

- `GET /api/patients?q=&incluirArquivados=true`
- `POST /api/patients`
- `GET /api/patients/:id`
- `PATCH /api/patients/:id`
- `POST /api/patients/:id/archive`


As telas de pacientes estão disponíveis em `/app/pacientes/` (lista e busca) e `/app/paciente/` (cadastro e detalhe). O detalhe usa `?id=<uuid>` para funcionar no export estático.

As configurações de cálculo ficam em `/app/configuracoes/`, com edição da fórmula padrão de TMB e dos fatores de atividade.

## Dados de demonstração

Com o PostgreSQL ativo e as migrações aplicadas, popule o banco local com um nutricionista, pacientes, medições calculadas, agendamentos, alimentos, medidas caseiras, refeições e um plano:

```bash
pnpm --filter @salgaapp/api seed
```

O comando é idempotente para os registros de demonstração e não apaga os demais dados. A conta de demonstração é `demo@salgaapp.local` com senha `SalgaApp123!`. A conta de demonstração do administrador é `admin@salgaapp.local` com senha `SalgaAppAdmin123!` — só ela acessa a tela de auditoria. Use somente em desenvolvimento; o script recusa execução quando `NODE_ENV=production`.
