import { z } from "zod";
import { senhaNovaSchema } from "../auth/passwordPolicy.js";
import { dataLancamentoSchema, mesSchema } from "../finance/schemas.js";
import {
  formaPagamentoAssinaturaSchema,
  statusAssinaturaSchema,
  statusCobrancaAssinaturaSchema,
} from "../subscription/schemas.js";

/** Papéis que um usuário pode ter (mesmos valores do enum do banco). */
export const papelSchema = z.enum(["NUTRICIONISTA", "ADMINISTRADOR"]);
export type PapelAdmin = z.infer<typeof papelSchema>;

/** Um usuário na listagem de administração, com o status de pagamento. */
export const adminUsuarioSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  crn: z.string().nullable(),
  papel: papelSchema,
  criadoEm: z.string().datetime({ offset: true }),
  planoId: z.enum(["unico"]).nullable(),
  planoNome: z.string().nullable(),
  statusPagamento: statusAssinaturaSchema,
  /** Bloqueio aplicado por um administrador (ver docs/decisoes.md). */
  bloqueado: z.boolean(),
  bloqueioMotivo: z.string().nullable(),
  /** Motivo do cancelamento da assinatura feito por um administrador. */
  cancelamentoMotivo: z.string().nullable(),
  /** True quando um administrador resetou a senha para a senha padrão:
   * o usuário precisa criar uma senha própria no próximo login. */
  deveTrocarSenha: z.boolean(),
});

export type AdminUsuario = z.infer<typeof adminUsuarioSchema>;

/** Filtros da listagem de usuários (query string de GET /admin/usuarios). */
export const adminUsuariosQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  busca: z.string().trim().min(1).max(120).optional(),
  statusPagamento: statusAssinaturaSchema.optional(),
  papel: papelSchema.optional(),
});

export type AdminUsuariosQuery = z.infer<typeof adminUsuariosQuerySchema>;

