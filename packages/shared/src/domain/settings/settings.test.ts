import { describe, it, expect } from "vitest";
import {
  isForaDoExpediente,
  horasAteConsulta,
  formatarExpediente,
  proximosHorariosLivres,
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

  it("marcação pelo paciente nasce no padrão de antes: 2h e 60 dias", () => {
    expect(DEFAULT_SETTINGS.antecedenciaMarcacaoPacienteHoras).toBe(2);
    expect(DEFAULT_SETTINGS.horizonteMarcacaoPacienteDias).toBe(60);
  });

  it("antecedência de marcação aceita de 0 a 72 horas, só inteiras", () => {
    for (const horas of [0, 2, 72]) {
      expect(
        settingsUpdateSchema.safeParse({
          antecedenciaMarcacaoPacienteHoras: horas,
        }).success,
      ).toBe(true);
    }
    for (const horas of [-1, 73, 1.5]) {
      expect(
        settingsUpdateSchema.safeParse({
          antecedenciaMarcacaoPacienteHoras: horas,
        }).success,
      ).toBe(false);
    }
  });

  it("horizonte de marcação aceita de 7 a 180 dias, só inteiros", () => {
    for (const dias of [7, 60, 180]) {
      expect(
        settingsUpdateSchema.safeParse({
          horizonteMarcacaoPacienteDias: dias,
        }).success,
      ).toBe(true);
    }
    for (const dias of [6, 181, 30.5]) {
      expect(
        settingsUpdateSchema.safeParse({
          horizonteMarcacaoPacienteDias: dias,
        }).success,
      ).toBe(false);
    }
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

describe("proximosHorariosLivres", () => {
  // Expediente padrão das Configurações: seg–sex, 08:00–18:00, intervalo
  // de 10 min entre consultas. 2026-12-07 é segunda-feira.
  const expediente = { ...EXPEDIENTE, intervaloEntreConsultasMin: 10 };

  it("sem agendamentos, sugere a grade a partir do horário dado (45 min + 10 de intervalo, grade de 15)", () => {
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "08:00" },
        duracaoMin: 45,
        expediente,
        agendamentos: [],
      }),
    ).toEqual([
      { data: "2026-12-07", horario: "08:00" },
      { data: "2026-12-07", horario: "09:00" },
      { data: "2026-12-07", horario: "10:00" },
    ]);
  });

  it("arredonda o ponto de partida para a grade de 15 minutos", () => {
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "14:07" },
        duracaoMin: 45,
        expediente,
        agendamentos: [],
      })[0],
    ).toEqual({ data: "2026-12-07", horario: "14:15" });
  });

  it("pula agendamento existente respeitando duração e intervalo depois dele", () => {
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "08:00" },
        duracaoMin: 45,
        expediente,
        agendamentos: [
          { data: "2026-12-07", horario: "09:00", duracao: 45, status: "confirmada" },
        ],
      }),
    ).toEqual([
      { data: "2026-12-07", horario: "08:00" },
      // 09:00–09:45 ocupado; 09:45 + 10 min de intervalo, na grade: 10:00.
      { data: "2026-12-07", horario: "10:00" },
      { data: "2026-12-07", horario: "11:00" },
    ]);
  });

  it("não sugere horário que invade o intervalo antes do próximo agendamento", () => {
    // Candidato às 08:15 terminaria 09:00, sem os 10 min de intervalo
    // antes da consulta das 09:00 — pula para depois dela.
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "08:15" },
        duracaoMin: 45,
        expediente,
        agendamentos: [
          { data: "2026-12-07", horario: "09:00", duracao: 45, status: "confirmada" },
        ],
      })[0],
    ).toEqual({ data: "2026-12-07", horario: "10:00" });
  });

  it("agendamento cancelado não bloqueia (mesmo critério do conflito da API)", () => {
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "09:00" },
        duracaoMin: 45,
        expediente,
        agendamentos: [
          { data: "2026-12-07", horario: "09:00", duracao: 45, status: "cancelada" },
        ],
      })[0],
    ).toEqual({ data: "2026-12-07", horario: "09:00" });
  });

  it("pula dias fora dos dias de atendimento (sábado e domingo)", () => {
    // 2026-12-05 é sábado; o próximo dia de atendimento é segunda, 07/12.
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-05", horario: "08:00" },
        duracaoMin: 45,
        expediente,
        agendamentos: [],
      })[0],
    ).toEqual({ data: "2026-12-07", horario: "08:00" });
  });

  it("não sugere consulta terminando depois do fim do expediente; continua no dia seguinte", () => {
    // Sexta 17:30 + 45 min passaria das 18:00; próxima é segunda 08:00.
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-11", horario: "17:30" },
        duracaoMin: 45,
        expediente,
        agendamentos: [],
      })[0],
    ).toEqual({ data: "2026-12-14", horario: "08:00" });
  });

  it("respeita expediente e dias configurados diferentes do padrão", () => {
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-05", horario: "07:00" },
        duracaoMin: 60,
        expediente: {
          horaInicioExpediente: "09:00",
          horaFimExpediente: "12:00",
          diasAtendimento: [6],
          intervaloEntreConsultasMin: 0,
        },
        agendamentos: [],
      }),
    ).toEqual([
      { data: "2026-12-05", horario: "09:00" },
      { data: "2026-12-05", horario: "10:00" },
      { data: "2026-12-05", horario: "11:00" },
    ]);
  });

  it("sem horário livre no horizonte, devolve lista vazia", () => {
    const cheio = Array.from({ length: 30 }, (_, i) => {
      const data = new Date(Date.UTC(2026, 11, 7 + i)).toISOString().slice(0, 10);
      return { data, horario: "08:00", duracao: 600, status: "confirmada" };
    });
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "08:00" },
        duracaoMin: 45,
        expediente,
        agendamentos: cheio,
      }),
    ).toEqual([]);
  });

  it("horizonte curto devolve só os horários que existem", () => {
    expect(
      proximosHorariosLivres({
        aPartirDe: { data: "2026-12-07", horario: "17:00" },
        duracaoMin: 45,
        expediente,
        agendamentos: [],
        horizonteDias: 1,
      }),
    ).toEqual([{ data: "2026-12-07", horario: "17:00" }]);
  });
});
