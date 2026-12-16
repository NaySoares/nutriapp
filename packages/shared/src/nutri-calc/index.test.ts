import { describe, expect, it } from "vitest";
import {
  ajustarDistribuicaoMacros,
  calcularProgressoMeta,
  calculateAge,
  calculateGet,
  calculateImc,
  calculateNutritionalMetrics,
  calculatePercentualGordura,
  calculateRcq,
  calculateTmb,
  classificarImc,
  compararSubstituto,
  listarDadosAusentes,
  metasMacros,
  nutrientesParaGramas,
  somarNutrientes,
} from "./index.js";
import { distribuicaoMacrosSchema } from "../domain/patient-plan/schemas.js";

describe("nutri-calc", () => {
  const male = { pesoKg: 80, alturaCm: 180, idade: 30, sexo: "M" as const };
  const female = { pesoKg: 60, alturaCm: 165, idade: 30, sexo: "F" as const };

  it("calcula TMB Mifflin para homem e mulher", () => {
    expect(calculateTmb(male, "mifflin")).toBe(1780);
    expect(calculateTmb(female, "mifflin")).toBe(1320.25);
  });

  it("calcula TMB Harris-Benedict revisada para homem e mulher", () => {
    expect(calculateTmb(male, "harris_benedict")).toBeCloseTo(1853.632, 6);
    expect(calculateTmb(female, "harris_benedict")).toBeCloseTo(1383.683, 6);
  });

  it("calcula GET com o fator de atividade informado", () => {
    expect(calculateGet({ ...male, formula: "mifflin", fatorAtividade: 1.55 })).toBe(2759);
  });

  it("calcula IMC usando altura em centímetros", () => {
    expect(calculateImc(male)).toBeCloseTo(24.691358, 6);
  });

  it("retorna o snapshot completo com a fórmula e o fator usados", () => {
    expect(calculateNutritionalMetrics({
      ...female,
      formula: "harris_benedict",
      fatorAtividade: 1.375
    })).toEqual({
      tmbKcal: 1383.683,
      getKcal: 1902.5641249999999,
      imc: 22.03856749311295,
      formulaUsada: "harris_benedict",
      fatorUsado: 1.375,
      formulaGordura: "jackson_pollock_4",
      rcq: null,
      percentualGordura: null,
      massaMagraKg: null,
      massaGordaKg: null
    });
  });

  it("calcula RCQ, % de gordura (Jackson & Pollock 4 dobras + Siri) e massas", () => {
    // Valores conferidos à mão: mulher, 30 anos, dobras 20/18/22/25 mm (soma 85).
    const metrics = calculateNutritionalMetrics({
      pesoKg: 70,
      alturaCm: 165,
      idade: 30,
      sexo: "F",
      formula: "mifflin",
      fatorAtividade: 1.55,
      circunferencias: { cintura: 78, quadril: 102 },
      dobrasCutaneas: { tricipital: 20, subescapular: 18, supraIliaca: 22, abdominal: 25 },
    });
    expect(metrics.tmbKcal).toBe(1420.25);
    expect(metrics.getKcal).toBeCloseTo(2201.3875, 6);
    expect(metrics.imc).toBeCloseTo(25.7117, 4);
    expect(metrics.rcq).toBeCloseTo(0.7647, 4);
    expect(metrics.percentualGordura).toBeCloseTo(18.186, 3);
    expect(metrics.massaGordaKg).toBeCloseTo(12.73, 2);
    expect(metrics.massaMagraKg).toBeCloseTo(57.27, 2);
  });

  it("calcula % de gordura para homem (Jackson & Pollock 4 dobras + Siri)", () => {
    // Homem, 40 anos, dobras 12/14/16/18 mm (soma 60).
    expect(calculatePercentualGordura({
      dobrasCutaneas: { tricipital: 12, subescapular: 14, supraIliaca: 16, abdominal: 18 },
      idade: 40,
      sexo: "M",
    })).toBeCloseTo(9.887, 3);
  });

  it("calcula % de gordura por Jackson & Pollock 7 dobras + Siri", () => {
    // Mulher, 30 anos: 4 dobras 20/18/22/25 + peitoral 15, axilar média 14, coxa 24 (soma 138).
    expect(calculatePercentualGordura({
      dobrasCutaneas: { tricipital: 20, subescapular: 18, supraIliaca: 22, abdominal: 25, peitoral: 15, axilarMedia: 14, coxa: 24 },
      idade: 30,
      sexo: "F",
      formulaGordura: "jackson_pollock_7",
    })).toBeCloseTo(26.421, 3);
    // Homem, 40 anos: 4 dobras 12/14/16/18 + peitoral 10, axilar média 11, coxa 15 (soma 96).
    expect(calculatePercentualGordura({
      dobrasCutaneas: { tricipital: 12, subescapular: 14, supraIliaca: 16, abdominal: 18, peitoral: 10, axilarMedia: 11, coxa: 15 },
      idade: 40,
      sexo: "M",
      formulaGordura: "jackson_pollock_7",
    })).toBeCloseTo(15.322, 3);
    // Sem uma das 3 dobras extras, devolve null.
    expect(calculatePercentualGordura({
      dobrasCutaneas: { tricipital: 20, subescapular: 18, supraIliaca: 22, abdominal: 25, peitoral: 15, axilarMedia: 14 },
      idade: 30,
      sexo: "F",
      formulaGordura: "jackson_pollock_7",
    })).toBeNull();
  });

  it("calcula % de gordura por Faulkner (1968), direto da soma das 4 dobras", () => {
    // Dobras 20/18/22/25 mm (soma 85): 0,153 × 85 + 5,783 = 18,788.
    // A fórmula não usa idade nem sexo: mesmo resultado para homem e mulher.
    const dobrasCutaneas = { tricipital: 20, subescapular: 18, supraIliaca: 22, abdominal: 25 };
    expect(calculatePercentualGordura({
      dobrasCutaneas,
      idade: 30,
      sexo: "F",
      formulaGordura: "faulkner",
    })).toBeCloseTo(18.788, 3);
    expect(calculatePercentualGordura({
      dobrasCutaneas,
      idade: 40,
      sexo: "M",
      formulaGordura: "faulkner",
    })).toBeCloseTo(18.788, 3);
    // O snapshot registra qual fórmula foi usada.
    expect(calculateNutritionalMetrics({
      pesoKg: 70,
      alturaCm: 165,
      idade: 30,
      sexo: "F",
      formula: "mifflin",
      fatorAtividade: 1.55,
      dobrasCutaneas,
      formulaGordura: "faulkner",
    }).percentualGordura).toBeCloseTo(18.788, 3);
  });

  it("calcula o progresso da meta de peso (perder e ganhar)", () => {
    // Perder: de 80 kg para a meta de 70 kg; com 75 kg, metade do caminho.
    expect(calcularProgressoMeta(80, 75, 70)).toEqual({
      progressoPct: 50,
      restanteKg: 5,
      atingida: false,
    });
    // Ganhar: de 60 kg para a meta de 65 kg; com 62 kg, 40% do caminho.
    expect(calcularProgressoMeta(60, 62, 65)).toEqual({
      progressoPct: 40,
      restanteKg: 3,
      atingida: false,
    });
    // Atingida só com o peso exatamente na meta, nas duas direções.
    expect(calcularProgressoMeta(80, 70, 70)).toEqual({
      progressoPct: 100,
      restanteKg: 0,
      atingida: true,
    });
    expect(calcularProgressoMeta(60, 68, 68)).toEqual({
      progressoPct: 100,
      restanteKg: 0,
      atingida: true,
    });
    // Perder: 69 kg passou da meta de 70 kg — passar não conta como
    // atingida; o progresso trava em 100% e falta a distância até a meta.
    expect(calcularProgressoMeta(80, 69, 70)).toEqual({
      progressoPct: 100,
      restanteKg: 1,
      atingida: false,
    });
    // Ganhar: 67,9 kg ainda não chegou à meta de 68 kg — o peso não é
    // arredondado antes de comparar.
    expect(calcularProgressoMeta(60, 67.9, 68)?.atingida).toBe(false);
    expect(calcularProgressoMeta(60, 67.9, 68)?.progressoPct).toBeCloseTo(
      98.75,
      10,
    );
    expect(calcularProgressoMeta(60, 67.9, 68)?.restanteKg).toBeCloseTo(
      0.1,
      10,
    );
    // Perder: 67,9 kg passou da meta de 68 kg — passar não conta como
    // atingida, como no caso de ganhar.
    expect(calcularProgressoMeta(70, 67.9, 68)?.atingida).toBe(false);
    expect(calcularProgressoMeta(70, 67.9, 68)?.progressoPct).toBe(100);
    expect(calcularProgressoMeta(70, 67.9, 68)?.restanteKg).toBeCloseTo(
      0.1,
      10,
    );
    // Meta igual ao peso inicial: só é atingida com o peso atual na meta;
    // afastar-se dela (67,9 kg) não marca como atingida.
    expect(calcularProgressoMeta(68, 67.9, 68)?.atingida).toBe(false);
    expect(calcularProgressoMeta(68, 67.9, 68)?.progressoPct).toBe(0);
    expect(calcularProgressoMeta(68, 67.9, 68)?.restanteKg).toBeCloseTo(
      0.1,
      10,
    );
    expect(calcularProgressoMeta(68, 68, 68)).toEqual({
      progressoPct: 100,
      restanteKg: 0,
      atingida: true,
    });
    // Sem peso inicial, sem peso atual ou sem meta: sem progresso.
    expect(calcularProgressoMeta(null, 75, 70)).toBeNull();
    expect(calcularProgressoMeta(80, 75, null)).toBeNull();
    expect(calcularProgressoMeta(80, null, 70)).toBeNull();
  });

  it("devolve null para RCQ e % de gordura sem os dados completos", () => {
    expect(calculateRcq({ cintura: 80 })).toBeNull();
    expect(calculateRcq({})).toBeNull();
    expect(calculatePercentualGordura({
      dobrasCutaneas: { tricipital: 20, subescapular: 18 },
      idade: 30,
      sexo: "F",
    })).toBeNull();
    const metrics = calculateNutritionalMetrics({
      ...female,
      formula: "mifflin",
      fatorAtividade: 1.2,
    });
    expect(metrics.rcq).toBeNull();
    expect(metrics.percentualGordura).toBeNull();
    expect(metrics.massaMagraKg).toBeNull();
    expect(metrics.massaGordaKg).toBeNull();
  });

  it("classifica o IMC nas faixas da OMS", () => {
    expect(classificarImc(17)).toBe("baixo_peso");
    expect(classificarImc(18.5)).toBe("eutrofico");
    expect(classificarImc(24.9)).toBe("eutrofico");
    expect(classificarImc(25)).toBe("sobrepeso");
    expect(classificarImc(29.9)).toBe("sobrepeso");
    expect(classificarImc(30)).toBe("obesidade");
  });

  it("calcula a idade em anos completos na data da medição", () => {
    expect(calculateAge("1992-04-18", "2026-04-17")).toBe(33);
    expect(calculateAge("1992-04-18", "2026-04-18")).toBe(34);
    expect(calculateAge("1992-04-18", "2026-12-08")).toBe(34);
    expect(() => calculateAge("18/04/1992", "2026-12-08")).toThrow(RangeError);
  });

  it("aceita os limites válidos de peso, altura e idade", () => {
    expect(calculateTmb({
      pesoKg: 2,
      alturaCm: 50,
      idade: 0,
      sexo: "M"
    }, "mifflin")).toBe(337.5);
    expect(calculateImc({
      pesoKg: 500,
      alturaCm: 250,
      idade: 120,
      sexo: "F"
    })).toBe(80);
  });

  it("rejeita valores fora dos limites definidos", () => {
    expect(() => calculateTmb({ ...male, pesoKg: 1.99 }, "mifflin")).toThrow(RangeError);
    expect(() => calculateTmb({ ...male, alturaCm: 250.01 }, "mifflin")).toThrow(RangeError);
    expect(() => calculateTmb({ ...male, idade: -1 }, "mifflin")).toThrow(RangeError);
    expect(() => calculateImc({ ...male, idade: 120.01 })).toThrow(RangeError);
  });

  it("rejeita fator de atividade inválido", () => {
    expect(() => calculateGet({ ...male, formula: "mifflin", fatorAtividade: 0 })).toThrow(RangeError);
  });
});

