// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { AppointmentRecord } from "@salgaapp/shared";
import { TrilhaDia, estadosDaTrilha } from "./trilha-dia";

function agendamento(
  overrides: Partial<AppointmentRecord> & { id: string },
): AppointmentRecord {
  return {
    nutricionistaId: "nutri-1",
    pacienteId: "paciente-1",
    pacienteNome: "Paciente Exemplo",
    data: "2026-12-16",
    horario: "09:00",
    duracao: 50,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: new Date(),
    atualizadoEm: new Date(),
    ...overrides,
  };
}

// 16/12/2026 às 11:00 no fuso das Configurações (America/Sao_Paulo, UTC-3).
const AGORA_11H = new Date("2026-12-16T14:00:00Z");
const HOJE = "2026-12-16";

function estadosDosBotoes() {
  return screen
    .getAllByRole("button")
    .map((botao) => botao.getAttribute("data-estado"));
}

describe("TrilhaDia — regra de cores", () => {
  it("exemplo do usuário: 2 atendidos verdes, o próximo amarelo e o seguinte cinza", () => {
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={AGORA_11H}
        onSelectAppointment={() => {}}
        appointments={[
          agendamento({ id: "1", pacienteNome: "Ana Alves", horario: "08:00", status: "concluida" }),
          agendamento({ id: "2", pacienteNome: "Bruno Braga", horario: "09:30", status: "concluida" }),
          agendamento({ id: "3", pacienteNome: "Carla Costa", horario: "11:30", status: "confirmada" }),
          agendamento({ id: "4", pacienteNome: "Daniel Dias", horario: "14:00", status: "confirmada" }),
        ]}
      />,
    );

    expect(estadosDosBotoes()).toEqual(["verde", "verde", "amarelo", "cinza"]);
    // Avatar com iniciais, nome e status embaixo de cada parte.
    expect(screen.getByText("AA")).toBeInTheDocument();
    expect(screen.getByText("Carla Costa")).toBeInTheDocument();
    expect(screen.getAllByText("Concluída")).toHaveLength(2);
    expect(screen.getAllByText("Confirmada")).toHaveLength(2);
  });

  it("agora dentro de um atendimento: ele é o amarelo e o próximo fica cinza", () => {
    // 10:15 no fuso do consultório.
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={new Date("2026-12-16T13:15:00Z")}
        onSelectAppointment={() => {}}
        appointments={[
          // Pendente com fim já passado: verde mesmo sem marcar concluída.
          agendamento({ id: "1", horario: "09:00", status: "confirmada" }),
          agendamento({ id: "2", horario: "10:00", status: "aguardando_confirmacao" }),
          agendamento({ id: "3", horario: "11:00", status: "confirmada" }),
        ]}
      />,
    );

    expect(estadosDosBotoes()).toEqual(["verde", "amarelo", "cinza"]);
    expect(screen.getByText("Aguardando confirmação")).toBeInTheDocument();
  });

  it("falta e cancelada ficam cinza e não consomem o amarelo do próximo", () => {
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={AGORA_11H}
        onSelectAppointment={() => {}}
        appointments={[
          agendamento({ id: "1", horario: "08:00", status: "falta" }),
          agendamento({ id: "2", horario: "09:00", status: "cancelada" }),
          agendamento({ id: "3", horario: "13:00", status: "confirmada" }),
          // Concluída marcada antes da hora continua verde.
          agendamento({ id: "4", horario: "15:00", status: "concluida" }),
          agendamento({ id: "5", horario: "16:00", status: "confirmada" }),
        ]}
      />,
    );

    expect(estadosDosBotoes()).toEqual([
      "cinza",
      "cinza",
      "amarelo",
      "verde",
      "cinza",
    ]);
  });

  it("dia passado: pendentes verdes, falta/cancelada cinza, nenhum amarelo", () => {
    const lista = [
      agendamento({ id: "1", horario: "08:00", status: "confirmada" }),
      agendamento({ id: "2", horario: "09:00", status: "aguardando_confirmacao" }),
      agendamento({ id: "3", horario: "10:00", status: "falta" }),
      agendamento({ id: "4", horario: "11:00", status: "cancelada" }),
      agendamento({ id: "5", horario: "12:00", status: "concluida" }),
    ];
    expect(estadosDaTrilha(lista, "2026-12-15", HOJE, "11:00")).toEqual([
      "verde",
      "verde",
      "cinza",
      "cinza",
      "verde",
    ]);
  });

  it("dia futuro: primeira pendente amarela, seguintes cinza, concluída verde", () => {
    const lista = [
      agendamento({ id: "1", horario: "08:00", status: "cancelada" }),
      agendamento({ id: "2", horario: "09:00", status: "confirmada" }),
      agendamento({ id: "3", horario: "10:00", status: "concluida" }),
      agendamento({ id: "4", horario: "11:00", status: "confirmada" }),
    ];
    expect(estadosDaTrilha(lista, "2026-12-17", HOJE, "11:00")).toEqual([
      "cinza",
      "amarelo",
      "verde",
      "cinza",
    ]);
  });

  it("usa o fuso das Configurações para hoje/agora, não o UTC do relógio", () => {
    // 02:30 UTC de 16/12 ainda é 23:30 de 15/12 em America/Sao_Paulo:
    // o atendimento das 23:00 (50 min) está acontecendo — amarelo.
    // Se usasse UTC, o dia 15 já seria passado e ele ficaria verde.
    render(
      <TrilhaDia
        selectedDate="2026-12-15"
        timezone="America/Sao_Paulo"
        agora={new Date("2026-12-16T02:30:00Z")}
        onSelectAppointment={() => {}}
        appointments={[
          agendamento({ id: "1", data: "2026-12-15", horario: "23:00", status: "confirmada" }),
        ]}
      />,
    );

    expect(estadosDosBotoes()).toEqual(["amarelo"]);
  });
});

