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
