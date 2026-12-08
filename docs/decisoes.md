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

## Configurações completas do consultório (2026-12-08)

- Novos campos de `ConfiguracaoNutricionista` (migration `20261208164800_add_configuracoes_consultorio`, escrita à mão — `prisma generate`/`migrate` não roda neste ambiente, só o CI valida): `valorConsultaBase` e `valorRetornoBase` (Decimal, nulos), `horaInicioExpediente`/`horaFimExpediente` (HH:mm), `diasAtendimento` (JSON, números 0=domingo..6=sábado), `duracaoConsultaPadraoMin`, `intervaloEntreConsultasMin`, `formasPagamento` (JSON), `primeiroDiaSemana` (domingo|segunda), `lembretes` (JSON por tipo: consulta/retorno com antecedência, fechamentoMes simples; canal email|sistema), `intervaloRetornoPadraoDias`, `avisoCancelamentoHoras` (padrão 24; 0 desativa o aviso). `settingsRepository` devolve a forma completa com timezone; `PATCH /me/settings` aceita parcial (`settingsUpdateSchema`).
- `POST /me/password` (senha atual + senha nova, mínimo 12): verifica a atual com Argon2, grava o hash novo e revoga as outras sessões (a atual continua válida). Nunca aceita `senhaHash` cru. `PATCH /me` restrito a nome e CRN: o schema anterior herdava do cadastro e aceitava e-mail e `senhaHash` no body. Troca de e-mail fora do escopo, sem endpoint.
- `POST /admin/foods/import` (multipart `.csv` + `sobrescrever`): só administradores (`requireAdmin`, 403 para não-admin). Valida linhas com `parseFoodCsv` (shared), cria alimentos com fonte `manual`, ignora inválidas com motivo por linha e, com `sobrescrever`, atualiza por nome em vez de ignorar. Resumo: importados, atualizados, ignorados e erros. O CSV não tem sódio — importados entram com `sodioMg: 0`.
- Avisos não bloqueiam: fora do expediente pede confirmação no formulário de agendamento (`isForaDoExpediente` em shared); cancelar perto da consulta pede confirmação no modal da agenda quando `horasAteConsulta < avisoCancelamentoHoras`. Decisões do usuário (opção B nos dois casos): limite de cancelamento configurável (padrão 24h); valor base só guardado nesta PR — o Financeiro (próxima PR) passa a usá-lo no fechamento, sem backend financeiro nem campo de valor no modal de concluir aqui.
- Lembretes por e-mail: só a preferência é salva; o disparo por e-mail NÃO existe nesta PR (só há SES para recuperação de senha, sem agendador) — a tela avisa "envio por e-mail em breve".
- `isDateInPast` corrigido: a versão anterior fazia AND entre "dia passado" e "hora passada", então ontem às 23:59 retornava false e permitia agendar no passado. Agora a data decide primeiro (dia anterior é passado em qualquer horário; dia futuro nunca é passado; só hoje usa o horário). O teste que codificava o bug foi corrigido.
- `getWeekDates` ganhou o parâmetro opcional `primeiroDia` ("domingo" por padrão, para preservar o comportamento histórico); a agenda passa `primeiroDiaSemana` das configurações (padrão "segunda") via `settings-store` (zustand, carrega `GET /me/settings` uma vez; sem as configurações, usa os padrões).
- Tela de configurações reescrita em duas seções: "Minhas configurações" (Consultório, Cálculos, Conta, Lembretes) e "Administração" (Importação, só para admin — aba oculta para não-admin e acesso direto mostra "Acesso restrito" sem chamar a API, mesmo padrão da auditoria). Controles ilustrativos sem consumidor removidos: idioma, unidades, frequência de backup e 2FA. "Primeiro dia da semana" foi mantido e ligado às configurações e ao `getWeekDates`.

## Ajustes de UX das Configurações (2026-12-08)

