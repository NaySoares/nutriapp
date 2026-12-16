import { describe, expect, it } from "vitest";
import type { ReactElement } from "react";
import { pdf, type DocumentProps } from "@react-pdf/renderer";
import type { PlanoPacienteRecord } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import {
  dadosPlanoAlimentarPdf,
  DocumentoPlanoAlimentar,
  DocumentoPlanoAlimentarPaciente,
  nomeArquivoPlanoAlimentarPdf,
  type DadosPlanoAlimentarPdf,
} from "./plano-alimentar";
import { aplicarOpcaoMedidasCaseirasPdf } from "./medidas-caseiras-pdf";

const perfil: PerfilConsultorio = {
  nome: "Ana Nutri",
  prefixoNome: "dra",
  crn: "123456",
};

function dadosExemplo(
  overrides: Partial<DadosPlanoAlimentarPdf> = {},
): DadosPlanoAlimentarPdf {
  return {
    nome: "Emagrecimento — semana 1",
    pacienteNome: "Maria Silva",
    criadoEm: "01/12/2026",
    metaKcal: 1800,
    objetivo: "Emagrecimento",
    descricao: "Beber 2 litros de água por dia.",
    refeicoes: [
      {
        nome: "Café da manhã",
        horario: "07:00",
        categoria: "Café da manhã",
        descricao: null,
        porcaoGramas: null,
        nutrientesSemItens: null,
        itens: [
          {
            nome: "Aveia em flocos",
            gramas: 40,
            medidaDescricao: "colher de sopa",
            quantidadeMedida: 4,
            nutrientes: {
              energiaKcal: 156,
              proteinaG: 5.6,
              lipidiosG: 2.8,
              carboidratoG: 26.4,
              fibraG: 4,
              sodioMg: 2,
            },
            substitutos: [
              {
                nome: "Granola",
                gramas: 40,
                medidaDescricao: "colher de sopa",
                quantidadeMedida: 4,
                nutrientes: {
                  energiaKcal: 180,
                  proteinaG: 4,
                  lipidiosG: 6,
                  carboidratoG: 28,
                  fibraG: null,
                  sodioMg: 10,
                },
              },
            ],
            composicao: null,
            descricaoEspecial: null,
          },
          {
            nome: "Leite desnatado",
            gramas: 200,
            medidaDescricao: null,
            quantidadeMedida: null,
            nutrientes: {
              energiaKcal: 70,
              proteinaG: 6.8,
              lipidiosG: 0.4,
              carboidratoG: 10,
              fibraG: null,
              sodioMg: 100,
            },
            substitutos: [],
            composicao: null,
            descricaoEspecial: null,
          },
        ],
      },
      {
        nome: "Almoço",
        horario: "12:30",
        categoria: "Almoço",
        descricao: "Montar o prato com metade de salada.",
        porcaoGramas: null,
        nutrientesSemItens: null,
        itens: [
          {
            nome: "Arroz branco cozido",
            gramas: 150,
            medidaDescricao: null,
            quantidadeMedida: null,
            nutrientes: {
              energiaKcal: 195,
              proteinaG: 3.8,
              lipidiosG: 0.3,
              carboidratoG: 42,
              fibraG: 0.6,
              sodioMg: 2,
            },
            substitutos: [],
            composicao: null,
            descricaoEspecial: null,
          },
        ],
      },
    ],
    ...overrides,
  };
}

