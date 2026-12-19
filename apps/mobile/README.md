# SalgaApp — aplicativo do paciente

Aplicativo do paciente em Expo/React Native, no mesmo monorepo do sistema
web. Fundação pronta: base (navegação e tema), contas do paciente na API,
login com vínculo e permissões (pacote 3), **início e plano
alimentar** (pacote 4), o **diário alimentar** (pacote 5), as
**metas do dia** (pacote 6), **saúde e evolução** (pacote 7), as
**consultas** (pacote 8), as **mensagens** com a nutricionista
(pacote 9), os **avisos** (pacote 10) e, agora, a **conta e
direitos** (pacote 11 — ver `docs/decisoes.md`): resumo do dia com
os números
reais do diário e das metas, plano atual com medidas caseiras e
substituições, lista de compras marcável e planos anteriores em
leitura, nas abas Início/Meu plano/Compras/Diário/Metas, e a tela
Minha saúde a partir do resumo.

O paciente entra com o e-mail da ficha e a senha que a nutricionista
passou (ela libera o acesso na ficha, aba Resumo, bloco "Acesso ao
aplicativo"). No primeiro acesso, troca a senha temporária por uma só
sua e aceita os termos de uso e privacidade vigentes — até lá, a sessão
é limitada. A sessão fica guardada no armazenamento seguro do aparelho
(Keychain/Keystore, via `expo-secure-store`), com refresh e rotação;
sair encerra a sessão na API e limpa o aparelho.

O estado do atendimento vem no perfil (`atendimento` em
`GET /paciente/me`, também no login e no refresh): `ativo`,
`pausado` (nutricionista somente-leitura: diário/plano/metas/histórico e
consultas já marcadas continuam; marcar consulta nova e enviar
mensagem nova pausam, com aviso acolhedor sem motivo financeiro) e
`encerrado` (conta dela deletada: aviso e resgate das informações pelo
suporte). Na carência de 7 dias de um atraso dela, para o paciente nada
muda — inclusive com o atendimento pausado, resumo, plano, lista de
compras, diário, metas, consultas já marcadas/histórico, o
histórico de mensagens e os avisos continuam liberados.

O **diário alimentar** registra cada refeição do dia: atalhos do plano
vigente, busca livre na base de alimentos (inclusive fora do plano),
anotação livre para o que não está na base, porções em medidas
caseiras ou gramas, observação e sintomas, com histórico no calendário
do mês. Atendimento pausado não bloqueia o diário. A refeição pode
levar uma foto opcional (JPEG/PNG até 5 MB, escolhida do aparelho,
com prévia, troca e remoção no formulário), guardada no bucket
privado de arquivos de paciente e visível só para o paciente e a
nutricionista dele, na aba Diário da ficha.

As **mensagens** são uma caixa de correios com a nutricionista, sem
tempo real e sem urgência (o aviso fica sempre visível): o paciente
escreve no aplicativo, ela lê e responde na aba Mensagens da ficha, e
o sino da web avisa da mensagem nova. Com o atendimento pausado, o
histórico continua para reler e só o envio pausa, com aviso acolhedor.

Os **avisos** (tela "Meus avisos" a partir do início) deixam o
paciente ligar/desligar cada lembrete (consulta, refeição, metas,
mensagens), escolher o horário de silêncio (padrão 22h–7h) e a hora
dos lembretes diários. A permissão do sistema só é pedida ao tocar
em "Ativar avisos neste aparelho"; o registro de push do Expo é
guardado na API e os lembretes derivados (consulta na véspera e 2h
antes, refeição sem almoço registrado, metas com meta ativa) saem
pelo agendador da API respeitando preferências e silêncio; a
resposta da nutricionista na caixa de mensagens também avisa o
paciente pelo mesmo caminho (sem o texto da mensagem). Gerar o
registro exige o projeto do EAS (`extra.eas.projectId`), que nasce
com as contas das lojas: até lá a tela diz isso com todas as letras
e as preferências salvam do mesmo jeito.

A **conta e direitos** (botão "Minha conta e direitos" no início,
também com o atendimento pausado) mostra os dados pessoais como
estão na ficha (correção é com a nutricionista — o aplicativo não
edita a ficha), troca a senha exigindo a atual e revogando as
outras sessões, mostra o termo aceito com versão e data (leitura e
compartilhamento na tela) e pede exclusão da conta ou resgate das
informações ao admin/encarregado (AxiosLab) pelo suporte: o
aplicativo abre o e-mail já preenchido e o pedido só vale depois
de enviado, com a resposta no e-mail de acesso. Sair da conta tem
confirmação e encerra a sessão na API e no aparelho.

**Saúde e evolução** (pacote 7): o paciente anota peso, cintura, sono,
disposição e sintomas do dia, vê o gráfico de evolução do peso (anotações
dele e pesagens das consultas, cada ponto com a origem) e envia exames e
documentos em PDF ou foto (JPEG/PNG, até 5 MB, seletor de documentos do
aparelho) para a nutricionista ver e baixar na ficha, aba "Saúde".
Atendimento pausado não bloqueia a saúde.

As **metas do dia** são o conjunto pequeno que a nutricionista monta
na ficha: o paciente anota o progresso na aba Metas. Calorias e
proteína são automáticas do diário — a soma do dia registrado, sem
anotar duas vezes; anotação livre sem valores nutricionais não
entra na soma e a tela declara quantos itens ficaram fora.
Atendimento pausado não bloqueia metas.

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
  `_layout.tsx` é a raiz com o provedor de autenticação, `index.tsx` é a
  porta de entrada: login, primeiro acesso, encerrado ou início).
