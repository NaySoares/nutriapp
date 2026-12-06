import { describe, it, expect } from "vitest";
import { getInitials } from "./name";

describe("getInitials", () => {
  it("devolve as iniciais dos dois primeiros nomes", () => {
    expect(getInitials("Ana Maria Silva")).toBe("AM");
  });

  it("devolve uma letra para nome único", () => {
    expect(getInitials("Ana")).toBe("A");
  });

  it("ignora espaços extras no início, no meio e no fim", () => {
    expect(getInitials("  João   Pedro  ")).toBe("JP");
  });

  it("considera só os dois primeiros nomes", () => {
    expect(getInitials("Ana Maria Silva Souza")).toBe("AM");
  });

  it("converte para maiúsculas", () => {
    expect(getInitials("maria josé")).toBe("MJ");
  });

  it("devolve string vazia para string vazia ou só espaços", () => {
    expect(getInitials("")).toBe("");
    expect(getInitials("   ")).toBe("");
  });
});
