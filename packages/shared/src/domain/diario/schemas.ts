import { z } from "zod";
import { CATEGORIA_REFEICAO } from "../plan-meal/constants.js";

/**
 * Diário alimentar do paciente (aplicativo do paciente, pacote 5 — ver
 * docs/decisoes.md): o paciente registra cada refeição do dia no
 * aplicativo, com busca livre na base de alimentos (inclusive fora do
 * plano — é assim que a nutricionista orienta melhor), atalhos dos
 * alimentos do plano vigente, porções em medidas caseiras ou gramas,
 * observação e sintomas. A nutricionista lê o diário na ficha (web),
 * só dos próprios pacientes; o paciente só enxerga e mexe nos
 * próprios registros.
 *
 * Atendimento pausado NÃO bloqueia o diário (decisão de 2026-12-19,
 * pacote 3): o diário é do paciente. Só marcar consulta nova e enviar
 * mensagem nova pausam.
 *
 * Foto da refeição (fechamento do aplicativo, 2026-12-19): o
 * paciente envia uma foto opcional por registro (JPEG ou PNG, até
 * 5 MB), guardada no bucket privado de arquivos de paciente
 * (`S3_BUCKET_PACIENTES`, separado do bucket de logos). A resposta
 * traz `fotoUrl` como caminho RELATIVO da rota autenticada de
 * download (do paciente ou da ficha, conforme quem lê) — nunca URL
 * pública nem a chave do objeto, que não sai da API.
 */

export const CATEGORIAS_DIARIO = CATEGORIA_REFEICAO;
export const categoriaDiarioSchema = z.enum(CATEGORIAS_DIARIO);
export type CategoriaDiario = z.infer<typeof categoriaDiarioSchema>;

export const CATEGORIA_DIARIO_LABELS: Record<CategoriaDiario, string> = {
  cafe_da_manha: "Café da manhã",
  lanche: "Lanche",
  almoco: "Almoço",
  jantar: "Jantar",
  ceia: "Ceia",
  outro: "Outra refeição",
};

/**
 * De onde o item entrou no registro: atalho do plano, busca livre na
 * base ou anotação livre do paciente (alimento que ele não achou na
 * base — nome digitado, sem valores nutricionais inventados).
 */
export const ORIGENS_ITEM_DIARIO = ["plano", "busca", "livre"] as const;
export const origemItemDiarioSchema = z.enum(ORIGENS_ITEM_DIARIO);
export type OrigemItemDiario = z.infer<typeof origemItemDiarioSchema>;

export const ORIGEM_ITEM_DIARIO_LABELS: Record<OrigemItemDiario, string> = {
  plano: "Do plano",
  busca: "Busca livre",
  livre: "Anotado pelo paciente",
};

const uuidSchema = z.string().uuid();
const nutrientesSchema = {
  energiaKcal: z.number().nullable(),
  proteinaG: z.number().nullable(),
  lipidiosG: z.number().nullable(),
  carboidratoG: z.number().nullable(),
  fibraG: z.number().nullable(),
  sodioMg: z.number().nullable(),
};

/** Data do registro em AAAA-MM-DD (dia do paciente, sem fuso). */
export const dataDiarioSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data no formato AAAA-MM-DD.")
  .refine((valor) => {
    const [ano, mes, dia] = valor.split("-").map(Number);
    const data = new Date(Date.UTC(ano!, mes! - 1, dia!));
    return (
      data.getUTCFullYear() === ano &&
      data.getUTCMonth() === mes! - 1 &&
      data.getUTCDate() === dia
    );
  }, "Informe uma data válida.");

/** Mês do calendário em AAAA-MM. */
export const mesDiarioSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Informe o mês no formato AAAA-MM.");

/** Horário da refeição em HH:MM (24h). */
export const horarioDiarioSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Informe o horário no formato HH:MM.");

const textoLivreSchema = (rotulo: string) =>
  z
    .string()
    .trim()
    .max(1000, `${rotulo} pode ter no máximo 1000 caracteres.`)
    .nullable()
    .optional()
    .transform((valor) => (valor ? valor : null));

/**
 * Item do registro como o aplicativo envia. Exatamente UMA origem:
 *
 * - `alimentoId`: busca livre na base. A porção vem em `gramas` OU em
 *   medida caseira (`medidaId` + `quantidadeMedida`) — a API confere
 *   se a medida é do alimento e visível para o vínculo (padrão do
 *   sistema ou pessoal da nutricionista vinculada) e calcula gramas e
 *   nutrientes; o cliente nunca manda nutriente.
 * - `itemPlanoId`: atalho do plano vigente. Sem porção, entra como
 *   prescrito (snapshot do item do plano); com `gramas` ou
 *   `quantidadeMedida`, a API escala os nutrientes do snapshot.
 * - `nomeLivre`: o paciente não achou na base e anota o que comeu.
 *   `gramas` é opcional (estimativa) e os nutrientes ficam nulos —
 *   nunca inventados.
 * - `itemDiarioId`: só na edição — mantém um item já gravado deste
 *   registro, com o snapshot intacto (item do plano editado não vira
 *   busca nem recalcula pela base atual). Sem porção, fica como
 *   estava; com `gramas` ou `quantidadeMedida`, escala o snapshot.
 */
