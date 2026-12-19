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
    saudeTitulo: "Minha saúde",
    saudeDescricao:
      "Anote seu peso, suas medidas e como você se sentiu, veja sua evolução e envie seus exames para sua nutricionista.",
    verSaude: "Ver minha saúde",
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
      "No momento, não é possível marcar uma consulta nova nem enviar uma mensagem nova por aqui. Você continua vendo seu plano, seu diário, suas metas, sua saúde e seu histórico, e suas consultas já marcadas estão mantidas. Para qualquer necessidade, fale com sua nutricionista pelo canal que vocês já usam.",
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

/**
 * Textos de saúde e evolução (pacote 7): anotação acolhedora, sem
 * julgamento e sem promessa de diagnóstico. O peso é caminho, não
 * nota: a variação aparece como informação, nunca como cobrança.
 * Atendimento pausado não bloqueia esta tela.
 */
export const textosSaude = {
  titulo: "Minha saúde",
  subtitulo:
    "Anote seu peso, suas medidas e como você se sentiu. Sua nutricionista acompanha junto com você, entre uma consulta e outra.",
  voltar: "Voltar",
  carregando: "Carregando sua saúde…",
  erroCarregar:
    "Não conseguimos carregar sua saúde agora. Confira sua conexão e tente de novo.",
  tentarDeNovo: "Tentar de novo",
  sessaoExpirou:
    "Sua sessão expirou. Entre de novo para continuar usando o aplicativo.",
  evolucao: {
    titulo: "Sua evolução",
    vazioTitulo: "Sua evolução começa com a primeira anotação",
    vazioDescricao:
      "Anote seu peso aqui embaixo quando se pesar. As pesagens das consultas também entram no gráfico, cada uma com a sua origem.",
    ultimoPeso: (peso: string, data: string) =>
      `Último peso: ${peso} kg em ${data}.`,
    variacao: (variacao: string, desde: string) =>
      `Desde ${desde}, a variação foi de ${variacao} kg. É o caminho até aqui — sua nutricionista interpreta junto com você.`,
    umPonto:
      "Com mais anotações, você passa a ver o caminho do peso ao longo do tempo.",
    meta: (meta: string) =>
      `Meta de peso combinada com sua nutricionista: ${meta} kg.`,
    legendaPaciente: "Você anotou",
    legendaConsulta: "Na consulta",
  },
  anotar: {
    titulo: "Anotar hoje",
    descricao:
      "Preencha só o que fizer sentido hoje. Salvar de novo no mesmo dia atualiza a anotação.",
    peso: "Peso (kg)",
    pesoExemplo: "Ex.: 72,4",
    cintura: "Cintura (cm, opcional)",
    cinturaExemplo: "Ex.: 84",
    quadril: "Quadril (cm, opcional)",
    quadrilExemplo: "Ex.: 98",
    braco: "Braço (cm, opcional)",
    bracoExemplo: "Ex.: 30",
    coxa: "Coxa (cm, opcional)",
    coxaExemplo: "Ex.: 55",
    sonoHoras: "Horas de sono (opcional)",
    sonoExemplo: "Ex.: 7,5",
    qualidadeSono: "Como foi seu sono?",
    disposicao: "E sua disposição hoje?",
    sintomas: "Sintomas ou como você se sentiu (opcional)",
    sintomasExemplo: "Ex.: acordei bem, um pouco de azia depois do almoço…",
    salvar: "Salvar anotação",
    salvando: "Salvando…",
    salvo: "Anotação salva. Obrigado por compartilhar como você está.",
    vazio:
      "Anote pelo menos uma coisa: peso, cintura, sono, disposição ou como você se sentiu.",
    numeroInvalido: (rotulo: string) =>
      `Confira o campo ${rotulo}: informe um número válido, como 72,4.`,
  },
  historico: {
    titulo: "Suas anotações",
    vazio:
      "Nenhuma anotação ainda. Quando você anotar, o histórico aparece aqui.",
    excluir: "Excluir",
    excluirTitulo: "Excluir esta anotação?",
    excluirDescricao:
      "Ela sai do seu histórico e do acompanhamento da sua nutricionista.",
    excluirConfirmar: "Excluir anotação",
    excluindo: "Excluindo…",
    cancelar: "Cancelar",
    excluido: "Anotação excluída.",
  },
  documentos: {
    titulo: "Exames e documentos",
    descricao:
      "Envie exames e documentos em PDF ou foto (JPEG/PNG, até 5 MB). Eles ficam guardados com segurança e sua nutricionista vê na sua ficha.",
    tituloCampo: "Nome do documento",
    tituloExemplo: "Ex.: Exame de sangue",
    tipo: "O que é?",
    escolher: "Escolher arquivo",
    trocar: "Trocar arquivo",
    nenhumArquivo: "Nenhum arquivo escolhido ainda.",
    enviar: "Enviar documento",
    enviando: "Enviando…",
    enviado: "Documento enviado. Sua nutricionista já consegue ver na sua ficha.",
    tituloVazio: "Dê um nome ao documento, como “Exame de sangue”.",
    arquivoVazio: "Escolha o arquivo do exame ou documento para enviar.",
    arquivoGrande:
      "Esse arquivo passa de 5 MB. Tente uma foto ou PDF menor.",
    arquivoTipo:
      "Envie o exame em PDF ou uma foto em JPEG ou PNG.",
    vazio: "Nenhum documento enviado ainda.",
    enviadoEm: (data: string, tamanho: string) =>
      `Enviado em ${data} · ${tamanho}`,
    excluir: "Excluir",
    excluirTitulo: "Excluir este documento?",
    excluirDescricao:
      "Ele sai da sua lista e da ficha da sua nutricionista. Essa ação não pode ser desfeita.",
    excluirConfirmar: "Excluir documento",
    excluindo: "Excluindo…",
    cancelar: "Cancelar",
    excluido: "Documento excluído.",
  },
} as const;

