// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WeekNavigator, WeekNavigatorMinimal } from "./week-navigator";

const handlers = () => ({
  onPrevious: vi.fn(),
  onNext: vi.fn(),
  onToday: vi.fn(),
});

describe("WeekNavigator", () => {
  it("exibe o rótulo do intervalo da semana", () => {
    render(
      <WeekNavigator
        rangeLabel="6 a 12 de dezembro"
        onPrevious={() => {}}
        onNext={() => {}}
        onToday={() => {}}
      />,
    );
    expect(screen.getByText("6 a 12 de dezembro")).toBeInTheDocument();
  });

  it("chama onToday ao clicar em Hoje", () => {
    const { onToday } = handlers();
    render(
      <WeekNavigator
        rangeLabel="6 a 12 de dezembro"
        onPrevious={() => {}}
        onNext={() => {}}
        onToday={onToday}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    expect(onToday).toHaveBeenCalledTimes(1);
  });

  it("chama onPrevious e onNext nas setas", () => {
    const { onPrevious, onNext } = handlers();
    render(
      <WeekNavigator
        rangeLabel="6 a 12 de dezembro"
        onPrevious={onPrevious}
        onNext={onNext}
        onToday={() => {}}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Semana anterior" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Próxima semana" }));
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe("WeekNavigatorMinimal", () => {
  it("exibe o rótulo e aciona os mesmos handlers", () => {
    const { onPrevious, onNext, onToday } = handlers();
    render(
      <WeekNavigatorMinimal
        rangeLabel="6 a 12 de dezembro"
        onPrevious={onPrevious}
        onNext={onNext}
        onToday={onToday}
      />,
    );
    expect(screen.getByText("6 a 12 de dezembro")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Semana anterior" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Próxima semana" }));
    expect(onToday).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
