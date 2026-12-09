import { Prisma, type FonteAlimento, type PrismaClient } from "@prisma/client";
import type { FoodCreateInput } from "@salgaapp/shared";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, FoodRecord, FoodPage, FoodUsage, normalizeSearchName } from "@salgaapp/shared";

type Db = Pick<PrismaClient, "alimento" | "itemRefeicao" | "itemRefeicaoPlano" | "medidaCaseira"> & {
  $transaction: PrismaClient["$transaction"];
};

// Catálogo: sem medidaId/planoId (medidas e planos se ligam ao alimento depois)
export type FoodCreateData = Omit<
  FoodCreateInput,
  "medidaId" | "planoId" | "fonte"
> & {
  fonte: FonteAlimento;
};
export type FoodUpdateData = Partial<FoodCreateData>;

export type FoodFilters = {
  q?: string;
  fonte?: FonteAlimento;
  grupo?: string;
  page?: number; // começa em 1
  pageSize?: number; // padrão 50, máximo 100
  /** Quando true, inclui arquivados (curadoria do catálogo). Padrão: só ativos. */
  incluirArquivados?: boolean;
};

const foodSelect = {
  id: true, fonte: true, idExterno: true, nome: true, nomeBusca: true, grupo: true, porcaoReferencia: true,
  energiaKcal: true, proteinaG: true, lipidiosG: true, carboidratoG: true,
  fibraG: true, sodioMg: true, outros: true, criadoPor: true, arquivadoEm: true, criadoEm: true, atualizadoEm: true,
} satisfies Prisma.AlimentoSelect;

type Row = Prisma.AlimentoGetPayload<{ select: typeof foodSelect }>;

const num = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());

const toRecord = (row: Row): FoodRecord => ({
  ...row,
  grupo: row.grupo?.trim() ?? "",
  nome: row.nome.trim(),
  nomeBusca: row.nomeBusca.trim(),
  porcaoReferencia: row.porcaoReferencia ?? 0,
  energiaKcal: num(row.energiaKcal) ?? 0,
  proteinaG: num(row.proteinaG) ?? 0,
  lipidiosG: num(row.lipidiosG) ?? 0,
  carboidratoG: num(row.carboidratoG) ?? 0,
  fibraG: num(row.fibraG) ?? 0,
  sodioMg: num(row.sodioMg) ?? 0,
  outros: row.outros as Record<string, unknown> | null,
});

// undefined = não mexe; null = grava NULL no banco; objeto = grava o JSON
const toJson = (value: Record<string, unknown> | null | undefined) =>
  value === undefined ? undefined : value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);

export type FoodRepository = ReturnType<typeof createFoodRepository>;

