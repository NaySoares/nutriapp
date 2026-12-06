import { describe, expect, it } from "vitest";
import { getCurrentDateTimeInTimezone } from "./date.js";

describe("getCurrentDateTimeInTimezone", () => {
  it("converte um instante fixo para America/Sao_Paulo", () => {
    const result = getCurrentDateTimeInTimezone(
      "America/Sao_Paulo",
      new Date("2026-12-06T12:00:00.000Z")
    );

    expect(result).toEqual({ date: "2026-12-06", time: "09:00" });
  });

  it("converte o mesmo instante para UTC", () => {
    const result = getCurrentDateTimeInTimezone(
      "UTC",
      new Date("2026-12-06T12:00:00.000Z")
    );

    expect(result).toEqual({ date: "2026-12-06", time: "12:00" });
  });

  it("vira o dia quando o horário local passa da meia-noite", () => {
    const result = getCurrentDateTimeInTimezone(
      "America/Sao_Paulo",
      new Date("2026-12-06T02:00:00.000Z")
    );

    expect(result).toEqual({ date: "2026-12-05", time: "23:00" });
  });

  it("usa a data atual quando nenhum instante é informado", () => {
    const result = getCurrentDateTimeInTimezone("America/Sao_Paulo");

    expect(result.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.time).toMatch(/^\d{2}:\d{2}$/);
  });
});
