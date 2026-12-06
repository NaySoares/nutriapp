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