export function createFoodRepository(db: Db) {
  const find = async (foodId: string): Promise<FoodRecord | null> => {
    const row = await db.alimento.findUnique({ where: { id: foodId }, select: foodSelect });
    return row && toRecord(row);
  };

  return {
    find,

    /** Pode lançar P2002 (fonte + idExterno já existem): o serviço deve responder 409. */
    async create(data: FoodCreateData, ownerId: string): Promise<FoodRecord> {
      const { outros, ...rest } = data;
      const row = await db.alimento.create({
        data: { ...rest, outros: toJson(outros), criadoPor: ownerId ?? null },
        select: foodSelect,
      });
      return toRecord(row);
    },

    async findByNomeBusca(
      fonte: FonteAlimento,
      nomeBusca: string,
    ): Promise<FoodRecord | null> {
      const row = await db.alimento.findFirst({
        where: { fonte, nomeBusca },
        select: foodSelect,
      });
      return row && toRecord(row);
    },

    async listByIds(ids: string[]): Promise<FoodRecord[]> {
      if (ids.length === 0) return [];

      const rows = await db.alimento.findMany({
        where: { id: { in: ids } },
        select: foodSelect,
      });

      return rows.map(toRecord);
    },

    /**
     * Grupos reais do catálogo (valores distintos de `grupo` entre os
     * alimentos ativos), para o filtro da tela de Alimentos. Os valores vêm
     * da TACO ("Frutas e derivados", "Carnes e derivados", ...) e não
     * coincidem com a lista fixa da UI — por isso o filtro de categoria era
     * alimentado por eles em vez de uma lista estática.
     */
    async listGrupos(): Promise<string[]> {
      const rows = await db.alimento.groupBy({
        by: ["grupo"],
        where: { arquivadoEm: null, grupo: { not: null } },
        orderBy: { grupo: "asc" },
      });
      const grupos = rows
        .map((row) => row.grupo?.trim() ?? "")
        .filter((grupo) => grupo !== "");
      return [...new Set(grupos)].sort((a, b) => a.localeCompare(b, "pt-BR"));
    },

    async list(filters: Omit<FoodFilters, "ids"> = {}): Promise<FoodPage> {
      const pageSize = Math.min(Math.max(filters.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
      const page = Math.max(filters.page ?? 1, 1);

      // `nomeBusca` é gravado sem acento (mesma regra do import da TACO), então
      // a busca precisa ser normalizada do mesmo jeito: sem isso, "açaí" nunca
      // casaria com "acai". Busca só com espaços vira filtro vazio.
      const busca = filters.q ? normalizeSearchName(filters.q) : "";
      const where: Prisma.AlimentoWhereInput = {
        ...(filters.incluirArquivados ? {} : { arquivadoEm: null }),
        ...(busca ? { nomeBusca: { contains: busca, mode: "insensitive" } } : {}),
        ...(filters.fonte ? { fonte: filters.fonte } : {}),
        ...(filters.grupo ? { grupo: filters.grupo } : {}),
      };

      const [rows, total] = await Promise.all([
        db.alimento.findMany({
          where,
          orderBy: [{ nomeBusca: "asc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: foodSelect,
        }),
        db.alimento.count({ where }),
      ]);

      return { items: rows.map(toRecord), total, page, pageSize };
    },

    async update(foodId: string, data: FoodUpdateData): Promise<FoodRecord> {
      const { outros, ...rest } = data;
      const row = await db.alimento.update({
        where: { id: foodId },
        data: { ...rest, outros: toJson(outros) },
      });
      return toRecord(row);
    },

    async remove(foodId: string): Promise<boolean> {
      const { count } = await db.alimento.deleteMany({ where: { id: foodId } });
      return count === 1;
    },

    async archive(foodId: string): Promise<FoodRecord> {
      const row = await db.alimento.update({
        where: { id: foodId },
        data: { arquivadoEm: new Date() },
        select: foodSelect,
      });
      return toRecord(row);
    },

    async restore(foodId: string): Promise<FoodRecord> {
      const row = await db.alimento.update({
        where: { id: foodId },
        data: { arquivadoEm: null },
        select: foodSelect,
      });
      return toRecord(row);
    },

    /**
     * Candidatos a duplicado: alimentos ativos cujo nome contém a palavra-chave
     * do nome novo. O serviço filtra com `buscarSimilares` (shared).
     */
    async findSimilarCandidates(palavra: string): Promise<FoodRecord[]> {
      const rows = await db.alimento.findMany({
        where: {
          arquivadoEm: null,
          nomeBusca: { contains: palavra, mode: "insensitive" },
        },
        orderBy: [{ nomeBusca: "asc" }],
        take: 20,
        select: foodSelect,
      });
      return rows.map(toRecord);
    },

    /**
     * Onde o alimento está em uso: receitas e planos MODELO que o
     * referenciam. Planos de paciente não entram: eles guardam um snapshot
     * (nome + valores nutricionais) do alimento, então apagar o alimento
     * não os quebra — só o vínculo vira null.
     */
    async findUso(foodId: string): Promise<FoodUsage> {
      const [itensReceita, totalReceitas, itensPlano, totalPlanos] = await Promise.all([
        db.itemRefeicao.findMany({
          where: { alimentoId: foodId },
          select: { refeicao: { select: { id: true, nome: true } } },
          take: 5,
        }),
        db.itemRefeicao.count({ where: { alimentoId: foodId } }),
        db.itemRefeicaoPlano.findMany({
          where: { alimentoId: foodId, refeicaoPlano: { plano: { modelo: true } } },
          select: {
            refeicaoPlano: {
              select: {
                plano: { select: { id: true, nome: true } },
              },
            },
          },
          take: 5,
        }),
        db.itemRefeicaoPlano.count({
          where: { alimentoId: foodId, refeicaoPlano: { plano: { modelo: true } } },
        }),
      ]);

      const receitas = [...new Map(itensReceita.map((item) => [item.refeicao.id, item.refeicao])).values()];
      const planos = [...new Map(itensPlano.map((item) => [item.refeicaoPlano.plano.id, item.refeicaoPlano.plano])).values()];
      return { receitas, totalReceitas, planos, totalPlanos };
    },

    /**
     * Mescla um duplicado no canônico: reatribui receitas, itens de plano e
     * medidas caseiras para o canônico e arquiva o duplicado — tudo numa
     * única transação, para não deixar referências pela metade.
     */
    async mergeInto(duplicadoId: string, canonicoId: string): Promise<{
      receitasAtualizadas: number;
      itensPlanoAtualizados: number;
      medidasAtualizadas: number;
    }> {
      const [receitas, itensPlano, medidas] = await db.$transaction([
        db.itemRefeicao.updateMany({
          where: { alimentoId: duplicadoId },
          data: { alimentoId: canonicoId },
        }),
        db.itemRefeicaoPlano.updateMany({
          where: { alimentoId: duplicadoId },
          data: { alimentoId: canonicoId },
        }),
        db.medidaCaseira.updateMany({
          where: { alimentoId: duplicadoId },
          data: { alimentoId: canonicoId },
        }),
        db.alimento.update({
          where: { id: duplicadoId },
          data: { arquivadoEm: new Date() },
          select: { id: true },
        }),
      ]);
      return {
        receitasAtualizadas: receitas.count,
        itensPlanoAtualizados: itensPlano.count,
        medidasAtualizadas: medidas.count,
      };
    },
  };
}