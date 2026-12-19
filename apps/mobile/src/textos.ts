/**
 * Textos da tela inicial, separados da tela para poderem ser conferidos em
 * teste e ajustados sem mexer no layout.
 *
 * A tela inicial apresenta o aplicativo e o que ele vai reunir para o
 * paciente: o diário de refeições, as metas do dia e as consultas com a
 * nutricionista.
 */
export const textosInicio = {
  marca: "SalgaApp",
  titulo: "Seu acompanhamento, pertinho de você",
  descricao:
    "Aqui você registra suas refeições, acompanha suas metas do dia e fica por dentro das suas consultas — tudo junto do plano que sua nutricionista preparou para você.",
  itens: [
    {
      titulo: "Diário de refeições",
      descricao:
        "Registre o que você come ao longo do dia, com atalhos para os alimentos do seu plano.",
    },
    {
      titulo: "Suas consultas",
      descricao:
        "Consulte o histórico dos seus atendimentos e marque a próxima consulta.",
    },
  ],
  rodape: "Feito para acompanhar você entre uma consulta e outra.",
} as const;

/**
 * Textos do acesso (login, primeiro acesso e estado do atendimento).
 * O aviso de pausa é acolhedor e não expõe motivo financeiro: para o
 * paciente, o atendimento está pausado no aplicativo — diário, plano,
 * histórico e consultas já marcadas continuam (decisão de 2026-12-19).
 */
export const textosAcesso = {
  login: {
    titulo: "Que bom ter você aqui",
    descricao:
      "Entre com o e-mail que sua nutricionista cadastrou para você e a senha que ela te passou. No primeiro acesso, você troca essa senha por uma só sua.",
    rotuloEmail: "E-mail",
    rotuloSenha: "Senha",
    botaoEntrar: "Entrar",
    entrando: "Entrando…",
    mostrarSenha: "Mostrar",
    ocultarSenha: "Ocultar",
    emailInvalido: "Confira o e-mail: ele precisa ter o formato nome@exemplo.com.",
    senhaVazia: "Informe sua senha para entrar.",
    credenciaisInvalidas:
      "E-mail ou senha não conferem. Confira os dados e tente de novo. Se você ainda não tem acesso ao aplicativo, peça à sua nutricionista para liberar na sua ficha.",
    semConexao:
      "Não conseguimos falar com o SalgaApp agora. Confira sua conexão e tente de novo daqui a pouco.",
    erroGenerico:
      "Algo não saiu como esperado ao entrar. Tente de novo daqui a pouco.",
  },
  trocarSenha: {
    titulo: "Crie uma senha só sua",
    descricao:
      "A senha do primeiro acesso é temporária. Escolha uma senha nova, com pelo menos 8 caracteres, um número e um símbolo — é ela que você vai usar daqui em diante.",
    rotuloAtual: "Senha atual (a temporária)",
    rotuloNova: "Nova senha",
    rotuloConfirmacao: "Repita a nova senha",
    botao: "Salvar nova senha",
    salvando: "Salvando…",
    confirmacaoDiferente: "A repetição não confere com a nova senha.",
    atualInvalida:
      "A senha atual não confere. Confira a senha temporária que sua nutricionista te passou.",
  },
  consentimento: {
    titulo: "Antes de começar",
    descricao:
      "Leia os termos de uso e privacidade do SalgaApp. Para usar o aplicativo, é preciso aceitar a versão vigente — o aceite fica registrado.",
    botaoAceitar: "Li e aceito os termos",
    aceitando: "Registrando…",
    botaoSair: "Agora não, sair",
  },
  inicio: {
    saudacao: (primeiroNome: string) => `Olá, ${primeiroNome}`,
    acompanhamento: (nomeNutricionista: string) =>
      `Você está em acompanhamento com ${nomeNutricionista}.`,
    botaoSair: "Sair da conta",
    saindo: "Saindo…",
  },
  pausado: {
    titulo: "Atendimento pausado no aplicativo",
    descricao:
      "No momento, não é possível marcar uma consulta nova nem enviar uma mensagem nova por aqui. Você continua vendo seu plano, seu diário, suas metas e seu histórico, e suas consultas já marcadas estão mantidas. Para qualquer necessidade, fale com sua nutricionista pelo canal que vocês já usam.",
  },
  encerrado: {
    titulo: "Este atendimento foi encerrado",
    descricao:
      "O acesso ao seu acompanhamento pelo aplicativo foi encerrado. Se você quiser resgatar suas informações (seus dados do acompanhamento), fale com o suporte do SalgaApp pelo e-mail abaixo — é o seu direito, e a equipe te ajuda com isso.",
    botaoSuporte: "Falar com o suporte",
    botaoSair: "Sair da conta",
  },
  carregando: "Preparando seu aplicativo…",
} as const;

