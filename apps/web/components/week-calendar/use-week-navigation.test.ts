import { describe, it, expect } from "vitest";
import { addDays } from "./use-week-navigation";

describe("addDays", () => {
  it("soma dias dentro do mesmo mês", () => {
    expect(addDays("2026-12-06", 1)).toBe("2026-12-07");
    expect(addDays("2026-12-06", 6)).toBe("2026-12-12");
  });

  it("subtrai dias com valor negativo", () => {
    expect(addDays("2026-12-06", -1)).toBe("2026-12-05");
    expect(addDays("2026-12-06", -6)).toBe("2026-11-30");
  });

  it("não altera a data com zero dias", () => {
    expect(addDays("2026-12-06", 0)).toBe("2026-12-06");
  });

  it("atravessa a virada de mês", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("respeita ano bissexto", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2025-02-28", 1)).toBe("2025-03-01");
  });

  it("atravessa a virada de ano", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
});
