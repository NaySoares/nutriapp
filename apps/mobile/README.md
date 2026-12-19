# SalgaApp — aplicativo do paciente

Aplicativo do paciente em Expo/React Native, no mesmo monorepo do sistema
web. Esta é a **base** (fundação): navegação, tema e tela inicial prontos
para as próximas etapas (contas do paciente, vínculo com a nutricionista,
diário, metas e consultas) nascerem sobre ela.

A API de contas do paciente já existe (fundação mobile, pacote 2 — ver
`docs/decisoes.md`): a nutricionista libera o acesso na ficha (aba Resumo,
bloco "Acesso ao aplicativo") e o paciente autentica com tokens Bearer em
`/paciente/auth/login|refresh|logout`, com sessão limitada até trocar a
senha padrão e consentir o termo vigente (`GET /paciente/me`,
`POST /paciente/senha`, `POST /paciente/consentimento`).

## O que é

Um diário alimentar e de saúde: o paciente registra as refeições do dia,
confere suas metas diárias, vê o histórico de consultas e marca uma nova.
A nutricionista continua dona do plano, das metas e da agenda no sistema
web; o que o paciente registra alimenta o acompanhamento dela.

## Como rodar

Pré-requisitos: Node 22 e pnpm 11.24.0 (os mesmos do CI). Na raiz do
repositório:

```bash
pnpm install
cp apps/mobile/.env.example apps/mobile/.env
pnpm --filter @salgaapp/mobile start
```

Isso abre o servidor de desenvolvimento do Expo. A partir dele:

- **Expo Go (mais rápido para ver a tela)**: instale o Expo Go no celular,
  escaneie o QR Code que aparece no terminal e o aplicativo abre no
  aparelho. Serve para esta base e para telas comuns; quando entrarem
  recursos nativos fora do Expo Go, o caminho passa a ser o development
  build abaixo.
- **Development build (o caminho definitivo)**: gera um aplicativo de
  desenvolvimento instalável, com os módulos nativos do projeto:
  `eas build --profile development --platform android` (ou `ios`), instale
  o resultado no aparelho e rode `pnpm --filter @salgaapp/mobile start`
  para conectar. Exige conta no Expo/EAS.
- **Emulador/simulador**: com Android Studio ou Xcode instalados,
  `pnpm --filter @salgaapp/mobile android` ou
  `pnpm --filter @salgaapp/mobile ios`.

A variável `EXPO_PUBLIC_API_URL` (em `apps/mobile/.env`) diz onde está a
API do SalgaApp. No celular físico, `localhost` é o próprio aparelho:
troque pelo IP da sua máquina na rede local (ex.:
`http://192.168.0.10:3001`).

## Estrutura

- `app/` — telas e navegação (expo-router: cada arquivo vira uma rota;
  `_layout.tsx` é a raiz, `index.tsx` é a tela inicial).
- `src/tema.ts` — cores e medidas da identidade (verde `#287653`, fundo
  claro `#f6f8f5`), fonte única para as telas.
- `src/textos.ts` — textos da tela inicial.
- `src/config.ts` — endereço da API vindo do ambiente, normalizado.
- `app.json` — identidade do aplicativo: nome SalgaApp, slug e scheme
  `salgaapp`, identificadores provisórios `br.com.axioslab.salgaapp`
  (iOS e Android — confirmar antes de publicar nas lojas).
- `eas.json` — perfis de build: `development` (cliente de desenvolvimento,
  distribuição interna), `preview` (interno, APK no Android) e
  `production` (lojas, com incremento automático de versão).

## Verificações (as mesmas do CI da raiz)

```bash
pnpm --filter @salgaapp/mobile lint
pnpm --filter @salgaapp/mobile test
pnpm --filter @salgaapp/mobile typecheck
pnpm --filter @salgaapp/mobile build   # expo export (Android), sem aparelho
```

## Decisões fechadas (2026-12-18)

- **Vínculo**: o paciente é cadastrado pela nutricionista, que simplesmente
  libera o acesso. Login com o e-mail cadastrado na ficha e senha padrão,
  trocada obrigatoriamente no primeiro acesso. O paciente apenas baixa o
  aplicativo e já tem acesso.
- **Uma nutricionista na primeira versão**: o paciente pode ter mais de uma,
  mas inicialmente assumimos só uma; depois entra a opção de alternar entre
  os perfis (dois nutricionistas).
- **Registro de refeição com busca livre**: a nutricionista deve saber o que
  o paciente come mesmo fora da dieta, para orientar melhor. Haverá atalhos
  para os alimentos que já estão no plano.
- **Metas**: existe um catálogo variado de metas (do plano, de hábito e de
  acompanhamento) e a nutricionista escolhe individualmente um conjunto
  pequeno para cada paciente.
- **Mensagens na primeira versão**, tratadas como caixa de correios: nem
  sempre a nutricionista consegue responder na hora, então não é um chat em
  tempo real.
- **Exercícios só na V2**: futuramente haverá uma aba para o paciente
  registrar atividades físicas, fora da primeira versão.

## Fora do escopo inicial

- Pagamento pelo aplicativo (a assinatura é da nutricionista).
- Paciente editando o plano alimentar.
- Ranking ou comparação entre pacientes.
- Diagnóstico ou recomendação automática de saúde.
