import { describe, it, expect } from "vitest";
import { isForaDoExpediente, horasAteConsulta } from "./helpers";
import { settingsUpdateSchema, settingsSchema } from "./schemas";
import { DEFAULT_SETTINGS } from "./constants";

const EXPEDIENTE = {
  horaInicioExpediente: "08:00",
  horaFimExpediente: "18:00",
  diasAtendimento: [1, 2, 3, 4, 5],
};

describe("isForaDoExpediente", () => {
  it("aceita segunda-feira 10:00 com 60 min dentro do expediente", () => {
    // 2026-12-07 é segunda-feira
    expect(isForaDoExpediente("2026-12-07", "10:00", 60, EXPEDIENTE)).toEqual({
      fora: false,
    });
  });

  it("rejeita antes do início do expediente", () => {
    expect(isForaDoExpediente("2026-12-07", "07:00", 60, EXPEDIENTE)).toEqual({
      fora: true,
      motivo: "fora do horário de expediente",
    });
  });

  it("rejeita quando o fim da consulta passa do expediente", () => {
    expect(isForaDoExpediente("2026-12-07", "17:30", 60, EXPEDIENTE)).toEqual({
      fora: true,
      motivo: "fora do horário de expediente",
    });
  });

  it("aceita consulta que termina exatamente no fim do expediente", () => {
    expect(isForaDoExpediente("2026-12-07", "17:00", 60, EXPEDIENTE)).toEqual({
      fora: false,
    });
  });

  it("rejeita sábado quando o nutricionista não atende aos sábados", () => {
    // 2026-12-05 é sábado
    expect(isForaDoExpediente("2026-12-05", "10:00", 60, EXPEDIENTE)).toEqual({
      fora: true,
      motivo: "fora dos dias de atendimento",
    });
  });

  it("aceita sábado quando está nos dias de atendimento", () => {
    expect(
      isForaDoExpediente("2026-12-05", "10:00", 60, {
        ...EXPEDIENTE,
        diasAtendimento: [1, 2, 3, 4, 5, 6],
      }),
    ).toEqual({ fora: false });
  });
});

describe("horasAteConsulta", () => {
  it("calcula as horas até a consulta a partir de um agora fixo", () => {
    const agora = new Date(2026, 11, 6, 15, 30, 0);
    expect(horasAteConsulta("2026-12-07", "15:30", agora)).toBeCloseTo(24, 6);
    expect(horasAteConsulta("2026-12-06", "16:30", agora)).toBeCloseTo(1, 6);
    expect(horasAteConsulta("2026-12-06", "10:00", agora)).toBeCloseTo(-5.5, 6);
  });
});

describe("settingsUpdateSchema", () => {
  it("aceita atualização parcial (só o valor da consulta)", () => {
    const parsed = settingsUpdateSchema.safeParse({ valorConsultaBase: 180 });
    expect(parsed.success).toBe(true);
  });

  it("aceita limpar o valor da consulta com null", () => {
    const parsed = settingsUpdateSchema.safeParse({ valorConsultaBase: null });
    expect(parsed.success).toBe(true);
  });

  it("rejeita objeto vazio", () => {
    expect(settingsUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("rejeita hora fora do formato HH:mm", () => {
    expect(
      settingsUpdateSchema.safeParse({ horaInicioExpediente: "8h" }).success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ horaInicioExpediente: "25:00" }).success,
    ).toBe(false);
  });

  it("rejeita valor de consulta negativo", () => {
    expect(
      settingsUpdateSchema.safeParse({ valorConsultaBase: -10 }).success,
    ).toBe(false);
  });

  it("rejeita dias de atendimento repetidos", () => {
    expect(
      settingsUpdateSchema.safeParse({ diasAtendimento: [1, 1, 2] }).success,
    ).toBe(false);
  });
});

describe("settingsSchema / DEFAULT_SETTINGS", () => {
  it("os padrões passam na validação da forma completa", () => {
    expect(settingsSchema.safeParse(DEFAULT_SETTINGS).success).toBe(true);
  });
});