- `valorRetornoUsaBase` (booleano, padrão false; migration `20261208170000_add_valor_retorno_usa_base`, escrita à mão — só o CI valida): a preferência "usar o mesmo valor da consulta" é **persistida** em vez de derivada, para sobreviver ao reload. Marcado, o valor do retorno espelha o valor base (e acompanha mudanças nele); editar o campo do retorno desmarca o checkbox. O campo do retorno continua editável com o checkbox marcado — é o editar que desmarca — conforme pedido do usuário.
- Total de horas do expediente: `formatarExpediente` em `packages/shared` (regra de cálculo fica no shared) — "8 horas de expediente", "1 hora de expediente", "7 horas e 30 minutos de expediente"; fim ≤ início mostra "Horário inválido: o fim precisa ser depois do início.".
- Alterações não salvas: o formulário guarda um snapshot do último estado salvo; trocar de aba com sujeira abre um modal de confirmação (descartar volta os campos ao snapshot; continuar editando fica na aba). Sair da página usa `beforeunload` (recarregar/fechar) e intercepta cliques nos links da sidebar com `confirm()` nativo. Limitação conhecida: os botões voltar/avançar do navegador e a navegação programática não são interceptáveis de forma confiável no App Router com export estático.
- Fatores de atividade: cada célula do grid passou a ter a label acima do input (antes label e input ficavam nas extremidades opostas da célula).
- Máscara do CRN (só no web): `somenteDigitos` guarda só o número do registro — um prefixo "CRN" colado/digitado (com região, ex.: "CRN-1 12345") é descartado — e no máximo 6 dígitos; o valor salvo continua só dígitos.
## Financeiro real (2026-12-08)

- Nova tabela `lancamentos_financeiros` (migration `20261208184500_add_lancamentos_financeiros`, escrita à mão — `prisma generate`/`migrate` não roda neste ambiente, só o CI valida): `tipo` (receita|despesa), `descricao`, `valor` (Decimal), `data`, `data_vencimento`, `categoria`, `forma_pagamento` (enum igual ao das Configurações, anulável), `status` (pago|pendente|vencido), `paciente_nome` (snapshot), `paciente_id` e `agendamento_id` (único: um agendamento gera no máximo um lançamento). Relações com `nutricionistas`, `pacientes` e `agendamentos` (excluir agendamento/paciente não apaga o lançamento: `SetNull`).
- "Vencido" é derivado na leitura (`derivarStatusLancamento` em shared: pendente com vencimento passado), nunca gravado — um status gravado ficaria desatualizado sem um agendador. O filtro por status efetivo acontece em memória sobre o mês já filtrado; o resumo também é calculado no serviço a partir das linhas do mês.
- "Hoje" e mês corrente usam o fuso das Configurações (`hojeNoFuso`/`mesAtual` em shared); sem configurações, cai para `America/Sao_Paulo`.
- Rotas: `GET /finance/entries` (filtros mês, tipo, status efetivo, forma de pagamento, busca em descrição/nome do paciente), `POST /finance/entries`, `PATCH /finance/entries/:id` (editar e dar baixa), `DELETE /finance/entries/:id`, `GET /finance/summary?mes=` (receitas e despesas pagas, saldo, a receber e vencido com quantidades). Tudo filtrado por `nutricionista_id` da sessão.
- Conclusão da consulta: `PATCH /appointments/:id` aceita `financeiro` opcional (`valor`, `formaPagamento`, `status` pago|pendente). Só cria o lançamento quando o status final é `concluida` E o atendimento é particular; atendimento hospitalar não gera lançamento (faturamento institucional, não receita direta) e a tela avisa isso. Idempotente: se já existe lançamento para o agendamento, não duplica. Descrição e categoria vêm do tipo da consulta ("Consulta" ou "Retorno").
- No web, o modal de detalhes da agenda abre o formulário de conclusão (`CompleteAppointmentForm`) para consulta particular: valor pré-preenchido com o valor base da consulta ou do retorno (conforme o tipo), forma de pagamento limitada às aceitas nas Configurações, status inicial "pago". Sem valor base configurado, o campo nasce vazio e o formulário pede o valor.
- Tela Financeiro reescrita sobre dados reais: seletor de mês com os últimos 12 meses (só no cliente — a página é exportada estática), KPIs (receitas, despesas, saldo e a receber, com o vencido destacado), gráfico semanal de receitas pagas, resumo de recebimentos (recebido/pendente/vencido), filtros por status, tipo, forma de pagamento e busca, e ações por lançamento (dar baixa, editar, excluir com confirmação). Lançamento manual aceita receita/despesa, paciente opcional (lista de até 100), categoria livre com sugestões, vencimento opcional (padrão = data) e forma de pagamento opcional.
- Fora desta PR (próximos passos): recibo em PDF, despesas recorrentes, gráfico de evolução da receita, exportação CSV/PDF e a tela de Relatórios (que vai consumir estes dados).

