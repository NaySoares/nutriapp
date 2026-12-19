import { describe, expect, it } from "vitest";
import {
  horariosLivresDoDia,
  marcarConsultaPacienteInputSchema,
} from "./schemas.js";

// 2026-12-21 é segunda-feira; 2026-12-20 é domingo.
const EXPEDIENTE = {
  horaInicioExpediente: "08:00",
  horaFimExpediente: "12:00",
  diasAtendimento: [1, 2, 3, 4, 5],
  intervaloEntreConsultasMin: 10,
};

describe("horariosLivresDoDia", () => {
  it("enumera os inícios livres do expediente na grade de 15 minutos", () => {
    const resultado = horariosLivresDoDia({
      data: "2026-12-21",
      duracaoMin: 45,
      expediente: EXPEDIENTE,
      agendamentos: [],
    });
    expect(resultado.diaAtendimento).toBe(true);
    expect(resultado.horarios[0]).toBe("08:00");
    // Último início termina até o fim do expediente (11:15 + 45 = 12:00).
    expect(resultado.horarios.at(-1)).toBe("11:15");
    expect(resultado.horarios).toContain("09:30");
  });

  it("dia fora dos dias de atendimento não oferece horário", () => {
    const resultado = horariosLivresDoDia({
      data: "2026-12-20",
      duracaoMin: 45,
      expediente: EXPEDIENTE,
      agendamentos: [],
    });
    expect(resultado).toEqual({ diaAtendimento: false, horarios: [] });
  });

  it("respeita consulta existente e o intervalo entre consultas", () => {
    const resultado = horariosLivresDoDia({
      data: "2026-12-21",
      duracaoMin: 45,
      expediente: EXPEDIENTE,
      agendamentos: [{ horario: "09:00", duracao: 45, status: "confirmada" }],
    });
    // 08:00 termina 08:45, antes do intervalo (09:00 - 10min = 08:50): livre.
    expect(resultado.horarios).toContain("08:00");
    // 08:15 terminaria 09:00 invadindo o intervalo anterior.
    expect(resultado.horarios).not.toContain("08:15");
    expect(resultado.horarios).not.toContain("09:00");
    // Consulta termina 09:45 + 10min de intervalo = 09:55; grade: 10:00.
    expect(resultado.horarios).not.toContain("09:45");
    expect(resultado.horarios).toContain("10:00");
  });

  it("consulta cancelada não bloqueia o horário", () => {
    const resultado = horariosLivresDoDia({
      data: "2026-12-21",
      duracaoMin: 45,
      expediente: EXPEDIENTE,
      agendamentos: [{ horario: "09:00", duracao: 45, status: "cancelada" }],
    });
    expect(resultado.horarios).toContain("09:00");
  });

  it("aPartirDeHorario aplica a antecedência mínima de hoje", () => {
    const resultado = horariosLivresDoDia({
      data: "2026-12-21",
      duracaoMin: 45,
      expediente: EXPEDIENTE,
      agendamentos: [],
      aPartirDeHorario: "10:07",
    });
    expect(resultado.horarios[0]).toBe("10:15");
  });
});

describe("marcarConsultaPacienteInputSchema", () => {
  it("aceita tipo e local que o paciente pode escolher", () => {
    const resultado = marcarConsultaPacienteInputSchema.safeParse({
      data: "2026-12-21",
      horario: "09:00",
      tipoConsulta: "consulta_de_retorno",
      local: "online",
      observacao: "Quero rever o plano",
    });
    expect(resultado.success).toBe(true);
  });

  it("recusa hospital (quem agenda é a nutricionista) e data inválida", () => {
    expect(
      marcarConsultaPacienteInputSchema.safeParse({
        data: "2026-12-21",
        horario: "09:00",
        tipoConsulta: "consulta_de_retorno",
        local: "hospital",
      }).success,
    ).toBe(false);
    expect(
      marcarConsultaPacienteInputSchema.safeParse({
        data: "2026-02-30",
        horario: "09:00",
        tipoConsulta: "consulta_de_retorno",
        local: "online",
      }).success,
    ).toBe(false);
  });
});
