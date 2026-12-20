import { describe, expect, it, vi } from "vitest";
import { createResumoAppPacienteService } from "./resumoAppPacienteService.js";

const SESSAO = "sessao-web";
const PACIENTE = "paciente-1";

function serviceCom(overrides: Record<string, unknown> = {}) {
  const dependencias = {
    diario: {
      diaNaFicha: vi.fn(async () => ({
        success: true as const,
        data: {
          data: "2026-12-20",
          registros: [{ id: "r1" }, { id: "r2" }],
          totais: { energiaKcal: 850 },
        },
      })),
      ultimaDataNaFicha: vi.fn(async () => ({
        success: true as const,
        data: "2026-12-20",
      })),
    },
    metas: {
      getFicha: vi.fn(async () => ({
        success: true as const,
        data: {
          dataReferencia: "2026-12-20",
          metas: [
            { progresso: { estado: "alcancada" } },
            { progresso: { estado: "consulta_mantida" } },
            { progresso: { estado: "em_andamento" } },
            { progresso: { estado: "ainda_nao_anotado" } },
          ],
        },
      })),
    },
    saude: {
      getFicha: vi.fn(async () => ({
        success: true as const,
        data: {
          registros: [{ data: "2026-12-19" }, { data: "2026-12-10" }],
          documentos: [{ id: "d1" }],
          resumo: { ultimoPesoKg: 70.5, ultimaData: "2026-12-18" },
        },
      })),
    },
    mensagens: {
      resumoNaFicha: vi.fn(async () => ({
        success: true as const,
        data: {
          naoLidas: 1,
          total: 3,
          ultimaEm: "2026-12-20T12:00:00.000Z",
          ultimoAutor: "paciente" as const,
        },
      })),
    },
    ...overrides,
  };
  return {
    dependencias,
    service: createResumoAppPacienteService(
      dependencias as never,
    ),
  };
}

describe("resumo rápido do aplicativo do paciente", () => {
  it("compõe diário, metas, saúde e mensagens das leituras das abas", async () => {
    const { service, dependencias } = serviceCom();
    const resultado = await service.getResumo(SESSAO, PACIENTE);

    expect(resultado).toEqual({
      success: true,
      data: {
        dataReferencia: "2026-12-20",
        diario: {
          registrosHoje: 2,
          energiaKcalHoje: 850,
          ultimaData: "2026-12-20",
        },
        metas: { total: 4, alcancadas: 2, emAndamento: 1 },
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
    // "Hoje" do diário é a data de referência das metas (fuso dela).
    expect(dependencias.diario.diaNaFicha).toHaveBeenCalledWith(
      SESSAO,
      PACIENTE,
      "2026-12-20",
      undefined,
    );
  });

  it("estado vazio sai honesto, sem número inventado", async () => {
    const { service } = serviceCom({
      diario: {
        diaNaFicha: vi.fn(async () => ({
          success: true as const,
          data: {
            data: "2026-12-20",
            registros: [],
            totais: { energiaKcal: 0 },
          },
        })),
        ultimaDataNaFicha: vi.fn(async () => ({
          success: true as const,
          data: null,
        })),
      },
      metas: {
        getFicha: vi.fn(async () => ({
          success: true as const,
          data: { dataReferencia: "2026-12-20", metas: [] },
        })),
      },
      saude: {
        getFicha: vi.fn(async () => ({
          success: true as const,
          data: {
            registros: [],
            documentos: [],
            resumo: { ultimoPesoKg: null, ultimaData: null },
          },
        })),
      },
      mensagens: {
        resumoNaFicha: vi.fn(async () => ({
          success: true as const,
          data: {
            naoLidas: 0,
            total: 0,
            ultimaEm: null,
            ultimoAutor: null,
          },
        })),
      },
    });

    const resultado = await service.getResumo(SESSAO, PACIENTE);
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.diario).toEqual({
        registrosHoje: 0,
        energiaKcalHoje: 0,
        ultimaData: null,
      });
      expect(resultado.data.metas.total).toBe(0);
      expect(resultado.data.saude.ultimoPesoKg).toBeNull();
      expect(resultado.data.mensagens.total).toBe(0);
    }
  });

  it("paciente de outra nutricionista: a recusa da leitura atravessa", async () => {
    const { service, dependencias } = serviceCom({
      metas: {
        getFicha: vi.fn(async () => ({
          success: false as const,
          reason: "PATIENT_NOT_FOUND",
        })),
      },
    });

    const resultado = await service.getResumo(SESSAO, "paciente-da-outra");
    expect(resultado).toEqual({
      success: false,
      reason: "PATIENT_NOT_FOUND",
    });
    // Nem consulta o resto sem posse confirmada.
    expect(dependencias.diario.diaNaFicha).not.toHaveBeenCalled();
    expect(dependencias.mensagens.resumoNaFicha).not.toHaveBeenCalled();
  });
});
