import type { z } from "zod";
import type {
  assinaturaSchema,
  checkoutInputSchema,
  planoAssinaturaIdSchema,
  planoAssinaturaSchema,
  statusAssinaturaSchema,
} from "./schemas.js";

export type PlanoAssinaturaId = z.infer<typeof planoAssinaturaIdSchema>;
export type StatusAssinatura = z.infer<typeof statusAssinaturaSchema>;
export type PlanoAssinatura = z.infer<typeof planoAssinaturaSchema>;
export type Assinatura = z.infer<typeof assinaturaSchema>;
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;
