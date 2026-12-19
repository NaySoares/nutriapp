import { describe, expect, it } from "vitest";

import {
  decidirEnvioNotificacao,
  dentroDoSilencio,
  somarDiasData,
} from "./regras.js";
import {
  PREFERENCIAS_NOTIFICACAO_PADRAO,
  preferenciasNotificacaoPacienteSchema,
  registrarDispositivoPacienteInputSchema,
} from "./schemas.js";

describe("horário de silêncio", () => {
  const prefs = PREFERENCIAS_NOTIFICACAO_PADRAO; // 22:00–07:00

  it("cobre a noite virando a meia-noite, início inclusivo e fim exclusivo", () => {
    expect(dentroDoSilencio(prefs, "21:59")).toBe(false);
    expect(dentroDoSilencio(prefs, "22:00")).toBe(true);
    expect(dentroDoSilencio(prefs, "23:30")).toBe(true);
    expect(dentroDoSilencio(prefs, "00:00")).toBe(true);
    expect(dentroDoSilencio(prefs, "06:59")).toBe(true);
    expect(dentroDoSilencio(prefs, "07:00")).toBe(false);
    expect(dentroDoSilencio(prefs, "12:00")).toBe(false);
  });

  it("intervalo no mesmo dia e silêncio desligado", () => {
    const almoco = {
      silencioAtivo: true,
      silencioInicio: "12:00",
      silencioFim: "13:00",
    };
    expect(dentroDoSilencio(almoco, "12:30")).toBe(true);
    expect(dentroDoSilencio(almoco, "13:00")).toBe(false);
    expect(
      dentroDoSilencio({ ...almoco, silencioAtivo: false }, "12:30"),
    ).toBe(false);
  });
});

describe("decisão de envio por tipo", () => {
  it("tipo desligado segura mesmo fora do silêncio", () => {
    const prefs = { ...PREFERENCIAS_NOTIFICACAO_PADRAO, metas: false };
    expect(decidirEnvioNotificacao(prefs, "metas", "19:00")).toEqual({
      enviar: false,
      motivo: "tipo_desligado",
    });
    expect(decidirEnvioNotificacao(prefs, "consulta", "19:00")).toEqual({
      enviar: true,
    });
  });

  it("silêncio segura qualquer tipo, inclusive mensagens", () => {
    expect(
      decidirEnvioNotificacao(
        PREFERENCIAS_NOTIFICACAO_PADRAO,
        "mensagens",
        "23:00",
      ),
    ).toEqual({ enviar: false, motivo: "silencio" });
  });
});

describe("schemas", () => {
  it("padrão é válido e silêncio com início igual ao fim é recusado", () => {
    expect(
      preferenciasNotificacaoPacienteSchema.safeParse(
        PREFERENCIAS_NOTIFICACAO_PADRAO,
      ).success,
    ).toBe(true);
    expect(
      preferenciasNotificacaoPacienteSchema.safeParse({
        ...PREFERENCIAS_NOTIFICACAO_PADRAO,
        silencioFim: "22:00",
      }).success,
    ).toBe(false);
    // Desligado, início igual ao fim não impede salvar o resto.
    expect(
      preferenciasNotificacaoPacienteSchema.safeParse({
        ...PREFERENCIAS_NOTIFICACAO_PADRAO,
        silencioAtivo: false,
        silencioFim: "22:00",
      }).success,
    ).toBe(true);
  });

  it("horário fora de HH:MM é recusado", () => {
    expect(
      preferenciasNotificacaoPacienteSchema.safeParse({
        ...PREFERENCIAS_NOTIFICACAO_PADRAO,
        horarioMetas: "25:00",
      }).success,
    ).toBe(false);
  });

  it("só token de push do Expo registra aparelho", () => {
    expect(
      registrarDispositivoPacienteInputSchema.safeParse({
        token: "ExponentPushToken[abc123_-XYZ]",
        plataforma: "android",
      }).success,
    ).toBe(true);
    expect(
      registrarDispositivoPacienteInputSchema.safeParse({
        token: "token-qualquer",
        plataforma: "android",
      }).success,
    ).toBe(false);
    expect(
      registrarDispositivoPacienteInputSchema.safeParse({
        token: "ExponentPushToken[abc]",
        plataforma: "web",
      }).success,
    ).toBe(false);
  });
});

describe("somarDiasData", () => {
  it("vira mês e ano sem fuso", () => {
    expect(somarDiasData("2026-12-19", 1)).toBe("2026-12-20");
    expect(somarDiasData("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDiasData("2026-03-01", -1)).toBe("2026-02-28");
  });
});
