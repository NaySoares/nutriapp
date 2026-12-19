import { describe, expect, it } from "vitest";
import {
  chaveItemListaCompras,
  formatarPorcaoPaciente,
  montarListaCompras,
  proximaRefeicaoDoDia,
  type RefeicaoListaComprasInput,
} from "./listaCompras.js";
import {
  pacienteInicioResponseSchema,
  pacientePlanoResponseSchema,
  resumoDiarioPacienteSchema,
  resumoMetasPacienteSchema,
} from "./schemas.js";

const UUID = "123e4567-e89b-12d3-a456-426614174000";
const UUID2 = "123e4567-e89b-12d3-a456-426614174001";

const porcao = (gramas: number) => ({
  gramas,
  medidaDescricao: null,
  quantidadeMedida: null,
});

describe("lista de compras derivada do plano", () => {
  const refeicoes: RefeicaoListaComprasInput[] = [
    {
      nome: "Café da manhã",
      itens: [
        {
          alimentoId: UUID,
          nome: "Aveia em flocos",
          porcao: { gramas: 30, medidaDescricao: "colher de sopa cheia", quantidadeMedida: 2 },
          composicao: null,
        },
        {
          alimentoId: null,
          nome: "Vitamina de banana",
          porcao: porcao(250),
          composicao: [
            { alimentoId: UUID2, nome: "Banana prata", porcao: porcao(100) },
            { alimentoId: null, nome: "Leite integral", porcao: porcao(150) },
          ],
        },
      ],
    },
    {
      nome: "Lanche",
      itens: [
        {
          alimentoId: UUID,
          nome: "Aveia em flocos",
          porcao: porcao(15),
          composicao: null,
        },
        {
          alimentoId: null,
          nome: "leite integral",
          porcao: porcao(100),
          composicao: null,
        },
        {
          // Receita preparada sem composição: entra pelo nome dela.
          alimentoId: null,
          nome: "Sopa da casa",
          porcao: porcao(300),
          composicao: [],
        },
      ],
    },
  ];

  it("soma o mesmo alimento entre refeições e usa a composição da receita", () => {
    const lista = montarListaCompras(refeicoes);
    const aveia = lista.find((item) => item.nome === "Aveia em flocos");
    expect(aveia?.gramasPorDia).toBe(45);
    expect(aveia?.ocorrencias).toHaveLength(2);
    // A receita não vira item; os alimentos dela, sim.
    expect(lista.some((item) => item.nome === "Vitamina de banana")).toBe(false);
    expect(lista.find((item) => item.nome === "Banana prata")?.gramasPorDia).toBe(100);
    // Nome sem vínculo casa sem acento/caixa: leite soma 150 + 100.
    const leite = lista.find((item) => item.chave === "nome:leite integral");
    expect(leite?.gramasPorDia).toBe(250);
    expect(lista.find((item) => item.nome === "Sopa da casa")?.gramasPorDia).toBe(300);
  });

  it("ordena pelo nome e aplica as marcações pela chave", () => {
    const chaveAveia = chaveItemListaCompras({ alimentoId: UUID, nome: "Aveia em flocos" });
    const lista = montarListaCompras(refeicoes, new Set([chaveAveia]));
    expect(lista.map((item) => item.nome)).toEqual([
      "Aveia em flocos",
      "Banana prata",
      "Leite integral",
      "Sopa da casa",
    ]);
    expect(lista[0]?.marcado).toBe(true);
    expect(lista[1]?.marcado).toBe(false);
  });

  it("plano sem refeições gera lista vazia, sem inventar item", () => {
    expect(montarListaCompras([])).toEqual([]);
  });
});

describe("próxima refeição do dia", () => {
  const refeicoes = [
    { id: UUID, nome: "Café da manhã", categoria: "cafe_da_manha" as const, horario: "07:00" },
    { id: UUID2, nome: "Almoço", categoria: "almoco" as const, horario: "12:30" },
    { id: UUID, nome: "Ceia", categoria: "ceia" as const, horario: null },
  ];

  it("é a primeira com horário ainda por vir", () => {
    expect(proximaRefeicaoDoDia(refeicoes, "09:15")?.nome).toBe("Almoço");
    expect(proximaRefeicaoDoDia(refeicoes, "06:00")?.nome).toBe("Café da manhã");
  });

  it("sem horário restante, null — não inventa próxima", () => {
    expect(proximaRefeicaoDoDia(refeicoes, "23:59")).toBeNull();
    expect(proximaRefeicaoDoDia([], "08:00")).toBeNull();
  });
});

describe("formatação da porção do paciente", () => {
  it("medida caseira + gramas, como no PDF do paciente", () => {
    expect(
      formatarPorcaoPaciente({
        gramas: 30,
        medidaDescricao: "colher de sopa cheia",
        quantidadeMedida: 2,
      }),
    ).toBe("2 × colher de sopa cheia (30 g)");
  });

  it("sem medida, só gramas (com vírgula decimal quando precisa)", () => {
    expect(formatarPorcaoPaciente(porcao(200))).toBe("200 g");
    expect(formatarPorcaoPaciente(porcao(12.5))).toBe("12,5 g");
  });
});

describe("contratos do início e do plano", () => {
  it("plano do paciente não carrega nutriente nem meta energética", () => {
    const resposta = pacientePlanoResponseSchema.parse({
      plano: {
        id: UUID,
        nome: "Plano de junho",
        descricao: "Beber água ao longo do dia.",
        objetivo: "Reeducação alimentar",
        atualizadoEm: "2026-12-18T12:00:00.000Z",
        refeicoes: [
          {
            id: UUID2,
            nome: "Café da manhã",
            descricao: null,
            categoria: "cafe_da_manha",
            horario: "07:00",
            itens: [
              {
                nome: "Aveia em flocos",
                porcao: { gramas: 30, medidaDescricao: "colher de sopa cheia", quantidadeMedida: 2 },
                composicao: null,
                substitutos: [
                  { nome: "Granola", porcao: porcao(25) },
                ],
                // Campo técnico fora do contrato é descartado, não vaza.
                energiaKcal: 114,
              },
            ],
          },
        ],
      },
      anteriores: [],
    });
    expect(JSON.stringify(resposta)).not.toContain("energiaKcal");
  });

  it("início sem plano e sem consulta é válido (estado vazio guiado)", () => {
    const inicio = pacienteInicioResponseSchema.parse({
      data: "2026-12-19",
      horaLocal: "08:30",
      planoAtual: null,
      refeicoesHoje: [],
      proximaRefeicao: null,
      proximaConsulta: null,
    });
    expect(inicio.planoAtual).toBeNull();
  });

  it("resumos tolerantes de diário/metas ignoram campos extras", () => {
    expect(
      resumoDiarioPacienteSchema.parse({
        data: "2026-12-19",
        refeicoesRegistradas: 2,
        energiaKcal: 640,
        qualquerCampoFuturo: true,
      }).refeicoesRegistradas,
    ).toBe(2);
    expect(
      resumoMetasPacienteSchema.parse({
        data: "2026-12-19",
        total: 3,
        concluidas: 1,
      }).concluidas,
    ).toBe(1);
    // Fora do formato mínimo: recusa (o aplicativo mostra indisponível).
    expect(
      resumoDiarioPacienteSchema.safeParse({ refeicoes: 2 }).success,
    ).toBe(false);
  });
});
