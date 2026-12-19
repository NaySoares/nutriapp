import { describe, expect, it } from "vitest";
import {
  categoriaPorHora,
  formatarDataExtenso,
  formatarPorcao,
  gradeCalendario,
  parseQuantidade,
  somarDiasISO,
  somarMesesISO,
  validarArquivoFoto,
} from "../diario";
import {
  gramasDoRascunho,
  kcalDoRascunho,
  montarItemInput,
  rascunhoDaBusca,
  rascunhoDoPlano,
  rascunhoExistente,
  rascunhoLivre,
} from "../diario-rascunho";
import { textosDiario, textosInicio } from "../textos";

const ALIMENTO = {
  id: "123e4567-e89b-12d3-a456-426614174000",
  nome: "Arroz branco cozido",
  grupo: "Cereais",
  porcaoReferencia: 100,
  energiaKcal: 130,
  proteinaG: 2.5,
  lipidiosG: 0.3,
  carboidratoG: 28,
  fibraG: null,
  sodioMg: 1,
  medidas: [
    {
      id: "123e4567-e89b-12d3-a456-426614174001",
      descricao: "colher de servir",
      gramas: 45,
      padrao: true,
    },
  ],
};

const ITEM_PLANO = {
  itemPlanoId: "123e4567-e89b-12d3-a456-426614174002",
  alimentoId: ALIMENTO.id,
  alimentoNome: "Arroz branco cozido",
  gramas: 90,
  medidaDescricao: "colher de servir",
  quantidadeMedida: 2,
  energiaKcal: 117,
  proteinaG: 2.25,
  lipidiosG: 0.27,
  carboidratoG: 25.2,
  fibraG: 0.36,
  sodioMg: 0.9,
};

describe("diário — datas e calendário", () => {
  it("soma dias e meses sem cair em fuso", () => {
    expect(somarDiasISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(somarDiasISO("2026-03-01", -1)).toBe("2026-02-28");
    expect(somarMesesISO("2026-12", 1)).toBe("2027-01");
    expect(somarMesesISO("2026-01", -1)).toBe("2025-12");
  });

  it("formata o dia por extenso em pt-BR", () => {
    expect(formatarDataExtenso("2026-12-19")).toBe("sábado, 19 de dezembro");
  });

  it("grade marca dias com registro e desabilita o futuro", () => {
    const grade = gradeCalendario(
      "2026-12",
      [{ data: "2026-12-10", energiaKcal: 1500 }],
      "2026-12-19",
    );
    const dia10 = grade.find((celula) => celula.data === "2026-12-10");
    const dia20 = grade.find((celula) => celula.data === "2026-12-20");
    expect(dia10).toMatchObject({ temRegistro: true, energiaKcal: 1500 });
    expect(dia20).toMatchObject({ temRegistro: false, futuro: true });
    expect(grade.filter((celula) => celula.data !== null)).toHaveLength(31);
  });

  it("categoria sugerida acompanha o horário", () => {
    expect(categoriaPorHora(7)).toBe("cafe_da_manha");
    expect(categoriaPorHora(12)).toBe("almoco");
    expect(categoriaPorHora(16)).toBe("lanche");
    expect(categoriaPorHora(19)).toBe("jantar");
    expect(categoriaPorHora(23)).toBe("ceia");
  });

  it("quantidade aceita vírgula e recusa texto/zero", () => {
    expect(parseQuantidade("1,5")).toBe(1.5);
    expect(parseQuantidade("120")).toBe(120);
    expect(parseQuantidade("0")).toBeNull();
    expect(parseQuantidade("abc")).toBeNull();
    expect(parseQuantidade("")).toBeNull();
  });

  it("porção mostra medida e gramas juntos", () => {
    expect(
      formatarPorcao({
        gramas: 90,
        medidaDescricao: "colher de servir",
        quantidadeMedida: 2,
      }),
    ).toBe("2 × colher de servir (90 g)");
    expect(
      formatarPorcao({ gramas: 120, medidaDescricao: null, quantidadeMedida: null }),
    ).toBe("120 g");
  });
});

describe("diário — rascunho do item", () => {
  it("atalho do plano entra como prescrito, sem mandar nutriente", () => {
    const item = rascunhoDoPlano(ITEM_PLANO);
    expect(montarItemInput(item)).toEqual({
      itemPlanoId: ITEM_PLANO.itemPlanoId,
    });
    expect(gramasDoRascunho(item)).toBe(90);
    expect(kcalDoRascunho(item)).toBe(117);
  });

  it("busca livre começa na primeira medida caseira", () => {
    const item = rascunhoDaBusca(ALIMENTO);
    expect(montarItemInput(item)).toEqual({
      alimentoId: ALIMENTO.id,
      medidaId: ALIMENTO.medidas[0]!.id,
      quantidadeMedida: 1,
    });
    expect(gramasDoRascunho(item)).toBe(45);
    expect(kcalDoRascunho(item)).toBe(58.5);
  });

  it("anotação livre não inventa gramas nem energia", () => {
    const item = rascunhoLivre("Bolo da vizinha", null);
    expect(montarItemInput(item)).toEqual({ nomeLivre: "Bolo da vizinha" });
    expect(kcalDoRascunho(item)).toBeNull();
  });

  it("edição mantém o item gravado pelo id, sem virar busca", () => {
    const item = rascunhoExistente({
      id: "123e4567-e89b-12d3-a456-426614174003",
      alimentoId: ALIMENTO.id,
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
    });
    expect(montarItemInput(item)).toEqual({
      itemDiarioId: "123e4567-e89b-12d3-a456-426614174003",
    });
  });
});

describe("diário — textos", () => {
  it("convida a registrar também fora do plano e oferece a foto opcional", () => {
    expect(textosDiario.subtitulo).toContain("fora do plano");
    expect(textosDiario.form.foto).toContain("opcional");
    expect(textosDiario.form.fotoDescricao).toContain("só vocês dois veem");
    expect(textosInicio.resumo.abrirDiario).toBe("Abrir meu diário");
  });

  it("foto escolhida: JPEG/PNG até 5 MB, com motivo acolhedor", () => {
    expect(
      validarArquivoFoto({ nome: "almoco.jpg", mime: "image/jpeg", tamanhoBytes: 1024 }),
    ).toBeNull();
    expect(
      validarArquivoFoto({ nome: "almoco.png", mime: "image/png", tamanhoBytes: null }),
    ).toBeNull();
    expect(
      validarArquivoFoto({ nome: "exame.pdf", mime: "application/pdf", tamanhoBytes: 1024 }),
    ).toMatch(/JPEG ou PNG/);
    expect(
      validarArquivoFoto({
        nome: "almoco.jpg",
        mime: "image/jpeg",
        tamanhoBytes: 6 * 1024 * 1024,
      }),
    ).toMatch(/5 MB/);
  });
});