function planoExemplo(): PlanoPacienteRecord {
  return {
    id: "plan-1",
    pacienteId: "paciente-1",
    nome: "Plano salvo",
    descricao: null,
    objetivo: null,
    categoria: null,
    metaKcal: null,
    distribuicaoMacros: null,
    versaoDe: null,
    criadoPor: "nutri-1",
    criadoEm: new Date("2026-12-01T12:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T12:00:00.000Z"),
    totais: {
      energiaKcal: 0,
      proteinaG: 0,
      lipidiosG: 0,
      carboidratoG: 0,
      fibraG: 0,
      sodioMg: 0,
    },
    refeicoes: [
      {
        id: "ref-2",
        refeicaoId: null,
        nome: "Jantar",
        descricao: null,
        tipo: "composta",
        categoria: "jantar",
        horario: "19:00",
        ordem: 1,
        porcaoGramas: 300,
        energiaKcal: 400,
        proteinaG: 30,
        lipidiosG: 10,
        carboidratoG: 40,
        fibraG: 5,
        sodioMg: 300,
        itens: [
          {
            id: "item-2",
            alimentoId: null,
            alimentoNome: "Sopa de legumes",
            gramas: 300,
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 1,
            energiaKcal: 180,
            proteinaG: 6,
            lipidiosG: 2,
            carboidratoG: 30,
            fibraG: 5,
            sodioMg: 300,
            substitutos: [],
            refeicaoEspecial: {
              refeicaoId: "receita-1",
              nome: "Sopa de legumes",
              descricao: "Sem sal adicional.",
              tipo: "composta",
              itens: [
                {
                  alimentoNome: "Batata",
                  gramas: 150,
                  medidaDescricao: "unidade média",
                  quantidadeMedida: 2,
                  energiaKcal: 90,
                },
                {
                  alimentoNome: "Cenoura",
                  gramas: 100,
                  energiaKcal: 40,
                },
              ],
            },
          },
          {
            id: "item-1",
            alimentoId: "food-1",
            alimentoNome: "Frango grelhado",
            gramas: 120,
            medidaId: null,
            medidaDescricao: null,
            quantidadeMedida: null,
            ordem: 0,
            energiaKcal: 220,
            proteinaG: 24,
            lipidiosG: 8,
            carboidratoG: 0,
            fibraG: 0,
            sodioMg: null,
            substitutos: [
              {
                alimentoNome: "Peixe grelhado",
                gramas: 120,
                medidaDescricao: "filé médio",
                quantidadeMedida: 1,
                energiaKcal: 200,
              },
            ],
            refeicaoEspecial: null,
          },
        ],
      },
      {
        id: "ref-1",
        refeicaoId: "receita-preparada",
        nome: "Vitamina proteica",
        descricao: null,
        tipo: "preparada",
        categoria: "lanche",
        horario: "16:00",
        ordem: 0,
        porcaoGramas: 250,
        energiaKcal: 210,
        proteinaG: 20,
        lipidiosG: 5,
        carboidratoG: 22,
        fibraG: 3,
        sodioMg: 120,
        itens: [],
      },
    ],
  };
}

/** Texto por página do PDF (streams hex WinAnsi, como no layout.test). */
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

describe("dadosPlanoAlimentarPdf", () => {
  it("ordena refeições e itens e mantém substituto, composição e ausência", () => {
    const dados = dadosPlanoAlimentarPdf(planoExemplo(), "Maria Silva");

    expect(dados.pacienteNome).toBe("Maria Silva");
    expect(dados.refeicoes.map((refeicao) => refeicao.nome)).toEqual([
      "Vitamina proteica",
      "Jantar",
    ]);
    // Receita preparada sem itens: valores gravados, sem inventar alimento.
    expect(dados.refeicoes[0]?.nutrientesSemItens?.energiaKcal).toBe(210);
    expect(dados.refeicoes[0]?.categoria).toBe("Lanche");
    const jantar = dados.refeicoes[1];
    expect(jantar?.itens.map((item) => item.nome)).toEqual([
      "Frango grelhado",
      "Sopa de legumes",
    ]);
    // Ausência continua null (nunca zero) e o substituto sem macros
    // gravados também.
    expect(jantar?.itens[0]?.nutrientes.sodioMg).toBeNull();
    expect(jantar?.itens[0]?.substitutos[0]?.nutrientes.proteinaG).toBeNull();
    // Medida caseira do substituto e dos alimentos do especial viaja
    // junto; quem não tem medida continua só em gramas (null).
    expect(jantar?.itens[0]?.substitutos[0]?.medidaDescricao).toBe(
      "filé médio",
    );
    expect(jantar?.itens[0]?.substitutos[0]?.quantidadeMedida).toBe(1);
    // Sem alimentoId no snapshot, o substituto não busca medida padrão.
    expect(jantar?.itens[0]?.substitutos[0]?.alimentoId).toBeNull();
    expect(jantar?.itens[1]?.composicao).toEqual([
      {
        nome: "Batata",
        alimentoId: null,
        gramas: 150,
        medidaDescricao: "unidade média",
        quantidadeMedida: 2,
      },
      {
        nome: "Cenoura",
        alimentoId: null,
        gramas: 100,
        medidaDescricao: null,
        quantidadeMedida: null,
      },
    ]);
    expect(jantar?.itens[1]?.descricaoEspecial).toBe("Sem sal adicional.");
  });
});