/** Resposta de GET /admin/usuarios. */
export const adminUsuariosResponseSchema = z.object({
  usuarios: z.object({
    items: z.array(adminUsuarioSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
  }),
});

export type AdminUsuariosResponse = z.infer<typeof adminUsuariosResponseSchema>;

/** Corpo de PATCH /admin/usuarios/:id/papel. */
export const atualizarPapelInputSchema = z.object({
  papel: papelSchema,
});

export type AtualizarPapelInput = z.infer<typeof atualizarPapelInputSchema>;

/** Resposta de PATCH /admin/usuarios/:id/papel. */
export const atualizarPapelResponseSchema = z.object({
  usuario: adminUsuarioSchema,
});

export type AtualizarPapelResponse = z.infer<typeof atualizarPapelResponseSchema>;

/**
 * Observações de uma ação do admin sobre um usuário: o motivo é
 * obrigatório — sem ele a auditoria não diz por que a ação aconteceu
 * (ver docs/decisoes.md).
 */
export const observacoesAcaoAdminSchema = z.object({
  observacoes: z.string().trim().min(1).max(500),
});

export type ObservacoesAcaoAdminInput = z.infer<
  typeof observacoesAcaoAdminSchema
>;

/** Resposta das ações do admin sobre um usuário (cancelar, bloquear, desbloquear). */
export const adminUsuarioResponseSchema = z.object({
  usuario: adminUsuarioSchema,
});

export type AdminUsuarioResponse = z.infer<typeof adminUsuarioResponseSchema>;

/**
 * Senha padrão do sistema (ver docs/decisoes.md): a senha para a qual
 * o reset do admin volta a senha de um nutricionista. Configuração do
 * sistema, persistida no banco (tabela `configuracoes_sistema`) — não
 * é variável de ambiente nem valor fixo em código. A senha viaja em
 * texto claro nas respostas do admin porque o administrador precisa
 * vê-la (para informá-la ao nutricionista) e o reset a usa como
 * senha nova; só administradores leem/alteram. Segue a mesma
 * política de senha do cadastro (ver passwordPolicy). Sem valor configurado, a
 * senha é null e o reset é recusado até o admin definir uma.
 */
export const senhaPadraoSchema = senhaNovaSchema("A senha padrão");

/** Corpo de PATCH /admin/configuracoes/senha-padrao. */
export const senhaPadraoUpdateSchema = z.object({
  senhaPadrao: senhaPadraoSchema,
});

export type SenhaPadraoUpdate = z.infer<typeof senhaPadraoUpdateSchema>;

/** Resposta de GET/PATCH /admin/configuracoes/senha-padrao. */
export const senhaPadraoResponseSchema = z.object({
  senhaPadrao: z.string().nullable(),
});

export type SenhaPadraoResponse = z.infer<typeof senhaPadraoResponseSchema>;

/** Resposta de POST /admin/usuarios/:id/senha/reset. */
export const resetarSenhaResponseSchema = adminUsuarioResponseSchema;

export type ResetarSenhaResponse = z.infer<typeof resetarSenhaResponseSchema>;

/** Corpo de POST /admin/usuarios/:id/assinatura/cancelar. */
export const cancelarAssinaturaInputSchema = observacoesAcaoAdminSchema;

export type CancelarAssinaturaInput = z.infer<
  typeof cancelarAssinaturaInputSchema
>;

/** Resposta de POST /admin/usuarios/:id/assinatura/cancelar. */
export const cancelarAssinaturaResponseSchema = adminUsuarioResponseSchema;

export type CancelarAssinaturaResponse = z.infer<
  typeof cancelarAssinaturaResponseSchema
>;

/** Corpo de POST /admin/usuarios/:id/bloquear. */
export const bloquearUsuarioInputSchema = observacoesAcaoAdminSchema;

/** Corpo de POST /admin/usuarios/:id/assinatura/vip (conceder VIP). */
export const concederVipInputSchema = observacoesAcaoAdminSchema;

export type ConcederVipInput = z.infer<typeof concederVipInputSchema>;

/** Resposta de POST /admin/usuarios/:id/assinatura/vip. */
export const concederVipResponseSchema = adminUsuarioResponseSchema;

export type ConcederVipResponse = z.infer<typeof concederVipResponseSchema>;

/** Corpo de POST /admin/usuarios/:id/assinatura/vip/revogar. */
export const revogarVipInputSchema = observacoesAcaoAdminSchema;

export type RevogarVipInput = z.infer<typeof revogarVipInputSchema>;

/** Resposta de POST /admin/usuarios/:id/assinatura/vip/revogar. */
export const revogarVipResponseSchema = adminUsuarioResponseSchema;

export type RevogarVipResponse = z.infer<typeof revogarVipResponseSchema>;

export type BloquearUsuarioInput = z.infer<typeof bloquearUsuarioInputSchema>;

/** Resposta de POST /admin/usuarios/:id/bloquear. */
export const bloquearUsuarioResponseSchema = adminUsuarioResponseSchema;

export type BloquearUsuarioResponse = z.infer<
  typeof bloquearUsuarioResponseSchema
>;

/** Corpo de POST /admin/usuarios/:id/desbloquear. */
export const desbloquearUsuarioInputSchema = observacoesAcaoAdminSchema;

export type DesbloquearUsuarioInput = z.infer<
  typeof desbloquearUsuarioInputSchema
>;

/** Resposta de POST /admin/usuarios/:id/desbloquear. */
export const desbloquearUsuarioResponseSchema = adminUsuarioResponseSchema;

export type DesbloquearUsuarioResponse = z.infer<
  typeof desbloquearUsuarioResponseSchema
>;

/**
 * Header que carrega o modo persona nas requisições de agenda: o id do
 * nutricionista-alvo. A API revalida o header a cada requisição (quem
 * chama precisa ser ADMINISTRADOR e o alvo, um nutricionista existente
 * diferente de quem chama); sem header válido não há persona.
 * Ver docs/decisoes.md ("Admin — sistema de persona").
 */
export const PERSONA_HEADER = "x-persona-nutricionista";

/** Corpo de POST /admin/persona e de DELETE /admin/persona. */
export const personaInputSchema = z.object({
  nutricionistaId: z.string().uuid(),
});

export type PersonaInput = z.infer<typeof personaInputSchema>;

/** O nutricionista-alvo do modo persona, como a API o devolve. */
export const personaAlvoSchema = z.object({
  nutricionistaId: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
});

export type PersonaAlvo = z.infer<typeof personaAlvoSchema>;

/** Resposta de POST /admin/persona e de DELETE /admin/persona. */
export const personaResponseSchema = z.object({
  persona: personaAlvoSchema,
});

export type PersonaResponse = z.infer<typeof personaResponseSchema>;

/** Usuário inadimplente listado nas métricas. */
export const adminInadimplenteSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  planoNome: z.string().nullable(),
  renovacaoEm: z.string().datetime({ offset: true }).nullable(),
});

