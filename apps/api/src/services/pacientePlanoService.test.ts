import { describe, expect, it, vi } from "vitest";
import type { PlanoPacienteInterno } from "../repositories/pacientePlanoRepository.js";
import { createPacientePlanoService } from "./pacientePlanoService.js";

const PACIENTE = "00000000-0000-4000-8000-0000000000a2";
const NUTRI = "00000000-0000-4000-8000-0000000000a1";
const PLANO_ATUAL = "00000000-0000-4000-8000-0000000000c1";
const PLANO_ANTIGO = "00000000-0000-4000-8000-0000000000c2";
const REFEICAO = "00000000-0000-4000-8000-0000000000d1";
const AVEIA = "00000000-0000-4000-8000-0000000000e1";

function planoInterno(
  id: string,
  nome: string,
  atualizadoEm: string,
): PlanoPacienteInterno {
  return {
    plano: {
      id,
      nome,
      descricao: null,
      objetivo: null,
      atualizadoEm,
      refeicoes: [
        {
          id: REFEICAO,
          nome: "Café da manhã",
          descricao: null,
          categoria: "cafe_da_manha",
          horario: "07:00",
          itens: [
            {
              nome: "Aveia em flocos",
              porcao: {
                gramas: 30,
                medidaDescricao: "colher de sopa cheia",
                quantidadeMedida: 2,
              },
              composicao: null,
              substitutos: [],
            },
          ],
        },
      ],
    },
    refeicoesListaCompras: [
      {
        nome: "Café da manhã",
        itens: [
          {
            alimentoId: AVEIA,
            nome: "Aveia em flocos",
            porcao: {
              gramas: 30,
              medidaDescricao: "colher de sopa cheia",
              quantidadeMedida: 2,
            },
            composicao: null,
          },
        ],
      },
    ],
  };
}

function montarServico(opcoes: {
  planos?: PlanoPacienteInterno[];
  marcadas?: Set<string>;
  sessaoValida?: boolean;
} = {}) {
  const planos = opcoes.planos ?? [
    planoInterno(PLANO_ATUAL, "Plano atual", "2026-12-18T12:00:00.000Z"),
    planoInterno(PLANO_ANTIGO, "Plano antigo", "2026-11-01T12:00:00.000Z"),
  ];
  const marcadas = opcoes.marcadas ?? new Set<string>();
  const planosPaciente = {
    listPlanosDoPaciente: vi.fn(async () => planos),
    findPlanoDoPaciente: vi.fn(
      async (_pacienteId: string, planoId: string) =>
        planos.find((plano) => plano.plano.id === planoId) ?? null,
    ),
    findProximaConsulta: vi.fn(async () => null),
    listChavesMarcadas: vi.fn(async () => new Set(marcadas)),
    definirMarcacao: vi.fn(
      async (
        _pacienteId: string,
        _planoId: string,
        chave: string,
        marcado: boolean,
      ) => {
        if (marcado) marcadas.add(chave);
        else marcadas.delete(chave);
      },
    ),
    limparMarcacoes: vi.fn(async () => marcadas.clear()),
  };
  const service = createPacientePlanoService({
    contasPaciente: {
      findSessaoValidaById: vi.fn(async () =>
        opcoes.sessaoValida === false
          ? null
          : ({
              id: "sessao",
              contaPacienteId: "conta",
              criadoEm: new Date(),
              contaPaciente: {
                paciente: { id: PACIENTE, nutricionistaId: NUTRI },
              },
            } as never),
      ),
    },
    planosPaciente: planosPaciente as never,
    settings: {
      findSettings: vi.fn(async () => ({ timezone: "America/Sao_Paulo" }) as never),
    },
  });
  return { service, planosPaciente, marcadas };
}

describe("início e plano do paciente (serviço)", () => {
  it("plano atual é o mais recente; os demais são anteriores resumidos", async () => {
    const { service } = montarServico();
    const result = await service.plano("sessao");
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.plano?.id).toBe(PLANO_ATUAL);
    expect(result.data.anteriores.map((plano) => plano.id)).toEqual([
      PLANO_ANTIGO,
    ]);
  });

  it("sem nenhum plano, plano null e anteriores vazios (sem erro)", async () => {
    const { service } = montarServico({ planos: [] });
    const result = await service.plano("sessao");
    expect(result).toEqual({
      success: true,
      data: { plano: null, anteriores: [] },
    });
    const lista = await service.listaCompras("sessao");
    expect(lista.success && lista.data.planoId).toBeNull();
  });

  it("sessão inválida é UNAUTHORIZED em todas as leituras", async () => {
    const { service } = montarServico({ sessaoValida: false });
    expect(await service.inicio("sessao")).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
    expect(await service.plano("sessao")).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });

  it("resumo do dia usa o fuso da nutricionista e a próxima refeição", async () => {
    const { service, planosPaciente } = montarServico();
    // 2026-12-19T08:30Z = 05:30 em America/Sao_Paulo: café das 07:00 vem aí.
    const result = await service.inicio(
      "sessao",
      new Date("2026-12-19T08:30:00.000Z"),
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.data).toBe("2026-12-19");
    expect(result.data.horaLocal).toBe("05:30");
    expect(result.data.proximaRefeicao?.nome).toBe("Café da manhã");
    expect(result.data.planoAtual?.id).toBe(PLANO_ATUAL);
    expect(planosPaciente.findProximaConsulta).toHaveBeenCalledWith(
      PACIENTE,
      "2026-12-19",
      "05:30",
    );
  });

  it("lista de compras deriva do plano atual e conta só marcação vigente", async () => {
    const { service } = montarServico({
      marcadas: new Set([`alimento:${AVEIA}`, "nome:item-que-saiu-do-plano"]),
    });
    const result = await service.listaCompras("sessao");
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.itens).toHaveLength(1);
    expect(result.data.itens[0]?.marcado).toBe(true);
    // A marcação órfã não infla o progresso.
    expect(result.data.totalMarcados).toBe(1);
  });

  it("marcar item fora da lista é NOT_FOUND e não grava nada", async () => {
    const { service, planosPaciente } = montarServico();
    const result = await service.marcarItemListaCompras("sessao", {
      chave: "nome:chocolate",
      marcado: true,
    });
    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
    expect(planosPaciente.definirMarcacao).not.toHaveBeenCalled();
  });

  it("marcar e desmarcar persistem pela chave do item", async () => {
    const { service, marcadas } = montarServico();
    const chave = `alimento:${AVEIA}`;
    const marcado = await service.marcarItemListaCompras("sessao", {
      chave,
      marcado: true,
    });
    expect(marcado.success && marcado.data.totalMarcados).toBe(1);
    expect(marcadas.has(chave)).toBe(true);
    const desmarcado = await service.marcarItemListaCompras("sessao", {
      chave,
      marcado: false,
    });
    expect(desmarcado.success && desmarcado.data.totalMarcados).toBe(0);
    expect(marcadas.has(chave)).toBe(false);
  });

  it("detalhe de plano que não é do paciente é NOT_FOUND", async () => {
    const { service } = montarServico();
    const result = await service.planoDetalhe(
      "sessao",
      "00000000-0000-4000-8000-0000000000ff",
    );
    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});
