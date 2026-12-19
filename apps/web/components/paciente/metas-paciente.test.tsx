// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, configure } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { CATALOGO_METAS, type MetasFichaResponse } from "@salgaapp/shared";
import { MetasPacienteTab } from "./metas-paciente";

configure({ asyncUtilTimeout: 5000 });

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  ApiError: class ApiError extends Error {},
}));

vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";

function ficha(overrides: Partial<MetasFichaResponse> = {}): MetasFichaResponse {
  return {
    catalogo: CATALOGO_METAS.map((item) => ({
      codigo: item.codigo,
      categoria: item.categoria,
      titulo: item.titulo,
      descricao: item.descricao,
      orientacao: item.orientacao,
      tipo: item.tipo,
      frequencia: item.frequencia,
      fonte: item.fonte,
      unidade: item.unidade,
      alvoPadrao: item.alvoPadrao,
      faixaPadrao: item.faixaPadrao,
      sugestao:
        item.codigo === "proteina_minima"
          ? { alvoValor: 150, alvoMin: null, alvoMax: null }
          : item.codigo === "calorias_faixa"
            ? { alvoValor: null, alvoMin: 1800, alvoMax: 2200 }
            : null,
    })),
    metas: [],
    limite: 6,
    dataReferencia: "2026-12-19",
    planoBase: { nome: "Plano de dezembro", metaKcal: 2000 },
    ...overrides,
  };
}

beforeEach(() => {
  apiMock.apiRequest.mockReset();
});

describe("aba de metas na ficha", () => {
  it("mostra o catálogo nas três categorias com sugestão do plano e salva o conjunto", async () => {
    apiMock.apiRequest.mockImplementation(
      async (_path: string, config?: { method?: string; data?: unknown }) => {
        if (config?.method === "PUT") return ficha();
        return ficha();
      },
    );
    render(<MetasPacienteTab pacienteId={PACIENTE_ID} />);

    expect(await screen.findByText("Do plano alimentar")).toBeInTheDocument();
    expect(screen.getByText("Hábitos do dia a dia")).toBeInTheDocument();
    expect(screen.getByText("Acompanhamento")).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma meta no conjunto ainda/)).toBeInTheDocument();
    expect(screen.getByText(/0 de 6 metas/)).toBeInTheDocument();

    // Salvar sem mudança fica desabilitado com o motivo visível.
    expect(
      screen.getByRole("button", { name: /Salvar conjunto de metas/ }),
    ).toBeDisabled();
    expect(screen.getByText("Nenhuma mudança para salvar.")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Proteína mínima do dia/));
    // Alvo sugerido pelo plano já preenchido.
    expect(screen.getByLabelText(/Alvo \(g\)/)).toHaveValue("150");
    fireEvent.click(screen.getByLabelText(/Beber água ao longo do dia/));

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar conjunto de metas/ }),
    );
    await waitFor(() => {
      const put = apiMock.apiRequest.mock.calls.find(
        ([, config]) => config?.method === "PUT",
      );
      expect(put?.[0]).toBe(`/patients/${PACIENTE_ID}/metas`);
      expect(put?.[1]?.data).toEqual({
        metas: [
          {
            codigo: "proteina_minima",
            alvoValor: 150,
            alvoMin: null,
            alvoMax: null,
            observacao: null,
          },
          {
            codigo: "agua",
            alvoValor: 2000,
            alvoMin: null,
            alvoMax: null,
            observacao: null,
          },
        ],
      });
    });
  });

  it("no limite de 6, as demais ficam desabilitadas com o motivo", async () => {
    const seis = CATALOGO_METAS.slice(0, 6).map((item, ordem) => ({
      id: `123e4567-e89b-12d3-a456-42661417400${ordem}`,
      codigo: item.codigo,
      categoria: item.categoria,
      titulo: item.titulo,
      descricao: item.descricao,
      tipo: item.tipo,
      frequencia: item.frequencia,
      fonte: item.fonte,
      unidade: item.unidade,
      alvoValor: item.alvoPadrao,
      alvoMin: item.faixaPadrao?.min ?? null,
      alvoMax: item.faixaPadrao?.max ?? null,
      observacao: null,
      ordem,
      pedeValor: item.pedeValor,
      permiteNota: item.permiteNota,
      rotuloMarcar: item.rotuloMarcar,
      progresso: {
        estado: "ainda_nao_anotado" as const,
        valorAtual: null,
        percentual: 0,
        registro: null,
        diario: null,
        consulta: null,
      },
    }));
    apiMock.apiRequest.mockResolvedValue(ficha({ metas: seis }));
    render(<MetasPacienteTab pacienteId={PACIENTE_ID} />);

    expect(await screen.findByText(/6 de 6 metas/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Dormir bem à noite/)).toBeDisabled();
    expect(
      screen.getAllByText(/Conjunto no limite de 6 metas/).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("Ainda não anotou hoje")).toHaveLength(6);
    expect(
      screen.getAllByText(/automática do diário — sem registro hoje/),
    ).toHaveLength(2);
  });

  it("erro ao carregar mostra tentar de novo", async () => {
    apiMock.apiRequest.mockRejectedValue(new Error("Falha de rede"));
    render(<MetasPacienteTab pacienteId={PACIENTE_ID} />);
    expect(await screen.findByText("Falha de rede")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tentar de novo" }),
    ).toBeInTheDocument();
  });
});
