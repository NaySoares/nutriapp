import { describe, expect, it } from "vitest";
import {
  PERSONA_HEADER,
  personaInputSchema,
  personaResponseSchema,
} from "./schemas.js";
import { AUDIT_ACTIONS } from "../audit/constants.js";

const ALVO_ID = "00000000-0000-4000-8000-000000000010";

describe("persona — schemas", () => {
  it("aceita um alvo válido", () => {
    expect(
      personaInputSchema.safeParse({ nutricionistaId: ALVO_ID }).success
    ).toBe(true);
  });

  it("rejeita alvo sem UUID", () => {
    expect(
      personaInputSchema.safeParse({ nutricionistaId: "nao-um-uuid" }).success
    ).toBe(false);
  });

  it("valida a resposta com o alvo", () => {
    expect(
      personaResponseSchema.safeParse({
        persona: {
          nutricionistaId: ALVO_ID,
          nome: "Ana Souza",
          email: "ana@example.com",
        },
      }).success
    ).toBe(true);
  });

  it("o header da persona é o nome esperado pela API", () => {
    expect(PERSONA_HEADER).toBe("x-persona-nutricionista");
  });
});

describe("persona — códigos de auditoria", () => {
  it("tem rótulos para entrada, saída e exclusão em persona", () => {
    expect(AUDIT_ACTIONS.PERSONA_INICIADA).toBe("Modo persona iniciado");
    expect(AUDIT_ACTIONS.PERSONA_ENCERRADA).toBe("Modo persona encerrado");
    expect(AUDIT_ACTIONS.CONSULTA_EXCLUIDA_EM_PERSONA).toBe(
      "Consulta excluída em modo persona"
    );
  });
});
