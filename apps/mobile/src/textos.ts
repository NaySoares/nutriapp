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
      titulo: "Metas do dia",
      descricao:
        "Veja as metas que sua nutricionista escolheu para você e acompanhe seu progresso.",
    },
    {
      titulo: "Suas consultas",
      descricao:
        "Consulte o histórico dos seus atendimentos e marque a próxima consulta.",
    },
  ],
  rodape: "Feito para acompanhar você entre uma consulta e outra.",
} as const;
