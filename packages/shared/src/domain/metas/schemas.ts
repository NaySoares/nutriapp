import { z } from "zod";
import {
  CATEGORIAS_META,
  CODIGOS_META,
  FONTES_META,
  FREQUENCIAS_META,
  LIMITE_METAS_ATIVAS,
  TIPOS_META,
  metaDoCatalogo,
} from "./catalogo.js";

/**
 * Contratos das metas do paciente (pacote 6 — ver catalogo.ts e
 * docs/decisoes.md). A nutricionista monta o conjunto na ficha
 * (`GET/PUT /patients/:id/metas`) e o paciente acompanha e anota o
 * dia no aplicativo (`GET /paciente/metas`,
 * `PUT/DELETE /paciente/metas/:id/registro`).
 */

export const categoriaMetaSchema = z.enum(CATEGORIAS_META);
export const tipoMetaSchema = z.enum(TIPOS_META);
export const frequenciaMetaSchema = z.enum(FREQUENCIAS_META);
export const fonteMetaSchema = z.enum(FONTES_META);
export const codigoMetaSchema = z.enum(
  CODIGOS_META as [string, ...string[]],
);
export const metaPacienteIdSchema = z.string().uuid();

/** Item do catálogo como a ficha recebe (com a sugestão do plano). */
export const metaCatalogoItemSchema = z.object({
  codigo: z.string(),
  categoria: categoriaMetaSchema,
  titulo: z.string(),
  descricao: z.string(),
  orientacao: z.string(),
  tipo: tipoMetaSchema,
  frequencia: frequenciaMetaSchema,
  fonte: fonteMetaSchema,
  unidade: z.string().nullable(),
  alvoPadrao: z.number().nullable(),
  faixaPadrao: z
    .object({ min: z.number(), max: z.number() })
    .nullable(),
  /** Sugestão calculada do plano atual (só metas do plano). */
  sugestao: z
    .object({
      alvoValor: z.number().nullable(),
      alvoMin: z.number().nullable(),
      alvoMax: z.number().nullable(),
    })
    .nullable(),
});
export type MetaCatalogoItem = z.infer<typeof metaCatalogoItemSchema>;

/**
 * Estado do progresso no período (hoje, semana ou consulta), sempre
 * em linguagem de caminho, nunca de falha:
 * - `ainda_nao_anotado`: nada registrado no período.
 * - `em_andamento`: já começou, ainda não alcançou o alvo.
 * - `alcancada`: alvo alcançado (ou registro feito).
 * - `acima_da_faixa`: passou do teto da faixa de calorias — neutro,
 *   sem vermelho nem cobrança.
 * - `consulta_mantida` / `consulta_faltou` / `sem_consulta`: meta
 *   automática da agenda.
 */
export const ESTADOS_PROGRESSO_META = [
  "ainda_nao_anotado",
  "em_andamento",
  "alcancada",
  "acima_da_faixa",
  "consulta_mantida",
  "consulta_faltou",
  "sem_consulta",
] as const;
export const estadoProgressoMetaSchema = z.enum(ESTADOS_PROGRESSO_META);
export type EstadoProgressoMeta = z.infer<typeof estadoProgressoMetaSchema>;

export const registroMetaSchema = z.object({
  /** Dia do período em AAAA-MM-DD (na semanal, o primeiro dia da semana). */
  data: z.string().date(),
  valor: z.number().nullable(),
  feito: z.boolean().nullable(),
  nota: z.string().nullable(),
  atualizadoEm: z.string().datetime({ offset: true }),
});
export type RegistroMeta = z.infer<typeof registroMetaSchema>;

export const progressoMetaSchema = z.object({
  estado: estadoProgressoMetaSchema,
  /** Valor anotado no período (null sem anotação ou sem número). */
  valorAtual: z.number().nullable(),
  /** 0–100 para a barra de progresso; null quando não faz sentido. */
  percentual: z.number().min(0).max(100).nullable(),
  registro: registroMetaSchema.nullable(),
  /**
   * Meta automática do diário (calorias/proteína): quantos registros
   * do dia entraram na soma e quantos itens ficaram fora por não
   * terem o valor nutricional (anotação livre sem dados não entra —
   * a tela declara). Nulo nas demais metas.
   */
  diario: z
    .object({
      registros: z.number().int().nonnegative(),
      itensSemDados: z.number().int().nonnegative(),
    })
    .nullable(),
  /** Meta automática da consulta: próxima e última, quando houver. */
  consulta: z
    .object({
      proximaData: z.string().date().nullable(),
      proximaHorario: z.string().nullable(),
      ultimaData: z.string().date().nullable(),
      ultimaStatus: z
        .enum(["confirmada", "aguardando_confirmacao", "concluida", "falta", "cancelada"])
        .nullable(),
    })
    .nullable(),
});
export type ProgressoMeta = z.infer<typeof progressoMetaSchema>;

/** Meta do conjunto do paciente, com o progresso do período. */
export const metaPacienteSchema = z.object({
  id: z.string().uuid(),
  codigo: z.string(),
  categoria: categoriaMetaSchema,
  titulo: z.string(),
  descricao: z.string(),
  tipo: tipoMetaSchema,
  frequencia: frequenciaMetaSchema,
  fonte: fonteMetaSchema,
  unidade: z.string().nullable(),
  alvoValor: z.number().nullable(),
  alvoMin: z.number().nullable(),
  alvoMax: z.number().nullable(),
  /** Recado da nutricionista para esta meta (opcional). */
  observacao: z.string().nullable(),
  ordem: z.number().int().nonnegative(),
  /** O paciente anota um número nesta meta. */
  pedeValor: z.boolean(),
  permiteNota: z.boolean(),
  rotuloMarcar: z.string().nullable(),
  progresso: progressoMetaSchema,
});
export type MetaPaciente = z.infer<typeof metaPacienteSchema>;

