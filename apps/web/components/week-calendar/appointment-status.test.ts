import { describe, it, expect } from "vitest";
import { statusStyles, statusToColor, statusShortLabel } from "./appointment-status";

describe("statusToColor", () => {
  it("mapeia cada status para sua cor", () => {
    expect(statusToColor("confirmada")).toBe("sage");
    expect(statusToColor("aguardando_confirmacao")).toBe("peach");
    expect(statusToColor("concluida")).toBe("blue");
    expect(statusToColor("falta")).toBe("lilac");
    expect(statusToColor("cancelada")).toBe("gray");
  });
});

describe("statusStyles", () => {
  it("mapeia cada status para sua classe CSS", () => {
    expect(statusStyles).toEqual({
      confirmada: "status-confirmed",
      aguardando_confirmacao: "status-waiting",
      concluida: "status-done",
      falta: "status-missed",
      cancelada: "status-cancelled",
    });
  });
});

describe("statusShortLabel", () => {
  it('abrevia "aguardando_confirmacao" para "Pendente"', () => {
    expect(statusShortLabel("aguardando_confirmacao")).toBe("Pendente");
  });

  it("mantém os demais status como estão", () => {
    expect(statusShortLabel("confirmada")).toBe("confirmada");
    expect(statusShortLabel("concluida")).toBe("concluida");
    expect(statusShortLabel("falta")).toBe("falta");
    expect(statusShortLabel("cancelada")).toBe("cancelada");
  });
});
