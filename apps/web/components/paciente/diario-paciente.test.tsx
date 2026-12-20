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
import { DiarioPacienteTab } from "./diario-paciente";

configure({ asyncUtilTimeout: 5000 });

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn(), get: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  api: { get: apiMock.get },
  apiRequest: apiMock.apiRequest,
  ApiError: class ApiError extends Error {},
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";
const REGISTRO_ID = "123e4567-e89b-12d3-a456-426614174002";
const ITEM_ID = "123e4567-e89b-12d3-a456-426614174003";

function hojeISO(): string {
  const agora = new Date();
  const pad = (valor: number) => String(valor).padStart(2, "0");
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}

function diaComRegistro() {
  return {
    data: hojeISO(),
    registros: [
      {
        id: REGISTRO_ID,
        data: hojeISO(),
        categoria: "almoco",
        horario: "12:30",
        observacao: "Comi fora de casa",
        sintomas: "Azia leve",
        fotoUrl: null as string | null,
        itens: [
          {
            id: ITEM_ID,
            alimentoId: null,
            alimentoNome: "Arroz branco cozido",
            origem: "plano",
            gramas: 90,
            medidaDescricao: "colher de servir",
            quantidadeMedida: 2,
            ordem: 0,
            energiaKcal: 117,
            proteinaG: 2.25,
            lipidiosG: 0.27,
            carboidratoG: 25.2,
            fibraG: 0.36,
            sodioMg: 0.9,
          },
        ],
        criadoEm: "2026-12-19T15:30:00.000Z",
        atualizadoEm: "2026-12-19T15:30:00.000Z",
      },
    ],
    totais: {
      energiaKcal: 117,
      proteinaG: 2.25,
      lipidiosG: 0.27,
      carboidratoG: 25.2,
      fibraG: 0.36,
      sodioMg: 0.9,
      itensSemNutrientes: 0,
    },
  };
}

beforeEach(() => {
  apiMock.apiRequest.mockReset();
  apiMock.get.mockReset();
});

describe("aba Diário da ficha", () => {
  it("mostra o dia com refeição, origem, observação e sintomas", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path.includes("/diario/calendario")) {
        return {
          mes: hojeISO().slice(0, 7),
          dias: [{ data: hojeISO(), registros: 1, energiaKcal: 117 }],
        };
      }
      return diaComRegistro();
    });

    render(<DiarioPacienteTab pacienteId={PACIENTE_ID} />);

    expect(await screen.findByText("Diário alimentar")).toBeInTheDocument();
    expect(await screen.findByText("Arroz branco cozido")).toBeInTheDocument();
    expect(screen.getByText("Do plano")).toBeInTheDocument();
    expect(screen.getByText(/Comi fora de casa/)).toBeInTheDocument();
    expect(screen.getByText(/Azia leve/)).toBeInTheDocument();
    expect(screen.getByText("Histórico no calendário")).toBeInTheDocument();
    // Somente leitura: nenhum botão de registrar/editar na ficha.
    expect(
      screen.queryByRole("button", { name: /registrar|editar|excluir/i }),
    ).not.toBeInTheDocument();
  });

  it("mostra a foto da refeição pela rota autenticada", async () => {
    const dia = diaComRegistro();
    dia.registros[0]!.fotoUrl = `/patients/${PACIENTE_ID}/diario/${REGISTRO_ID}/foto`;
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path.includes("/diario/calendario")) {
        return { mes: hojeISO().slice(0, 7), dias: [] };
      }
      return dia;
    });
    apiMock.get.mockResolvedValue({
      data: new Blob(["foto"], { type: "image/jpeg" }),
    });
    URL.createObjectURL = vi.fn(() => "blob:foto-refeicao");
    URL.revokeObjectURL = vi.fn();

    render(<DiarioPacienteTab pacienteId={PACIENTE_ID} />);

    const imagem = await screen.findByAltText(
      "Foto da refeição registrada pelo paciente",
    );
    expect(imagem).toHaveAttribute("src", "blob:foto-refeicao");
    expect(apiMock.get).toHaveBeenCalledWith(
      `/patients/${PACIENTE_ID}/diario/${REGISTRO_ID}/foto`,
      { responseType: "blob" },
    );
  });

  it("dia vazio orienta liberar no botão do cabeçalho da ficha", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path.includes("/diario/calendario")) {
        return { mes: hojeISO().slice(0, 7), dias: [] };
      }
      return {
        data: hojeISO(),
        registros: [],
        totais: {
          energiaKcal: 0,
          proteinaG: 0,
          lipidiosG: 0,
          carboidratoG: 0,
          fibraG: 0,
          sodioMg: 0,
          itensSemNutrientes: 0,
        },
      };
    });

    render(<DiarioPacienteTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText("Nenhuma refeição registrada neste dia"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Liberar aplicativo/)).toBeInTheDocument();
  });

  it("erro de carregamento mostra mensagem e permite tentar de novo", async () => {
    apiMock.apiRequest.mockRejectedValue(
      new Error("Não foi possível carregar os dados."),
    );

    render(<DiarioPacienteTab pacienteId={PACIENTE_ID} />);

    expect(
      await screen.findByText("Não foi possível carregar os dados."),
    ).toBeInTheDocument();
    const chamadasAntes = apiMock.apiRequest.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() =>
      expect(apiMock.apiRequest.mock.calls.length).toBeGreaterThan(
        chamadasAntes,
      ),
    );
  });

  it("clicar em um dia do calendário carrega aquele dia", async () => {
    apiMock.apiRequest.mockImplementation(async (path: string) => {
      if (path.includes("/diario/calendario")) {
        return { mes: hojeISO().slice(0, 7), dias: [] };
      }
      return {
        data: hojeISO(),
        registros: [],
        totais: {
          energiaKcal: 0,
          proteinaG: 0,
          lipidiosG: 0,
          carboidratoG: 0,
          fibraG: 0,
          sodioMg: 0,
          itensSemNutrientes: 0,
        },
      };
    });

    render(<DiarioPacienteTab pacienteId={PACIENTE_ID} />);
    await screen.findByText("Histórico no calendário");

    fireEvent.click(screen.getByRole("button", { name: "Dia anterior" }));
    await waitFor(() =>
      expect(
        apiMock.apiRequest.mock.calls.some(([path]) =>
          String(path).includes("/diario?data="),
        ),
      ).toBe(true),
    );
    expect(
      await screen.findByRole("button", { name: "Voltar para hoje" }),
    ).toBeInTheDocument();
  });
});
