import type { z } from "zod";
import type {
  alergicoCreateSchema,
  alergicoListQuerySchema,
} from "./schemas.js";

/** Item do catálogo compartilhado de alérgicos. */
export type AlergicoRecord = {
  id: string;
  nome: string;
  /** Nome sem acento, minúsculo, para busca e comparação (mesma regra dos alimentos). */
  nomeBusca: string;
  /** Nutricionista que criou (null = base: só o admin gerencia). */
  criadoPor?: string | null;
  /** Arquivado (soft delete): some da busca, sem quebrar as fichas que já usam o nome. */
  arquivadoEm?: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
};

export type AlergicoPage = {
  items: AlergicoRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type AlergicoCreateInput = z.infer<typeof alergicoCreateSchema>;
export type AlergicoListQuery = z.infer<typeof alergicoListQuerySchema>;

export type ListAlergicosResult =
  | { success: true; data: AlergicoPage }
  | { success: false; reason: "UNAUTHORIZED" };

export type CreateAlergicoResult =
  | { success: true; data: AlergicoRecord; /** true quando o nome já existia no catálogo (criação idempotente). */ jaExistia?: boolean }
  | { success: false; reason: "UNAUTHORIZED" };
