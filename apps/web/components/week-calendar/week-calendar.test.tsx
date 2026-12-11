// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WeekCalendar, type WeekCalendarItem } from "./week-calendar";

const WEEK = [
  "2026-12-06",
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
];

const WEEK_SEGUNDA = [
  "2026-12-07",
  "2026-12-08",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-12",
  "2026-12-13",
];

const appointments: WeekCalendarItem[] = [
  {
    id: "apt-1",
    data: "2026-12-09",
    horario: "09:30",
    pacienteNome: "Maria Silva",
    tipoConsulta: "primeira_consulta",
    status: "confirmada",
  },
  {
    id: "apt-2",
    data: "2026-12-09",
    horario: "14:00",
    pacienteNome: "João Santos",
    tipoConsulta: "consulta_de_retorno",
    status: "aguardando_confirmacao",
  },
  {
    id: "apt-3",
    data: "2026-12-07",
    horario: "10:00",
    pacienteNome: "Ana Souza",
    tipoConsulta: "acompanhamento",
    status: "concluida",
  },
];

function renderCalendar(props: Partial<Parameters<typeof WeekCalendar>[0]> = {}) {
  const onSelectDate = vi.fn();
  const onSelectAppointment = vi.fn();
  const onAddAppointment = vi.fn();
  render(
    <WeekCalendar
      weekDates={WEEK}
      selectedDate="2026-12-09"
      appointments={appointments}
      onSelectDate={onSelectDate}
      onSelectAppointment={onSelectAppointment}
      onAddAppointment={onAddAppointment}
      {...props}
    />,
  );
  return { onSelectDate, onSelectAppointment, onAddAppointment };
}

describe("WeekCalendar", () => {
  it("mostra a contagem de consultas por dia", () => {
    renderCalendar();
    expect(screen.getByText("2 consultas")).toBeInTheDocument();
    expect(screen.getByText("1 consulta")).toBeInTheDocument();
    expect(screen.getAllByText("0 consultas")).toHaveLength(5);
  });

  it("rotula cada coluna com o dia da semana da própria data (semana de segunda)", () => {
    // Semana de 07/12 (seg) a 13/12/2026 (dom): a primeira coluna é uma
    // segunda e tem que ser rotulada "Seg" — antes o rótulo vinha do
    // índice da coluna e a grade parecia começar no domingo.
    renderCalendar({ weekDates: WEEK_SEGUNDA });
    const rotulos = screen
      .getAllByText(/^(Dom|Seg|Ter|Qua|Qui|Sex|Sáb)$/)
      .map((elemento) => elemento.textContent);
    expect(rotulos).toEqual(["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"]);
  });

  it("renderiza o cartão da consulta com horário, paciente, tipo e status", () => {
    renderCalendar();
    expect(screen.getByText("09:30")).toBeInTheDocument();
    expect(screen.getByText("Maria Silva")).toBeInTheDocument();
    expect(screen.getByText("Primeira consulta")).toBeInTheDocument();
    expect(screen.getByText("Confirmada")).toBeInTheDocument();
    expect(screen.getByText("Aguardando confirmação")).toBeInTheDocument();
  });

  it("chama onSelectAppointment com a consulta ao clicar no cartão", () => {
    const { onSelectAppointment } = renderCalendar();
    fireEvent.click(screen.getByText("Maria Silva"));
    expect(onSelectAppointment).toHaveBeenCalledWith(appointments[0]);
  });

  it("chama onSelectDate ao clicar no cabeçalho do dia", () => {
    const { onSelectDate } = renderCalendar();
    // O cabeçalho do dia 7 contém o número 7 e a contagem "1 consulta".
    const dayHeader = screen.getByText("1 consulta").closest("button");
    expect(dayHeader).not.toBeNull();
    fireEvent.click(dayHeader!);
    expect(onSelectDate).toHaveBeenCalledWith("2026-12-07");
  });

  it("mostra o botão Adicionar em todos os dias quando onAddAppointment existe", () => {
    // Regressão: o botão só aparecia nos dias vazios e não dava para
    // agendar num dia que já tinha consulta — agora aparece também nos
    // dias com consultas (2 dias com + 5 vazios = 7 botões).
    renderCalendar();
    expect(screen.getAllByText("Adicionar")).toHaveLength(7);
  });

  it("chama onAddAppointment com a data ao clicar em Adicionar", () => {
    const { onAddAppointment } = renderCalendar();
    const addButtons = screen.getAllByText("Adicionar");
    fireEvent.click(addButtons[0]!.closest("button")!);
    expect(onAddAppointment).toHaveBeenCalledTimes(1);
    expect(onAddAppointment.mock.calls[0]![0]).toMatch(/^2026-12-/);
  });

  it("chama onAddAppointment com a data do dia mesmo quando o dia já tem consultas", () => {
    const { onAddAppointment } = renderCalendar();
    // Os botões seguem a ordem dos dias da semana: o dia 07/12 (segunda
    // coluna) tem 1 consulta e ainda assim tem o botão Adicionar.
    const addButtons = screen.getAllByText("Adicionar");
    fireEvent.click(addButtons[1]!.closest("button")!);
    expect(onAddAppointment).toHaveBeenCalledTimes(1);
    expect(onAddAppointment).toHaveBeenCalledWith("2026-12-07");
  });

  it("não mostra o botão Adicionar sem onAddAppointment", () => {
    renderCalendar({ onAddAppointment: undefined });
    expect(screen.queryByText("Adicionar")).not.toBeInTheDocument();
  });

  it("não renderiza nenhum cartão quando não há consultas", () => {
    renderCalendar({ appointments: [] });
    expect(screen.getAllByText("0 consultas")).toHaveLength(7);
    expect(screen.queryByText("Maria Silva")).not.toBeInTheDocument();
  });
});
