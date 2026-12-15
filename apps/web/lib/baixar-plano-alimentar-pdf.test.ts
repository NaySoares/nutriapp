// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanoPacienteRecord } from "@salgaapp/shared";
import {
  baixarPlanoAlimentarDoRegistroPdf,
  baixarPlanoAlimentarPdf,
} from "./baixar-plano-alimentar-pdf";
import type { DadosPlanoAlimentarPdf } from "./pdf/plano-alimentar";

const { apiMock, logoMock, documentoMock } = vi.hoisted(() => ({
  apiMock: { apiRequest: vi.fn() },
  logoMock: { carregarLogoConsultorio: vi.fn() },
  documentoMock: {
    gerarPlanoAlimentarPdf: vi.fn(),
    nomeArquivoPlanoAlimentarPdf: vi.fn(),
    dadosPlanoAlimentarPdf: vi.fn(),
  },
}));

vi.mock("./api", () => ({ apiRequest: apiMock.apiRequest }));
vi.mock("./pdf-cabecalho", () => ({
  carregarLogoConsultorio: logoMock.carregarLogoConsultorio,
}));
vi.mock("./pdf/plano-alimentar", () => documentoMock);

const dados: DadosPlanoAlimentarPdf = {
  nome: "Plano",
  pacienteNome: "Maria Silva",
  criadoEm: null,
  metaKcal: null,
  objetivo: null,
  descricao: null,
  refeicoes: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.apiRequest.mockResolvedValue({
    nutricionista: { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" },
  });
  logoMock.carregarLogoConsultorio.mockResolvedValue({
    dataUrl: "data:image/png;base64,logo",
    proporcao: 2,
  });
  documentoMock.gerarPlanoAlimentarPdf.mockResolvedValue(
    new Blob(["pdf"], { type: "application/pdf" }),
  );
  documentoMock.nomeArquivoPlanoAlimentarPdf.mockReturnValue(
    "plano-alimentar-maria-silva-2026-12-14.pdf",
  );
  documentoMock.dadosPlanoAlimentarPdf.mockReturnValue(dados);
  URL.createObjectURL = vi.fn(() => "blob:plano");
  URL.revokeObjectURL = vi.fn();
});

describe("baixarPlanoAlimentarPdf", () => {
  it("busca perfil com prefixo e logo, gera e baixa com nome sensato", async () => {
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    await baixarPlanoAlimentarPdf(dados);

    expect(apiMock.apiRequest).toHaveBeenCalledWith("/me");
    expect(documentoMock.gerarPlanoAlimentarPdf).toHaveBeenCalledWith(
      dados,
      {
        nome: "Ana Nutri",
        prefixoNome: "dra",
        crn: "123456",
        logo: { dataUrl: "data:image/png;base64,logo", proporcao: 2 },
      },
      "nutricionista",
    );
    expect(documentoMock.nomeArquivoPlanoAlimentarPdf).toHaveBeenCalledWith(
      "Maria Silva",
      expect.any(Date),
      "nutricionista",
    );
    expect(clique).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:plano");
    clique.mockRestore();
  });

  it("sem logo, o perfil segue só com nome, prefixo e CRN", async () => {
    logoMock.carregarLogoConsultorio.mockResolvedValue(null);
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    await baixarPlanoAlimentarPdf(dados);

    expect(documentoMock.gerarPlanoAlimentarPdf).toHaveBeenCalledWith(
      dados,
      {
        nome: "Ana Nutri",
        prefixoNome: "dra",
        crn: "123456",
      },
      "nutricionista",
    );
    clique.mockRestore();
  });

  it("a partir do registro salvo, converte com o nome do paciente", async () => {
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const plano = { id: "plan-1" } as PlanoPacienteRecord;

    await baixarPlanoAlimentarDoRegistroPdf(plano, "Maria Silva");

    expect(documentoMock.dadosPlanoAlimentarPdf).toHaveBeenCalledWith(
      plano,
      "Maria Silva",
    );
    expect(documentoMock.gerarPlanoAlimentarPdf).toHaveBeenCalledWith(
      dados,
      expect.objectContaining({ nome: "Ana Nutri" }),
      "nutricionista",
    );
    clique.mockRestore();
  });

  it("PDF do paciente: gera o documento simplificado (tipo paciente)", async () => {
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    await baixarPlanoAlimentarPdf(dados, "paciente");

    expect(documentoMock.gerarPlanoAlimentarPdf).toHaveBeenCalledWith(
      dados,
      expect.objectContaining({ nome: "Ana Nutri" }),
      "paciente",
    );
    expect(documentoMock.nomeArquivoPlanoAlimentarPdf).toHaveBeenCalledWith(
      "Maria Silva",
      expect.any(Date),
      "paciente",
    );
    clique.mockRestore();
  });
});
