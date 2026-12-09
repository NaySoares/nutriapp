// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { DayStrip } from "./day-strip";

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

describe("DayStrip", () => {
  it("renderiza um botão por dia da semana, com o número do dia", () => {
    render(
      <DayStrip
        weekDates={WEEK}
        selectedDate="2026-12-09"
        onSelectDate={() => {}}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(7);
    expect(
      screen.getByRole("button", { name: /quarta-feira, 9 de dezembro/i }),
    ).toBeInTheDocument();
  });

  it("rotula cada dia com o dia da semana da própria data (semana de segunda)", () => {
    render(
      <DayStrip
        weekDates={WEEK_SEGUNDA}
        selectedDate="2026-12-09"
        onSelectDate={() => {}}
      />,
    );
    const rotulos = screen
      .getAllByText(/^(DOM|SEG|TER|QUA|QUI|SEX|SÁB)$/)
      .map((elemento) => elemento.textContent);
    expect(rotulos).toEqual([
      "SEG",
      "TER",
      "QUA",
      "QUI",
      "SEX",
      "SÁB",
      "DOM",
    ]);
  });

  it("marca o dia selecionado com aria-pressed", () => {
    render(
      <DayStrip
        weekDates={WEEK}
        selectedDate="2026-12-09"
        onSelectDate={() => {}}
      />,
    );
    const selected = screen.getByRole("button", {
      name: /quarta-feira, 9 de dezembro/i,
    });
    const other = screen.getByRole("button", {
      name: /quinta-feira, 10 de dezembro/i,
    });
    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(other).toHaveAttribute("aria-pressed", "false");
  });

  it("chama onSelectDate com a data ao clicar em um dia", () => {
    const onSelectDate = vi.fn();
    render(
      <DayStrip
        weekDates={WEEK}
        selectedDate="2026-12-09"
        onSelectDate={onSelectDate}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /segunda-feira, 7 de dezembro/i }),
    );
    expect(onSelectDate).toHaveBeenCalledWith("2026-12-07");
  });

  it("esconde sábado e domingo com hideWeekends", () => {
    render(
      <DayStrip
        weekDates={WEEK}
        selectedDate="2026-12-09"
        onSelectDate={() => {}}
        hideWeekends
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(
      screen.queryByRole("button", { name: /domingo, 6 de dezembro/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /sábado, 12 de dezembro/i }),
    ).not.toBeInTheDocument();
  });

  it("mostra o indicador de hoje no dia atual", () => {
    const { container } = render(
      <DayStrip
        weekDates={WEEK}
        selectedDate="2026-12-09"
        today="2026-12-06"
        onSelectDate={() => {}}
      />,
    );
    const todayButton = screen.getByRole("button", {
      name: /domingo, 6 de dezembro/i,
    });
    // O ponto verde (h-1 w-1) só é visível no dia de hoje.
    expect(
      todayButton.querySelector("span.h-1.w-1:not(.invisible)"),
    ).not.toBeNull();
    const otherButton = screen.getByRole("button", {
      name: /segunda-feira, 7 de dezembro/i,
    });
    expect(
      otherButton.querySelector("span.h-1.w-1:not(.invisible)"),
    ).toBeNull();
    expect(container).toBeTruthy();
  });
});
