import { Prisma, type PrismaClient } from "@prisma/client";
import type { AlergicoCreateInput } from "@salgaapp/shared";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, AlergicoRecord, AlergicoPage, normalizeSearchName } from "@salgaapp/shared";

type Db = Pick<PrismaClient, "alergico">;

export type AlergicoCreateData = AlergicoCreateInput & {
  nomeBusca: string;
};

export type AlergicoFilters = {
  q?: string;
  page?: number; // começa em 1
  pageSize?: number; // padrão 50, máximo 100
};

const alergicoSelect = {
  id: true, nome: true, nomeBusca: true, criadoPor: true, arquivadoEm: true, criadoEm: true, atualizadoEm: true,
} satisfies Prisma.AlergicoSelect;

type Row = Prisma.AlergicoGetPayload<{ select: typeof alergicoSelect }>;

const toRecord = (row: Row): AlergicoRecord => ({
  ...row,
  nome: row.nome.trim(),
  nomeBusca: row.nomeBusca.trim(),
});

export type AlergicoRepository = ReturnType<typeof createAlergicoRepository>;

export function createAlergicoRepository(db: Db) {
  return {
    /**
     * Pode lançar P2002 (`nome_busca` já existe): o serviço trata como
     * criação idempotente e devolve o registro existente.
     */
    async create(data: AlergicoCreateData, ownerId: string): Promise<AlergicoRecord> {
      const row = await db.alergico.create({
        data: { ...data, criadoPor: ownerId ?? null },
        select: alergicoSelect,
      });
      return toRecord(row);
    },

    /** Só ativos: um arquivado não volta a aparecer na busca da ficha. */
    async findByNomeBusca(nomeBusca: string): Promise<AlergicoRecord | null> {
      const row = await db.alergico.findFirst({
        where: { nomeBusca, arquivadoEm: null },
        select: alergicoSelect,
      });
      return row && toRecord(row);
    },

    async list(filters: AlergicoFilters = {}): Promise<AlergicoPage> {
      const pageSize = Math.min(Math.max(filters.pageSize ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
      const page = Math.max(filters.page ?? 1, 1);

      // `nomeBusca` é gravado sem acento (mesma regra dos alimentos), então
      // a busca precisa ser normalizada do mesmo jeito: sem isso, "açaí"
      // nunca casaria com "acai". Busca só com espaços vira filtro vazio.
      const busca = filters.q ? normalizeSearchName(filters.q) : "";
      const where: Prisma.AlergicoWhereInput = {
        arquivadoEm: null,
        ...(busca ? { nomeBusca: { contains: busca, mode: "insensitive" } } : {}),
      };

      const [rows, total] = await Promise.all([
        db.alergico.findMany({
          where,
          orderBy: [{ nomeBusca: "asc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: alergicoSelect,
        }),
        db.alergico.count({ where }),
      ]);

      return { items: rows.map(toRecord), total, page, pageSize };
    },
  };
}