## Relatórios essenciais (2026-12-08)

- Novo endpoint `GET /reports/overview?inicio=&fim=` (AAAA-MM-DD, fim >= inicio): agrega consultório, financeiro e pacientes em risco do período, tudo filtrado por `nutricionista_id` da sessão. Serviço novo (`reportService`) + repositório novo (`reportRepository`); sem migration, sem modelo novo.
- Definições (documentadas aqui para a tela não ser interpretada de outro jeito):
  - **Novos pacientes**: pacientes cuja primeira consulta concluída cai no período (concluída no período e nenhuma concluída antes dele).
  - **Taxa de retorno**: retornos (concluídas do tipo `consulta_de_retorno`) ÷ consultas realizadas.
  - **Taxa de comparecimento**: realizadas ÷ agendadas não canceladas no período.
  - **Taxa de ocupação**: minutos agendados (não cancelados) ÷ capacidade do expediente (dias de atendimento no período × minutos de expediente, das Configurações). Falta ocupa a agenda; cancelamento libera.
  - **Ticket médio por consulta**: receitas pagas ligadas a agendamento ÷ consultas realizadas.
  - Taxas são `null` (tela mostra "—") quando não há base para o cálculo (ex.: nenhuma consulta no período).
- **Pacientes em risco**: paciente ativo sem retorno agendado E (nunca atendido OU última consulta concluída há mais dias que o intervalo padrão de retorno das Configurações). O limite usa `intervaloRetornoPadraoDias` (padrão 30 dias) em vez de um número fixo, para respeitar o que o nutricionista configurou; a tela avisa isso. Ordenados: nunca atendidos primeiro, depois os com mais dias sem consulta.
- **Financeiro reaproveitado, sem rota nova**: o bloco financeiro lê os lançamentos pela API existente do Financeiro — `GET /finance/entries` ganhou os filtros opcionais `inicio`/`fim` (têm precedência sobre `mes`), para trimestre e período personalizado não precisarem de uma chamada por mês. Nenhum modelo nem rota financeira nova.
- **Filtros de período**: "Este mês", "Trimestre atual" (trimestre civil) e "Personalizado" (intervalo de datas). O período inicial é definido só no cliente (a página é exportada estática).
- **Exportações com dados reais**: CSV com todos os blocos do período selecionado (substitui o CSV de exemplo) e PDF gerado no cliente com **jspdf 4.x** (import dinâmico, fora do bundle inicial; `core-js`, dependência do jspdf cujo postinstall só imprime um banner, teve o build explicitamente negado em `allowBuilds` no `pnpm-workspace.yaml`). A PR paralela do Financeiro "depois" também vai gerar PDF (recibos) — se ela escolher outra lib, vale alinhar depois.
- O bloco "Perfil clínico" (distribuição por IMC) era dado demonstrativo e saiu da tela: evolução clínica é o "depois" dos Relatórios (outra PR), junto com o relatório por paciente em PDF.
- Testes: `getByText` do Testing Library normaliza o texto do nó mas NÃO a string buscada — valores em moeda (`R$ 370`, com NBSP do `toLocaleString`) devem ser buscados com espaço comum na asserção.
