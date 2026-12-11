import type { z } from "zod";
import type {
  planoModeloCreateSchema,
  planoModeloUpdateSchema,
  aplicarModeloSchema,
} from "./schemas.js";
import type { RefeicaoPlanoRecord } from "../plan-meal/types.js";

export type PlanoModeloCreateInput = z.infer<typeof planoModeloCreateSchema>;
export type PlanoModeloUpdateInput = z.infer<typeof planoModeloUpdateSchema>;
export type AplicarModeloInput = z.infer<typeof aplicarModeloSchema>;

export type PlanoModeloTotais = {
  energiaKcal: number;
  proteinaG: number;
  carboidratoG: number;
  lipidiosG: number;
  fibraG: number;
  sodioMg: number;
};

export type PlanoModeloRecord = {
  id: string;
  nome: string;
  descricao: string | null;
  objetivo: string | null;
  categoria: string | null;
  metaKcal: number | null;
  publicado: boolean;
  restricoes: string[];
  criadoPor: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
  refeicoes: RefeicaoPlanoRecord[];
  /** Totais calculados a partir das refeições (snapshot do modelo). */
  totais: PlanoModeloTotais;
  /** Quantos planos de paciente foram copiados deste modelo. */
  usos: number;
};

export type PlanoModeloPage = {
  items: PlanoModeloRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type ListPlanosModeloResult =
  | { success: true; data: PlanoModeloPage }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type GetPlanoModeloResult =
  | { success: true; data: PlanoModeloRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type CreatePlanoModeloResult =
  | { success: true; data: PlanoModeloRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type UpdatePlanoModeloResult =
  | { success: true; data: PlanoModeloRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DeletePlanoModeloResult =
  | { success: true }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "FORBIDDEN" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type DuplicatePlanoModeloResult =
  | { success: true; data: PlanoModeloRecord }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" };

export type AplicarModeloResult =
  | { success: true; data: { planoId: string; nome: string } }
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "PERSONA_INVALIDA" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string };