/** Cancelamento recente listado nas métricas. */
export const adminCancelamentoRecenteSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  planoNome: z.string().nullable(),
  atualizadoEm: z.string().datetime({ offset: true }),
});

/** Métricas da área de admin (GET /admin/metricas). */
export const adminMetricasResponseSchema = z.object({
  metricas: z.object({
    totalUsuarios: z.number().int(),
    /** Com assinatura ativa ou em teste. */
    usuariosAtivos: z.number().int(),
    /** Criados no mês corrente (UTC). */
    novosNoMes: z.number().int(),
    inadimplentes: z.object({
      total: z.number().int(),
      usuarios: z.array(adminInadimplenteSchema),
    }),
    porPlano: z.array(
      z.object({
        planoId: z.enum(["unico"]),
        planoNome: z.string(),
        total: z.number().int(),
      })
    ),
    porStatus: z.array(
      z.object({
        status: statusAssinaturaSchema,
        total: z.number().int(),
      })
    ),
    canceladosRecentes: z.array(adminCancelamentoRecenteSchema),
  }),
});

export type AdminMetricasResponse = z.infer<typeof adminMetricasResponseSchema>;

/**
 * Financeiro do admin — GET /admin/financeiro?mes=AAAA-MM. Visão da
 * plataforma (assinaturas e cobranças de todos os nutricionistas), não
 * do consultório de um nutricionista: os lançamentos financeiros de
 * cada consultório não entram aqui (ver docs/decisoes.md).
 */

/**
 * Query de GET /admin/financeiro (mês opcional: o mês corrente).
 * `cobrancaStatus` e `busca` filtram só a lista de cobranças (por
 * situação efetiva e por nome/e-mail do nutricionista); os KPIs e as
 * contagens continuam sendo do mês inteiro, sem filtro.
 */
export const adminFinanceiroQuerySchema = z.object({
  mes: mesSchema.optional(),
  cobrancaStatus: statusCobrancaAssinaturaSchema.optional(),
  busca: z.string().trim().min(1).max(120).optional(),
});

export type AdminFinanceiroQuery = z.infer<typeof adminFinanceiroQuerySchema>;

/** Um mês da evolução de receita recebida (últimos 12 meses). */
export const adminFinanceiroEvolucaoMesSchema = z.object({
  mes: mesSchema,
  recebido: z.number(),
  quantidade: z.number().int(),
});

/** Teste gratuito ativo que expira em até 7 dias. */
export const adminFinanceiroTesteSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  trialFimEm: z.string().datetime({ offset: true }),
  diasRestantes: z.number().int(),
});

/** VIP concedido pelo admin (sem cobrança). */
export const adminFinanceiroVipSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  /** Última atualização da assinatura (a concessão atualiza a linha). */
  concedidoEm: z.string().datetime({ offset: true }),
});

/** Nutricionista inadimplente, com o total vencido. */
export const adminFinanceiroInadimplenteSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  valorVencido: z.number(),
  /**
   * Vencimento da cobrança vencida mais antiga; null quando o status
   * está inadimplente mas nenhuma cobrança vencida foi registrada
   * (histórico alimentado pelo webhook, que só existe no deploy) —
   * nesse caso a tela diz isso em vez de mostrar uma data inventada.
   */
  vencimentoMaisAntigo: dataLancamentoSchema.nullable(),
});

