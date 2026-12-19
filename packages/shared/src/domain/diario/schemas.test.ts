import { describe, expect, it } from "vitest";
import {
  CATEGORIA_DIARIO_LABELS,
  FOTO_REFEICAO_MAX_BYTES,
  FOTO_REFEICAO_TIPOS_ACEITOS,
  dataDiarioSchema,
  itemDiarioInputSchema,
  mesDiarioSchema,
  registroDiarioInputSchema,
} from "./schemas.js";

const ALIMENTO = "123e4567-e89b-12d3-a456-426614174000";
const MEDIDA = "123e4567-e89b-12d3-a456-426614174001";
const ITEM_PLANO = "123e4567-e89b-12d3-a456-426614174002";

describe("diário alimentar — schemas", () => {
  it("categorias têm rótulo em pt-BR para todas as refeições", () => {
    expect(CATEGORIA_DIARIO_LABELS.cafe_da_manha).toBe("Café da manhã");
    expect(CATEGORIA_DIARIO_LABELS.almoco).toBe("Almoço");
    expect(Object.keys(CATEGORIA_DIARIO_LABELS)).toHaveLength(6);
  });

  it("data precisa ser um dia real em AAAA-MM-DD", () => {
    expect(dataDiarioSchema.safeParse("2026-12-19").success).toBe(true);
    expect(dataDiarioSchema.safeParse("2026-02-30").success).toBe(false);
    expect(dataDiarioSchema.safeParse("19/12/2026").success).toBe(false);
    expect(mesDiarioSchema.safeParse("2026-12").success).toBe(true);
    expect(mesDiarioSchema.safeParse("2026-13").success).toBe(false);
  });

  it("busca livre: porção em gramas OU medida caseira, nunca as duas", () => {
    expect(
      itemDiarioInputSchema.safeParse({ alimentoId: ALIMENTO, gramas: 120 })
        .success,
    ).toBe(true);
    expect(
      itemDiarioInputSchema.safeParse({
        alimentoId: ALIMENTO,
        medidaId: MEDIDA,
        quantidadeMedida: 2,
      }).success,
    ).toBe(true);
    expect(
      itemDiarioInputSchema.safeParse({
        alimentoId: ALIMENTO,
        gramas: 120,
        medidaId: MEDIDA,
        quantidadeMedida: 2,
      }).success,
    ).toBe(false);
    expect(
      itemDiarioInputSchema.safeParse({ alimentoId: ALIMENTO }).success,
    ).toBe(false);
    expect(
      itemDiarioInputSchema.safeParse({
        alimentoId: ALIMENTO,
        medidaId: MEDIDA,
      }).success,
    ).toBe(false);
  });

  it("atalho do plano: sem porção entra como prescrito; ajuste é um só", () => {
    expect(
      itemDiarioInputSchema.safeParse({ itemPlanoId: ITEM_PLANO }).success,
    ).toBe(true);
    expect(
      itemDiarioInputSchema.safeParse({
        itemPlanoId: ITEM_PLANO,
        quantidadeMedida: 1.5,
      }).success,
    ).toBe(true);
    expect(
      itemDiarioInputSchema.safeParse({
        itemPlanoId: ITEM_PLANO,
        gramas: 90,
        quantidadeMedida: 1.5,
      }).success,
    ).toBe(false);
  });

  it("anotação livre: nome obrigatório, gramas opcional, sem medida", () => {
    expect(
      itemDiarioInputSchema.safeParse({ nomeLivre: "Bolo da vizinha" })
        .success,
    ).toBe(true);
    expect(
      itemDiarioInputSchema.safeParse({
        nomeLivre: "Bolo da vizinha",
        gramas: 80,
      }).success,
    ).toBe(true);
    expect(
      itemDiarioInputSchema.safeParse({
        nomeLivre: "Bolo da vizinha",
        medidaId: MEDIDA,
        quantidadeMedida: 1,
      }).success,
    ).toBe(false);
    expect(itemDiarioInputSchema.safeParse({ nomeLivre: "  " }).success).toBe(
      false,
    );
  });

  it("item tem exatamente uma origem", () => {
    expect(
      itemDiarioInputSchema.safeParse({
        alimentoId: ALIMENTO,
        itemPlanoId: ITEM_PLANO,
        gramas: 100,
      }).success,
    ).toBe(false);
    expect(itemDiarioInputSchema.safeParse({ gramas: 100 }).success).toBe(
      false,
    );
  });

  it("registro exige ao menos um item e normaliza textos vazios", () => {
    const vazio = registroDiarioInputSchema.safeParse({
      data: "2026-12-19",
      categoria: "almoco",
      itens: [],
    });
    expect(vazio.success).toBe(false);

    const registro = registroDiarioInputSchema.parse({
      data: "2026-12-19",
      categoria: "almoco",
      horario: "12:30",
      observacao: "  Comi fora de casa  ",
      sintomas: "   ",
      itens: [{ alimentoId: ALIMENTO, gramas: 120 }],
    });
    expect(registro.observacao).toBe("Comi fora de casa");
    expect(registro.sintomas).toBeNull();
  });

  it("foto da refeição: JPEG/PNG até 5 MB", () => {
    expect(FOTO_REFEICAO_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect([...FOTO_REFEICAO_TIPOS_ACEITOS]).toEqual([
      "image/jpeg",
      "image/png",
    ]);
  });

  it("horário fora de HH:MM é recusado", () => {
    expect(
      registroDiarioInputSchema.safeParse({
        data: "2026-12-19",
        categoria: "jantar",
        horario: "25:00",
        itens: [{ nomeLivre: "Sopa" }],
      }).success,
    ).toBe(false);
  });
});