describe("nomeArquivoPlanoAlimentarPdf", () => {
  it("gera nome com paciente sem acento e data de geração", () => {
    expect(
      nomeArquivoPlanoAlimentarPdf(
        "Maria José da Silva",
        new Date(2026, 11, 14),
      ),
    ).toBe("plano-alimentar-maria-jose-da-silva-2026-12-14.pdf");
    expect(nomeArquivoPlanoAlimentarPdf("", new Date(2026, 11, 14))).toBe(
      "plano-alimentar-2026-12-14.pdf",
    );
    // PDF do paciente se distingue no nome do arquivo.
    expect(
      nomeArquivoPlanoAlimentarPdf(
        "Maria Silva",
        new Date(2026, 11, 14),
        "paciente",
      ),
    ).toBe("plano-alimentar-maria-silva-paciente-2026-12-14.pdf");
  });
});

describe("DocumentoPlanoAlimentar", () => {
  it("traz consultório, paciente, refeições, totais e observações", async () => {
    const paginas = await textoPorPagina(
      <DocumentoPlanoAlimentar dados={dadosExemplo()} perfil={perfil} />,
    );
    const texto = paginas.join("\n");

    // Cabeçalho do consultório com prefixo e CRN.
    expect(texto).toContain("Dra. Ana Nutri");
    expect(texto).toContain("Nutricionista — CRN 123456");
    expect(texto).toContain("Plano alimentar");
    // Paciente, plano, objetivo, data e meta em destaque no cartão.
    expect(texto).toContain("Maria Silva");
    expect(texto).toContain("Emagrecimento — semana 1");
    expect(texto).toContain("01/12/2026");
    expect(texto).toContain("1.800 kcal/dia");
    // Refeições como seções com horário, alimentos e quantidades
    // (medida caseira + gramas).
    expect(texto).toContain("Café da manhã · 07:00");
    expect(texto).toContain("Aveia em flocos");
    expect(texto).toContain("4 × colher de sopa (40 g)");
    expect(texto).toContain("200 g");
    // Substituto também sai em medida caseira + gramas juntos.
    expect(texto).toContain("Substituto: Granola — 4 × colher de sopa (40 g)");
    expect(texto).toContain("Montar o prato com metade de salada.");
    // Totais por refeição e do dia (soma dos itens; substituto fora).
    expect(texto).toContain("Total da refeição");
    expect(texto).toContain("226 kcal");
    expect(texto).toContain("Total do dia");
    expect(texto).toContain("421 kcal");
    expect(texto).toContain("Diferença para a meta");
    expect(texto).toContain("-1.379 kcal");
    // Fibra do café é parcial (leite sem dado): nota de ausentes, sem
    // somar o ausente como zero silencioso.
    expect(texto).toContain("Dados nutricionais ausentes");
    expect(texto).toContain("Leite desnatado — Fibra");
    // Observações da descrição do plano e rodapé paginado.
    expect(texto).toContain("Observações");
    expect(texto).toContain("Beber 2 litros de água por dia.");
    expect(texto).toContain("Plano alimentar gerado pelo SalgaApp em");
    expect(texto).toContain("Página 1 de");
  }, 15000);

  it("nutriente sem nenhum dado vira — e não zero; refeição vazia é avisada", async () => {
    const dados = dadosExemplo({
      metaKcal: null,
      descricao: null,
      objetivo: null,
      refeicoes: [
        {
          nome: "Ceia",
          horario: null,
          categoria: "Ceia",
          descricao: null,
          porcaoGramas: null,
          nutrientesSemItens: null,
          itens: [
            {
              nome: "Chá de camomila",
              gramas: 200,
              medidaDescricao: null,
              quantidadeMedida: null,
              nutrientes: {
                energiaKcal: null,
                proteinaG: null,
                lipidiosG: null,
                carboidratoG: null,
                fibraG: null,
                sodioMg: null,
              },
              substitutos: [],
              composicao: null,
              descricaoEspecial: null,
            },
          ],
        },
        {
          nome: "Lanche",
          horario: "16:00",
          categoria: "Lanche",
          descricao: null,
          porcaoGramas: null,
          nutrientesSemItens: null,
          itens: [],
        },
      ],
    });
    const paginas = await textoPorPagina(
      <DocumentoPlanoAlimentar dados={dados} perfil={perfil} />,
    );
    const texto = paginas.join("\n");

    expect(texto).toContain("Chá de camomila");
    expect(texto).not.toContain("0 kcal");
    expect(texto).toContain("Nenhum alimento nesta refeição.");
    expect(texto).not.toContain("Observações");
    expect(texto).not.toContain("Meta energética");
  }, 15000);

  it("plano longo quebra com faixa compacta e cabeçalho de tabela repetido", async () => {
    const refeicoes = Array.from({ length: 6 }, (_, refeicao) => ({
      nome: `Refeição ${refeicao + 1}`,
      horario: `${String(6 + refeicao * 2).padStart(2, "0")}:00`,
      categoria: null,
      descricao: null,
      porcaoGramas: null,
      nutrientesSemItens: null,
      itens: Array.from({ length: 8 }, (_, item) => ({
        nome: `Alimento ${refeicao + 1}.${item + 1}`,
        gramas: 100,
        medidaDescricao: null,
        quantidadeMedida: null,
        nutrientes: {
          energiaKcal: 100,
          proteinaG: 5,
          lipidiosG: 2,
          carboidratoG: 15,
          fibraG: 1,
          sodioMg: 10,
        },
        substitutos: [],
        composicao: null,
        descricaoEspecial: null,
      })),
    }));
    const paginas = await textoPorPagina(
      <DocumentoPlanoAlimentar
        dados={dadosExemplo({ refeicoes })}
        perfil={perfil}
      />,
    );

    expect(paginas.length).toBeGreaterThanOrEqual(2);
    const segunda = paginas[1] ?? "";
    // Faixa compacta: nome com prefixo + título curto, sem CRN.
    expect(segunda).toContain("Dra. Ana Nutri");
    expect(segunda).toContain("Plano alimentar");
    expect(segunda).not.toContain("CRN 123456");
    expect(segunda).toContain("Página 2 de");
  }, 15000);
});