/** Próxima cobrança pendente de um nutricionista. */
export const adminFinanceiroProximaCobrancaSchema = z.object({
  vencimento: dataLancamentoSchema,
  valor: z.number(),
  formaPagamento: formaPagamentoAssinaturaSchema.nullable(),
});

/** Uma linha do financeiro por nutricionista. */
export const adminFinanceiroPorNutricionistaSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  statusPagamento: statusAssinaturaSchema,
  /** Recebido (cobranças pagas) no mês selecionado. */
  recebidoNoMes: z.number(),
  /** Pendente com vencimento no mês selecionado (não vencido). */
  aReceber: z.number(),
  /** Efetivamente vencido (total, de qualquer vencimento). */
  vencido: z.number(),
  proximaCobranca: adminFinanceiroProximaCobrancaSchema.nullable(),
});

/** Uma cobrança da plataforma, com o nutricionista dono. */
export const adminFinanceiroCobrancaSchema = z.object({
  id: z.string().uuid(),
  nutricionistaId: z.string().uuid(),
  nutricionistaNome: z.string(),
  nutricionistaEmail: z.string().email(),
  valor: z.number(),
  vencimento: dataLancamentoSchema,
  formaPagamento: formaPagamentoAssinaturaSchema.nullable(),
  /** Status efetivo: pendente com vencimento passado é "vencida". */
  status: statusCobrancaAssinaturaSchema,
  pagoEm: z.string().datetime({ offset: true }).nullable(),
});

/** Resposta de GET /admin/financeiro. */
export const adminFinanceiroResponseSchema = z.object({
  financeiro: z.object({
    mes: mesSchema,
    /** Cobranças pagas no mês (pela data do pagamento). */
    receitaRecebida: z.number(),
    receitaRecebidaQuantidade: z.number().int(),
    /** Pendentes com vencimento no mês (ainda não vencidas). */
    aReceber: z.number(),
    aReceberQuantidade: z.number().int(),
    /** Efetivamente vencido: total de todas as vencidas. */
    vencido: z.number(),
    vencidoQuantidade: z.number().int(),
    /**
     * Receita mensal recorrente estimada: assinaturas pagas ativas ×
     * valor do plano único (R$ 35). Estimativa — o valor real do mês
     * é o recebido; testes e VIPs não pagam.
     */
    receitaMensalRecorrente: z.number(),
    assinaturasPagasAtivas: z.number().int(),
    /** Receita recebida por mês, nos 12 meses até o mês selecionado. */
    evolucao: z.array(adminFinanceiroEvolucaoMesSchema),
    /** Assinaturas por status efetivo (teste expirado conta sem plano). */
    porStatus: z.array(
      z.object({
        status: statusAssinaturaSchema,
        total: z.number().int(),
      })
    ),
    testesAtivos: z.number().int(),
    /** Testes ativos que expiram em até 7 dias. */
    testesExpirando: z.array(adminFinanceiroTesteSchema),
    vips: z.array(adminFinanceiroVipSchema),
    inadimplentes: z.array(adminFinanceiroInadimplenteSchema),
    porNutricionista: z.array(adminFinanceiroPorNutricionistaSchema),
    /**
     * Cobranças mais recentes primeiro: últimas 10 sem filtro, até 50
     * quando `cobrancaStatus`/`busca` filtram a lista.
     */
    cobrancasRecentes: z.array(adminFinanceiroCobrancaSchema),
    /** Total que casa com o filtro da lista (antes do corte em 10/50). */
    cobrancasFiltradasTotal: z.number().int(),
    /**
     * Total de cobranças registradas na plataforma. Zero significa
     * histórico ainda vazio (o webhook que alimenta a tabela só roda
     * no deploy) — a tela avisa em vez de fingir receita zerada.
     */
    totalCobrancasRegistradas: z.number().int(),
  }),
});

export type AdminFinanceiroResponse = z.infer<
  typeof adminFinanceiroResponseSchema
>;

/**
 * Relatórios do admin — GET /admin/relatorios?inicio=&fim=. Visão da
 * plataforma no período (todos os nutricionistas): cadastros,
 * atendimentos, medições, planos e receita de assinaturas.
 */

