import type { z } from "zod";
import type {
  assinaturaSchema,
  checkoutInputSchema,
  cobrancaAssinaturaSchema,
  formaPagamentoAssinaturaSchema,
  planoAssinaturaIdSchema,
  planoAssinaturaSchema,
  statusAssinaturaSchema,
  statusCobrancaAssinaturaSchema,
  tipoPlanoAssinaturaSchema,
} from "./schemas.js";

export type PlanoAssinaturaId = z.infer<typeof planoAssinaturaIdSchema>;
export type StatusAssinatura = z.infer<typeof statusAssinaturaSchema>;
export type TipoPlanoAssinatura = z.infer<typeof tipoPlanoAssinaturaSchema>;
export type FormaPagamentoAssinatura = z.infer<
  typeof formaPagamentoAssinaturaSchema
>;
export type StatusCobrancaAssinatura = z.infer<
  typeof statusCobrancaAssinaturaSchema
>;
export type CobrancaAssinatura = z.infer<typeof cobrancaAssinaturaSchema>;
export type PlanoAssinatura = z.infer<typeof planoAssinaturaSchema>;
export type Assinatura = z.infer<typeof assinaturaSchema>;
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;