/**
 * Textos da conta e direitos (pacote 11), no padrão da aba "Termos
 * e direitos" da web: termo aceito com versão/data, pedir exclusão
 * e pedir resgate das informações ao admin/encarregado (AxiosLab)
 * pelo suporte. O pedido pelo aplicativo abre o e-mail já
 * preenchido — ele só vale quando a pessoa envia; nada aqui finge
 * um pedido registrado que não existe.
 */
export const textosConta = {
  titulo: "Minha conta",
  subtitulo: "Seus dados, sua senha e os seus direitos sobre as suas informações.",
  voltar: "Voltar",
  carregando: "Carregando sua conta…",
  erroCarregar:
    "Não conseguimos carregar sua conta agora. Confira sua conexão e tente de novo.",
  tentarDeNovo: "Tentar de novo",
  sessaoExpirou:
    "Sua sessão expirou. Entre de novo para continuar usando o aplicativo.",
  dados: {
    titulo: "Seus dados",
    subtitulo: "Como suas informações estão na ficha da sua nutricionista.",
    nome: "Nome",
    email: "E-mail de acesso",
    telefone: "Telefone",
    dataNascimento: "Data de nascimento",
    nutricionista: "Nutricionista",
    acessoDesde: "Acesso ao aplicativo desde",
    naoInformado: "Não informado na ficha",
    correcao:
      "Algum dado está diferente? Peça a correção à sua nutricionista — é ela quem mantém sua ficha. O e-mail de acesso é o da ficha no momento em que ela liberou o aplicativo.",
  },
  senha: {
    titulo: "Trocar senha",
    subtitulo:
      "Informe a senha atual para confirmar que é você. Ao trocar, as outras sessões da sua conta são encerradas — este aparelho continua conectado.",
    rotuloAtual: "Senha atual",
    rotuloNova: "Nova senha",
    rotuloConfirmacao: "Repita a nova senha",
    descricaoNova:
      "A nova senha precisa de pelo menos 8 caracteres, um número e um símbolo.",
    botao: "Salvar nova senha",
    salvando: "Salvando…",
    atualInvalida: "A senha atual não confere. Confira e tente de novo.",
    sucesso:
      "Senha alterada. As outras sessões da sua conta foram encerradas.",
    erro: "Não conseguimos trocar sua senha agora. Tente de novo daqui a pouco.",
  },
  termos: {
    titulo: "Termos e direitos",
    subtitulo: "O termo que você aceitou e os pedidos sobre os seus dados.",
    aceite: (versao: string, dataHora: string) =>
      `Versão ${versao} aceita em ${dataHora}.`,
    semAceite: "Nenhum aceite registrado ainda.",
    pendente:
      "Há uma versão nova dos termos para aceitar no seu próximo acesso.",
    lerTermo: "Ler o termo aceito",
    fecharTermo: "Fechar o termo",
    compartilharTermo: "Compartilhar o termo",
    compartilharTitulo: "Termos de uso e privacidade do SalgaApp",
  },
  pedidos: {
    titulo: "Pedidos sobre os seus dados",
    descricao: (email: string) =>
      `Os pedidos vão para a administração e o encarregado de proteção de dados (AxiosLab), pelo suporte. A resposta — e, no resgate, as suas informações — será enviada para o seu e-mail de acesso (${email}).`,
    resgateTitulo: "Resgate das informações",
    resgateDescricao:
      "Receba uma cópia das informações do seu acompanhamento no seu e-mail de acesso.",
    resgateBotao: "Pedir resgate",
    exclusaoTitulo: "Exclusão da conta",
    exclusaoDescricao:
      "Peça o encerramento da sua conta no aplicativo e a exclusão das suas informações, conforme os termos aceitos.",
    exclusaoBotao: "Pedir exclusão",
    confirmarResgateTitulo: "Pedir resgate das informações?",
    confirmarExclusaoTitulo: "Pedir exclusão da conta?",
    confirmarDescricao: (emailSuporte: string) =>
      `Vamos abrir o seu aplicativo de e-mail com o pedido preenchido para ${emailSuporte}. O pedido só vale depois que você enviar o e-mail — confira os dados antes de enviar.`,
    confirmarBotao: "Abrir e-mail do pedido",
    cancelar: "Cancelar",
    erroAbrirEmail:
      "Não conseguimos abrir o seu aplicativo de e-mail. Você pode escrever direto para o suporte:",
    encarregado: "Encarregado de proteção de dados: AxiosLab —",
  },
  sair: {
    titulo: "Sair da conta",
    descricao:
      "Você sai deste aparelho e a sessão é encerrada. Para voltar, entre com seu e-mail e sua senha.",
    botao: "Sair da conta",
    saindo: "Saindo…",
    confirmarTitulo: "Sair da conta?",
    confirmarDescricao:
      "Sua sessão neste aparelho será encerrada. Suas informações continuam guardadas para quando você voltar.",
    confirmarBotao: "Sair",
    cancelar: "Cancelar",
  },
  botaoInicio: "Minha conta e direitos",
} as const;
