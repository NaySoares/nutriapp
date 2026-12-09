import { z } from "zod";

export const planoAssinaturaIdSchema = z.enum(["unico"]);

/**
 * Status da assinatura como a API devolve. `sem_plano` é a ausência de
 * assinatura (nenhuma linha em `assinaturas`); os demais vêm do Stripe.
 */
export const statusAssinaturaSchema = z.enum([
  "sem_plano",
  "ativa",
  "inadimplente",
  "cancelada",
  "teste",
]);

export const planoAssinaturaSchema = z.object({
  id: planoAssinaturaIdSchema,
  nome: z.string(),
  descricao: z.string(),
  recursos: z.array(z.string()),
  /** Preço mensal exibido na tela (o Stripe cobra o preço do `price_...`). */
  preco: z.string(),
});

export const assinaturaSchema = z.object({
  planoId: planoAssinaturaIdSchema.nullable(),
  planoNome: z.string().nullable(),
  status: statusAssinaturaSchema,
  /** Fim do período atual (ISO), null sem assinatura ou sem período. */
  renovacaoEm: z.string().nullable(),
  /** True quando o cancelamento já está agendado para o fim do período. */
  cancelamentoAgendado: z.boolean(),
  /** False quando o Stripe não está configurado (sem STRIPE_SECRET_KEY). */
  stripeConfigurado: z.boolean(),
});

/** Resposta de GET /me/subscription. */
export const subscriptionResponseSchema = z.object({
  assinatura: assinaturaSchema,
  planos: z.array(planoAssinaturaSchema),
});
export type SubscriptionResponse = z.infer<typeof subscriptionResponseSchema>;

/** Corpo de POST /me/subscription/checkout. */
export const checkoutInputSchema = z.object({
  planoId: planoAssinaturaIdSchema,
});

/** Resposta de POST /me/subscription/checkout e POST /me/subscription/portal. */
export const checkoutResponseSchema = z.object({
  url: z.string().url(),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;
