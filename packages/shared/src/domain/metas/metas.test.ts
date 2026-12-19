import { describe, expect, it } from "vitest";
import {
  CATALOGO_METAS,
  LIMITE_METAS_ATIVAS,
  metaDoCatalogo,
  sugerirAlvosDoPlano,
} from "./catalogo.js";
import {
  calcularProgressoMetaPaciente,
  inicioPeriodoMeta,
} from "./progresso.js";
import {
  metasConjuntoInputSchema,
  registroMetaInputSchema,
  validarAlvoMeta,
  validarRegistroMeta,
} from "./schemas.js";

const registro = (valor: number | null, feito: boolean | null = null, nota: string | null = null) => ({
  data: "2026-12-19",
  valor,
  feito,
  nota,
  atualizadoEm: "2026-12-19T12:00:00.000Z",
});

describe("catálogo de metas", () => {
  it("tem as 12 metas aprovadas nas três categorias, sem código repetido", () => {
    expect(CATALOGO_METAS).toHaveLength(12);
    expect(new Set(CATALOGO_METAS.map((m) => m.codigo)).size).toBe(12);
    expect(CATALOGO_METAS.filter((m) => m.categoria === "plano").map((m) => m.codigo)).toEqual([
      "calorias_faixa",
      "proteina_minima",
    ]);
    expect(CATALOGO_METAS.filter((m) => m.categoria === "habito")).toHaveLength(7);
    expect(CATALOGO_METAS.filter((m) => m.categoria === "acompanhamento")).toHaveLength(3);
  });

  it("sugere faixa e proteína a partir do plano atual", () => {
    expect(
      sugerirAlvosDoPlano({ metaKcal: 2000, distribuicaoMacros: { proteinaPct: 30 } }),
    ).toEqual({ caloriasFaixa: { min: 1800, max: 2200 }, proteinaMinimaG: 150 });
    // Sem distribuição definida usa 30% de proteína.
    expect(sugerirAlvosDoPlano({ metaKcal: 1600, distribuicaoMacros: null })).toEqual({
      caloriasFaixa: { min: 1450, max: 1750 },
      proteinaMinimaG: 120,
    });
    expect(sugerirAlvosDoPlano(null)).toEqual({
      caloriasFaixa: null,
      proteinaMinimaG: null,
    });
    expect(sugerirAlvosDoPlano({ metaKcal: null, distribuicaoMacros: null })).toEqual({
      caloriasFaixa: null,
      proteinaMinimaG: null,
    });
  });
});

describe("conjunto de metas", () => {
  it("limita o conjunto pequeno e recusa código repetido ou fora do catálogo", () => {
    const sete = CATALOGO_METAS.slice(0, LIMITE_METAS_ATIVAS + 1).map((m) => ({
      codigo: m.codigo,
    }));
    expect(metasConjuntoInputSchema.safeParse({ metas: sete }).success).toBe(false);
    expect(
      metasConjuntoInputSchema.safeParse({
        metas: [{ codigo: "agua" }, { codigo: "agua" }],
      }).success,
    ).toBe(false);
    expect(
      metasConjuntoInputSchema.safeParse({ metas: [{ codigo: "inventada" }] }).success,
    ).toBe(false);
    expect(metasConjuntoInputSchema.safeParse({ metas: [] }).success).toBe(true);
  });

  it("valida o alvo conforme o tipo da meta", () => {
    expect(validarAlvoMeta({ codigo: "calorias_faixa", alvoMin: 2200, alvoMax: 1800 })).toMatch(/menor/);
    expect(validarAlvoMeta({ codigo: "calorias_faixa", alvoMin: 1800 })).toMatch(/faixa/);
    expect(validarAlvoMeta({ codigo: "calorias_faixa", alvoMin: 1800, alvoMax: 2200 })).toBeNull();
    expect(validarAlvoMeta({ codigo: "agua" })).toMatch(/alvo/);
    expect(validarAlvoMeta({ codigo: "agua", alvoValor: 2000 })).toBeNull();
    expect(validarAlvoMeta({ codigo: "sem_refrigerante" })).toBeNull();
    expect(validarAlvoMeta({ codigo: "nao_faltar_consulta" })).toBeNull();
  });
});

describe("registro do paciente", () => {
  it("exige valor, feito ou nota e valida por tipo", () => {
    expect(registroMetaInputSchema.safeParse({}).success).toBe(false);
    expect(validarRegistroMeta("agua", { valor: 500 })).toBeNull();
    expect(validarRegistroMeta("agua", {})).toMatch(/valor/);
    expect(validarRegistroMeta("agua", { valor: 99999 })).toMatch(/Confira/);
    expect(validarRegistroMeta("sem_refrigerante", { feito: true })).toBeNull();
    expect(validarRegistroMeta("sintomas", { nota: "Dormi bem" })).toBeNull();
    expect(validarRegistroMeta("sintomas", {})).toMatch(/sentiu/);
    expect(validarRegistroMeta("nao_faltar_consulta", { feito: true })).toMatch(/agenda/);
    // Calorias e proteína são automáticas do diário: anotação manual
    // é recusada com a explicação, nunca aceita em paralelo.
    expect(validarRegistroMeta("calorias_faixa", { valor: 2000 })).toMatch(/diário/);
    expect(validarRegistroMeta("proteina_minima", { valor: 90 })).toMatch(/diário/);
    expect(metaDoCatalogo("calorias_faixa")?.fonte).toBe("diario");
    expect(metaDoCatalogo("proteina_minima")?.fonte).toBe("diario");
    expect(metaDoCatalogo("agua")?.fonte).toBe("anotacao");
    expect(metaDoCatalogo("pesar_semanal")?.frequencia).toBe("semanal");
  });
});

