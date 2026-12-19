# SalgaApp — aplicativo do paciente

Pasta inicial do aplicativo do paciente, no mesmo monorepo do sistema web.
**Ainda não há aplicativo implementado**: esta pasta guarda o lugar no
workspace e as decisões já fechadas, para os pacotes de implementação
nascerem sobre elas.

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
