import { describe, expect, it } from "vitest";

import { textosMetas } from "../textos";

describe("textos das metas do dia", () => {
  it("progresso em linguagem de caminho, sem cobrança nem ranking", () => {
    const todos = [
      textosMetas.titulo,
      textosMetas.descricao,
      textosMetas.vazioTitulo,
      textosMetas.vazioDescricao,
      textosMetas.resumo(0, 3),
      textosMetas.resumo(2, 3),
      ...Object.values(textosMetas.estados),
    ].join(" ");
    expect(todos).not.toMatch(/falh|ranking|vergonha|pregui|culpa/i);
    expect(textosMetas.estados.ainda_nao_anotado).toContain("Ainda");
    expect(textosMetas.estados.acima_da_faixa).toContain("Acontece");
  });

  it("meta automática do diário declara a fonte e os itens fora da soma", () => {
    expect(textosMetas.automaticaDiario).toContain("diário automaticamente");
    expect(textosMetas.automaticaDiarioSemRegistro).toContain(
      "registrar, esta meta se atualiza sozinha",
    );
    expect(textosMetas.itensSemDadosDiario(1)).toContain(
      "não entrou nesta soma",
    );
    expect(textosMetas.itensSemDadosDiario(3)).toContain(
      "não entraram nesta soma",
    );
  });

  it("resumo acolhe quem ainda não alcançou nenhuma", () => {
    expect(textosMetas.resumo(0, 1)).toContain("1 meta");
    expect(textosMetas.resumo(0, 3)).toContain("mais leve");
    expect(textosMetas.resumo(3, 3)).toContain("3 de 3");
  });
});
