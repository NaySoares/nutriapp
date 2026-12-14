import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { pdf, View, type DocumentProps } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import {
  dimensoesLogoPdf,
  PdfLayout,
  Secao,
  Tabela,
  TextoVazio,
} from "./layout";

const perfil: PerfilConsultorio = {
  nome: "Ana Nutri",
  prefixoNome: "dra",
  crn: "123456",
};

/**
 * Texto por página do PDF: cada página é um stream de conteúdo e os
 * textos saem como hex (WinAnsi) em operadores TJ — decodifica os
 * grupos hex de cada stream e junta na ordem de renderização.
 */
async function textoPorPagina(elemento: ReactElement<DocumentProps>) {
  const pdfString = await pdf(elemento).toString();
  return pdfString
    .split("\nstream\n")
    .slice(1)
    .map((parte) => parte.split("endstream")[0] ?? "")
    .map((trecho) =>
      [...trecho.matchAll(/<([0-9a-fA-F]+)>/g)]
        .map((m) => Buffer.from(m[1] ?? "", "hex").toString("latin1"))
        .join("")
        .replace(/\u0097/g, "—"),
    );
}

describe("dimensoesLogoPdf", () => {
  it("mantém a altura máxima para logo de proporção comum", () => {
    expect(dimensoesLogoPdf(2)).toEqual({ width: 72, height: 36 });
  });

  it("logo muito larga encolhe a altura sem distorcer", () => {
    expect(dimensoesLogoPdf(10)).toEqual({ width: 120, height: 12 });
  });

  it("logo muito alta/estreita mantém a altura máxima", () => {
    const dimensoes = dimensoesLogoPdf(0.25);
    expect(dimensoes?.height).toBe(36);
    expect(dimensoes?.width).toBe(9);
  });

  it("proporção inválida retorna null (cabeçalho só com texto)", () => {
    expect(dimensoesLogoPdf(0)).toBeNull();
    expect(dimensoesLogoPdf(-1)).toBeNull();
    expect(dimensoesLogoPdf(Number.NaN)).toBeNull();
  });
});

describe("PdfLayout em documento longo", () => {
  it("cabeçalho completo só na 1ª página e faixa compacta nas seguintes", async () => {
    const linhas = Array.from({ length: 80 }, (_, i) => ({
      celulas: [`Paciente ${i}`, `R$ ${i},00`],
    }));
    const paginas = await textoPorPagina(
      <PdfLayout
        titulo="Relatório completo do consultório"
        tituloCurto="Relatório do consultório"
        perfil={perfil}
        geradoEm="14/12/2026"
      >
        <Secao titulo="Receitas">
          <Tabela
            colunas={[
              { titulo: "Paciente", flex: 2 },
              { titulo: "Valor", flex: 1, alinhamento: "direita" },
            ]}
            linhas={linhas}
          />
        </Secao>
      </PdfLayout>,
    );

    expect(paginas.length).toBeGreaterThanOrEqual(2);
    const [primeira, segunda] = paginas as [string, string];
    // 1ª página: nome com prefixo, CRN e título completo.
    expect(primeira).toContain("Dra. Ana Nutri");
    expect(primeira).toContain("Nutricionista — CRN 123456");
    expect(primeira).toContain("Relatório completo do consultório");
    // Páginas seguintes: faixa compacta (nome com prefixo + título
    // curto), sem repetir CRN nem o título completo.
    expect(segunda).toContain("Dra. Ana Nutri");
    expect(segunda).toContain("Relatório do consultório");
    expect(segunda).not.toContain("CRN 123456");
    expect(segunda).not.toContain("Relatório completo");
    // Cabeçalho da tabela repetido na quebra de página.
    expect(primeira).toContain("Paciente");
    expect(segunda).toContain("Paciente");
    expect(segunda).toContain("Valor");
    // Rodapé discreto + paginação em todas as páginas.
    expect(primeira).toContain(
      "Relatório gerado pelo SalgaApp em 14/12/2026.",
    );
    expect(segunda).toContain("Página 2 de");
  }, 15000);

  it("título de seção não fica órfão no fim da página", async () => {
    const paginas = await textoPorPagina(
      <PdfLayout
        titulo="Relatório do consultório"
        perfil={perfil}
        geradoEm="14/12/2026"
      >
        {/* Ocupa quase a página toda: sobra menos que a presença
            mínima do título da seção seguinte. */}
        <View style={{ height: 640 }} />
        <Secao titulo="Seção seguinte">
          <TextoVazio>Conteúdo da seção.</TextoVazio>
        </Secao>
      </PdfLayout>,
    );

    expect(paginas.length).toBeGreaterThanOrEqual(2);
    expect(paginas[0]).not.toContain("Seção seguinte");
    expect(paginas[1]).toContain("Seção seguinte");
    expect(paginas[1]).toContain("Conteúdo da seção.");
  }, 15000);
});