/** Primeiro nome para a saudação, sem inventar apelido. */
export function primeiroNome(nomeCompleto: string): string {
  return nomeCompleto.trim().split(/\s+/)[0] ?? nomeCompleto;
}

/**
 * Textos das metas do dia (pacote 6): progresso em linguagem de
 * caminho, sem cobrança, sem ranking e sem vermelho de falha. Não
 * anotar é "ainda não anotou" — o dia continua.
 */
export const textosMetas = {
  titulo: "Suas metas",
  descricao:
    "As metas que sua nutricionista escolheu para você. Anote o dia no seu ritmo — cada passo conta.",
  carregando: "Carregando suas metas…",
  erro: "Não conseguimos carregar suas metas agora. Tente de novo daqui a pouco.",
  tentarDeNovo: "Tentar de novo",
  vazioTitulo: "Suas metas estão a caminho",
  vazioDescricao:
    "Sua nutricionista ainda vai escolher as metas do seu acompanhamento. Assim que ela montar o conjunto, elas aparecem aqui para você anotar o dia.",
  resumo: (alcancadas: number, total: number) =>
    alcancadas === 0
      ? `Você tem ${total} ${total === 1 ? "meta" : "metas"} para hoje. Comece pela que for mais leve.`
      : `Você já alcançou ${alcancadas} de ${total} ${total === 1 ? "meta" : "metas"}. Continue no seu ritmo.`,
  anotar: "Anotar",
  atualizar: "Atualizar anotação",
  anotando: "Anotando…",
  desfazer: "Desfazer anotação",
  desfeito: "Anotação desfeita.",
  valorInvalido: "Confira o valor: informe um número válido.",
  notaVazia: "Escreva como você se sentiu hoje.",
  rotuloValor: (unidade: string | null) =>
    unidade ? `Valor de hoje (${unidade})` : "Valor de hoje",
  rotuloPeso: "Seu peso desta semana (kg)",
  rotuloNota: "Como você se sentiu hoje?",
  estados: {
    ainda_nao_anotado: "Ainda não anotou — o dia continua.",
    em_andamento: "Você já começou. Continue no seu ritmo.",
    alcancada: "Meta alcançada. Que bom!",
    acima_da_faixa:
      "Hoje passou da faixa combinada. Acontece — amanhã é outro dia.",
    consulta_mantida: "Sua consulta está mantida.",
    consulta_faltou:
      "A última consulta não aconteceu. Acontece — fale com sua nutricionista para remarcar.",
    sem_consulta: "Nenhuma consulta marcada no momento.",
  },
  alvoFaixa: (min: number, max: number, unidade: string | null) =>
    `Faixa combinada: ${min} a ${max} ${unidade ?? ""}`.trim(),
  alvoMinimo: (alvo: number, unidade: string | null) =>
    `Pelo menos ${alvo} ${unidade ?? ""} no dia`.trim(),
  alvoQuantidade: (alvo: number, unidade: string | null) =>
    `Meta do dia: ${alvo} ${unidade ?? ""}`.trim(),
  proximaConsulta: (data: string, horario: string | null) =>
    `Próxima consulta em ${data}${horario ? ` às ${horario}` : ""}.`,
} as const;
