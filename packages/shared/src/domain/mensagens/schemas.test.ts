import { describe, expect, it } from "vitest";

import {
  AVISO_MENSAGENS_NAO_URGENCIA,
  MENSAGEM_TEXTO_MAX,
  mensagemInputSchema,
  mensagensResponseSchema,
} from "./schemas.js";

describe("contratos das mensagens paciente–nutricionista", () => {
  it("texto é aparado e precisa ter conteúdo", () => {
    expect(mensagemInputSchema.parse({ texto: "  Olá!  " }).texto).toBe(
      "Olá!",
    );
    expect(mensagemInputSchema.safeParse({ texto: "   " }).success).toBe(
      false,
    );
    expect(mensagemInputSchema.safeParse({ texto: "" }).success).toBe(false);
  });

  it("texto acima do teto é recusado com o limite na mensagem", () => {
    const resultado = mensagemInputSchema.safeParse({
      texto: "a".repeat(MENSAGEM_TEXTO_MAX + 1),
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toContain(
        String(MENSAGEM_TEXTO_MAX),
      );
    }
    expect(
      mensagemInputSchema.safeParse({
        texto: "a".repeat(MENSAGEM_TEXTO_MAX),
      }).success,
    ).toBe(true);
  });

  it("caixa traz histórico cronológico e contagem de não lidas", () => {
    const caixa = mensagensResponseSchema.parse({
      mensagens: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          autor: "paciente",
          texto: "Posso trocar o jantar de sexta?",
          lidaEm: "2026-12-19T12:00:00.000Z",
          criadoEm: "2026-12-19T11:00:00.000Z",
        },
        {
          id: "00000000-0000-4000-8000-000000000002",
          autor: "nutricionista",
          texto: "Pode sim, te passo as opções na consulta.",
          lidaEm: null,
          criadoEm: "2026-12-19T12:05:00.000Z",
        },
      ],
      naoLidas: 1,
    });
    expect(caixa.mensagens).toHaveLength(2);
    expect(caixa.naoLidas).toBe(1);
  });

  it("aviso de não urgência é claro e acolhedor", () => {
    expect(AVISO_MENSAGENS_NAO_URGENCIA).toContain("não é para urgências");
    expect(AVISO_MENSAGENS_NAO_URGENCIA).toContain("emergência");
  });
});
