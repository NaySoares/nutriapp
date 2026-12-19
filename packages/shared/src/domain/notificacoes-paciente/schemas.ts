import { z } from "zod";

/**
 * Contratos das notificações do paciente no aplicativo (pacote 10 —
 * ver docs/decisoes.md): preferências por tipo de aviso, horário de
 * silêncio e registro do aparelho para push (token do Expo).
 *
 * Os tipos espelham as superfícies do aplicativo: lembrete de
 * consulta (agenda, pacote 8), lembrete de refeição (diário, pacote
 * 5), lembrete de metas (pacote 6) e mensagem nova da nutricionista
 * (caixa de correios, pacote 9). Desligar um tipo nunca apaga dado
 * nenhum — só para o aviso daquele tipo.
 */

export const TIPOS_NOTIFICACAO_PACIENTE = [
  "consulta",
  "refeicao",
  "metas",
  "mensagens",
] as const;
export type TipoNotificacaoPaciente =
  (typeof TIPOS_NOTIFICACAO_PACIENTE)[number];
export const tipoNotificacaoPacienteSchema = z.enum(
  TIPOS_NOTIFICACAO_PACIENTE,
);

/** Horário do dia em HH:MM (24h), como o horário da agenda. */
export const horarioNotificacaoSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o horário no formato HH:MM.");

export const preferenciasNotificacaoPacienteSchema = z
  .object({
    consulta: z.boolean(),
    refeicao: z.boolean(),
    metas: z.boolean(),
    mensagens: z.boolean(),
    /** Horário de silêncio: nenhum aviso sai dentro dele. */
    silencioAtivo: z.boolean(),
    silencioInicio: horarioNotificacaoSchema,
    silencioFim: horarioNotificacaoSchema,
    /** Hora do lembrete diário de registrar a refeição. */
    horarioRefeicao: horarioNotificacaoSchema,
    /** Hora do lembrete diário de anotar as metas. */
    horarioMetas: horarioNotificacaoSchema,
  })
  .superRefine((prefs, ctx) => {
    if (prefs.silencioAtivo && prefs.silencioInicio === prefs.silencioFim) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["silencioFim"],
        message:
          "O horário de silêncio precisa começar e terminar em horas diferentes.",
      });
    }
  });
export type PreferenciasNotificacaoPaciente = z.infer<
  typeof preferenciasNotificacaoPacienteSchema
>;

/**
 * Padrão de quem nunca abriu a tela de avisos: todos os tipos ligados
 * (o paciente só recebe depois de ativar os avisos no aparelho e
 * aceitar a permissão do sistema) e silêncio das 22h às 7h, para
 * nenhum lembrete acordar ninguém.
 */
export const PREFERENCIAS_NOTIFICACAO_PADRAO: PreferenciasNotificacaoPaciente =
  {
    consulta: true,
    refeicao: true,
    metas: true,
    mensagens: true,
    silencioAtivo: true,
    silencioInicio: "22:00",
    silencioFim: "07:00",
    horarioRefeicao: "12:00",
    horarioMetas: "19:00",
  };

export const preferenciasNotificacaoPacienteInputSchema =
  preferenciasNotificacaoPacienteSchema;

/**
 * Resposta das preferências: o token do aparelho nunca volta para a
 * tela — só quantos aparelhos estão registrados e em quais
 * plataformas, para o paciente saber se este aparelho já recebe.
 */
export const notificacoesPacienteResponseSchema = z.object({
  preferencias: preferenciasNotificacaoPacienteSchema,
  dispositivos: z.object({
    total: z.number().int().nonnegative(),
    plataformas: z.array(z.enum(["ios", "android"])),
  }),
});
export type NotificacoesPacienteResponse = z.infer<
  typeof notificacoesPacienteResponseSchema
>;

/**
 * Token de push do Expo (`ExponentPushToken[...]`). Outro formato é
 * recusado na entrada: token que não é do Expo nunca receberia aviso
 * e só viraria lixo no banco.
 */
export const tokenPushExpoSchema = z
  .string()
  .trim()
  .regex(
    /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/,
    "Este aparelho não gerou um registro de avisos válido.",
  );

export const registrarDispositivoPacienteInputSchema = z.object({
  token: tokenPushExpoSchema,
  plataforma: z.enum(["ios", "android"]),
});
export type RegistrarDispositivoPacienteInput = z.infer<
  typeof registrarDispositivoPacienteInputSchema
>;

export const removerDispositivoPacienteInputSchema = z.object({
  token: tokenPushExpoSchema,
});
export type RemoverDispositivoPacienteInput = z.infer<
  typeof removerDispositivoPacienteInputSchema
>;
