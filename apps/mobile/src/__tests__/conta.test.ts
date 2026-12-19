import type { PacienteAppContaResponse } from "@salgaapp/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiConta } from "../api";
import { formatarDataHora, linhasDadosConta, linkPedidoLgpd } from "../conta";
import { textosConta } from "../textos";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

function conta(
  overrides: Partial<PacienteAppContaResponse> = {},
): PacienteAppContaResponse {
  return {
    paciente: {
      id: UUID,
      nome: "Maria Silva",
      email: "maria@example.com",
      telefone: null,
      dataNascimento: "01/01/1990",
    },
    nutricionista: { nome: "Ana Souza", prefixoNome: "dra" },
    acesso: {
      liberadoEm: "2026-12-19T15:00:00.000Z",
      ultimoLoginEm: "2026-12-19T16:00:00.000Z",
    },
    termos: {
      versaoAtual: "1",
      consentimentoPendente: false,
      aceite: { versaoTermo: "1", aceitoEm: "2026-12-19T15:05:00.000Z" },
    },
    atendimento: {
      estado: "pausado",
      podeUsarDiarioPlanoHistorico: true,
      podeMarcarConsulta: false,
      podeEnviarMensagem: false,
      suporteEmail: "suporte@axioslab.com.br",
    },
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("conta e direitos (pacote 11)", () => {
  it("dados da ficha em linhas, com campo vazio visível para corrigir", () => {
    const linhas = linhasDadosConta(conta(), "Dra. Ana Souza");
    expect(linhas.map((linha) => linha.rotulo)).toEqual([
      "Nome",
      "E-mail de acesso",
      "Telefone",
      "Data de nascimento",
      "Nutricionista",
      "Acesso ao aplicativo desde",
    ]);
    expect(linhas[2]?.valor).toBe(textosConta.dados.naoInformado);
    expect(linhas[3]?.valor).toBe("01/01/1990");
    expect(linhas[5]?.valor).toMatch(/19\/12\/2026/);
  });

  it("data/hora do aceite em pt-BR", () => {
    expect(formatarDataHora("2026-12-19T15:05:00.000Z")).toMatch(
      /19\/12\/2026 às \d{2}:\d{2}/,
    );
    expect(formatarDataHora("não é data")).toBe("não é data");
  });

  it("pedido de resgate/exclusão vai ao suporte/encarregado, sem senha", () => {
    for (const tipo of ["exportacao", "exclusao"] as const) {
      const link = linkPedidoLgpd(tipo, conta());
      expect(link.startsWith("mailto:suporte@axioslab.com.br?")).toBe(true);
      const decodificado = decodeURIComponent(link);
      expect(decodificado).toContain("Maria Silva");
      expect(decodificado).toContain("maria@example.com");
      expect(decodificado).toContain("AxiosLab");
      expect(decodificado).not.toMatch(/senha/i);
    }
    expect(decodeURIComponent(linkPedidoLgpd("exclusao", conta()))).toContain(
      "exclusão da conta",
    );
    expect(
      decodeURIComponent(linkPedidoLgpd("exportacao", conta())),
    ).toContain("resgate das minhas informações");
  });

  it("textos não fingem pedido registrado e citam o encarregado", () => {
    expect(textosConta.pedidos.confirmarDescricao("suporte@axioslab.com.br"))
      .toContain("só vale depois que você enviar");
    expect(textosConta.pedidos.encarregado).toContain("AxiosLab");
    expect(textosConta.senha.subtitulo).toContain("senha atual");
    expect(textosConta.senha.subtitulo).toContain(
      "outras sessões da sua conta são encerradas",
    );
  });

  it("cliente da API busca a conta com Bearer access valida o contrato", async () => {
    const fetchFake = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => conta(),
    }) as Response);
    vi.stubGlobal("fetch", fetchFake);

    const resposta = await apiConta("access");
    expect(resposta.paciente.nome).toBe("Maria Silva");
    expect(resposta.termos.aceite?.versaoTermo).toBe("1");

    const chamadas = fetchFake.mock.calls as unknown as [
      string,
      { headers: Record<string, string> },
    ][];
    expect(chamadas[0]?.[0]).toContain("/paciente/conta");
    expect(chamadas[0]?.[1].headers.Authorization).toBe("Bearer access");
  });
});
