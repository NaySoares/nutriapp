import type {
  AlimentoBuscaDiario,
  AtalhosPlanoDiarioResponse,
  ItemDiario,
  ItemDiarioInput,
  OrigemItemDiario,
} from "@salgaapp/shared";
import { formatarPorcao } from "./diario";

/**
 * Rascunho de um item no formulário do diário: de onde ele veio
 * (atalho do plano, busca livre, anotação livre ou item já gravado
 * sendo editado), a porção escolhida e a estimativa de energia para
 * a tela mostrar antes de salvar. Quem calcula de verdade é a API —
 * aqui é só a prévia e a montagem do corpo enviado.
 */

export type ItemAtalhoPlano =
  AtalhosPlanoDiarioResponse["refeicoes"][number]["itens"][number];

export type MedidaOpcao = {
  /** Id da medida na base; nulo na medida que já veio do plano/registro. */
  medidaId: string | null;
  descricao: string;
  gramas: number;
  padrao: boolean | null;
};

export type PorcaoRascunho =
  | { modo: "prescrito" }
  | {
      modo: "medida";
      medidaId: string | null;
      descricao: string;
      quantidade: number;
      gramasPorMedida: number;
    }
  | { modo: "gramas"; gramas: number }
  | { modo: "livre"; gramas: number | null };

export type ItemRascunho = {
  chave: string;
  nome: string;
  origem: OrigemItemDiario;
  fonte:
    | { tipo: "plano"; item: ItemAtalhoPlano }
    | { tipo: "busca"; alimento: AlimentoBuscaDiario }
    | { tipo: "livre" }
    | { tipo: "existente"; item: ItemDiario };
  porcao: PorcaoRascunho;
};

let sequencia = 0;
const novaChave = () => `item-${++sequencia}`;

export function rascunhoDoPlano(item: ItemAtalhoPlano): ItemRascunho {
  return {
    chave: novaChave(),
    nome: item.alimentoNome,
    origem: "plano",
    fonte: { tipo: "plano", item },
    porcao: { modo: "prescrito" },
  };
}

export function rascunhoDaBusca(alimento: AlimentoBuscaDiario): ItemRascunho {
  const primeiraMedida = alimento.medidas[0];
  return {
    chave: novaChave(),
    nome: alimento.nome,
    origem: "busca",
    fonte: { tipo: "busca", alimento },
    porcao: primeiraMedida
      ? {
          modo: "medida",
          medidaId: primeiraMedida.id,
          descricao: primeiraMedida.descricao,
          quantidade: 1,
          gramasPorMedida: primeiraMedida.gramas,
        }
      : { modo: "gramas", gramas: alimento.porcaoReferencia },
  };
}

export function rascunhoLivre(nome: string, gramas: number | null): ItemRascunho {
  return {
    chave: novaChave(),
    nome,
    origem: "livre",
    fonte: { tipo: "livre" },
    porcao: { modo: "livre", gramas },
  };
}

export function rascunhoExistente(item: ItemDiario): ItemRascunho {
  return {
    chave: novaChave(),
    nome: item.alimentoNome,
    origem: item.origem,
    fonte: { tipo: "existente", item },
    porcao: { modo: "prescrito" },
  };
}

/** Medidas que o editor de quantidade pode oferecer para este item. */
export function medidasDoRascunho(item: ItemRascunho): MedidaOpcao[] {
  if (item.fonte.tipo === "busca") {
    return item.fonte.alimento.medidas.map((medida) => ({
      medidaId: medida.id,
      descricao: medida.descricao,
      gramas: medida.gramas,
      padrao: medida.padrao,
    }));
  }
  const snapshot =
    item.fonte.tipo === "plano"
      ? item.fonte.item
      : item.fonte.tipo === "existente"
        ? item.fonte.item
        : null;
  if (
    snapshot?.medidaDescricao &&
    snapshot.quantidadeMedida &&
    snapshot.quantidadeMedida > 0 &&
    snapshot.gramas
  ) {
    return [
      {
        medidaId: null,
        descricao: snapshot.medidaDescricao,
        gramas: snapshot.gramas / snapshot.quantidadeMedida,
        padrao: null,
      },
    ];
  }
  return [];
}

/** Gramas da porção atual (null na anotação livre sem estimativa). */
export function gramasDoRascunho(item: ItemRascunho): number | null {
  const porcao = item.porcao;
  if (porcao.modo === "medida") {
    return Math.round(porcao.quantidade * porcao.gramasPorMedida * 100) / 100;
  }
  if (porcao.modo === "gramas" || porcao.modo === "livre") return porcao.gramas;
  if (item.fonte.tipo === "plano" || item.fonte.tipo === "existente") {
    return item.fonte.item.gramas;
  }
  return null;
}

/** Energia estimada da porção (prévia; a API recalcula ao salvar). */
export function kcalDoRascunho(item: ItemRascunho): number | null {
  const gramas = gramasDoRascunho(item);
  if (gramas === null) return null;
  if (item.fonte.tipo === "busca") {
    const { energiaKcal, porcaoReferencia } = item.fonte.alimento;
    return energiaKcal === null
      ? null
      : Math.round(((energiaKcal * gramas) / porcaoReferencia) * 10) / 10;
  }
  if (item.fonte.tipo === "plano" || item.fonte.tipo === "existente") {
    const snapshot = item.fonte.item;
    if (snapshot.energiaKcal === null || !snapshot.gramas) return null;
    return Math.round(((snapshot.energiaKcal * gramas) / snapshot.gramas) * 10) / 10;
  }
  return null;
}

/** Texto da porção para a lista do formulário. */
export function porcaoTextoDoRascunho(item: ItemRascunho): string {
  const porcao = item.porcao;
  if (porcao.modo === "medida") {
    return formatarPorcao({
      gramas: gramasDoRascunho(item),
      medidaDescricao: porcao.descricao,
      quantidadeMedida: porcao.quantidade,
    });
  }
  if (porcao.modo === "prescrito" && item.fonte.tipo !== "busca" && item.fonte.tipo !== "livre") {
    return formatarPorcao(item.fonte.item);
  }
  return formatarPorcao({
    gramas: gramasDoRascunho(item),
    medidaDescricao: null,
    quantidadeMedida: null,
  });
}

/** Corpo do item como a API espera (nutriente nunca vai daqui). */
export function montarItemInput(item: ItemRascunho): ItemDiarioInput {
  const porcao = item.porcao;
  if (item.fonte.tipo === "livre") {
    return {
      nomeLivre: item.nome,
      ...(porcao.modo === "livre" && porcao.gramas !== null
        ? { gramas: porcao.gramas }
        : {}),
    };
  }
  if (item.fonte.tipo === "busca") {
    if (porcao.modo === "medida" && porcao.medidaId) {
      return {
        alimentoId: item.fonte.alimento.id,
        medidaId: porcao.medidaId,
        quantidadeMedida: porcao.quantidade,
      };
    }
    return {
      alimentoId: item.fonte.alimento.id,
      gramas: gramasDoRascunho(item) ?? item.fonte.alimento.porcaoReferencia,
    };
  }
  const base =
    item.fonte.tipo === "plano"
      ? { itemPlanoId: item.fonte.item.itemPlanoId }
      : { itemDiarioId: item.fonte.item.id };
  if (porcao.modo === "medida") {
    return { ...base, quantidadeMedida: porcao.quantidade };
  }
  if (porcao.modo === "gramas") {
    return { ...base, gramas: porcao.gramas };
  }
  return base;
}
