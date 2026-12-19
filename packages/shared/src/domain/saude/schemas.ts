import { z } from "zod";

/**
 * Saúde e evolução do paciente (aplicativo do paciente, pacote 7 —
 * ver docs/decisoes.md): o paciente anota peso, medidas simples e
 * bem-estar do dia no aplicativo e envia exames/documentos; a
 * nutricionista acompanha na ficha (web), só dos próprios pacientes.
 *
 * O registro do paciente é uma anotação dele, separada da medição
 * clínica da nutricionista (`medicoes`, com TMB/GET/IMC): anotar o
 * peso em casa não cria medição clínica nem recalcula nada. O
 * gráfico de evolução junta as duas origens, cada ponto dizendo de
 * onde veio ("Você anotou" / "Na consulta").
 *
 * Atendimento pausado NÃO bloqueia saúde (decisão de 2026-12-19,
 * pacote 3): como diário e metas, é do paciente. Só marcar consulta
 * nova e enviar mensagem nova pausam.
 *
 * Bem-estar simples, sem nota de julgamento: qualidade do sono e
 * disposição em 1–5 (rótulos acolhedores na tela), horas de sono
 * opcionais e sintomas em texto livre. Nada disso vira diagnóstico,
 * ranking ou recomendação automática.
 */

const uuidSchema = z.string().uuid();

/** Data do registro em AAAA-MM-DD (dia do paciente, sem fuso). */
export const dataSaudeSchema = z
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

/** Hoje (UTC) + 1 dia de tolerância pelo fuso do aparelho, como no diário. */
function dataMaximaIso(): string {
  const amanha = new Date(Date.now() + 86_400_000);
  return amanha.toISOString().slice(0, 10);
}

const textoLivreSchema = (rotulo: string) =>
  z
    .string()
    .trim()
    .max(1000, `${rotulo} pode ter no máximo 1000 caracteres.`)
    .nullable()
    .optional()
    .transform((valor) => (valor ? valor : null));

/** Nível de bem-estar de 1 a 5 (sono e disposição). */
export const nivelBemEstarSchema = z
  .number()
  .int("Escolha um nível de 1 a 5.")
  .min(1, "Escolha um nível de 1 a 5.")
  .max(5, "Escolha um nível de 1 a 5.");

export const NIVEL_BEM_ESTAR_LABELS: Record<number, string> = {
  1: "Muito difícil",
  2: "Difícil",
  3: "Mais ou menos",
  4: "Bom",
  5: "Muito bom",
};

const circunferenciaSchema = (rotulo: string) =>
  z
    .number()
    .finite()
    .positive(`Confira a medida de ${rotulo}: informe um valor maior que zero.`)
    .max(300, `Confira a medida de ${rotulo}: ela parece alta demais.`)
    .nullable()
    .optional()
    .transform((valor) => valor ?? null);

/**
 * Anotação de saúde de um dia (uma por dia: salvar de novo no mesmo
 * dia atualiza a anotação). Todos os campos são opcionais, mas a
 * anotação precisa ter pelo menos um — anotação vazia não entra.
 */
export const registroSaudeInputSchema = z
  .object({
    data: dataSaudeSchema.refine(
      (valor) => valor <= dataMaximaIso(),
      "A data não pode ser futura. Confira o dia e tente de novo.",
    ),
    pesoKg: z
      .number()
      .finite()
      .min(2, "Confira o peso: ele parece baixo demais.")
      .max(500, "Confira o peso: ele parece alto demais.")
      .nullable()
      .optional()
      .transform((valor) => valor ?? null),
    cinturaCm: circunferenciaSchema("cintura"),
    quadrilCm: circunferenciaSchema("quadril"),
    bracoCm: circunferenciaSchema("braço"),
    coxaCm: circunferenciaSchema("coxa"),
    sonoHoras: z
      .number()
      .finite()
      .positive("Confira as horas de sono.")
      .max(24, "Confira as horas de sono: o dia tem 24 horas.")
      .nullable()
      .optional()
      .transform((valor) => valor ?? null),
    qualidadeSono: nivelBemEstarSchema
      .nullable()
      .optional()
      .transform((valor) => valor ?? null),
    disposicao: nivelBemEstarSchema
      .nullable()
      .optional()
      .transform((valor) => valor ?? null),
    sintomas: textoLivreSchema("Os sintomas"),
    observacao: textoLivreSchema("A observação"),
  })
  .refine(
    (valor) =>
      valor.pesoKg !== null ||
      valor.cinturaCm !== null ||
      valor.quadrilCm !== null ||
      valor.bracoCm !== null ||
      valor.coxaCm !== null ||
      valor.sonoHoras !== null ||
      valor.qualidadeSono !== null ||
      valor.disposicao !== null ||
      valor.sintomas !== null ||
      valor.observacao !== null,
    {
      message:
        "Anote pelo menos uma coisa do dia: peso, uma medida, o sono, a disposição ou como você se sentiu.",
    },
  );

export type RegistroSaudeInput = z.infer<typeof registroSaudeInputSchema>;

export const registroSaudeIdSchema = uuidSchema;

/** Anotação de saúde como a API devolve (valores nulos = não anotado). */
export const registroSaudeSchema = z.object({
  id: uuidSchema,
  data: dataSaudeSchema,
  pesoKg: z.number().nullable(),
  cinturaCm: z.number().nullable(),
  quadrilCm: z.number().nullable(),
  bracoCm: z.number().nullable(),
  coxaCm: z.number().nullable(),
  sonoHoras: z.number().nullable(),
  qualidadeSono: z.number().int().nullable(),
  disposicao: z.number().int().nullable(),
  sintomas: z.string().nullable(),
  observacao: z.string().nullable(),
  atualizadoEm: z.string().datetime({ offset: true }),
});

