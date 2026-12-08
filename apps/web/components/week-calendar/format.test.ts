import { describe, it, expect } from "vitest";
import { formatDayLabel } from "./format";

describe("formatDayLabel", () => {
  it('formata "2026-12-06" como "domingo, 6 de dezembro"', () => {
    expect(formatDayLabel("2026-12-06")).toBe("domingo, 6 de dezembro");
  });

  it('formata "2026-03-03" como "terça-feira, 3 de março"', () => {
    expect(formatDayLabel("2026-03-03")).toBe("terça-feira, 3 de março");
  });

  it('devolve "" sem data (primeiro render, antes da montagem)', () => {
    expect(formatDayLabel("")).toBe("");
  });
});
