import type { z } from "zod";
import type {
  medidaCaseiraCreateSchema,
  medidaCaseiraPromoverSchema,
  medidaCaseiraUpdateSchema,
} from "./schemas.js";

/**
 * Medida caseira de um alimento ("colher de sopa cheia" = 15 g).
 * `padrao` true = medida do sistema, visível para todas (no banco,
 * `criadoPor` nulo); false = pessoal de quem criou, visível só para ela
 * (e para o admin na curadoria). Planos e receitas guardam snapshot da
 * descrição + gramas, então editar/arquivar a medida nunca muda o que
 * já foi prescrito.
 */
export type MedidaCaseiraRecord = {
  id: string;
  alimentoId: string;
  /** Nome do alimento (curadoria do admin agrupa por ele). */
  alimentoNome: string | null;
  descricao: string;
  gramas: number;
  padrao: boolean;
  /** Nutricionista que criou (null = padrão do sistema). */
  criadoPor: string | null;
  /** Nome de quem criou, quando a API o conhece (curadoria do admin). */
  criadoPorNome: string | null;
  arquivadoEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
};

export type MedidaCaseiraCreateInput = z.infer<
  typeof medidaCaseiraCreateSchema
>;
export type MedidaCaseiraUpdateInput = z.infer<
  typeof medidaCaseiraUpdateSchema
>;
export type MedidaCaseiraPromoverInput = z.infer<
  typeof medidaCaseiraPromoverSchema
>;

type FalhaMedida =
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type ListMedidasCaseirasResult =
  | { success: true; data: MedidaCaseiraRecord[] }
  | FalhaMedida;

export type CreateMedidaCaseiraResult =
  | { success: true; data: MedidaCaseiraRecord }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | FalhaMedida;

export type UpdateMedidaCaseiraResult =
  | { success: true; data: MedidaCaseiraRecord }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN"; mensagem: string }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | FalhaMedida;

export type ArchiveMedidaCaseiraResult = UpdateMedidaCaseiraResult;

/** Promoção por cópia: devolve a NOVA medida padrão criada. */
export type PromoverMedidaCaseiraResult =
  | { success: true; data: MedidaCaseiraRecord }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | FalhaMedida;
