import { describe, it, expect } from "vitest";
import {
  isForaDoExpediente,
  horasAteConsulta,
  formatarExpediente,
} from "./helpers";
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

describe("formatarExpediente", () => {
  it("formata 8 horas (08:00–16:00)", () => {
    expect(formatarExpediente("08:00", "16:00")).toEqual({
      valido: true,
      texto: "8 horas de expediente",
    });
  });

  it("usa o singular para 1 hora", () => {
    expect(formatarExpediente("08:00", "09:00")).toEqual({
      valido: true,
      texto: "1 hora de expediente",
    });
  });

  it("combina horas e minutos (7h30)", () => {
    expect(formatarExpediente("08:00", "15:30")).toEqual({
      valido: true,
      texto: "7 horas e 30 minutos de expediente",
    });
  });

  it("formata só minutos (30 min)", () => {
    expect(formatarExpediente("08:00", "08:30")).toEqual({
      valido: true,
      texto: "30 minutos de expediente",
    });
  });

  it("usa o singular para 1 minuto", () => {
    expect(formatarExpediente("08:00", "08:01")).toEqual({
      valido: true,
      texto: "1 minuto de expediente",
    });
  });

  it("marca inválido quando o fim é igual ao início", () => {
    expect(formatarExpediente("08:00", "08:00")).toEqual({
      valido: false,
      texto: "Horário inválido: o fim precisa ser depois do início.",
    });
  });

  it("marca inválido quando o fim é antes do início", () => {
    expect(formatarExpediente("18:00", "08:00")).toEqual({
      valido: false,
      texto: "Horário inválido: o fim precisa ser depois do início.",
    });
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

describe("formas de pagamento", () => {
  it("rejeita boleto e transferência como forma aceita", () => {
    expect(
      settingsUpdateSchema.safeParse({ formasPagamento: ["pix", "boleto"] })
        .success,
    ).toBe(false);
    expect(
      settingsUpdateSchema.safeParse({ formasPagamento: ["transferencia"] })
        .success,
    ).toBe(false);
  });

  it("aceita as quatro formas restantes", () => {
    expect(
      settingsUpdateSchema.safeParse({
        formasPagamento: ["pix", "dinheiro", "cartao_credito", "cartao_debito"],
      }).success,
    ).toBe(true);
  });
});

describe("canal dos lembretes", () => {
  it("aceita apenas no sistema, apenas no e-mail e no e-mail e sistema", () => {
    for (const canal of ["sistema", "email", "ambos"]) {
      expect(
        settingsUpdateSchema.safeParse({
          lembretes: {
            consulta: { ativo: true, canal, antecedenciaHoras: 24 },
            retorno: { ativo: true, canal, antecedenciaHoras: 24 },
            fechamentoMes: { ativo: true, canal },
          },
        }).success,
      ).toBe(true);
    }
  });
});
