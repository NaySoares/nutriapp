import { describe, expect, it } from "vitest";

import { textosInicio, textosMensagens } from "../textos";

describe("textos das mensagens", () => {
  it("avisa que não é urgência e não promete resposta imediata", () => {
    expect(textosMensagens.avisoNaoUrgencia).toContain("emergência");
    expect(textosMensagens.avisoNaoUrgencia).toContain(
      "sem resposta imediata",
    );
    expect(textosMensagens.descricao("Dra. Ana")).toContain(
      "ritmo do acompanhamento",
    );
  });

  it("pausa é acolhedora, mantém o histórico e não expõe financeiro", () => {
    const texto = `${textosMensagens.pausadoTitulo} ${textosMensagens.pausadoDescricao}`;
    expect(texto).toContain("pausado no aplicativo");
    expect(texto).toContain("histórico continua");
    expect(texto).not.toMatch(/assinatura|pagamento|cobrança/i);
  });

  it("início oferece a entrada das mensagens", () => {
    expect(textosInicio.resumo.mensagensTitulo).toContain("Mensagens");
    expect(textosMensagens.novas(1)).toContain("1 mensagem nova");
    expect(textosMensagens.novas(3)).toContain("3 mensagens novas");
  });
});
