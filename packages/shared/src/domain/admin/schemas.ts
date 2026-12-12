import { z } from "zod";
import { statusAssinaturaSchema } from "../subscription/schemas.js";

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
 * senha nova; só administradores leem/alteram. Regra de tamanho igual
 * à do cadastro (mínimo 12 caracteres). Sem valor configurado, a
 * senha é null e o reset é recusado até o admin definir uma.
 */
export const senhaPadraoSchema = z
  .string()
  .min(12, "A senha padrão deve ter ao menos 12 caracteres.")
  .max(128);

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