describe("progresso sem tom punitivo", () => {
  it("faixa de calorias: abaixo, dentro e acima (neutro)", () => {
    const meta = { tipo: "faixa" as const, alvoValor: null, alvoMin: 1800, alvoMax: 2200 };
    expect(calcularProgressoMetaPaciente(meta, null).estado).toBe("ainda_nao_anotado");
    expect(calcularProgressoMetaPaciente(meta, registro(900))).toMatchObject({
      estado: "em_andamento",
      percentual: 50,
    });
    expect(calcularProgressoMetaPaciente(meta, registro(2000)).estado).toBe("alcancada");
    expect(calcularProgressoMetaPaciente(meta, registro(2600))).toMatchObject({
      estado: "acima_da_faixa",
      percentual: 100,
    });
  });

  it("quantidade/mínimo somam até o alvo e a barra trava em 100%", () => {
    const meta = { tipo: "quantidade" as const, alvoValor: 2000, alvoMin: null, alvoMax: null };
    expect(calcularProgressoMetaPaciente(meta, registro(500)).percentual).toBe(25);
    expect(calcularProgressoMetaPaciente(meta, registro(3000))).toMatchObject({
      estado: "alcancada",
      percentual: 100,
      valorAtual: 3000,
    });
  });

  it("sim/não e registro: anotar alcança; não anotar não é falha", () => {
    const simNao = { tipo: "sim_nao" as const, alvoValor: null, alvoMin: null, alvoMax: null };
    expect(calcularProgressoMetaPaciente(simNao, null).estado).toBe("ainda_nao_anotado");
    expect(calcularProgressoMetaPaciente(simNao, registro(null, true)).estado).toBe("alcancada");
    const sintomas = { tipo: "registro" as const, alvoValor: null, alvoMin: null, alvoMax: null };
    expect(calcularProgressoMetaPaciente(sintomas, registro(null, true, "Bem")).estado).toBe("alcancada");
  });

  it("consulta automática lê a agenda sem anotação", () => {
    const meta = { tipo: "automatica" as const, alvoValor: null, alvoMin: null, alvoMax: null };
    expect(calcularProgressoMetaPaciente(meta, null, null).estado).toBe("sem_consulta");
    expect(
      calcularProgressoMetaPaciente(meta, null, {
        proximaData: "2026-12-22",
        proximaHorario: "10:00",
        ultimaData: null,
        ultimaStatus: null,
      }).estado,
    ).toBe("consulta_mantida");
    expect(
      calcularProgressoMetaPaciente(meta, null, {
        proximaData: null,
        proximaHorario: null,
        ultimaData: "2026-12-15",
        ultimaStatus: "falta",
      }).estado,
    ).toBe("consulta_faltou");
  });

  it("calorias/proteína automáticas somam o diário e declaram itens sem dados", () => {
    const faixa = {
      tipo: "faixa" as const,
      fonte: "diario" as const,
      alvoValor: null,
      alvoMin: 1800,
      alvoMax: 2200,
    };
    // Sem registro no diário: ainda não anotado, sem número inventado.
    expect(
      calcularProgressoMetaPaciente(faixa, registro(2000), null, {
        valor: 0,
        registros: 0,
        itensSemDados: 0,
      }),
    ).toMatchObject({ estado: "ainda_nao_anotado", valorAtual: null });
    // Soma do diário manda, mesmo com anotação manual antiga.
    expect(
      calcularProgressoMetaPaciente(faixa, registro(2000), null, {
        valor: 900,
        registros: 2,
        itensSemDados: 1,
      }),
    ).toMatchObject({
      estado: "em_andamento",
      valorAtual: 900,
      percentual: 50,
      registro: null,
      diario: { registros: 2, itensSemDados: 1 },
    });
    expect(
      calcularProgressoMetaPaciente(faixa, null, null, {
        valor: 2600,
        registros: 3,
        itensSemDados: 0,
      }).estado,
    ).toBe("acima_da_faixa");
    const proteina = {
      tipo: "minimo" as const,
      fonte: "diario" as const,
      alvoValor: 80,
      alvoMin: null,
      alvoMax: null,
    };
    expect(
      calcularProgressoMetaPaciente(proteina, null, null, {
        valor: 84,
        registros: 3,
        itensSemDados: 2,
      }),
    ).toMatchObject({ estado: "alcancada", valorAtual: 84 });
  });

  it("período semanal começa no primeiro dia configurado", () => {
    // 2026-12-19 é sábado.
    expect(inicioPeriodoMeta("semanal", "2026-12-19", "segunda")).toBe("2026-12-14");
    expect(inicioPeriodoMeta("semanal", "2026-12-19", "domingo")).toBe("2026-12-13");
    expect(inicioPeriodoMeta("diaria", "2026-12-19")).toBe("2026-12-19");
  });
});
