import { normalizeSearchName } from "../food/csv.js";
import type {
  ItemListaComprasPaciente,
  PorcaoPaciente,
  RefeicaoResumoDiaPaciente,
} from "./schemas.js";

/**
 * Regras puras do início e do plano do paciente (pacote 4): derivação
 * da lista de compras a partir do plano atual, próxima refeição do dia
 * e formatação da porção. Ficam no shared (regra de cálculo não se
 * duplica entre API e aplicativo) e são testadas sem banco nem tela.
 */

/** Alimento como a lista de compras enxerga (com o vínculo, se houver). */
export type AlimentoListaComprasInput = {
  alimentoId: string | null;
  nome: string;
  porcao: PorcaoPaciente;
};

/** Item do plano como a lista enxerga: composição substitui o item. */
export type ItemListaComprasInput = AlimentoListaComprasInput & {
  composicao: AlimentoListaComprasInput[] | null;
};

export type RefeicaoListaComprasInput = {
  nome: string;
  itens: ItemListaComprasInput[];
};

/**
 * Identidade estável de um item da lista dentro do plano: pelo alimento
 * vinculado quando existe; senão pelo nome normalizado (sem acento,
 * minúsculo — mesma normalização da busca de alimentos). É esta chave
 * que a marcação do paciente guarda; se a nutricionista renomear um
 * alimento sem vínculo, a marcação antiga simplesmente deixa de casar
 * (item volta desmarcado, nunca marca o alimento errado).
 */
export function chaveItemListaCompras(alimento: {
  alimentoId: string | null;
  nome: string;
}): string {
  return alimento.alimentoId
    ? `alimento:${alimento.alimentoId}`
    : `nome:${normalizeSearchName(alimento.nome)}`;
}

const arredondar2 = (valor: number) => Math.round(valor * 100) / 100;

/**
 * Lista de compras derivada do plano atual: soma, por alimento, as
 * porções de todas as refeições do dia.
 *
 * - Receita com composição entra pelos alimentos dela (é o que se
 *   compra); receita preparada sem composição entra pelo nome dela.
 * - Substitutos NÃO entram: são alternativa ao item, não compra junto.
 * - A quantidade é a do plano para UM dia (`gramasPorDia`); multiplicar
 *   para a semana é apresentação do aplicativo, declarado na tela.
 * - Ordenada pelo nome, como lista de mercado.
 */
export function montarListaCompras(
  refeicoes: RefeicaoListaComprasInput[],
  chavesMarcadas: ReadonlySet<string> = new Set(),
): ItemListaComprasPaciente[] {
  const porChave = new Map<string, ItemListaComprasPaciente>();
  for (const refeicao of refeicoes) {
    for (const item of refeicao.itens) {
      const alimentos =
        item.composicao && item.composicao.length > 0
          ? item.composicao
          : [item];
      for (const alimento of alimentos) {
        const chave = chaveItemListaCompras(alimento);
        const existente = porChave.get(chave);
        if (existente) {
          existente.gramasPorDia = arredondar2(
            existente.gramasPorDia + alimento.porcao.gramas,
          );
          existente.ocorrencias.push({
            refeicaoNome: refeicao.nome,
            porcao: alimento.porcao,
          });
        } else {
          porChave.set(chave, {
            chave,
            nome: alimento.nome,
            gramasPorDia: arredondar2(alimento.porcao.gramas),
            ocorrencias: [
              { refeicaoNome: refeicao.nome, porcao: alimento.porcao },
            ],
            marcado: chavesMarcadas.has(chave),
          });
        }
      }
    }
  }
  return [...porChave.values()].sort((a, b) =>
    a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/**
 * Próxima refeição do plano ainda por vir hoje, pelo horário sugerido.
 * Refeição sem horário não entra na disputa (não se inventa horário) e,
 * passados todos os horários, o resultado é null — o resumo mostra as
 * refeições do dia sem fingir uma "próxima".
 */
export function proximaRefeicaoDoDia(
  refeicoes: RefeicaoResumoDiaPaciente[],
  horaLocal: string,
): RefeicaoResumoDiaPaciente | null {
  const restantes = refeicoes
    .filter(
      (refeicao) =>
        refeicao.horario !== null && refeicao.horario > horaLocal,
    )
    .sort((a, b) => (a.horario ?? "").localeCompare(b.horario ?? ""));
  return restantes[0] ?? null;
}

/** Gramas sem casa decimal desnecessária ("200 g", "12,5 g"). */
export function formatarGramasPaciente(gramas: number): string {
  const casas = Number.isInteger(gramas) ? 0 : 1;
  return `${gramas.toLocaleString("pt-BR", {
    maximumFractionDigits: casas,
    minimumFractionDigits: casas,
  })} g`;
}

/**
 * Porção como o paciente lê, no mesmo formato do PDF do paciente:
 * "2 × colher de sopa cheia (30 g)" com medida caseira, "200 g" sem.
 */
export function formatarPorcaoPaciente(porcao: PorcaoPaciente): string {
  if (porcao.medidaDescricao && porcao.quantidadeMedida !== null) {
    const quantidade = porcao.quantidadeMedida.toLocaleString("pt-BR", {
      maximumFractionDigits: 2,
    });
    return `${quantidade} × ${porcao.medidaDescricao} (${formatarGramasPaciente(porcao.gramas)})`;
  }
  return formatarGramasPaciente(porcao.gramas);
}
