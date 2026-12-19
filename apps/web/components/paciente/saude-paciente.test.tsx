// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  configure,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { SaudePacienteResponse } from "@salgaapp/shared";
import { SaudePacienteTab } from "./saude-paciente";

configure({ asyncUtilTimeout: 5000 });

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn(), apiGet: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
  api: { get: apiMock.apiGet },
  ApiError: class ApiError extends Error {},
}));

vi.mock("../../lib/persona", () => ({
  confirmarAcaoEmPersona: vi.fn(async () => true),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";
const DOCUMENTO_ID = "123e4567-e89b-12d3-a456-426614174002";
const REGISTRO_ID = "123e4567-e89b-12d3-a456-426614174003";

function saude(
  overrides: Partial<SaudePacienteResponse> = {},
): SaudePacienteResponse {
  return {
    registros: [
      {
        id: REGISTRO_ID,
        data: "2026-12-18",
        pesoKg: 74.6,
        cinturaCm: 84,
        quadrilCm: null,
        bracoCm: null,
        coxaCm: null,
        sonoHoras: 7.5,
        qualidadeSono: 4,
        disposicao: 3,
        sintomas: "azia leve depois do almoço",
        observacao: null,
        atualizadoEm: "2026-12-18T12:00:00.000Z",
      },
    ],
    evolucaoPeso: [
      { data: "2026-11-20", pesoKg: 76.25, origem: "consulta" },
      { data: "2026-12-18", pesoKg: 74.6, origem: "paciente" },
      { data: "2026-12-18", pesoKg: 74, origem: "consulta" },
    ],
    resumo: {
      ultimoPesoKg: 74,
      ultimaData: "2026-12-18",
      variacaoKg: -2.25,
      desdeData: "2026-11-20",
      totalPontos: 3,
    },
    documentos: [
      {
        id: DOCUMENTO_ID,
        titulo: "Exame de sangue",
        tipo: "exame",
        dataDocumento: "2026-12-10",
        observacao: null,
        nomeArquivo: "exame.pdf",
        mime: "application/pdf",
        tamanhoBytes: 2048,
        criadoEm: "2026-12-15T12:00:00.000Z",
      },
    ],
    metaPesoKg: 70,
    ...overrides,
  };
}

beforeEach(() => {
  apiMock.apiRequest.mockReset();
  apiMock.apiGet.mockReset();
});

describe("aba de saúde na ficha", () => {
  it("mostra evolução com as duas origens, anotação e documento com download", async () => {
    apiMock.apiRequest.mockResolvedValue(saude());
    apiMock.apiGet.mockResolvedValue({ data: new Blob(["%PDF"]) });
    const createObjectURL = vi.fn(() => "blob:exame");
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();

    render(<SaudePacienteTab pacienteId={PACIENTE_ID} />);

    expect(await screen.findByText("Evolução do peso")).toBeInTheDocument();
    expect(screen.getByText("74 kg")).toBeInTheDocument();
    expect(screen.getByText(/-2,25 kg desde/)).toBeInTheDocument();
    expect(screen.getByText(/Meta combinada: 70 kg/)).toBeInTheDocument();
    expect(
      screen.getByText(/ponto vazado: anotado pelo paciente/),
    ).toBeInTheDocument();
    expect(screen.getByText(/azia leve depois do almoço/)).toBeInTheDocument();
    expect(screen.getByText("Exame de sangue")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Baixar/ }));
    await waitFor(() => expect(apiMock.apiGet).toHaveBeenCalled());
    expect(apiMock.apiGet).toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}/saude/documentos/${DOCUMENTO_ID}`,
      { responseType: "blob" },
    );
    expect(createObjectURL).toHaveBeenCalled();
  });

  it("estado vazio guia sem fingir dado: sem peso, sem anotação, sem documento", async () => {
    apiMock.apiRequest.mockResolvedValue(
      saude({
        registros: [],
        evolucaoPeso: [],
        resumo: {
          ultimoPesoKg: null,
          ultimaData: null,
          variacaoKg: null,
          desdeData: null,
          totalPontos: 0,
        },
        documentos: [],
        metaPesoKg: null,
      }),
    );
    render(<SaudePacienteTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText(/Ainda não há peso anotado/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma anotação ainda/)).toBeInTheDocument();
    expect(
      screen.getByText(/Nenhum exame ou documento enviado ainda/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Baixar/ }),
    ).not.toBeInTheDocument();
  });

  it("erro de carregamento tem tentar de novo que recarrega", async () => {
    apiMock.apiRequest
      .mockRejectedValueOnce(new Error("Falha de rede"))
      .mockResolvedValue(saude());
    render(<SaudePacienteTab pacienteId={PACIENTE_ID} />);

    expect(await screen.findByText("Falha de rede")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    expect(await screen.findByText("Evolução do peso")).toBeInTheDocument();
  });
});
