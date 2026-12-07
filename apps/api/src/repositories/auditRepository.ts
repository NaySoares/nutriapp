import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "auditoriaAcesso" | "nutricionista">;

export type AuditRecordInput = {
  nutricionistaId?: string | null;
  acao: string;
  entidade: string;
  entidadeId?: string | null;
  sucesso?: boolean;
  detalhes?: string | null;
};

export type AuditListFilters = {
  acao?: string;
  sucesso?: boolean;
  nutricionistaId?: string;
  de?: Date;
  ate?: Date;
  page: number;
  pageSize: number;
};

export type AuditRepository = ReturnType<typeof createAuditRepository>;

export function createAuditRepository(db: Db) {
  return {
    async record(data: AuditRecordInput) {
      return db.auditoriaAcesso.create({
        data: {
          nutricionistaId: data.nutricionistaId ?? null,
          acao: data.acao,
          entidade: data.entidade,
          entidadeId: data.entidadeId ?? null,
          sucesso: data.sucesso ?? true,
          detalhes: data.detalhes ?? null,
        },
      });
    },

    async list(filters: AuditListFilters) {
      const where = whereFor(filters);
      const [items, total] = await Promise.all([
        db.auditoriaAcesso.findMany({
          where,
          include: {
            nutricionista: { select: { id: true, nome: true, email: true } },
          },
          orderBy: { ocorridoEm: "desc" },
          skip: (filters.page - 1) * filters.pageSize,
          take: filters.pageSize,
        }),
        db.auditoriaAcesso.count({ where }),
      ]);
      return { items, total };
    },

    async count(filters: Omit<AuditListFilters, "page" | "pageSize">) {
      return db.auditoriaAcesso.count({ where: whereFor(filters) });
    },

    async listUsers(filters: {
      de?: Date;
      ate?: Date;
      nutricionistaId?: string;
    }) {
      // O `groupBy` do Prisma rejeita esta chamada no `tsc` do CI: a
      // maquinaria genérica de validação dos argumentos (`InputErrors`)
      // não aceita o objeto `{ by, where }` inferido — o parâmetro
      // colapsa para `never` — mesmo com o `where` já tipado como
      // `Prisma.AuditoriaAcessoWhereInput`, que o `findMany` e o
      // `count` aceitam sem problema no mesmo arquivo. Como aqui só
      // precisamos dos ids distintos de nutricionista que têm eventos
      // no período, um `findMany` com `distinct` devolve exatamente o
      // mesmo conjunto, sem depender do `groupBy`.
      const rows: Array<{ nutricionistaId: string | null }> =
        await db.auditoriaAcesso.findMany({
          where: whereFor(filters),
          select: { nutricionistaId: true },
          distinct: ["nutricionistaId"],
        });
      const ids = rows
        .map((row) => row.nutricionistaId)
        .filter((id): id is string => id !== null);
      if (ids.length === 0) return [];
      return db.nutricionista.findMany({
        where: { id: { in: ids } },
        select: { id: true, nome: true, email: true },
        orderBy: { nome: "asc" },
      });
    },
  };
}

function whereFor(filters: {
  acao?: string;
  sucesso?: boolean;
  nutricionistaId?: string;
  de?: Date;
  ate?: Date;
}): Prisma.AuditoriaAcessoWhereInput {
  const where: Prisma.AuditoriaAcessoWhereInput = {};
  if (filters.acao) where.acao = filters.acao;
  if (filters.sucesso !== undefined) where.sucesso = filters.sucesso;
  if (filters.nutricionistaId)
    where.nutricionistaId = filters.nutricionistaId;
  if (filters.de || filters.ate) {
    const ocorridoEm: Prisma.DateTimeFilter = {};
    if (filters.de) ocorridoEm.gte = filters.de;
    if (filters.ate) ocorridoEm.lte = filters.ate;
    where.ocorridoEm = ocorridoEm;
  }
  return where;
}
