import { describe, expect, it } from "vitest";

import { resumoAppPacienteResponseSchema } from "./schemas.js";

describe("contrato do resumo rápido do aplicativo", () => {
  it("aceita o resumo completo com dados reais", () => {
    const resposta = resumoAppPacienteResponseSchema.parse({
      resumo: {
        dataReferencia: "2026-12-20",
        diario: {
          registrosHoje: 2,
          energiaKcalHoje: 850,
          ultimaData: "2026-12-20",
        },
        metas: { total: 4, alcancadas: 1, emAndamento: 2 },
        saude: {
          ultimoPesoKg: 70.5,
          ultimaDataPeso: "2026-12-18",
          ultimaAnotacaoData: "2026-12-19",
          totalDocumentos: 1,
        },
        mensagens: {
          naoLidas: 1,
          total: 3,
          ultimaEm: "2026-12-20T12:00:00.000Z",
          ultimoAutor: "paciente",
        },
      },
    });
    expect(resposta.resumo.mensagens.naoLidas).toBe(1);
  });

  it("aceita o estado vazio honesto (zeros e nulls)", () => {
    const resposta = resumoAppPacienteResponseSchema.parse({
      resumo: {
        dataReferencia: "2026-12-20",
        diario: { registrosHoje: 0, energiaKcalHoje: 0, ultimaData: null },
        metas: { total: 0, alcancadas: 0, emAndamento: 0 },
        saude: {
          ultimoPesoKg: null,
          ultimaDataPeso: null,
          ultimaAnotacaoData: null,
          totalDocumentos: 0,
        },
        mensagens: {
          naoLidas: 0,
          total: 0,
          ultimaEm: null,
          ultimoAutor: null,
        },
      },
    });
    expect(resposta.resumo.diario.ultimaData).toBeNull();
  });

  it("recusa contagem negativa e autor desconhecido", () => {
    const base = {
      dataReferencia: "2026-12-20",
      diario: { registrosHoje: -1, energiaKcalHoje: 0, ultimaData: null },
      metas: { total: 0, alcancadas: 0, emAndamento: 0 },
      saude: {
        ultimoPesoKg: null,
        ultimaDataPeso: null,
        ultimaAnotacaoData: null,
        totalDocumentos: 0,
      },
      mensagens: {
        naoLidas: 0,
        total: 0,
        ultimaEm: null,
        ultimoAutor: "sistema",
      },
    };
    expect(
      resumoAppPacienteResponseSchema.safeParse({ resumo: base }).success,
    ).toBe(false);
  });
});
