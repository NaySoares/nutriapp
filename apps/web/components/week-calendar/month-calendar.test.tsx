// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MonthCalendar } from "./month-calendar";
import { type WeekCalendarItem } from "./week-calendar";

const WEEKS = [
  [
    "2026-11-29",
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
  ],
  [
    "2026-12-06",
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-12",
  ],
];

const WEEKDAY_HEADERS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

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
    data: "2026-12-06",
    horario: "10:00",
    pacienteNome: "Ana Souza",
    tipoConsulta: "acompanhamento",
    status: "concluida",
  },
];

function renderCalendar(props: Partial<Parameters<typeof MonthCalendar>[0]> = {}) {
  const onSelectDate = vi.fn();
  render(
    <MonthCalendar
      monthWeeks={WEEKS}
      displayedMonth="2026-12"
      today="2026-12-09"
      selectedDate="2026-12-09"
      weekdayHeaders={WEEKDAY_HEADERS}
      appointments={appointments}
      onSelectDate={onSelectDate}
      {...props}
    />,
  );
  return { onSelectDate };
}

describe("MonthCalendar", () => {
  it("mostra o cabeçalho dos dias da semana", () => {
    renderCalendar();

    for (const label of WEEKDAY_HEADERS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("mostra a contagem de consultas por dia", () => {
    renderCalendar();

    expect(screen.getByText("2 consultas")).toBeInTheDocument();
    expect(screen.getByText("1 consulta")).toBeInTheDocument();
  });

  it("marca o dia atual com aria-current", () => {
    renderCalendar();

    const todayButton = screen.getByRole("button", {
      name: /9 de dezembro de 2026, 2 consultas/,
    });
    expect(todayButton).toHaveAttribute("aria-current", "date");
  });

  it("mostra os dias fora do mês e permite clicar neles", () => {
    const { onSelectDate } = renderCalendar();

    const outsideDay = screen.getByRole("button", {
      name: /29 de novembro de 2026, 0 consultas/,
    });
    fireEvent.click(outsideDay);
    expect(onSelectDate).toHaveBeenCalledWith("2026-11-29");
  });

  it("chama onSelectDate com o dia clicado", () => {
    const { onSelectDate } = renderCalendar();

    fireEvent.click(
      screen.getByRole("button", {
        name: /7 de dezembro de 2026, 0 consultas/,
      }),
    );
    expect(onSelectDate).toHaveBeenCalledWith("2026-12-07");
  });

  it("não renderiza nada antes da montagem (grade vazia)", () => {
    const { container } = render(
      <MonthCalendar
        monthWeeks={[]}
        displayedMonth={null}
        today={null}
        selectedDate=""
        weekdayHeaders={WEEKDAY_HEADERS}
        appointments={[]}
        onSelectDate={() => {}}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
