import { Prisma, type PrismaClient } from "@prisma/client";
import type { MedidaCaseiraRecord } from "@salgaapp/shared";
import { normalizeSearchName } from "@salgaapp/shared";

type Db = Pick<PrismaClient, "medidaCaseira" | "alimento">;

/**
 * Medidas caseiras com governança: `criadoPor` nulo = padrão do sistema
 * (visível para todas, só o admin gerencia); preenchido = pessoal da
 * nutricionista (só ela vê; o admin vê todas na curadoria). Arquivada
 * some das listas de uso, mas continua existindo para os snapshots.
 */

const medidaSelect = {
  id: true,
  alimentoId: true,
  descricao: true,
  gramas: true,
  criadoPor: true,
  arquivadoEm: true,
  criadoEm: true,
  atualizadoEm: true,
  alimento: { select: { nome: true } },
  nutricionista: { select: { nome: true } },
} satisfies Prisma.MedidaCaseiraSelect;

type Row = Prisma.MedidaCaseiraGetPayload<{ select: typeof medidaSelect }>;

const toRecord = (row: Row): MedidaCaseiraRecord => ({
  id: row.id,
  alimentoId: row.alimentoId,
  alimentoNome: row.alimento?.nome ?? null,
  descricao: row.descricao.trim(),
  gramas: row.gramas.toNumber(),
  padrao: row.criadoPor === null,
  criadoPor: row.criadoPor,
  criadoPorNome: row.nutricionista?.nome ?? null,
  arquivadoEm: row.arquivadoEm,
  criadoEm: row.criadoEm,
  atualizadoEm: row.atualizadoEm,
});

const ordenacao: Prisma.MedidaCaseiraOrderByWithRelationInput[] = [
  { criadoPor: { sort: "asc", nulls: "first" } },
  { descricao: "asc" },
  { id: "asc" },
];

export type MedidaCaseiraRepository = ReturnType<
  typeof createMedidaCaseiraRepository
>;

export function createMedidaCaseiraRepository(db: Db) {
  const find = async (id: string): Promise<MedidaCaseiraRecord | null> => {
    const row = await db.medidaCaseira.findUnique({
      where: { id },
      select: medidaSelect,
    });
    return row && toRecord(row);
  };

  return {
    find,

    /** Alimento existe? (e está ativo?) — para cadastrar medida nele. */
    async findAlimento(
      alimentoId: string,
    ): Promise<{ id: string; nome: string; arquivadoEm: Date | null } | null> {
      return db.alimento.findUnique({
        where: { id: alimentoId },
        select: { id: true, nome: true, arquivadoEm: true },
      });
    },

    /**
     * Medidas utilizáveis de um alimento para uma nutricionista: as
     * padrão do sistema + as pessoais dela, sem as arquivadas. A
     * pessoal de outra nutricionista nunca aparece aqui.
     */
    async listVisiveis(
      alimentoId: string,
      ownerId: string,
    ): Promise<MedidaCaseiraRecord[]> {
      const rows = await db.medidaCaseira.findMany({
        where: {
          alimentoId,
          arquivadoEm: null,
          OR: [{ criadoPor: null }, { criadoPor: ownerId }],
        },
        orderBy: ordenacao,
        select: medidaSelect,
      });
      return rows.map(toRecord);
    },

    /**
     * Curadoria do admin: todos os cadastros (padrão e pessoais de
     * todas), agrupáveis por alimento no cliente. Arquivadas só quando
     * pedidas.
     */
    async listTodas(incluirArquivadas: boolean): Promise<MedidaCaseiraRecord[]> {
      const rows = await db.medidaCaseira.findMany({
        where: incluirArquivadas ? {} : { arquivadoEm: null },
        orderBy: [
          { alimento: { nomeBusca: "asc" } },
          ...ordenacao,
        ],
        select: medidaSelect,
      });
      return rows.map(toRecord);
    },

    /**
     * Já existe medida visível equivalente (mesmo alimento, descrição
     * sem acento/caixa e mesmas gramas)? Evita duplicar a padrão com
     * uma pessoal idêntica e promover duas vezes a mesma medida.
     * `escopo`: "visiveis" (padrão + minhas) ou "padrao" (só padrão).
     */
    async existeEquivalente(input: {
      alimentoId: string;
      descricao: string;
      gramas: number;
      ownerId: string;
      escopo: "visiveis" | "padrao";
      ignorarId?: string;
    }): Promise<boolean> {
      const rows = await db.medidaCaseira.findMany({
        where: {
          alimentoId: input.alimentoId,
          arquivadoEm: null,
          ...(input.escopo === "padrao"
            ? { criadoPor: null }
            : { OR: [{ criadoPor: null }, { criadoPor: input.ownerId }] }),
          ...(input.ignorarId ? { id: { not: input.ignorarId } } : {}),
        },
        select: { descricao: true, gramas: true },
      });
      const alvo = normalizeSearchName(input.descricao);
      return rows.some(
        (row) =>
          normalizeSearchName(row.descricao) === alvo &&
          row.gramas.toNumber() === input.gramas,
      );
    },

    async create(input: {
      alimentoId: string;
      descricao: string;
      gramas: number;
      /** null = padrão do sistema (só a promoção do admin cria assim). */
      criadoPor: string | null;
    }): Promise<MedidaCaseiraRecord> {
      const row = await db.medidaCaseira.create({
        data: input,
        select: medidaSelect,
      });
      return toRecord(row);
    },

    async update(
      id: string,
      data: { descricao: string; gramas: number },
    ): Promise<MedidaCaseiraRecord> {
      const row = await db.medidaCaseira.update({
        where: { id },
        data,
        select: medidaSelect,
      });
      return toRecord(row);
    },

    async archive(id: string): Promise<MedidaCaseiraRecord> {
      const row = await db.medidaCaseira.update({
        where: { id },
        data: { arquivadoEm: new Date() },
        select: medidaSelect,
      });
      return toRecord(row);
    },

    async restore(id: string): Promise<MedidaCaseiraRecord> {
      const row = await db.medidaCaseira.update({
        where: { id },
        data: { arquivadoEm: null },
        select: medidaSelect,
      });
      return toRecord(row);
    },
  };
}