/** Query de GET /admin/relatorios (período opcional: o mês corrente). */
export const adminRelatorioPlataformaQuerySchema = z
  .object({
    inicio: dataLancamentoSchema.optional(),
    fim: dataLancamentoSchema.optional(),
  })
  .refine(
    (value) =>
      value.inicio === undefined ||
      value.fim === undefined ||
      value.fim >= value.inicio,
    { message: "A data final deve ser igual ou posterior à inicial." }
  );

export type AdminRelatorioPlataformaQuery = z.infer<
  typeof adminRelatorioPlataformaQuerySchema
>;

/** Uma linha do relatório por nutricionista. */
export const adminRelatorioPorNutricionistaSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  statusPagamento: statusAssinaturaSchema,
  pacientesAtivos: z.number().int(),
  consultasConcluidas: z.number().int(),
  faltas: z.number().int(),
  /** Planos alimentares (modelos + de paciente) criados por ele. */
  planos: z.number().int(),
  /** Medições registradas no período. */
  medicoes: z.number().int(),
  /** Receita de assinaturas recebida no período. */
  receitaRecebida: z.number(),
});

/** Resposta de GET /admin/relatorios. */
export const adminRelatorioPlataformaResponseSchema = z.object({
  relatorio: z.object({
    inicio: dataLancamentoSchema,
    fim: dataLancamentoSchema,
    nutricionistas: z.object({
      total: z.number().int(),
      /** Com assinatura ativa, em teste ou VIP (efetivo). */
      ativos: z.number().int(),
      novosNoPeriodo: z.number().int(),
    }),
    pacientes: z.object({
      total: z.number().int(),
      ativos: z.number().int(),
      novosNoPeriodo: z.number().int(),
    }),
    atendimentos: z.object({
      concluidos: z.number().int(),
      faltas: z.number().int(),
      cancelamentos: z.number().int(),
      agendados: z.number().int(),
    }),
    medicoes: z.object({
      total: z.number().int(),
      pacientesComMedicao: z.number().int(),
    }),
    planos: z.object({
      total: z.number().int(),
      criadosNoPeriodo: z.number().int(),
      modelos: z.number().int(),
    }),
    assinaturas: z.object({
      receitaRecebida: z.number(),
      /** Pendentes com vencimento no período (não vencidas). */
      aReceber: z.number(),
      /** Efetivamente vencido (total, de qualquer vencimento). */
      vencido: z.number(),
    }),
    porNutricionista: z.array(adminRelatorioPorNutricionistaSchema),
  }),
});

export type AdminRelatorioPlataformaResponse = z.infer<
  typeof adminRelatorioPlataformaResponseSchema
>;

/** Status de um broadcast de e-mail do admin: todos os envios
 * entregues, parte deles, ou nenhum. */
export const emailBroadcastStatusSchema = z.enum([
  "enviado",
  "parcial",
  "falha",
]);

export type EmailBroadcastStatus = z.infer<typeof emailBroadcastStatusSchema>;

/** Corpo de POST /admin/email/broadcasts: assunto + texto e o destino,
 * no mesmo formato do aviso da central de notificações
 * (`adminBroadcastCreateSchema`): `todos` envia para todos os
 * nutricionistas ativos; `nutricionista` envia só para o escolhido
 * (e-mail individual). Sem o campo, vale `todos` — o comportamento
 * original do broadcast. Sem agendamento, templates ou anexos. */
export const emailBroadcastCreateSchema = z.object({
  assunto: z.string().trim().min(1, "Informe o assunto.").max(200),
  texto: z.string().trim().min(1, "Informe o texto do e-mail.").max(5000),
  destino: z
    .discriminatedUnion("tipo", [
      z.object({ tipo: z.literal("todos") }),
      z.object({
        tipo: z.literal("nutricionista"),
        nutricionistaId: z.string().uuid(),
      }),
    ])
    .default({ tipo: "todos" }),
});

export type EmailBroadcastCreateInput = z.infer<
  typeof emailBroadcastCreateSchema
>;

/** Um destinatário de um e-mail do admin, como a lista o devolve (a
 * tela mostra "Para <nome>" quando há um só, igual ao aviso). */
