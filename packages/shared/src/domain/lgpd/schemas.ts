import { z } from "zod";

/**
 * Consentimento LGPD e pedidos de direitos (ver docs/decisoes.md).
 *
 * `GET /me/termos`: estado do aceite do dono da sessão — versão
 * vigente, se falta consentir nela e o aceite registrado (versão,
 * data/hora e IP), para a aba "Termos e direitos" mostrar e o PDF
 * sair com data/versão do aceite.
 */
export const termosStatusResponseSchema = z.object({
  versaoAtual: z.string(),
  /** True quando falta o aceite da versão vigente (modal no login). */
  consentimentoPendente: z.boolean(),
  aceite: z
    .object({
      versaoTermo: z.string(),
      aceitoEm: z.string().datetime({ offset: true }),
      ip: z.string(),
    })
    .nullable(),
});

export type TermosStatusResponse = z.infer<typeof termosStatusResponseSchema>;

/**
 * Aceite do termo (`POST /me/consentimento`): o checkbox é
 * obrigatório na tela e o servidor exige o mesmo — sem `aceito:
 * true` nada é registrado. A versão é a que a tela mostrou; se o
 * termo mudou entre abrir o modal e consentir, o servidor recusa e
 * a tela recarrega a versão nova.
 */
export const consentimentoInputSchema = z.object({
  versaoTermo: z.string().trim().min(1).max(20),
  aceito: z.literal(true),
});

export type ConsentimentoInput = z.infer<typeof consentimentoInputSchema>;

export const consentimentoResponseSchema = z.object({
  status: z.literal("ok"),
  versaoTermo: z.string(),
  aceitoEm: z.string().datetime({ offset: true }),
});

export type ConsentimentoResponse = z.infer<typeof consentimentoResponseSchema>;

/** Tipos de pedido de direitos que o usuário abre na aba. */
export const TIPOS_PEDIDO_LGPD = ["exclusao", "exportacao"] as const;
export const tipoPedidoLgpdSchema = z.enum(TIPOS_PEDIDO_LGPD);
export type TipoPedidoLgpd = z.infer<typeof tipoPedidoLgpdSchema>;

export const TIPO_PEDIDO_LGPD_LABELS: Record<TipoPedidoLgpd, string> = {
  exclusao: "Exclusão da conta",
  exportacao: "Resgate das informações",
};

/**
 * Situação do pedido: `pendente` até o admin avaliar; `confirmado`
 * quando o admin confirma (exclusão executa o encerramento da
 * conta; exportação gera os dados e envia ao e-mail cadastrado);
 * `recusado` quando o admin recusa, com o motivo registrado.
 */
export const STATUS_PEDIDO_LGPD = [
  "pendente",
  "confirmado",
  "recusado",
] as const;
export const statusPedidoLgpdSchema = z.enum(STATUS_PEDIDO_LGPD);
export type StatusPedidoLgpd = z.infer<typeof statusPedidoLgpdSchema>;

export const STATUS_PEDIDO_LGPD_LABELS: Record<StatusPedidoLgpd, string> = {
  pendente: "Pendente",
  confirmado: "Confirmado",
  recusado: "Recusado",
};

/** Pedido do próprio usuário (aba "Termos e direitos"). */
export const pedidoLgpdSchema = z.object({
  id: z.string().uuid(),
  tipo: tipoPedidoLgpdSchema,
  status: statusPedidoLgpdSchema,
  criadoEm: z.string().datetime({ offset: true }),
  avaliadoEm: z.string().datetime({ offset: true }).nullable(),
});

export type PedidoLgpd = z.infer<typeof pedidoLgpdSchema>;

/** `POST /me/pedidos-lgpd`: abrir um pedido de exclusão/exportação. */
export const pedidoLgpdInputSchema = z.object({
  tipo: tipoPedidoLgpdSchema,
});

export type PedidoLgpdInput = z.infer<typeof pedidoLgpdInputSchema>;

export const pedidoLgpdResponseSchema = z.object({
  pedido: pedidoLgpdSchema,
  /** E-mail cadastrado: é para ele que a resposta/dados serão enviados. */
  emailDestino: z.string().email(),
});

export type PedidoLgpdResponse = z.infer<typeof pedidoLgpdResponseSchema>;

export const meusPedidosLgpdResponseSchema = z.object({
  pedidos: z.array(pedidoLgpdSchema),
  emailDestino: z.string().email(),
});

export type MeusPedidosLgpdResponse = z.infer<
  typeof meusPedidosLgpdResponseSchema
>;

/** Pedido na lista do admin (com quem pediu). */
export const adminPedidoLgpdSchema = pedidoLgpdSchema.extend({
  nutricionista: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    email: z.string().email(),
    /** Conta já encerrada (soft-delete) — exclusão já executada. */
    contaDeletada: z.boolean(),
  }),
  avaliadoPor: z.string().nullable(),
  observacaoAvaliacao: z.string().nullable(),
});

export type AdminPedidoLgpd = z.infer<typeof adminPedidoLgpdSchema>;

export const adminPedidosLgpdResponseSchema = z.object({
  pedidos: z.array(adminPedidoLgpdSchema),
});

export type AdminPedidosLgpdResponse = z.infer<
  typeof adminPedidosLgpdResponseSchema
>;

/**
 * Avaliação do admin (`POST /admin/pedidos-lgpd/:id/avaliar`):
 * confirmar executa o pedido; recusar exige o motivo, que fica
 * registrado e vai no e-mail de resposta ao usuário.
 */
export const avaliarPedidoLgpdInputSchema = z
  .object({
    acao: z.enum(["confirmar", "recusar"]),
    observacao: z.string().trim().max(500).optional(),
  })
  .refine(
    (input) => input.acao !== "recusar" || Boolean(input.observacao?.trim()),
    { message: "Informe o motivo da recusa." },
  );

export type AvaliarPedidoLgpdInput = z.infer<
  typeof avaliarPedidoLgpdInputSchema
>;

export const avaliarPedidoLgpdResponseSchema = z.object({
  pedido: adminPedidoLgpdSchema,
});

export type AvaliarPedidoLgpdResponse = z.infer<
  typeof avaliarPedidoLgpdResponseSchema
>;