export const itemDiarioInputSchema = z
  .object({
    alimentoId: uuidSchema.optional(),
    itemPlanoId: uuidSchema.optional(),
    itemDiarioId: uuidSchema.optional(),
    nomeLivre: z
      .string()
      .trim()
      .min(1, "Escreva o que você comeu.")
      .max(255)
      .optional(),
    gramas: z
      .number()
      .finite()
      .positive("Informe uma quantidade maior que zero.")
      .max(999999.99)
      .optional(),
    medidaId: uuidSchema.optional(),
    quantidadeMedida: z
      .number()
      .finite()
      .positive("Informe uma quantidade maior que zero.")
      .max(9999.99)
      .optional(),
  })
  .superRefine((item, ctx) => {
    const origens = [
      item.alimentoId,
      item.itemPlanoId,
      item.itemDiarioId,
      item.nomeLivre,
    ].filter((valor) => valor !== undefined).length;
    if (origens !== 1) {
      ctx.addIssue({
        code: "custom",
        message:
          "Cada item vem de um lugar só: busca na base, atalho do plano ou anotação livre.",
      });
      return;
    }
    if (item.nomeLivre !== undefined) {
      if (item.medidaId !== undefined || item.quantidadeMedida !== undefined) {
        ctx.addIssue({
          code: "custom",
          message:
            "Item anotado livremente não usa medida caseira: informe só a estimativa em gramas, se souber.",
        });
      }
      return;
    }
    if (item.alimentoId !== undefined) {
      const porGramas = item.gramas !== undefined;
      const porMedida =
        item.medidaId !== undefined && item.quantidadeMedida !== undefined;
      if (porGramas === porMedida) {
        ctx.addIssue({
          code: "custom",
          message:
            "Informe a porção em gramas ou em medida caseira (uma das duas).",
        });
      }
      if (
        (item.medidaId === undefined) !==
        (item.quantidadeMedida === undefined)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Medida caseira precisa da medida e da quantidade.",
        });
      }
      return;
    }
    // Atalho do plano e item mantido na edição: porção opcional (sem
    // porção = como prescrito/registrado).
    if (item.medidaId !== undefined) {
      ctx.addIssue({
        code: "custom",
        message:
          "No atalho do plano, ajuste a quantidade da medida do plano ou os gramas.",
      });
    }
    if (item.gramas !== undefined && item.quantidadeMedida !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Ajuste os gramas ou a quantidade da medida, não os dois.",
      });
    }
  });

export type ItemDiarioInput = z.infer<typeof itemDiarioInputSchema>;

/**
 * Registro de uma refeição (criar e editar usam o mesmo corpo: a
 * edição substitui os itens, como o plano substitui as refeições).
 */
export const registroDiarioInputSchema = z.object({
  data: dataDiarioSchema,
  categoria: categoriaDiarioSchema,
  horario: horarioDiarioSchema.nullable().optional().default(null),
  observacao: textoLivreSchema("A observação"),
  sintomas: textoLivreSchema("Os sintomas"),
  itens: z
    .array(itemDiarioInputSchema)
    .min(1, "Adicione pelo menos um alimento ao registro.")
    .max(30, "Um registro pode ter no máximo 30 itens."),
});

export type RegistroDiarioInput = z.infer<typeof registroDiarioInputSchema>;

export const registroDiarioIdSchema = uuidSchema;

/** Teto da foto da refeição — o mesmo teto do multipart da API. */
export const FOTO_REFEICAO_MAX_BYTES = 5 * 1024 * 1024;

/** Formatos aceitos da foto (validados pelo conteúdo na API). */
export const FOTO_REFEICAO_TIPOS_ACEITOS = ["image/jpeg", "image/png"] as const;

/** Item já gravado: snapshot de nome, porção e nutrientes. */
export const itemDiarioSchema = z.object({
  id: uuidSchema,
  alimentoId: uuidSchema.nullable(),
  alimentoNome: z.string(),
  origem: origemItemDiarioSchema,
  /** Nulo só na anotação livre sem estimativa. */
  gramas: z.number().nullable(),
  medidaDescricao: z.string().nullable(),
  quantidadeMedida: z.number().nullable(),
  ordem: z.number().int().nonnegative(),
  ...nutrientesSchema,
});