- `src/telas/` — login/troca de senha/consentimento (`acesso.tsx`),
  início logado com abas Início/Meu plano/Compras/Diário/Metas e
  atendimento encerrado (`inicio.tsx`), plano/lista de compras
  (`plano.tsx`), diário alimentar com calendário (`diario.tsx`),
  formulário de registro com atalhos/busca/anotação
  (`diario-formulario.tsx`) e metas do dia (`metas.tsx`).
- `src/telas/notificacoes.tsx` — avisos: ativar neste aparelho,
  interruptores por tipo, silêncio e hora dos lembretes.
- `src/notificacoes.ts` — permissão e registro de push do Expo neste
  aparelho; `src/notificacoes-regras.ts` — regras puras da tela.
- `src/telas/conta.tsx` — conta e direitos (regras puras em
  `src/conta.ts`).
- `src/diario.ts` e `src/diario-rascunho.ts` — regras puras do diário
  (datas, grade do calendário, categoria pelo horário, rascunho do
  item e montagem do corpo enviado à API).
- `src/resumoOpcional.ts` — resumo do dia ligado ao diário e às metas
  reais (falha de leitura vira cartão sem número inventado).
- `src/useDados.ts` — carregamento das telas (carregando/erro/pronto,
  tentar de novo, puxar para atualizar).
- `src/formatacao.ts` — datas em pt-BR e rótulos da próxima consulta.
- `src/componentes/base.tsx` — peças visuais das telas (botões, campos,
  avisos) no padrão do SalgaApp.
- `src/autenticacao.tsx` — estado de acesso: sessão salva, perfil e
  vínculo, entrar/sair.
- `src/api.ts` — cliente da API do paciente (Bearer), respostas
  validadas com os schemas de `@salgaapp/shared`.
- `src/sessao.ts` — sessão no armazenamento seguro do aparelho.
- `src/fluxo.ts` — qual tela mostrar a partir do estado de acesso.
- `src/validacao.ts` — validação dos formulários de acesso.
- `src/tema.ts` — cores e medidas da identidade (verde `#287653`, fundo
  claro `#f6f8f5`), fonte única para as telas.
- `src/textos.ts` — textos das telas.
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
- **Assinatura dela x acesso dele (2026-12-19)**: na carência de 7 dias
  do atraso, nada muda para o paciente. Com ela somente-leitura, ele
  continua com diário, plano e histórico e com as consultas já
  marcadas; pausa só marcar consulta nova e enviar mensagem nova, com
  aviso de atendimento pausado no aplicativo, sem expor motivo
  financeiro. Voltou a pagar, reabre sem perda. Conta dela deletada
  encerra o acesso dele, com aviso e resgate das informações (LGPD)
  pelo suporte.

## Fora do escopo inicial

- Pagamento pelo aplicativo (a assinatura é da nutricionista).
- Paciente editando o plano alimentar.
- Ranking ou comparação entre pacientes.
- Diagnóstico ou recomendação automática de saúde.