describe("nutrientesParaGramas", () => {
  const arroz100g = {
    energiaKcal: 130,
    proteinaG: 2.7,
    carboidratoG: 28,
    lipidiosG: 0.3,
    fibraG: 0.4,
    sodioMg: 1,
  };

  it("converte os valores da porção de referência para as gramas pedidas", () => {
    expect(nutrientesParaGramas(arroz100g, 100, 200)).toEqual({
      energiaKcal: 260,
      proteinaG: 5.4,
      carboidratoG: 56,
      lipidiosG: 0.6,
      fibraG: 0.8,
      sodioMg: 2,
    });
  });

  it("usa a porção de referência do alimento, não só 100 g", () => {
    expect(nutrientesParaGramas(arroz100g, 50, 150)).toEqual({
      energiaKcal: 390,
      proteinaG: 8.1,
      carboidratoG: 84,
      lipidiosG: 0.9,
      fibraG: 1.2,
      sodioMg: 3,
    });
  });

  it("mantém null quando o nutriente é desconhecido (nunca vira zero)", () => {
    const resultado = nutrientesParaGramas(
      { ...arroz100g, proteinaG: null, fibraG: null },
      100,
      200
    );
    expect(resultado.proteinaG).toBeNull();
    expect(resultado.fibraG).toBeNull();
    expect(resultado.energiaKcal).toBe(260);
  });
});

