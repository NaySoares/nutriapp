import { Prisma, type FonteAlimento, type PrismaClient } from "@prisma/client";
import type { FoodCreateInput } from "@salgaapp/shared";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, FoodRecord, FoodPage } from "@salgaapp/shared";

type Db = Pick<PrismaClient, "alimento">;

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
};

const foodSelect = {
  id: true, fonte: true, idExterno: true, nome: true, nomeBusca: true, grupo: true, porcaoReferencia: true,
  energiaKcal: true, proteinaG: true, lipidiosG: true, carboidratoG: true,
  fibraG: true, sodioMg: true, outros: true, criadoEm: true, atualizadoEm: true,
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

    async list(filters: Omit<FoodFilters, "ids"> = {}): Promise<FoodPage> {
      const pageSize = Math.min(Math.max(filters.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
      const page = Math.max(filters.page ?? 1, 1);

      const where: Prisma.AlimentoWhereInput = {
        ...(filters.q ? { nomeBusca: { contains: filters.q, mode: "insensitive" } } : {}),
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
  };
}