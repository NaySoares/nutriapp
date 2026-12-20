import { z } from "zod";
import { autorMensagemSchema } from "../mensagens/schemas.js";

/**
 * Resumo rápido do aplicativo do paciente para a nutricionista
 * (`GET /patients/:id/resumo-app`), mostrado no modal do paciente na
 * listagem: diário, metas, saúde e mensagens num relance, sem abrir
 * a ficha. Só números reais derivados na leitura das mesmas fontes
 * das abas da ficha — estado vazio é zero/null declarado, nunca
 * número inventado.
 *
 * Somente leitura de verdade: montar o resumo NÃO marca mensagens
 * como lidas (abrir a caixa na aba Mensagens é que marca) e não
 * traz o texto de nenhuma mensagem, só contagem, data e autor da
 * última.
 */

const dataSchema = z.string().date();
const contagemSchema = z.number().int().min(0);

export const resumoAppPacienteSchema = z.object({
  /** Hoje no fuso das Configurações da nutricionista (AAAA-MM-DD). */
  dataReferencia: dataSchema,
  diario: z.object({
    /** Refeições registradas hoje no aplicativo. */
    registrosHoje: contagemSchema,
    /** Energia somada dos registros de hoje (itens sem dados fora). */
    energiaKcalHoje: z.number().min(0),
    /** Dia do registro mais recente do diário; null sem registro. */
    ultimaData: dataSchema.nullable(),
  }),
  metas: z.object({
    /** Metas ativas do conjunto do paciente. */
    total: contagemSchema,
    /** Alcançadas no período (inclui consulta mantida, como no app). */
    alcancadas: contagemSchema,
    /** Em andamento no período, ainda sem alcançar o alvo. */
    emAndamento: contagemSchema,
  }),
  saude: z.object({
    /** Último peso conhecido (anotação do paciente ou consulta). */
    ultimoPesoKg: z.number().nullable(),
    ultimaDataPeso: dataSchema.nullable(),
    /** Dia da anotação de saúde mais recente do paciente. */
    ultimaAnotacaoData: dataSchema.nullable(),
    /** Exames/documentos enviados pelo paciente. */
    totalDocumentos: contagemSchema,
  }),
  mensagens: z.object({
    /** Mensagens do paciente ainda não lidas pela nutricionista. */
    naoLidas: contagemSchema,
    total: contagemSchema,
    ultimaEm: z.string().datetime({ offset: true }).nullable(),
    ultimoAutor: autorMensagemSchema.nullable(),
  }),
});

export type ResumoAppPaciente = z.infer<typeof resumoAppPacienteSchema>;

export const resumoAppPacienteResponseSchema = z.object({
  resumo: resumoAppPacienteSchema,
});

export type ResumoAppPacienteResponse = z.infer<
  typeof resumoAppPacienteResponseSchema
>;