export type RegistroSaude = z.infer<typeof registroSaudeSchema>;

/** De onde veio um ponto do gráfico de peso. */
export const ORIGENS_PONTO_EVOLUCAO = ["paciente", "consulta"] as const;
export const origemPontoEvolucaoSchema = z.enum(ORIGENS_PONTO_EVOLUCAO);
export type OrigemPontoEvolucao = z.infer<typeof origemPontoEvolucaoSchema>;

export const ORIGEM_PONTO_EVOLUCAO_LABELS: Record<OrigemPontoEvolucao, string> =
  {
    paciente: "Você anotou",
    consulta: "Na consulta",
  };

export const pontoEvolucaoPesoSchema = z.object({
  data: dataSaudeSchema,
  pesoKg: z.number(),
  origem: origemPontoEvolucaoSchema,
});

export type PontoEvolucaoPeso = z.infer<typeof pontoEvolucaoPesoSchema>;

/**
 * Resumo da evolução calculado no shared (ver evolucao.ts): último
 * peso conhecido e a variação desde o primeiro ponto do período —
 * linguagem de caminho, sem meta nem julgamento.
 */
export const resumoEvolucaoPesoSchema = z.object({
  ultimoPesoKg: z.number().nullable(),
  ultimaData: dataSaudeSchema.nullable(),
  variacaoKg: z.number().nullable(),
  desdeData: dataSaudeSchema.nullable(),
  totalPontos: z.number().int().nonnegative(),
});

export type ResumoEvolucaoPeso = z.infer<typeof resumoEvolucaoPesoSchema>;

/** Tipo do documento que o paciente envia. */
export const TIPOS_DOCUMENTO_PACIENTE = ["exame", "documento", "outro"] as const;
export const tipoDocumentoPacienteSchema = z.enum(TIPOS_DOCUMENTO_PACIENTE);
export type TipoDocumentoPaciente = z.infer<
  typeof tipoDocumentoPacienteSchema
>;

export const TIPO_DOCUMENTO_PACIENTE_LABELS: Record<
  TipoDocumentoPaciente,
  string
> = {
  exame: "Exame",
  documento: "Documento",
  outro: "Outro",
};

/** Limites do arquivo do documento (mesmo teto do multipart da API). */
export const DOCUMENTO_PACIENTE_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENTO_PACIENTE_TIPOS_ACEITOS = [
  "application/pdf",
  "image/jpeg",
  "image/png",
] as const;

/**
 * Metadados do documento enviados junto do arquivo (multipart: os
 * campos de texto acompanham o arquivo; a API valida os dois).
 */
export const documentoPacienteInputSchema = z.object({
  titulo: z
    .string()
    .trim()
    .min(1, "Dê um nome ao documento, como “Exame de sangue”.")
    .max(160, "O nome do documento pode ter no máximo 160 caracteres."),
  tipo: tipoDocumentoPacienteSchema.default("exame"),
  dataDocumento: dataSaudeSchema
    .refine(
      (valor) => valor <= dataMaximaIso(),
      "A data do documento não pode ser futura.",
    )
    .nullable()
    .optional()
    .transform((valor) => valor ?? null),
  observacao: textoLivreSchema("A observação"),
});

export type DocumentoPacienteInput = z.infer<
  typeof documentoPacienteInputSchema
>;

export const documentoPacienteIdSchema = uuidSchema;

/**
 * Documento como a API devolve: metadados apenas. O arquivo em si
 * nunca vai numa URL pública — o download passa pela rota
 * autenticada (paciente dono ou nutricionista vinculada).
 */
export const documentoPacienteSchema = z.object({
  id: uuidSchema,
  titulo: z.string(),
  tipo: tipoDocumentoPacienteSchema,
  dataDocumento: dataSaudeSchema.nullable(),
  observacao: z.string().nullable(),
  nomeArquivo: z.string(),
  mime: z.string(),
  tamanhoBytes: z.number().int().nonnegative(),
  criadoEm: z.string().datetime({ offset: true }),
});

export type DocumentoPaciente = z.infer<typeof documentoPacienteSchema>;

/**
 * Saúde completa de um paciente: anotações (mais recentes primeiro),
 * pontos de peso das duas origens (cronológicos, para o gráfico),
 * resumo da evolução e documentos enviados. A mesma resposta serve
 * o aplicativo e a aba da ficha — o paciente e a nutricionista veem
 * o mesmo acompanhamento.
 */
export const saudePacienteResponseSchema = z.object({
  registros: z.array(registroSaudeSchema),
  evolucaoPeso: z.array(pontoEvolucaoPesoSchema),
  resumo: resumoEvolucaoPesoSchema,
  documentos: z.array(documentoPacienteSchema),
  /** Meta de peso combinada na ficha, quando existe (só referência). */
  metaPesoKg: z.number().nullable(),
});

export type SaudePacienteResponse = z.infer<
  typeof saudePacienteResponseSchema
>;

export const registroSaudeResponseSchema = z.object({
  registro: registroSaudeSchema,
});

export type RegistroSaudeResponse = z.infer<
  typeof registroSaudeResponseSchema
>;

export const documentoPacienteResponseSchema = z.object({
  documento: documentoPacienteSchema,
});

export type DocumentoPacienteResponse = z.infer<
  typeof documentoPacienteResponseSchema
>;
