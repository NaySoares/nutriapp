// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import VerificarReciboPage from "./page";

const { apiMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
}));

const searchParamsState = { value: "" };

vi.mock("../../lib/api", () => ({
  apiRequest: apiMock.apiRequest,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(searchParamsState.value),
}));

const CODIGO = "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP";

const reciboValido = {
  recibo: {
    status: "valido",
    numero: "abc12345",
    profissionalNome: "Dra. Ana Nutri",
    crn: "123456",
    valor: 250,
    data: "2026-12-05",
    pacienteIniciais: "M. S.",
    nfseNumero: "000123",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  searchParamsState.value = "";
});

describe("VerificarReciboPage", () => {
  it("confere o código do QR (query) e mostra só o mínimo, com iniciais", async () => {
    searchParamsState.value = `codigo=${CODIGO}`;
    apiMock.apiRequest.mockResolvedValue(reciboValido);

    render(<VerificarReciboPage />);

    expect(await screen.findByText("Recibo válido.")).toBeInTheDocument();
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/public/recibos/verificar",
      expect.objectContaining({ method: "POST", data: { codigo: CODIGO } }),
    );
    expect(screen.getByText(/Dra\. Ana Nutri/)).toBeInTheDocument();
    expect(screen.getByText("M. S.")).toBeInTheDocument();
    expect(screen.getByText("000123")).toBeInTheDocument();
    expect(screen.queryByText(/Maria/)).not.toBeInTheDocument();
  });

  it("código digitado confere pelo botão", async () => {
    apiMock.apiRequest.mockResolvedValue(reciboValido);
    render(<VerificarReciboPage />);

    fireEvent.change(screen.getByLabelText(/Código verificador/), {
      target: { value: CODIGO.toLowerCase() },
    });
    fireEvent.click(screen.getByRole("button", { name: "Conferir recibo" }));

    expect(await screen.findByText("Recibo válido.")).toBeInTheDocument();
    await waitFor(() =>
      expect(apiMock.apiRequest).toHaveBeenCalledWith(
        "/public/recibos/verificar",
        expect.objectContaining({
          data: { codigo: CODIGO.toLowerCase() },
        }),
      ),
    );
  });

  it("recibo cancelado é mostrado como cancelado", async () => {
    searchParamsState.value = `codigo=${CODIGO}`;
    apiMock.apiRequest.mockResolvedValue({
      recibo: { ...reciboValido.recibo, status: "cancelado" },
    });

    render(<VerificarReciboPage />);

    expect(
      await screen.findByText("Este recibo foi cancelado e não vale mais."),
    ).toBeInTheDocument();
  });

  it("código inválido mostra o erro genérico, sem confirmar existência", async () => {
    searchParamsState.value = "codigo=SALG-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ";
    apiMock.apiRequest.mockRejectedValue(new Error("não encontrado"));

    render(<VerificarReciboPage />);

    expect(
      await screen.findByText(/Não foi possível conferir este recibo/),
    ).toBeInTheDocument();
  });
});
