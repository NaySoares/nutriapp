import {
  calculateMacronutrients,
  nutrientesParaGramas,
  somarNutrientes,
  type PlanoModeloCreateInput,
} from "@salgaapp/shared";
import type {
  PlanRepository,
  RefeicaoPlanoSnapshot,
} from "../repositories/planRepository.js";

/**
 * Fonte de dados do snapshot: os dois métodos de consulta que o resolver
 * precisa. Tanto o repositório de modelos (PlanRepository) quanto o de
 * planos do paciente (PatientPlanRepository) os expõem com a mesma
 * assinatura — o resolver é único e serve aos dois.
 */
export type RefeicaoSnapshotFonte = Pick<
  PlanRepository,
  "findRecipeForSnapshot" | "findFoodsForSnapshot"
>;

export type ResolverRefeicoesResult =
  | { snapshots: RefeicaoPlanoSnapshot[] }
  | { erro: string };

const num = (value: { toNumber: () => number } | number | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  return typeof value === "number" ? value : value.toNumber();
};

const numGrama = (value: { toNumber: () => number } | number | null | undefined): number =>
  num(value) ?? 0;

/**
 * Resolve as refeições de um plano para snapshot: receitas viram cópias do
 * conteúdo atual (nome, macros e itens); refeições livres têm os valores
 * nutricionais calculados a partir dos alimentos. Retorna o erro quando
 * uma receita/alimento não existe ou está arquivado.
 *
 * O mesmo resolver serve aos modelos (planService) e aos planos do
 * paciente (patientPlanService): o plano nasce com o mesmo snapshot, então
 * editar ou apagar a receita depois nunca quebra planos existentes. O
 * `destino` só muda o texto do erro ("modelo novo" ou "plano novo").
 */
