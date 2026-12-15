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

  const dadosComItens: DadosPlanoAlimentarPdf = {
    ...dados,
    refeicoes: [
      {
        nome: "Almoço",
        horario: "12:00",
        categoria: "Almoço",
        descricao: null,
        nutrientesSemItens: null,
        porcaoGramas: null,
        itens: [
          {
            nome: "Arroz branco",
            alimentoId: "alimento-1",
            gramas: 70,
            medidaDescricao: null,
            quantidadeMedida: null,
            nutrientes: {
              energiaKcal: 100,
              proteinaG: 10,
              lipidiosG: 5,
              carboidratoG: 20,
              fibraG: null,
              sodioMg: 50,
            },
            substitutos: [],
            composicao: null,
            descricaoEspecial: null,
          },
          {
            nome: "Feijão",
            alimentoId: "alimento-2",
            gramas: 80,
            medidaDescricao: "concha",
            quantidadeMedida: 2,
            nutrientes: {
              energiaKcal: 90,
              proteinaG: 6,
              lipidiosG: 1,
              carboidratoG: 16,
              fibraG: 4,
              sodioMg: 10,
            },
            substitutos: [],
            composicao: null,
            descricaoEspecial: null,
          },
        ],
      },
    ],
  };

  it("incluindo medidas: busca a padrão do item sem medida e usa a da tela no outro", async () => {
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    apiMock.apiRequest.mockImplementation(async (url: string) => {
      if (url === "/foods/alimento-1/medidas") {
        return {
          medidas: [
            {
              id: "pessoal-1",
              descricao: "colher da casa",
              gramas: 35,
              padrao: false,
              arquivadoEm: null,
            },
            {
              id: "padrao-1",
              descricao: "colher de sopa",
              gramas: 15,
              padrao: true,
              arquivadoEm: null,
            },
            {
              id: "padrao-arquivada",
              descricao: "concha",
              gramas: 40,
              padrao: true,
              arquivadoEm: new Date(),
            },
          ],
        };
      }
      return {
        nutricionista: { nome: "Ana Nutri", prefixoNome: "dra", crn: "123456" },
      };
    });

    await baixarPlanoAlimentarPdf(dadosComItens, "paciente", {
      incluirMedidasCaseiras: true,
    });

    // Só o alimento sem medida busca; pessoal e padrão arquivada fora.
    expect(apiMock.apiRequest).toHaveBeenCalledWith(
      "/foods/alimento-1/medidas",
    );
    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      "/foods/alimento-2/medidas",
    );
    const gerados = documentoMock.gerarPlanoAlimentarPdf.mock
      .calls[0]?.[0] as DadosPlanoAlimentarPdf;
    // 70 g com padrão de 15 g → 5 × = 75 g.
    expect(gerados.refeicoes[0]?.itens[0]).toEqual(
      expect.objectContaining({
        medidaDescricao: "colher de sopa",
        quantidadeMedida: 5,
        gramas: 75,
      }),
    );
    // Item com medida na tela fica como está.
    expect(gerados.refeicoes[0]?.itens[1]).toEqual(
      expect.objectContaining({
        medidaDescricao: "concha",
        quantidadeMedida: 2,
        gramas: 80,
      }),
    );
    clique.mockRestore();
  });

  it("não incluindo medidas: tudo só em gramas, sem buscar padrão", async () => {
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    await baixarPlanoAlimentarPdf(dadosComItens, "nutricionista", {
      incluirMedidasCaseiras: false,
    });

    expect(apiMock.apiRequest).not.toHaveBeenCalledWith(
      expect.stringContaining("/medidas"),
    );
    const gerados = documentoMock.gerarPlanoAlimentarPdf.mock
      .calls[0]?.[0] as DadosPlanoAlimentarPdf;
    for (const item of gerados.refeicoes[0]?.itens ?? []) {
      expect(item.medidaDescricao).toBeNull();
      expect(item.quantidadeMedida).toBeNull();
    }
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