export const emailBroadcastDestinatarioSchema = z.object({
  nutricionistaId: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
});

export type EmailBroadcastDestinatario = z.infer<
  typeof emailBroadcastDestinatarioSchema
>;

/** Um e-mail enviado pelo admin (broadcast ou individual): o registro
 * do que foi enviado (quem enviou, assunto, destinatários/quantidade,
 * data e status). O texto completo fica guardado para auditoria. */
export const emailBroadcastSchema = z.object({
  id: z.string().uuid(),
  assunto: z.string(),
  texto: z.string(),
  remetenteId: z.string().uuid(),
  remetenteNome: z.string(),
  totalDestinatarios: z.number().int(),
  enviados: z.number().int(),
  falhas: z.number().int(),
  status: emailBroadcastStatusSchema,
  destinatarios: z.array(emailBroadcastDestinatarioSchema),
  criadoEm: z.string().datetime({ offset: true }),
});

export type EmailBroadcast = z.infer<typeof emailBroadcastSchema>;

/** Query de GET /admin/email/broadcasts. */
export const emailBroadcastListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type EmailBroadcastListQuery = z.infer<
  typeof emailBroadcastListQuerySchema
>;

/** Resposta de GET /admin/email/broadcasts. */
export const emailBroadcastListResponseSchema = z.object({
  broadcasts: z.object({
    items: z.array(emailBroadcastSchema),
    page: z.number().int(),
    pageSize: z.number().int(),
    total: z.number().int(),
  }),
});

export type EmailBroadcastListResponse = z.infer<
  typeof emailBroadcastListResponseSchema
>;

/** Resposta de POST /admin/email/broadcasts. */
export const emailBroadcastCreateResponseSchema = z.object({
  broadcast: emailBroadcastSchema,
});

export type EmailBroadcastCreateResponse = z.infer<
  typeof emailBroadcastCreateResponseSchema
>;

/**
 * Conta apagada na lista do admin (GET /admin/contas/apagadas): a
 * conta foi encerrada pelo próprio usuário (soft-delete, dados
 * mantidos) e pode ser restaurada por ele ao se cadastrar de novo com
 * o mesmo e-mail. Não há exclusão permanente nesta versão.
 */
export const adminContaApagadaSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  criadoEm: z.string().datetime({ offset: true }),
  deletadoEm: z.string().datetime({ offset: true }),
  /** Dias inteiros desde a exclusão (0 = hoje). */
  diasDesdeExclusao: z.number().int().min(0),
  statusPagamento: statusAssinaturaSchema,
});

export type AdminContaApagada = z.infer<typeof adminContaApagadaSchema>;

/** Resposta de GET /admin/contas/apagadas. */
export const adminContasApagadasResponseSchema = z.object({
  contas: z.array(adminContaApagadaSchema),
});

export type AdminContasApagadasResponse = z.infer<
  typeof adminContasApagadasResponseSchema
>;

/**
 * Conta inativa na lista do admin (GET /admin/contas/inativas):
 * nutricionista sem login há pelo menos 10 dias. `ultimoLoginEm` é
 * null em quem nunca teve login registrado (contas de antes da
 * coluna): nesses casos a contagem parte do cadastro (`criadoEm`) e
 * `nuncaLogou` avisa a tela. Contas apagadas não entram aqui.
 */
export const adminContaInativaSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
  criadoEm: z.string().datetime({ offset: true }),
  ultimoLoginEm: z.string().datetime({ offset: true }).nullable(),
  nuncaLogou: z.boolean(),
  /** Dias inteiros sem login (da referência: último login ou cadastro). */
  diasSemLogin: z.number().int().min(0),
  statusPagamento: statusAssinaturaSchema,
});

export type AdminContaInativa = z.infer<typeof adminContaInativaSchema>;

/** Resposta de GET /admin/contas/inativas. */
export const adminContasInativasResponseSchema = z.object({
  contas: z.array(adminContaInativaSchema),
});

export type AdminContasInativasResponse = z.infer<
  typeof adminContasInativasResponseSchema
>;