describe("TrilhaDia — apresentação", () => {
  it("dia sem agendamentos mostra a trilha vazia, sem partes", () => {
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={AGORA_11H}
        appointments={[]}
        onSelectAppointment={() => {}}
      />,
    );

    expect(screen.getByText("Trilha do dia")).toBeInTheDocument();
    expect(
      screen.getByText("Nenhum agendamento neste dia."),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("com filtros ativos, o vazio avisa que é com os filtros atuais", () => {
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={AGORA_11H}
        appointments={[]}
        hasFilters
        onSelectAppointment={() => {}}
      />,
    );

    expect(
      screen.getByText("Nenhum agendamento neste dia com os filtros atuais."),
    ).toBeInTheDocument();
  });

  it("clicar numa parte abre o agendamento correspondente", () => {
    const onSelect = vi.fn();
    const alvo = agendamento({
      id: "alvo",
      pacienteNome: "Carla Costa",
      horario: "11:30",
    });
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={AGORA_11H}
        appointments={[alvo]}
        onSelectAppointment={onSelect}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Carla Costa, 11:30, Confirmada/ }),
    );
    expect(onSelect).toHaveBeenCalledWith(alvo);
  });

  it("muitos agendamentos: todas as partes renderizam com largura mínima (rolagem horizontal)", () => {
    const muitos = Array.from({ length: 12 }, (_, i) =>
      agendamento({
        id: `id-${i}`,
        pacienteNome: `Paciente ${i + 1}`,
        horario: `${String(7 + i).padStart(2, "0")}:00`,
      }),
    );
    render(
      <TrilhaDia
        selectedDate={HOJE}
        agora={AGORA_11H}
        appointments={muitos}
        onSelectAppointment={() => {}}
      />,
    );

    const botoes = screen.getAllByRole("button");
    expect(botoes).toHaveLength(12);
    for (const botao of botoes) {
      expect(botao.className).toContain("min-w-[96px]");
      expect(botao.className).toContain("flex-1");
    }
    expect(botoes[0]!.parentElement!.className).toContain("overflow-x-auto");
  });
});