describe("somarNutrientes", () => {
  it("soma os nutrientes tratando null como zero", () => {
    expect(
      somarNutrientes([
        {
          energiaKcal: 130,
          proteinaG: 2.7,
          carboidratoG: 28,
          lipidiosG: 0.3,
          fibraG: 0.4,
          sodioMg: 1,
        },
        {
          energiaKcal: 98,
          proteinaG: null,
          carboidratoG: 26,
          lipidiosG: 0.1,
          fibraG: 2,
          sodioMg: null,
        },
      ])
    ).toEqual({
      energiaKcal: 228,
      proteinaG: 2.7,
      carboidratoG: 54,
      lipidiosG: 0.4,
      fibraG: 2.4,
      sodioMg: 1,
    });
  });

  it("devolve zeros para a lista vazia", () => {
    expect(somarNutrientes([])).toEqual({
      energiaKcal: 0,
      proteinaG: 0,
      carboidratoG: 0,
      lipidiosG: 0,
      fibraG: 0,
      sodioMg: 0,
    });
  });
});

describe("listarDadosAusentes", () => {
  it("lista um item por nutriente null, com o nome do alimento", () => {
    expect(
      listarDadosAusentes([
        {
          alimentoNome: "Arroz branco",
          energiaKcal: 130,
          proteinaG: null,
          lipidiosG: 0.3,
          carboidratoG: 28,
          fibraG: null,
          sodioMg: 1,
        },
        {
          alimentoNome: "Feijão",
          energiaKcal: 76,
          proteinaG: 4.8,
          lipidiosG: 0.5,
          carboidratoG: 13.6,
          fibraG: 8.4,
          sodioMg: 2,
        },
      ])
    ).toEqual([
      { alimento: "Arroz branco", nutriente: "Proteína" },
      { alimento: "Arroz branco", nutriente: "Fibra" },
    ]);
  });

  it("devolve lista vazia quando nenhum nutriente é null", () => {
    expect(
      listarDadosAusentes([
        {
          alimentoNome: "Ovo",
          energiaKcal: 155,
          proteinaG: 13,
          lipidiosG: 11,
          carboidratoG: 1.1,
          fibraG: 0,
          sodioMg: 124,
        },
      ])
    ).toEqual([]);
  });
});

