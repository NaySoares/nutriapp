/**
 * Textos do início e do plano alimentar (pacote 4), separados das telas
 * para poderem ser conferidos em teste e ajustados sem mexer no layout.
 *
 * Linguagem do paciente, acolhedora: plano, refeição, alimento, medida
 * caseira e lista de compras — sem macro, kcal nem termo de quem
 * desenvolve. Diário e metas aparecem como o que são (o registro e o
 * progresso do dia), com os números reais dos pacotes deles; se a
 * leitura falhar, o cartão convida sem número inventado.
 */
export const textosInicio = {
  marca: "SalgaApp",
  abas: {
    inicio: "Início",
    plano: "Meu plano",
    compras: "Compras",
    diario: "Diário",
    metas: "Metas",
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
    semMetas:
      "Suas metas estão a caminho: quando sua nutricionista montar o conjunto, o progresso do dia aparece aqui.",
    abrirDiario: "Abrir meu diário",
    verMetas: "Ver minhas metas",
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
 * Textos do diário alimentar (pacote 5). Registro acolhedor, sem
 * julgamento: registrar fora do plano é bem-vindo — é o que ajuda a
 * nutricionista a orientar. Nenhum texto promete foto: o upload
 * entra com a infraestrutura própria, depois.
 */
export const textosDiario = {
  titulo: "Meu diário",
  subtitulo:
    "Registre o que você comeu em cada refeição. Vale também o que ficou fora do plano: é assim que sua nutricionista consegue te orientar melhor.",
  hoje: "Hoje",
  diaAnterior: "Dia anterior",
  diaSeguinte: "Dia seguinte",
  abrirCalendario: "Ver histórico no calendário",
  fecharCalendario: "Fechar calendário",
  mesAnterior: "Mês anterior",
  mesSeguinte: "Mês seguinte",
  registrar: "Registrar refeição",
  carregando: "Carregando seu diário…",
  erroCarregar:
    "Não conseguimos carregar seu diário agora. Confira sua conexão e tente de novo.",
  tentarDeNovo: "Tentar de novo",
  vazioTitulo: "Nenhuma refeição registrada neste dia",
  vazioDescricao:
    "Quando você registrar, suas refeições aparecem aqui e sua nutricionista acompanha junto com você.",
  totalDia: "Total do dia",
  itensSemNutrientes: (quantidade: number) =>
    quantidade === 1
      ? "1 item sem valores nutricionais não entrou no total."
      : `${quantidade} itens sem valores nutricionais não entraram no total.`,
  observacao: "Observação",
  sintomas: "Sintomas",
  editar: "Editar",
  excluir: "Excluir",
  excluirTitulo: "Excluir este registro?",
  excluirDescricao:
    "A refeição sai do seu diário e do acompanhamento da sua nutricionista. Essa ação não pode ser desfeita.",
  excluirConfirmar: "Excluir registro",
  excluindo: "Excluindo…",
  cancelar: "Cancelar",
  voltar: "Voltar",
  sessaoExpirou:
    "Sua sessão expirou. Entre de novo para continuar usando o aplicativo.",
  form: {
    tituloNovo: "Registrar refeição",
    tituloEditar: "Editar refeição",
    refeicao: "Qual refeição foi?",
    horario: "Horário (opcional)",
    horarioExemplo: "12:30",
    horarioInvalido: "Use o horário no formato HH:MM, como 12:30.",
    itens: "O que você comeu?",
    adicionarItem: "Adicionar alimento",
    semItens:
      "Adicione pelo menos um alimento: pelos atalhos do seu plano, buscando na base ou anotando o que você comeu.",
    removerItem: "Remover",
    observacao: "Observação (opcional)",
    observacaoExemplo: "Ex.: comi fora de casa, estava com muita fome…",
    sintomas: "Sintomas (opcional)",
    sintomasExemplo: "Ex.: azia, inchaço, dor de cabeça…",
    salvar: "Salvar registro",
    salvando: "Salvando…",
    salvo: "Registro salvo no seu diário.",
  },
  adicionar: {
    titulo: "Adicionar alimento",
    abaPlano: "Do meu plano",
    abaBusca: "Buscar alimento",
    abaLivre: "Não achei",
    planoSemPlano:
      "Você ainda não tem um plano alimentar por aqui. Busque o alimento na base ou anote o que comeu — sua nutricionista vê do mesmo jeito.",
    planoDescricao: (nomePlano: string) =>
      `Atalhos do seu plano atual (${nomePlano}). Toque para adicionar como foi prescrito; a quantidade dá para ajustar depois.`,
    buscaRotulo: "Buscar na base de alimentos",
    buscaExemplo: "Ex.: arroz, banana, frango…",
    buscaCurta: "Digite pelo menos 2 letras para buscar.",
    buscaVazia:
      "Não achamos esse alimento na base. Confira a escrita ou anote na aba “Não achei”.",
    buscando: "Buscando…",
    livreDescricao:
      "Não achou na base? Anote o que você comeu do seu jeito. Sua nutricionista lê a anotação e orienta a partir dela.",
    livreRotulo: "O que você comeu?",
    livreExemplo: "Ex.: bolo de cenoura da vizinha",
    livreGramas: "Quantidade aproximada em gramas (opcional)",
    livreAdicionar: "Adicionar anotação",
    por100g: (kcal: string) => `${kcal} kcal a cada 100 g`,
    semKcal: "sem valores nutricionais na base",
  },
  quantidade: {
    titulo: "Quantidade",
    emMedidas: "Em medidas caseiras",
    emGramas: "Em gramas",
    rotuloMedida: "Quantas medidas?",
    rotuloGramas: "Quantos gramas?",
    invalida: "Informe uma quantidade maior que zero, como 1,5 ou 120.",
    confirmar: "Confirmar quantidade",
    padrao: "Padrão do sistema",
    daNutricionista: "Da sua nutricionista",
  },
} as const;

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
