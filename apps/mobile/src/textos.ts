/**
 * Textos do início e do plano alimentar (pacote 4), separados das telas
 * para poderem ser conferidos em teste e ajustados sem mexer no layout.
 *
 * Linguagem do paciente, acolhedora: plano, refeição, alimento, medida
 * caseira e lista de compras — sem macro, kcal nem termo de quem
 * desenvolve. Diário e metas aparecem como o que são (o registro e o
 * progresso do dia); enquanto os pacotes deles não entram, nenhum
 * número é mostrado no lugar.
 */
export const textosInicio = {
  marca: "SalgaApp",
  abas: {
    inicio: "Início",
    plano: "Meu plano",
    compras: "Compras",
  },
  resumo: {
    tituloHoje: "Seu dia hoje",
    proximaRefeicao: "Próxima refeição",
    refeicoesDoPlano: "Refeições do seu plano",
    semHorario: "sem horário definido",
    verPlano: "Ver meu plano",
    listaCompras: "Lista de compras",
    proximaConsulta: "Sua próxima consulta",
    consultaAguardando: "Aguardando confirmação",
    consultaConfirmada: "Confirmada",
    semConsulta:
      "Você não tem consulta marcada por aqui. Quando marcar, ela aparece neste resumo.",
    semPlanoTitulo: "Seu plano está a caminho",
    semPlanoDescricao:
      "Assim que sua nutricionista montar seu plano alimentar, ele aparece aqui com as refeições do dia, as medidas caseiras e as substituições — e a lista de compras nasce dele.",
    diarioMetasTitulo: "Diário e metas do dia",
    diarioMetasDescricao:
      "Registre suas refeições e acompanhe as metas que sua nutricionista escolheu para você, aqui no aplicativo, junto do seu plano.",
    diarioRegistradas: (quantidade: number) =>
      quantidade === 1
        ? "1 refeição registrada hoje"
        : `${quantidade} refeições registradas hoje`,
    metasProgresso: (concluidas: number, total: number) =>
      `${concluidas} de ${total} metas concluídas hoje`,
    carregando: "Preparando seu resumo…",
    erro: "Não conseguimos carregar seu resumo agora.",
    tentarDeNovo: "Tentar de novo",
  },
  plano: {
    titulo: "Meu plano alimentar",
    atualizadoEm: (data: string) => `Atualizado em ${data}`,
    observacoes: "Observações da sua nutricionista",
    oQueVaiNela: "O que vai nela",
    podeTrocarPor: "Você pode trocar por",
    semItens:
      "Esta refeição está no seu plano sem alimentos lançados. Na dúvida sobre o que comer nela, fale com sua nutricionista.",
    anteriores: "Planos anteriores",
    anterioresDescricao:
      "Para você consultar quando quiser. O plano que vale hoje é o de cima.",
    anteriorLeitura: "Plano anterior, só para consulta",
    voltar: "Voltar ao plano atual",
    verAnterior: "Consultar",
    semPlanoTitulo: "Seu plano está a caminho",
    semPlanoDescricao:
      "Assim que sua nutricionista montar seu plano alimentar, você vê aqui cada refeição com os alimentos, as medidas caseiras e as substituições que ela deixou para você.",
    carregando: "Carregando seu plano…",
    erro: "Não conseguimos carregar seu plano agora.",
  },
  compras: {
    titulo: "Lista de compras",
    descricao: (planoNome: string) =>
      `Tudo que o seu plano atual (${planoNome}) pede, somado por alimento. Marque o que já comprou — fica guardado para você.`,
    paraUmDia: "Para 1 dia",
    paraSeteDias: "Para 7 dias",
    quantidadeDia: "por dia no plano",
    quantidadeSemana: "para 7 dias de plano",
    apareceEm: (refeicoes: string) => `Aparece em: ${refeicoes}`,
    progresso: (marcados: number, total: number) =>
      `${marcados} de ${total} itens marcados`,
    desmarcarTudo: "Desmarcar tudo",
    desmarcando: "Desmarcando…",
    semPlanoTitulo: "Sua lista nasce do plano",
    semPlanoDescricao:
      "Quando sua nutricionista montar seu plano alimentar, a lista de compras aparece aqui com tudo somado por alimento, pronta para você marcar no mercado.",
    listaVaziaTitulo: "Nada para comprar por aqui",
    listaVaziaDescricao:
      "Seu plano atual não tem alimentos lançados. Se isso não parece certo, fale com sua nutricionista.",
    carregando: "Montando sua lista…",
    erro: "Não conseguimos montar sua lista agora.",
    erroMarcar:
      "Não conseguimos guardar essa marcação agora. Confira sua conexão e tente de novo.",
  },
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
      "No momento, não é possível marcar uma consulta nova nem enviar uma mensagem nova por aqui. Você continua vendo seu plano, seu diário e seu histórico, e suas consultas já marcadas estão mantidas. Para qualquer necessidade, fale com sua nutricionista pelo canal que vocês já usam.",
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