describe("metasMacros", () => {
  it("converte o alvo e a distribuição em gramas (4 kcal/g proteína e carboidrato, 9 kcal/g gordura)", () => {
    // 2000 kcal, 50/30/20: 250 g carboidrato, 150 g proteína, 44,44 g gordura.
    expect(
      metasMacros(2000, { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 }),
    ).toEqual({ proteinaG: 150, carboidratoG: 250, lipidiosG: 44.44 });
  });

  it("usa a distribuição do plano, não o padrão", () => {
    // 1800 kcal, 30/40/30: 135 g carboidrato, 180 g proteína, 60 g gordura.
    expect(
      metasMacros(1800, { carboidratoPct: 30, proteinaPct: 40, gorduraPct: 30 }),
    ).toEqual({ proteinaG: 180, carboidratoG: 135, lipidiosG: 60 });
  });
});

describe("distribuicaoMacrosSchema", () => {
  it("aceita percentuais que somam 100", () => {
    expect(
      distribuicaoMacrosSchema.safeParse({
        carboidratoPct: 50,
        proteinaPct: 30,
        gorduraPct: 20,
      }).success,
    ).toBe(true);
  });

  it("aceita percentuais que somam menos de 100 (distribuição parcial)", () => {
    expect(
      distribuicaoMacrosSchema.safeParse({
        carboidratoPct: 20,
        proteinaPct: 20,
        gorduraPct: 20,
      }).success,
    ).toBe(true);
  });

  it("rejeita soma acima de 100", () => {
    expect(
      distribuicaoMacrosSchema.safeParse({
        carboidratoPct: 50,
        proteinaPct: 30,
        gorduraPct: 30,
      }).success,
    ).toBe(false);
  });

  it("rejeita percentual fora de 0–100", () => {
    expect(
      distribuicaoMacrosSchema.safeParse({
        carboidratoPct: 110,
        proteinaPct: 0,
        gorduraPct: -10,
      }).success,
    ).toBe(false);
  });
});

