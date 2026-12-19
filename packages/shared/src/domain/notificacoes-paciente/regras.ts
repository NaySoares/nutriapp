import type {
  PreferenciasNotificacaoPaciente,
  TipoNotificacaoPaciente,
} from "./schemas.js";

/**
 * Regras puras dos avisos do paciente (pacote 10): horário de
 * silêncio (inclusive virando a meia-noite) e a decisão de enviar ou
 * segurar cada tipo. A API usa isto antes de qualquer push; o
 * aplicativo usa para avisar na tela quando um horário escolhido cai
 * dentro do silêncio. Uma fonte só, sem duplicar a conta.
 */

/** "HH:MM" → minutos desde a meia-noite. Horário inválido vira NaN. */
export function minutosDoHorario(horario: string): number {
  const [hora, minuto] = horario.split(":").map(Number);
  if (
    hora === undefined ||
    minuto === undefined ||
    Number.isNaN(hora) ||
    Number.isNaN(minuto)
  ) {
    return Number.NaN;
  }
  return hora * 60 + minuto;
}

/**
 * A hora local (HH:MM) está dentro do horário de silêncio?
 * Intervalo que vira a meia-noite (22:00–07:00) cobre a noite
 * inteira; o fim é exclusivo (às 7h em ponto o aviso já pode sair)
 * e o início é inclusivo (às 22h em ponto já silencia).
 */
export function dentroDoSilencio(
  preferencias: Pick<
    PreferenciasNotificacaoPaciente,
    "silencioAtivo" | "silencioInicio" | "silencioFim"
  >,
  horaLocal: string,
): boolean {
  if (!preferencias.silencioAtivo) return false;
  const agora = minutosDoHorario(horaLocal);
  const inicio = minutosDoHorario(preferencias.silencioInicio);
  const fim = minutosDoHorario(preferencias.silencioFim);
  if (Number.isNaN(agora) || Number.isNaN(inicio) || Number.isNaN(fim)) {
    return false;
  }
  if (inicio === fim) return false;
  return inicio < fim
    ? agora >= inicio && agora < fim
    : agora >= inicio || agora < fim;
}

export type DecisaoEnvioNotificacao =
  | { enviar: true }
  | { enviar: false; motivo: "tipo_desligado" | "silencio" };

/**
 * Pode enviar este tipo de aviso nesta hora local? Tipo desligado
 * segura sempre; silêncio segura qualquer tipo — inclusive mensagem
 * nova (a mensagem continua esperando na caixa de correios, pacote
 * 9; o aviso é que espera o silêncio acabar).
 */
export function decidirEnvioNotificacao(
  preferencias: PreferenciasNotificacaoPaciente,
  tipo: TipoNotificacaoPaciente,
  horaLocal: string,
): DecisaoEnvioNotificacao {
  if (!preferencias[tipo]) {
    return { enviar: false, motivo: "tipo_desligado" };
  }
  if (dentroDoSilencio(preferencias, horaLocal)) {
    return { enviar: false, motivo: "silencio" };
  }
  return { enviar: true };
}

/** Soma dias a uma data AAAA-MM-DD (sem fuso, como a data da agenda). */
export function somarDiasData(data: string, dias: number): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const base = new Date(Date.UTC(ano!, mes! - 1, dia!));
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}