export async function resolverRefeicoesParaSnapshot(
  refeicoes: PlanoModeloCreateInput["refeicoes"],
  fonte: RefeicaoSnapshotFonte,
  destino: "modelo" | "plano",
): Promise<ResolverRefeicoesResult> {
  const snapshots: RefeicaoPlanoSnapshot[] = [];

  for (const [index, refeicao] of refeicoes.entries()) {
    const posicao = index + 1;
    if (refeicao.refeicaoId) {
      const receita = await fonte.findRecipeForSnapshot(refeicao.refeicaoId);
      if (!receita) return { erro: `Receita não encontrada (refeição ${posicao}).` };
      if (receita.arquivadoEm) {
        return { erro: `A receita “${receita.nome}” está arquivada e não pode entrar em um ${destino} novo.` };
      }

      // Composta: os macros são recalculados dos itens (os gravados na
      // receita podem estar desatualizados); preparada: usa os gravados.
      const itens = receita.itens.map((item) => {
        const nutrientes = nutrientesParaGramas(
          {
            energiaKcal: num(item.alimento.energiaKcal),
            proteinaG: num(item.alimento.proteinaG),
            lipidiosG: num(item.alimento.lipidiosG),
            carboidratoG: num(item.alimento.carboidratoG),
            fibraG: num(item.alimento.fibraG),
            sodioMg: num(item.alimento.sodioMg),
          },
          item.alimento.porcaoReferencia ?? 100,
          numGrama(item.gramas),
        );
        return {
          alimentoId: item.alimentoId,
          alimentoNome: item.alimento.nome,
          gramas: numGrama(item.gramas),
          medidaId: item.medidaId,
          // Snapshot da receita; itens antigos (sem snapshot) recuperam
          // a descrição atual da medida pelo vínculo, quando ele existe.
          medidaDescricao:
            item.medidaDescricao ?? item.medida?.descricao ?? null,
          quantidadeMedida: num(item.quantidadeMedida),
          ordem: item.ordem,
          ...nutrientes,
          // Receitas não têm substitutos: o item nasce sem eles.
          substitutos: [],
          // Itens vindos da receita nunca são "alimento especial": o
          // especial só existe dentro de uma refeição livre do plano.
          refeicaoEspecial: null,
        };
      });

      const macros =
        receita.tipo === "composta"
          ? calculateMacronutrients(
              receita.itens.map((item) => ({
                gramas: numGrama(item.gramas),
                alimento: {
                  porcaoReferencia: item.alimento.porcaoReferencia ?? 100,
                  energiaKcal: num(item.alimento.energiaKcal),
                  proteinaG: num(item.alimento.proteinaG),
                  carboidratoG: num(item.alimento.carboidratoG),
                  lipidiosG: num(item.alimento.lipidiosG),
                  fibraG: num(item.alimento.fibraG),
                  sodioMg: num(item.alimento.sodioMg),
                },
              })),
            )
          : {
              energiaKcal: num(receita.energiaKcal),
              proteinaG: num(receita.proteinaG),
              lipidiosG: num(receita.lipidiosG),
              carboidratoG: num(receita.carboidratoG),
              fibraG: num(receita.fibraG),
              sodioMg: num(receita.sodioMg),
            };

      snapshots.push({
        refeicaoId: receita.id,
        nome: receita.nome,
        // A observação da refeição no plano/modelo é editável (é o texto
        // que sai no PDF): o que veio na entrada prevalece — inclusive
        // `null`, que limpa a anotação. Só quando o campo não veio
        // (`undefined`) a descrição da receita entra como anotação
        // inicial. Sem isso, salvar apagaria em silêncio a anotação
        // digitada numa refeição vinculada a receita.
        descricao:
          refeicao.descricao !== undefined
            ? refeicao.descricao
            : receita.descricao,
        tipo: receita.tipo,
        categoria: refeicao.categoria,
        horario: refeicao.horario ?? null,
        ordem: refeicao.ordem,
        porcaoGramas:
          receita.tipo === "composta"
            ? itens.reduce((total, item) => total + item.gramas, 0)
            : num(receita.porcaoGramas),
        ...macros,
        itens,
      });
      continue;
    }

    // Refeição livre: itens com alimentos resolvidos agora.
    const itensEntrada = refeicao.itens ?? [];
    const alimentoIds = [...new Set(itensEntrada.map((item) => item.alimentoId).filter((id): id is string => id !== null && id !== undefined))];
    const alimentos = await fonte.findFoodsForSnapshot(alimentoIds);
    const porId = new Map(alimentos.map((alimento) => [alimento.id, alimento]));
    for (const item of itensEntrada) {
      if (!item.alimentoId) continue;
      const alimento = porId.get(item.alimentoId);
      if (!alimento) return { erro: `Alimento não encontrado (refeição ${posicao}).` };
      if (alimento.arquivadoEm) {
        return { erro: `O alimento “${alimento.nome}” está arquivado e não pode entrar em um ${destino} novo.` };
      }
    }

    const itens: RefeicaoPlanoSnapshot["itens"] = itensEntrada.map((item) => {
      const alimento = item.alimentoId ? porId.get(item.alimentoId) : undefined;
      const nutrientes = alimento
        ? nutrientesParaGramas(
            {
              energiaKcal: num(alimento.energiaKcal),
              proteinaG: num(alimento.proteinaG),
              lipidiosG: num(alimento.lipidiosG),
              carboidratoG: num(alimento.carboidratoG),
              fibraG: num(alimento.fibraG),
              sodioMg: num(alimento.sodioMg),
            },
            alimento.porcaoReferencia ?? 100,
            item.gramas,
          )
        : {
            energiaKcal: item.energiaKcal ?? null,
            proteinaG: item.proteinaG ?? null,
            lipidiosG: item.lipidiosG ?? null,
            carboidratoG: item.carboidratoG ?? null,
            fibraG: item.fibraG ?? null,
            sodioMg: item.sodioMg ?? null,
          };
      return {
        alimentoId: item.alimentoId ?? null,
        alimentoNome: item.alimentoNome,
        gramas: item.gramas,
        medidaId: item.medidaId ?? null,
        medidaDescricao: item.medidaDescricao ?? null,
        quantidadeMedida: item.quantidadeMedida ?? null,
        ordem: item.ordem,
        ...nutrientes,
        // Substitutos passam como estão (snapshot do web): são salvos no
        // plano, mas nunca entram nos totais (que somam só os itens).
        substitutos: item.substitutos ?? [],
        // "Alimento especial" (receita dentro da refeição do dia) passa
        // como está: o snapshot dos alimentos da receita já vem no item.
        refeicaoEspecial: item.refeicaoEspecial ?? null,
      };
    });

    snapshots.push({
      refeicaoId: null,
      nome: refeicao.nome,
      descricao: refeicao.descricao ?? null,
      tipo: refeicao.tipo,
      categoria: refeicao.categoria,
      horario: refeicao.horario ?? null,
      ordem: refeicao.ordem,
      porcaoGramas: refeicao.porcaoGramas ?? itens.reduce((total, item) => total + item.gramas, 0),
      ...somarNutrientes(itens),
      itens,
    });
  }

  return { snapshots };
}
