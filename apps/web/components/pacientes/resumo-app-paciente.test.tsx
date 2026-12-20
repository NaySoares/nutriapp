// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ResumoAppPacienteModal } from "./resumo-app-paciente";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

const PACIENTE_ID = "123e4567-e89b-12d3-a456-426614174001";

beforeEach(() => {
  apiMock.apiRequest.mockReset();
});

describe("resumo rápido do aplicativo no modal", () => {
  it("estado vazio é honesto nos quatro cartões", async () => {
    apiMock.apiRequest.mockResolvedValue({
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
    render(
      <ResumoAppPacienteModal pacienteId={PACIENTE_ID} onAbrirAba={() => {}} />,
    );

    expect(
      await screen.findByText("Nenhuma refeição hoje"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sem registros no diário ainda.")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma meta definida")).toBeInTheDocument();
    expect(screen.getByText("Sem peso anotado")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma mensagem ainda")).toBeInTheDocument();
  });

  it("cartão chama a aba correspondente e erro tem tentar de novo", async () => {
    const onAbrirAba = vi.fn();
    apiMock.apiRequest
      .mockRejectedValueOnce(new Error("Falha de rede simulada."))
      .mockResolvedValue({
        resumo: {
          dataReferencia: "2026-12-20",
          diario: {
            registrosHoje: 1,
            energiaKcalHoje: 420,
            ultimaData: "2026-12-20",
          },
          metas: { total: 2, alcancadas: 2, emAndamento: 0 },
          saude: {
            ultimoPesoKg: 70.5,
            ultimaDataPeso: "2026-12-18",
            ultimaAnotacaoData: "2026-12-19",
            totalDocumentos: 0,
          },
          mensagens: {
            naoLidas: 0,
            total: 2,
            ultimaEm: "2026-12-19T12:00:00.000Z",
            ultimoAutor: "nutricionista",
          },
        },
      });
    render(
      <ResumoAppPacienteModal pacienteId={PACIENTE_ID} onAbrirAba={onAbrirAba} />,
    );

    expect(
      await screen.findByText("Falha de rede simulada."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(
      await screen.findByText(/1 refeição hoje · 420 kcal/),
    ).toBeInTheDocument();
    expect(screen.getByText(/2 de 2 metas alcançadas/)).toBeInTheDocument();
    expect(screen.getByText("Nenhuma mensagem nova")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Abrir aba Mensagens na ficha" }),
    );
    expect(onAbrirAba).toHaveBeenCalledWith("Mensagens");
  });
});
