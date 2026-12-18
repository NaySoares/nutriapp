import { z } from "zod";

/**
 * Tour de boas-vindas (onboarding, ver docs/decisoes.md): passeio
 * curto sobre a tela real no primeiro login, depois do consentimento
 * dos termos. O "já vi" é por usuário, gravado no banco
 * (`nutricionistas.tour_visto_em`) — pular, concluir ou fechar com
 * ESC gravam, e o tour não volta sozinho. Rever é manual, pelo botão
 * "Ver tour de novo" em Configurações > Conta.
 *
 * `GET /me/tour`: estado do dono da sessão (nunca do alvo da
 * persona). `mostrarAutomaticamente` já vem decidido pelo servidor:
 * false para quem já viu e para administrador (o tour é do
 * nutricionista; o admin só o vê se pedir em Configurações).
 */
export const tourStatusResponseSchema = z.object({
  visto: z.boolean(),
  mostrarAutomaticamente: z.boolean(),
});

export type TourStatusResponse = z.infer<typeof tourStatusResponseSchema>;

/** `POST /me/tour/visto`: grava que o dono já viu (idempotente). */
export const tourVistoResponseSchema = z.object({
  status: z.literal("ok"),
  visto: z.literal(true),
});

export type TourVistoResponse = z.infer<typeof tourVistoResponseSchema>;
