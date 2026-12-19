import { describe, expect, it } from "vitest";
import {
  barrasEvolucaoPeso,
  formatarDataSaude,
  formatarTamanhoArquivo,
  formatarVariacaoKg,
  formularioDaAnotacao,
  formularioSaudeVazio,
  hojeLocal,
  montarRegistroSaude,
  validarArquivoDocumento,
} from "../saude";
import { textosInicio, textosSaude } from "../textos";

describe("saúde no aplicativo", () => {
  it("início oferece a saúde e o aviso de pausa a cita", () => {
    expect(textosInicio.resumo.verSaude).toBe("Ver minha saúde");
    expect(textosSaude.titulo).toBe("Minha saúde");
  });

  it("hoje local e formatações em pt-BR", () => {
    expect(hojeLocal(new Date(2026, 11, 19, 23, 30))).toBe("2026-12-19");
    expect(formatarDataSaude("2026-12-19")).toBe("19/12/2026");
    expect(formatarVariacaoKg(-2.25)).toBe("-2,25");
    expect(formatarVariacaoKg(1.2)).toBe("+1,2");
    expect(formatarVariacaoKg(0)).toBe("0");
    expect(formatarTamanhoArquivo(2048)).toBe("2 KB");
    expect(formatarTamanhoArquivo(3 * 1024 * 1024)).toBe("3 MB");
  });

  it("monta a anotação do formulário com vírgula decimal", () => {
    const montado = montarRegistroSaude(
      {
        ...formularioSaudeVazio,
        peso: "72,4",
        sonoHoras: "7,5",
        qualidadeSono: 4,
        sintomas: " acordei bem ",
      },
      "2026-12-19",
    );
    expect(montado).toMatchObject({
      input: {
        data: "2026-12-19",
        pesoKg: 72.4,
        sonoHoras: 7.5,
        qualidadeSono: 4,
        sintomas: "acordei bem",
      },
    });
  });

  it("formulário vazio orienta; número inválido aponta o campo", () => {
    expect(montarRegistroSaude(formularioSaudeVazio, "2026-12-19")).toEqual({
      erro: textosSaude.anotar.vazio,
    });
    const invalido = montarRegistroSaude(
      { ...formularioSaudeVazio, peso: "abc" },
      "2026-12-19",
    );
    expect(invalido).toMatchObject({
      erro: expect.stringContaining("Peso"),
    });
  });

  it("formulário da anotação de hoje volta preenchido para corrigir", () => {
    const formulario = formularioDaAnotacao({
      id: "registro-1",
      data: "2026-12-19",
      pesoKg: 72.4,
      cinturaCm: 84,
      quadrilCm: null,
      bracoCm: null,
      coxaCm: null,
      sonoHoras: null,
      qualidadeSono: null,
      disposicao: 3,
      sintomas: null,
      observacao: null,
      atualizadoEm: "2026-12-19T12:00:00.000Z",
    });
    expect(formulario.peso).toBe("72,4");
    expect(formulario.disposicao).toBe(3);
    expect(formularioDaAnotacao(undefined)).toEqual(formularioSaudeVazio);
  });

  it("barras do gráfico respeitam a ordem e a origem dos pontos", () => {
    const barras = barrasEvolucaoPeso([
      { data: "2026-12-10", pesoKg: 74, origem: "consulta" },
      { data: "2026-11-20", pesoKg: 76.25, origem: "paciente" },
    ]);
    expect(barras.map((barra) => barra.ponto.data)).toEqual([
      "2026-11-20",
      "2026-12-10",
    ]);
    expect(barras[0]!.alturaRelativa).toBeGreaterThan(
      barras[1]!.alturaRelativa,
    );
    expect(barrasEvolucaoPeso([])).toEqual([]);
  });

  it("arquivo do documento: tipo e tamanho conferidos antes do envio", () => {
    expect(
      validarArquivoDocumento({
        nome: "exame.pdf",
        mime: "application/pdf",
        tamanhoBytes: 1024,
      }),
    ).toBeNull();
    expect(
      validarArquivoDocumento({
        nome: "foto.jpg",
        mime: "image/jpeg",
        tamanhoBytes: 6 * 1024 * 1024,
      }),
    ).toBe(textosSaude.documentos.arquivoGrande);
    expect(
      validarArquivoDocumento({
        nome: "documento.docx",
        mime: "application/msword",
        tamanhoBytes: 1024,
      }),
    ).toBe(textosSaude.documentos.arquivoTipo);
  });
});
