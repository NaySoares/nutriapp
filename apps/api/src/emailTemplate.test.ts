import { describe, expect, it } from "vitest";
import { escapeHtml, montarEmailTemplate } from "./emailTemplate.js";

const base = {
  titulo: "Confirme seu e-mail",
  preheader: "Confirme seu e-mail para entrar no SalgaApp.",
  paragrafos: ["Bem-vindo ao SalgaApp! Confirme seu e-mail para entrar."],
  acao: {
    rotulo: "Confirmar e-mail",
    url: "https://app.exemplo.com/verificar-email?token=abc123",
  },
  paragrafosFinais: [
    "O link expira em 1 hora. Se você não criou esta conta, ignore este e-mail.",
  ],
  motivo:
    "Você recebeu este e-mail porque uma conta foi criada no SalgaApp com este endereço.",
  suporte: "suporte@axioslab.com.br",
};

describe("escapeHtml", () => {
  it("escapa &, <, >, aspas duplas e simples", () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'y'`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;"
    );
  });
});

describe("montarEmailTemplate — HTML", () => {
  const { html } = montarEmailTemplate(base);

  it("tem a moldura padrão: lang pt-BR, fundo, cartão 560px e marca em texto", () => {
    expect(html).toContain('<html lang="pt-BR"');
    expect(html).toContain("background-color:#f6f8f5");
    expect(html).toContain("max-width:560px");
    expect(html).toContain("border-top:4px solid #287653");
    expect(html).toContain(">SalgaApp</p>");
    expect(html).not.toContain("<img");
  });

  it("tem preheader oculto, título e parágrafos", () => {
    expect(html).toContain("display:none");
    expect(html).toContain(base.preheader);
    expect(html).toContain("<h1");
    expect(html).toContain("Confirme seu e-mail</h1>");
    expect(html).toContain(base.paragrafos[0]);
    expect(html).toContain(base.paragrafosFinais[0]);
  });

  it("tem botão verde de ação e a URL alternativa em texto pequeno", () => {
    expect(html).toContain(`href="${base.acao.url}"`);
    expect(html).toContain("background-color:#ffffff");
    expect(html).toContain('bgcolor="#287653"');
    expect(html).toContain(">Confirmar e-mail</a>");
    expect(html).toContain("Se o botão não funcionar, copie e cole");
    // URL aparece no botão e de novo como alternativa visível
    expect(html.split(base.acao.url).length - 1).toBeGreaterThanOrEqual(3);
  });

  it("tem rodapé com motivo do envio e suporte clicável", () => {
    expect(html).toContain(base.motivo);
    expect(html).toContain('href="mailto:suporte@axioslab.com.br"');
    expect(html).toContain(">suporte@axioslab.com.br</a>");
  });

  it("escapa variáveis (título, parágrafos, URL, motivo e suporte)", () => {
    const malicioso = montarEmailTemplate({
      ...base,
      titulo: '<img src=x onerror="alert(1)">',
      paragrafos: ["<script>alert(1)</script>"],
      acao: { rotulo: "<b>Clique</b>", url: 'https://x.com/?a="><script>' },
      motivo: "Motivo <b>negrito</b>",
      suporte: '"><script>alert(1)</script>',
    });
    expect(malicioso.html).not.toContain("<script>");
    expect(malicioso.html).not.toContain("<img");
    expect(malicioso.html).toContain("&lt;script&gt;");
    expect(malicioso.html).toContain("&lt;b&gt;Clique&lt;/b&gt;");
  });

  it("sem ação, não renderiza botão nem URL alternativa", () => {
    const semAcao = montarEmailTemplate({ ...base, acao: undefined });
    expect(semAcao.html).not.toContain("Se o botão não funcionar");
    expect(semAcao.texto).not.toContain(base.acao.url);
  });

  it("links adicionais aparecem depois do botão", () => {
    const comLink = montarEmailTemplate({
      ...base,
      linksAdicionais: [
        { rotulo: "Esqueceu a senha? Recupere aqui", url: "https://app.exemplo.com/recuperar-senha" },
      ],
    });
    expect(comLink.html).toContain(
      '>Esqueceu a senha? Recupere aqui</a>'
    );
    expect(comLink.texto).toContain(
      "Esqueceu a senha? Recupere aqui: https://app.exemplo.com/recuperar-senha"
    );
  });
});

describe("montarEmailTemplate — texto puro", () => {
  const { texto } = montarEmailTemplate(base);

  it("mantém o mesmo conteúdo: título, parágrafos, ação com link cru e rodapé", () => {
    expect(texto).toContain("Confirme seu e-mail");
    expect(texto).toContain(base.paragrafos[0]);
    expect(texto).toContain(`Confirmar e-mail: ${base.acao.url}`);
    expect(texto).toContain(base.paragrafosFinais[0]);
    expect(texto).toContain(base.motivo);
    expect(texto).toContain(
      "Precisa de ajuda? Fale com o suporte: suporte@axioslab.com.br"
    );
    expect(texto).not.toContain("<p>");
  });
});