export type ItemDiario = z.infer<typeof itemDiarioSchema>;

export const registroDiarioSchema = z.object({
  id: uuidSchema,
  data: dataDiarioSchema,
  categoria: categoriaDiarioSchema,
  horario: horarioDiarioSchema.nullable(),
  observacao: z.string().nullable(),
  sintomas: z.string().nullable(),
  /**
   * Caminho relativo da rota autenticada que serve a foto (ver
   * cabeçalho), ou nulo sem foto. A chave do objeto nunca sai.
   */
  fotoUrl: z.string().nullable(),
  itens: z.array(itemDiarioSchema),
  criadoEm: z.string().datetime({ offset: true }),
  atualizadoEm: z.string().datetime({ offset: true }),
});

export type RegistroDiario = z.infer<typeof registroDiarioSchema>;

/** Totais do dia (nutriente ausente soma como não informado). */
export const totaisDiarioSchema = z.object({
  energiaKcal: z.number(),
  proteinaG: z.number(),
  lipidiosG: z.number(),
  carboidratoG: z.number(),
  fibraG: z.number(),
  sodioMg: z.number(),
  /** Itens sem valor nutricional (anotação livre ou dado ausente). */
  itensSemNutrientes: z.number().int().nonnegative(),
});

export type TotaisDiario = z.infer<typeof totaisDiarioSchema>;

/** Um dia do diário (`GET /paciente/diario?data=` e leitura na ficha). */
export const diarioDiaResponseSchema = z.object({
  data: dataDiarioSchema,
  registros: z.array(registroDiarioSchema),
  totais: totaisDiarioSchema,
});

export type DiarioDiaResponse = z.infer<typeof diarioDiaResponseSchema>;

export const registroDiarioResponseSchema = z.object({
  registro: registroDiarioSchema,
});

export type RegistroDiarioResponse = z.infer<
  typeof registroDiarioResponseSchema
>;

/** Calendário do mês: só os dias com registro (histórico). */
export const diarioCalendarioResponseSchema = z.object({
  mes: mesDiarioSchema,
  dias: z.array(
    z.object({
      data: dataDiarioSchema,
      registros: z.number().int().positive(),
      energiaKcal: z.number(),
    }),
  ),
});

export type DiarioCalendarioResponse = z.infer<
  typeof diarioCalendarioResponseSchema
>;

/**
 * Alimento da busca livre do paciente: valores por porção de
 * referência (nulos preservados — ausente nunca vira zero) e as
 * medidas caseiras visíveis para o vínculo (padrão do sistema +
 * pessoais da nutricionista vinculada, com a tag de origem).
 */
export const alimentoBuscaDiarioSchema = z.object({
  id: uuidSchema,
  nome: z.string(),
  grupo: z.string().nullable(),
  porcaoReferencia: z.number().positive(),
  ...nutrientesSchema,
  medidas: z.array(
    z.object({
      id: uuidSchema,
      descricao: z.string(),
      gramas: z.number().positive(),
      padrao: z.boolean(),
    }),
  ),
});

export type AlimentoBuscaDiario = z.infer<typeof alimentoBuscaDiarioSchema>;

export const buscaAlimentosDiarioResponseSchema = z.object({
  alimentos: z.array(alimentoBuscaDiarioSchema),
});

export type BuscaAlimentosDiarioResponse = z.infer<
  typeof buscaAlimentosDiarioResponseSchema
>;

/**
 * Atalhos do plano vigente (o plano mais recentemente atualizado do
 * paciente — mesma convenção do "plano vigente" do Resumo da ficha).
 * Sem plano, `plano` é nulo e o aplicativo orienta pela busca livre.
 */
export const atalhosPlanoDiarioResponseSchema = z.object({
  plano: z
    .object({
      id: uuidSchema,
      nome: z.string(),
      atualizadoEm: z.string().datetime({ offset: true }),
    })
    .nullable(),
  refeicoes: z.array(
    z.object({
      id: uuidSchema,
      nome: z.string(),
      categoria: categoriaDiarioSchema,
      horario: horarioDiarioSchema.nullable(),
      itens: z.array(
        z.object({
          itemPlanoId: uuidSchema,
          alimentoId: uuidSchema.nullable(),
          alimentoNome: z.string(),
          gramas: z.number().positive(),
          medidaDescricao: z.string().nullable(),
          quantidadeMedida: z.number().nullable(),
          ...nutrientesSchema,
        }),
      ),
    }),
  ),
});

export type AtalhosPlanoDiarioResponse = z.infer<
  typeof atalhosPlanoDiarioResponseSchema
>;