describe("ajustarDistribuicaoMacros", () => {
  const soma = (d: { carboidratoPct: number; proteinaPct: number; gorduraPct: number }) =>
    d.carboidratoPct + d.proteinaPct + d.gorduraPct;

  it("aumentar um campo acima de 100% diminui os outros dois para compensar", () => {
    // 50/30/20, carboidrato para 70: sobram 30 para 30/20 → 18/12.
    expect(
      ajustarDistribuicaoMacros(
        { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 },
        "carboidratoPct",
        70,
      ),
    ).toEqual({ carboidratoPct: 70, proteinaPct: 18, gorduraPct: 12 });
  });

  it("diminuir um campo não move os outros: a soma pode ficar abaixo de 100%", () => {
    // 50/30/20, proteína para 10: os outros ficam — 50/10/20, soma 80.
    const resultado = ajustarDistribuicaoMacros(
      { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 },
      "proteinaPct",
      10,
    );
    expect(resultado).toEqual({ carboidratoPct: 50, proteinaPct: 10, gorduraPct: 20 });
    expect(soma(resultado)).toBe(80);
  });

  it("aumentar um campo sem estourar 100% também não move os outros", () => {
    // 20/20/20, gordura para 30: 20/20/30, soma 70.
    expect(
      ajustarDistribuicaoMacros(
        { carboidratoPct: 20, proteinaPct: 20, gorduraPct: 20 },
        "gorduraPct",
        30,
      ),
    ).toEqual({ carboidratoPct: 20, proteinaPct: 20, gorduraPct: 30 });
  });

  it("só quando a soma estouraria 100% os outros encolhem para compensar", () => {
    // 20/20/20, gordura para 70: somaria 110 — os outros encolhem para
    // 15/15, e a soma volta a 100.
    expect(
      ajustarDistribuicaoMacros(
        { carboidratoPct: 20, proteinaPct: 20, gorduraPct: 20 },
        "gorduraPct",
        70,
      ),
    ).toEqual({ carboidratoPct: 15, proteinaPct: 15, gorduraPct: 70 });
  });

  it("permite 100% em um campo e zera os outros", () => {
    expect(
      ajustarDistribuicaoMacros(
        { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 },
        "gorduraPct",
        100,
      ),
    ).toEqual({ carboidratoPct: 0, proteinaPct: 0, gorduraPct: 100 });
  });

  it("encolhe só o outro campo com valor quando o segundo está em zero", () => {
    // 100/0/0, proteína para 80: somaria 180 — o carboidrato encolhe
    // para 20 e a gordura fica em zero.
    expect(
      ajustarDistribuicaoMacros(
        { carboidratoPct: 100, proteinaPct: 0, gorduraPct: 0 },
        "proteinaPct",
        80,
      ),
    ).toEqual({ carboidratoPct: 20, proteinaPct: 80, gorduraPct: 0 });
  });

  it("limita o valor a 0–100 e nunca deixa a soma passar de 100", () => {
    const base = { carboidratoPct: 40, proteinaPct: 35, gorduraPct: 25 };
    for (const campo of ["carboidratoPct", "proteinaPct", "gorduraPct"] as const) {
      for (const valor of [-5, 0, 1, 33, 99, 100, 150]) {
        const resultado = ajustarDistribuicaoMacros(base, campo, valor);
        expect(soma(resultado)).toBeLessThanOrEqual(100);
        expect(resultado[campo]).toBe(Math.min(100, Math.max(0, valor)));
      }
    }
  });

  it("de 20/20/20, subir um campo até 60 não move os outros (soma 100 no limite)", () => {
    expect(
      ajustarDistribuicaoMacros(
        { carboidratoPct: 20, proteinaPct: 20, gorduraPct: 20 },
        "carboidratoPct",
        60,
      ),
    ).toEqual({ carboidratoPct: 60, proteinaPct: 20, gorduraPct: 20 });
  });
});