describe("DocumentoPlanoAlimentarPaciente", () => {
  it("simplificado: alimento, medida + gramas, refeições e observações, SEM macros", async () => {
    const paginas = await textoPorPagina(
      <DocumentoPlanoAlimentarPaciente dados={dadosExemplo()} perfil={perfil} />,
    );
    const texto = paginas.join("\n");

    // Identidade SalgaApp, profissional, paciente e plano.
    expect(texto).toContain("Dra. Ana Nutri");
    expect(texto).toContain("Maria Silva");
    expect(texto).toContain("Emagrecimento — semana 1");
    expect(texto).toContain("Plano alimentar gerado pelo SalgaApp em");
    // Refeições com horário, item com medida e item só em gramas.
    expect(texto).toContain("Café da manhã · 07:00");
    expect(texto).toContain("Aveia em flocos");
    expect(texto).toContain("4 × colher de sopa (40 g)");
    expect(texto).toContain("Leite desnatado");
    expect(texto).toContain("200 g");
    expect(texto).toContain("Arroz branco cozido");
    expect(texto).toContain("150 g");
    // Substituto em medida caseira + gramas e observações, sem
    // valores nutricionais.
    expect(texto).toContain("Substituto: Granola — 4 × colher de sopa (40 g)");
    expect(texto).toContain("Montar o prato com metade de salada.");
    expect(texto).toContain("Observações");
    expect(texto).toContain("Beber 2 litros de água por dia.");
    // Nada técnico: sem kcal, macros, meta, totais ou nota de ausentes.
    expect(texto).not.toContain("kcal");
    expect(texto).not.toContain("Carboidratos");
    expect(texto).not.toContain("Proteínas");
    expect(texto).not.toContain("Lipídios");
    expect(texto).not.toContain("Meta energética");
    expect(texto).not.toContain("Total do dia");
    expect(texto).not.toContain("Total da refeição");
    expect(texto).not.toContain("Dados nutricionais ausentes");
  }, 15000);
});

describe("substituto com medida nos dois PDFs (opção de medidas)", () => {
  it("incluindo: substituto sai em quantidade × medida (gramas) nos dois documentos", async () => {
    const dados = aplicarOpcaoMedidasCaseirasPdf(dadosExemplo(), true);
    for (const elemento of [
      <DocumentoPlanoAlimentar key="nutri" dados={dados} perfil={perfil} />,
      <DocumentoPlanoAlimentarPaciente
        key="paciente"
        dados={dados}
        perfil={perfil}
      />,
    ]) {
      const texto = (await textoPorPagina(elemento)).join("\n");
      expect(texto).toContain(
        "Substituto: Granola — 4 × colher de sopa (40 g)",
      );
    }
  }, 15000);

  it("não incluindo: substituto sai só em gramas nos dois documentos", async () => {
    const dados = aplicarOpcaoMedidasCaseirasPdf(dadosExemplo(), false);
    for (const elemento of [
      <DocumentoPlanoAlimentar key="nutri" dados={dados} perfil={perfil} />,
      <DocumentoPlanoAlimentarPaciente
        key="paciente"
        dados={dados}
        perfil={perfil}
      />,
    ]) {
      const texto = (await textoPorPagina(elemento)).join("\n");
      expect(texto).toContain("Substituto: Granola — 40 g");
      expect(texto).not.toContain("colher de sopa");
    }
  }, 15000);
});
