import { z } from "zod";

/**
 * Contratos das mensagens paciente–nutricionista (pacote 9 — ver
 * docs/decisoes.md). Caixa de correios, não conversa em tempo real:
 * o paciente escreve no aplicativo (`GET/POST /paciente/mensagens`) e
 * a nutricionista lê e responde na ficha
 * (`GET/POST /patients/:id/mensagens`). Sem assunto, sem anexo e sem
 * edição/exclusão nesta versão — a mensagem enviada fica no
 * histórico dos dois lados.
 *
 * `lidaEm` é quando quem recebeu abriu a caixa (a listagem marca as
 * mensagens do outro lado como lidas). `naoLidas` conta as mensagens
 * do outro lado ainda não lidas, para o selo de novidade.
 */

/** Teto do texto de uma mensagem (caixa de correios, não documento). */
export const MENSAGEM_TEXTO_MAX = 2000;

/** Quantas mensagens a caixa devolve por vez (as mais recentes). */
export const MENSAGENS_LIMITE_LISTA = 100;

export const AUTORES_MENSAGEM = ["paciente", "nutricionista"] as const;
export const autorMensagemSchema = z.enum(AUTORES_MENSAGEM);
export type AutorMensagem = z.infer<typeof autorMensagemSchema>;

export const mensagemPacienteIdSchema = z.string().uuid();

export const mensagemInputSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(1, "Escreva a mensagem antes de enviar.")
    .max(
      MENSAGEM_TEXTO_MAX,
      `A mensagem pode ter no máximo ${MENSAGEM_TEXTO_MAX} caracteres.`,
    ),
});
export type MensagemInput = z.infer<typeof mensagemInputSchema>;

export const mensagemPacienteSchema = z.object({
  id: mensagemPacienteIdSchema,
  autor: autorMensagemSchema,
  texto: z.string(),
  /** Quando quem recebeu leu; null = ainda não lida pelo outro lado. */
  lidaEm: z.string().datetime().nullable(),
  criadoEm: z.string().datetime(),
});
export type MensagemPaciente = z.infer<typeof mensagemPacienteSchema>;

/**
 * Caixa de correios de um lado: histórico em ordem cronológica (a
 * mais antiga primeiro, como uma conversa lida de cima para baixo) e
 * quantas do outro lado ainda não foram lidas.
 */
export const mensagensResponseSchema = z.object({
  mensagens: z.array(mensagemPacienteSchema),
  naoLidas: z.number().int().min(0),
});
export type MensagensResponse = z.infer<typeof mensagensResponseSchema>;

/** Aviso de que a caixa não é canal de urgência (os dois lados). */
export const AVISO_MENSAGENS_NAO_URGENCIA =
  "Este espaço não é para urgências: as mensagens são lidas no ritmo do acompanhamento, sem resposta imediata. Em uma urgência de saúde, procure atendimento de emergência ou o canal que vocês já usam.";