describe("compararSubstituto", () => {
  const principal = {
    energiaKcal: 200,
    proteinaG: 20,
    carboidratoG: 10,
    lipidiosG: 5,
    fibraG: 2,
    sodioMg: 100,
  };

  it("principal igual ao substituto: 0% em todos os macros e compatível", () => {
    const comparacao = compararSubstituto(principal, { ...principal });
    expect(comparacao.macros.map((macro) => macro.diferencaPct)).toEqual([
      0, 0, 0, 0,
    ]);
    expect(comparacao.compativel).toBe(true);
  });

  it("compatível quando os quatro macros ficam em até 20% (limite incluso)", () => {
    const comparacao = compararSubstituto(principal, {
      ...principal,
      energiaKcal: 240, // +20%
      proteinaG: 16, // -20%
      carboidratoG: 11, // +10%
      lipidiosG: 5, // 0%
    });
    expect(comparacao.compativel).toBe(true);
    expect(
      comparacao.macros.map((macro) => macro.diferencaPct),
    ).toEqual([20, -20, 10, 0]);
  });

  it("um macro acima de 20% tira a compatibilidade, com sinal na diferença", () => {
    const comparacao = compararSubstituto(principal, {
      ...principal,
      proteinaG: 25, // +25%
    });
    expect(comparacao.compativel).toBe(false);
    expect(
      comparacao.macros.find((macro) => macro.campo === "proteinaG")
        ?.diferencaPct,
    ).toBe(25);
  });

  it("macro ausente em qualquer lado: diferença null e sem compatibilidade", () => {
    const semProteina = compararSubstituto(principal, {
      ...principal,
      proteinaG: null,
    });
    expect(semProteina.compativel).toBe(false);
    expect(
      semProteina.macros.find((macro) => macro.campo === "proteinaG")
        ?.diferencaPct,
    ).toBeNull();

    const principalSemDado = compararSubstituto(
      { ...principal, lipidiosG: null },
      principal,
    );
    expect(principalSemDado.compativel).toBe(false);
  });

  it("principal zero: zero com zero é 0%; substituto positivo bloqueia", () => {
    const ambosZero = compararSubstituto(
      { ...principal, carboidratoG: 0 },
      { ...principal, carboidratoG: 0 },
    );
    expect(ambosZero.compativel).toBe(true);
    expect(
      ambosZero.macros.find((macro) => macro.campo === "carboidratoG")
        ?.diferencaPct,
    ).toBe(0);

    const substitutoPositivo = compararSubstituto(
      { ...principal, carboidratoG: 0 },
      principal,
    );
    expect(substitutoPositivo.compativel).toBe(false);
    expect(
      substitutoPositivo.macros.find(
        (macro) => macro.campo === "carboidratoG",
      )?.diferencaPct,
    ).toBeNull();
  });
});