/** Ficha (web): catálogo com sugestões + conjunto atual com progresso. */
export const metasFichaResponseSchema = z.object({
  catalogo: z.array(metaCatalogoItemSchema),
  metas: z.array(metaPacienteSchema),
  limite: z.number().int().positive(),
  /** Hoje no fuso das Configurações da nutricionista (AAAA-MM-DD). */
  dataReferencia: z.string().date(),
  /** Plano atual usado na sugestão (null sem plano com meta de kcal). */
  planoBase: z
    .object({ nome: z.string(), metaKcal: z.number() })
    .nullable(),
});
export type MetasFichaResponse = z.infer<typeof metasFichaResponseSchema>;

/** Aplicativo: metas do dia/semana do próprio paciente. */
export const metasPacienteResponseSchema = z.object({
  dataReferencia: z.string().date(),
  metas: z.array(metaPacienteSchema),
  resumo: z.object({
    total: z.number().int().nonnegative(),
    alcancadas: z.number().int().nonnegative(),
  }),
});
export type MetasPacienteResponse = z.infer<
  typeof metasPacienteResponseSchema
>;

/** Item do conjunto ao salvar na ficha (PUT substitui o conjunto). */
export const metaConjuntoItemSchema = z.object({
  codigo: codigoMetaSchema,
  alvoValor: z.number().finite().nullable().optional(),
  alvoMin: z.number().finite().nullable().optional(),
  alvoMax: z.number().finite().nullable().optional(),
  observacao: z.string().trim().max(280).nullable().optional(),
});
export type MetaConjuntoItem = z.infer<typeof metaConjuntoItemSchema>;

export const metasConjuntoInputSchema = z.object({
  metas: z
    .array(metaConjuntoItemSchema)
    .max(
      LIMITE_METAS_ATIVAS,
      `O conjunto tem no máximo ${LIMITE_METAS_ATIVAS} metas. Escolha as mais importantes para este paciente agora.`,
    )
    .refine(
      (metas) =>
        new Set(metas.map((meta) => meta.codigo)).size === metas.length,
      { message: "Cada meta do catálogo entra uma vez só no conjunto." },
    ),
});
export type MetasConjuntoInput = z.infer<typeof metasConjuntoInputSchema>;

/**
 * Valida o alvo de um item contra o catálogo (mesma regra na tela e
 * na API). Devolve a mensagem para a nutricionista ou null se válido.
 */
export function validarAlvoMeta(item: MetaConjuntoItem): string | null {
  const catalogo = metaDoCatalogo(item.codigo);
  if (!catalogo) return "Meta fora do catálogo.";
  if (catalogo.tipo === "faixa") {
    if (item.alvoMin == null || item.alvoMax == null) {
      return `Informe a faixa de ${catalogo.unidade ?? "valores"} da meta "${catalogo.titulo}".`;
    }
    if (item.alvoMin < catalogo.valorMin || item.alvoMax > catalogo.valorMax) {
      return `A faixa da meta "${catalogo.titulo}" está fora do intervalo aceito.`;
    }
    if (item.alvoMin >= item.alvoMax) {
      return `Na meta "${catalogo.titulo}", o início da faixa precisa ser menor que o fim.`;
    }
    return null;
  }
  if (catalogo.tipo === "minimo" || catalogo.tipo === "quantidade") {
    if (item.alvoValor == null || item.alvoValor <= 0) {
      return `Informe o alvo da meta "${catalogo.titulo}".`;
    }
    if (item.alvoValor > catalogo.valorMax) {
      return `O alvo da meta "${catalogo.titulo}" está acima do aceito.`;
    }
  }
  return null;
}

/** Anotação do paciente no período (PUT upsert; DELETE desfaz). */
export const registroMetaInputSchema = z
  .object({
    valor: z.number().finite().nullable().optional(),
    feito: z.boolean().nullable().optional(),
    nota: z.string().trim().max(500).nullable().optional(),
  })
  .refine(
    (input) =>
      input.valor != null ||
      input.feito != null ||
      (input.nota != null && input.nota.length > 0),
    { message: "Anote um valor, marque a meta ou escreva como se sentiu." },
  );
export type RegistroMetaInput = z.infer<typeof registroMetaInputSchema>;

/**
 * Valida a anotação contra o tipo da meta. Devolve a mensagem para o
 * paciente ou null se válida.
 */
export function validarRegistroMeta(
  codigo: string,
  input: RegistroMetaInput,
): string | null {
  const catalogo = metaDoCatalogo(codigo);
  if (!catalogo) return "Meta fora do catálogo.";
  if (catalogo.fonte === "diario") {
    return "Esta meta vem do seu diário automaticamente — registre suas refeições e ela se atualiza sozinha.";
  }
  if (catalogo.tipo === "automatica") {
    return "Esta meta acompanha sua agenda sozinha — não precisa anotar nada.";
  }
  if (catalogo.pedeValor) {
    if (input.valor == null) {
      return `Informe o valor de hoje (${catalogo.unidade ?? ""}).`.replace(
        " ()",
        "",
      );
    }
    if (input.valor < catalogo.valorMin || input.valor > catalogo.valorMax) {
      return "Confira o valor anotado: ele parece fora do esperado.";
    }
    return null;
  }
  if (catalogo.permiteNota) {
    if (!input.nota?.trim() && input.feito !== true) {
      return "Escreva como você se sentiu hoje.";
    }
    return null;
  }
  if (typeof input.feito !== "boolean") {
    return "Marque a meta quando conseguir.";
  }
  return null;
}
