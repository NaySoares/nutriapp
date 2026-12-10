import { z } from "zod";
import { PATIENT_STATUS } from "./constants.js";

export const sexSchema = z.enum(["M", "F"]);

export const patientStatusSchema = z.enum([
  PATIENT_STATUS.ATIVO,
  PATIENT_STATUS.INATIVO,
  PATIENT_STATUS.RETORNO_PENDENTE,
]);

export const dateSchema = z
  .string()
  .regex(/^\d{2}\/\d{2}\/\d{4}$/, "Use o formato DD/MM/AAAA.")
  .refine((value) => {
    const [day, month, year] = value.split("/").map(Number);

    if (!year || !month || !day) {
      return "Use o formato DD/MM/AAAA.";
    }

    const date = new Date(year, month - 1, day);

    return (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    );
  }, "Informe uma data válida.");

export const patientCreateSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(120),
  cpf: z.string().trim().optional(),
  dataNascimento: dateSchema,
  sexo: sexSchema,
  contato: z.string().trim().min(1, "Informe o contato.").max(120),
  email: z.string().email("Informe um email válido.").optional(),
  telefone: z.string().max(20).optional(),
  status: patientStatusSchema,
  // Cadastro exibido na ficha (Dados pessoais da aba Anamnese e
  // "Objetivo atual" do cabeçalho): colunas de `pacientes`, opcionais
  // no cadastro e editáveis na ficha.
  profissao: z.string().trim().max(120).optional(),
  objetivo: z.string().trim().max(120).optional(),
  /**
   * Meta de peso do paciente. `metaPesoData` é a data-alvo em AAAA-MM-DD,
   * guardada como texto (mesma convenção de `dataNascimento`, que usa
   * DD/MM/AAAA). A meta vive no paciente, não na medição, porque o
   * progresso é medido entre as medições do paciente.
   */
  metaPesoKg: z.number().min(2).max(500).optional(),
  metaPesoData: z.string().date().optional(),
});

export const patientUpdateSchema = patientCreateSchema
  .partial()
  .extend({
    // Na atualização, null limpa o campo (a API grava null na coluna);
    // no cadastro os campos continuam só opcionais.
    email: z.string().trim().email("Informe um email válido.").nullable().optional(),
    telefone: z.string().trim().max(20).nullable().optional(),
    profissao: z.string().trim().max(120).nullable().optional(),
    objetivo: z.string().trim().max(120).nullable().optional(),
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    { message: "Informe ao menos um campo para atualizar." }
  );

export const patientListQuerySchema = z.object({
  incluirArquivados: z
    .enum(["true", "false"])
    .optional()
    .default("false"),

  q: z
    .string()
    .trim()
    .optional(),

  page: z.coerce
    .number()
    .int()
    .min(1)
    .default(1),

  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50),
});

export const patientIdSchema = z.string().uuid();
