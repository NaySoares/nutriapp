import { Prisma, type CategoriaRefeicao, type PrismaClient } from "@prisma/client";
import {
  somarNutrientes,
  substitutoPlanoSchema,
  refeicaoEspecialPlanoSchema,
  type ItemRefeicaoPlanoRecord,
  type PlanoModeloPage,
  type PlanoModeloRecord,
  type PlanoModeloTotais,
  type RefeicaoEspecialPlano,
  type RefeicaoPlanoRecord,
  type SubstitutoPlano,
} from "@salgaapp/shared";

type Db = Pick<
  PrismaClient,
  "plano" | "refeicaoPlano" | "itemRefeicaoPlano" | "refeicao" | "itemRefeicao" | "alimento"
> & {
  $transaction: PrismaClient["$transaction"];
};

/** Quem está vendo a biblioteca de modelos (M5): rascunho alheio não aparece. */
export type PlanoModeloViewer = {
  ownerId: string;
  isAdmin: boolean;
};

export type PlanoModeloFilters = {
  q?: string;
  objetivo?: string;
  categoria?: string;
  publicado?: boolean;
  page?: number; // começa em 1
  pageSize?: number; // padrão 50, máximo 100
};

/**
 * Refeição já resolvida para snapshot (o serviço resolve receitas e
 * alimentos antes de chamar o repositório): o que é gravado em
 * `refeicoes_planos` é uma CÓPIA do conteúdo, não uma referência viva.
 */
export type RefeicaoPlanoSnapshot = {
  refeicaoId: string | null;
  nome: string;
  descricao: string | null;
  tipo: "preparada" | "composta";
  categoria: CategoriaRefeicao;
  horario: string | null;
  ordem: number;
  porcaoGramas: number | null;
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
  itens: {
    alimentoId: string | null;
    alimentoNome: string;
    gramas: number;
    medidaId: string | null;
    medidaDescricao: string | null;
    quantidadeMedida: number | null;
    ordem: number;
    energiaKcal: number | null;
    proteinaG: number | null;
    lipidiosG: number | null;
    carboidratoG: number | null;
    fibraG: number | null;
    sodioMg: number | null;
    substitutos: SubstitutoPlano[];
    /** Receita que entrou como UM item da refeição do dia ("alimento especial"); null nos itens normais. */
    refeicaoEspecial: RefeicaoEspecialPlano | null;
  }[];
};

export type PlanoModeloCreateData = {
  nome: string;
  descricao: string | null;
  objetivo: string | null;
  categoria: string | null;
  metaKcal: number | null;
  publicado: boolean;
  restricoes: string[];
  refeicoes: RefeicaoPlanoSnapshot[];
};

export type PlanoModeloUpdateData = Partial<
  Omit<PlanoModeloCreateData, "refeicoes">
> & {
  refeicoes?: RefeicaoPlanoSnapshot[];
};

const refeicaoPlanoSelect = {
  id: true,
  refeicaoId: true,
  nome: true,
  descricao: true,
  tipo: true,
  categoria: true,
  horario: true,
  ordem: true,
  porcaoGramas: true,
  energiaKcal: true,
  proteinaG: true,
  lipidiosG: true,
  carboidratoG: true,
  fibraG: true,
  sodioMg: true,
  itens: {
    orderBy: { ordem: "asc" },
    select: {
      id: true,
      alimentoId: true,
      alimentoNome: true,
      gramas: true,
      medidaId: true,
      medidaDescricao: true,
      quantidadeMedida: true,
      ordem: true,
      energiaKcal: true,
      proteinaG: true,
      lipidiosG: true,
      carboidratoG: true,
      fibraG: true,
      sodioMg: true,
      substitutos: true,
      refeicaoEspecial: true,
    },
  },
} satisfies Prisma.RefeicaoPlanoSelect;

const planoSelect = {
  id: true,
  nome: true,
  descricao: true,
  objetivo: true,
  categoria: true,
  metaKcal: true,
  publicado: true,
  restricoes: true,
  criadoPor: true,
  criadoEm: true,
  atualizadoEm: true,
  refeicaoPlanos: {
    orderBy: { ordem: "asc" },
    select: refeicaoPlanoSelect,
  },
  _count: { select: { versoes: true } },
} satisfies Prisma.PlanoSelect;

type Row = Prisma.PlanoGetPayload<{ select: typeof planoSelect }>;

const num = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());

/**
 * Lê os substitutos gravados (JSON). Valor fora do formato esperado é
 * tratado como lista vazia, nunca quebra a leitura do plano.
 */
const parseSubstitutosPlano = (value: unknown): SubstitutoPlano[] => {
  const parsed = substitutoPlanoSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
};

/**
 * Lê a refeição especial gravada (JSON). Valor fora do formato esperado
 * é tratado como ausente, nunca quebra a leitura do plano.
 */
const parseRefeicaoEspecialPlano = (
  value: unknown,
): RefeicaoEspecialPlano | null => {
  const parsed = refeicaoEspecialPlanoSchema.nullable().safeParse(value);
  return parsed.success ? parsed.data : null;
};

const toItemRecord = (
  item: Row["refeicaoPlanos"][number]["itens"][number],
): ItemRefeicaoPlanoRecord => ({
  ...item,
  gramas: item.gramas.toNumber(),
  quantidadeMedida: num(item.quantidadeMedida),
  energiaKcal: num(item.energiaKcal),
  proteinaG: num(item.proteinaG),
  lipidiosG: num(item.lipidiosG),
  carboidratoG: num(item.carboidratoG),
  fibraG: num(item.fibraG),
  sodioMg: num(item.sodioMg),
  substitutos: parseSubstitutosPlano(item.substitutos),
  refeicaoEspecial: parseRefeicaoEspecialPlano(item.refeicaoEspecial),
});

const toRefeicaoRecord = (
  refeicao: Row["refeicaoPlanos"][number],
): RefeicaoPlanoRecord => ({
  ...refeicao,
  porcaoGramas: num(refeicao.porcaoGramas),
  energiaKcal: num(refeicao.energiaKcal),
  proteinaG: num(refeicao.proteinaG),
  lipidiosG: num(refeicao.lipidiosG),
  carboidratoG: num(refeicao.carboidratoG),
  fibraG: num(refeicao.fibraG),
  sodioMg: num(refeicao.sodioMg),
  itens: refeicao.itens.map(toItemRecord),
});

const toRecord = (row: Row): PlanoModeloRecord => {
  const refeicoes = row.refeicaoPlanos.map(toRefeicaoRecord);
  const totais: PlanoModeloTotais = somarNutrientes(
    refeicoes.map((refeicao) => ({
      energiaKcal: refeicao.energiaKcal,
      proteinaG: refeicao.proteinaG,
      carboidratoG: refeicao.carboidratoG,
      lipidiosG: refeicao.lipidiosG,
      fibraG: refeicao.fibraG,
      sodioMg: refeicao.sodioMg,
    })),
  );
  return {
    id: row.id,
    nome: row.nome,
    descricao: row.descricao,
    objetivo: row.objetivo,
    categoria: row.categoria,
    metaKcal: num(row.metaKcal),
    publicado: row.publicado,
    restricoes: Array.isArray(row.restricoes)
      ? (row.restricoes as unknown[]).filter((item): item is string => typeof item === "string")
      : [],
    criadoPor: row.criadoPor,
    criadoEm: row.criadoEm,
    atualizadoEm: row.atualizadoEm,
    refeicoes,
    totais,
    usos: row._count.versoes,
  };
};

const toRefeicaoPlanoCreate = (refeicao: RefeicaoPlanoSnapshot) => ({
  refeicaoId: refeicao.refeicaoId,
  nome: refeicao.nome,
  descricao: refeicao.descricao,
  tipo: refeicao.tipo,
  categoria: refeicao.categoria,
  horario: refeicao.horario,
  ordem: refeicao.ordem,
  porcaoGramas: refeicao.porcaoGramas,
  energiaKcal: refeicao.energiaKcal,
  proteinaG: refeicao.proteinaG,
  lipidiosG: refeicao.lipidiosG,
  carboidratoG: refeicao.carboidratoG,
  fibraG: refeicao.fibraG,
  sodioMg: refeicao.sodioMg,
  itens: {
    create: refeicao.itens.map((item) => ({
      alimentoId: item.alimentoId,
      alimentoNome: item.alimentoNome,
      gramas: item.gramas,
      medidaId: item.medidaId,
      medidaDescricao: item.medidaDescricao,
      quantidadeMedida: item.quantidadeMedida,
      ordem: item.ordem,
      energiaKcal: item.energiaKcal,
      proteinaG: item.proteinaG,
      lipidiosG: item.lipidiosG,
      carboidratoG: item.carboidratoG,
      fibraG: item.fibraG,
      sodioMg: item.sodioMg,
      substitutos: item.substitutos ?? [],
      refeicaoEspecial: item.refeicaoEspecial ?? Prisma.JsonNull,
    })),
  },
});

export type PlanRepository = ReturnType<typeof createPlanRepository>;

export function createPlanRepository(db: Db) {
  const findTemplate = async (id: string): Promise<PlanoModeloRecord | null> => {
    const row = await db.plano.findUnique({
      where: { id, modelo: true },
      select: planoSelect,
    });
    return row && toRecord(row);
  };

  const createTemplate = async (data: PlanoModeloCreateData, ownerId: string): Promise<PlanoModeloRecord> => {
    const row = await db.plano.create({
      data: {
        modelo: true,
        pacienteId: null,
        nome: data.nome,
        descricao: data.descricao,
        objetivo: data.objetivo,
        categoria: data.categoria,
        metaKcal: data.metaKcal,
        publicado: data.publicado,
        restricoes: data.restricoes,
        criadoPor: ownerId,
        refeicaoPlanos: {
          create: data.refeicoes.map(toRefeicaoPlanoCreate),
        },
      },
      select: planoSelect,
    });
    return toRecord(row);
  };

  return {
    findTemplate,
    createTemplate,

    async listTemplates(
      filters: PlanoModeloFilters,
      viewer: PlanoModeloViewer,
    ): Promise<PlanoModeloPage> {
      const pageSize = Math.min(Math.max(filters.pageSize ?? 50, 1), 100);
      const page = Math.max(filters.page ?? 1, 1);

      // M5: modelo publicado é compartilhado; rascunho (publicado=false)
      // só aparece para quem criou ou para o admin. A busca por texto e a
      // visibilidade vão em AND separados para um OR não anular o outro.
      const condicoes: Prisma.PlanoWhereInput[] = [];
      if (!viewer.isAdmin) {
        condicoes.push({
          OR: [{ publicado: true }, { criadoPor: viewer.ownerId }],
        });
      }
      if (filters.q) {
        condicoes.push({
          OR: [
            { nome: { contains: filters.q, mode: "insensitive" } },
            { descricao: { contains: filters.q, mode: "insensitive" } },
            { objetivo: { contains: filters.q, mode: "insensitive" } },
          ],
        });
      }

      const where: Prisma.PlanoWhereInput = {
        modelo: true,
        ...(condicoes.length > 0 ? { AND: condicoes } : {}),
        ...(filters.objetivo ? { objetivo: filters.objetivo } : {}),
        ...(filters.categoria ? { categoria: filters.categoria } : {}),
        ...(filters.publicado !== undefined ? { publicado: filters.publicado } : {}),
      };

      const [rows, total] = await Promise.all([
        db.plano.findMany({
          where,
          orderBy: [{ atualizadoEm: "desc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: planoSelect,
        }),
        db.plano.count({ where }),
      ]);

      return { items: rows.map(toRecord), total, page, pageSize };
    },

    async updateTemplate(id: string, data: PlanoModeloUpdateData): Promise<PlanoModeloRecord> {
      const { refeicoes, ...scalars } = data;
      if (refeicoes !== undefined) {
        await db.$transaction([
          db.plano.update({ where: { id }, data: scalars }),
          db.refeicaoPlano.deleteMany({ where: { planoId: id } }),
          ...refeicoes.map((refeicao) =>
            db.refeicaoPlano.create({
              data: { planoId: id, ...toRefeicaoPlanoCreate(refeicao) },
            }),
          ),
        ]);
      } else {
        await db.plano.update({ where: { id }, data: scalars });
      }
      const updated = await findTemplate(id);
      if (!updated) throw new Error(`Plano modelo não encontrado: ${id}`);
      return updated;
    },

    async removeTemplate(id: string): Promise<boolean> {
      const { count } = await db.plano.deleteMany({ where: { id, modelo: true } });
      return count === 1;
    },

    /** Cópia do modelo (com as refeições e itens), como rascunho do nutricionista atual. */
    async duplicateTemplate(id: string, ownerId: string): Promise<PlanoModeloRecord | null> {
      const original = await findTemplate(id);
      if (!original) return null;
      return createTemplate(
        {
          nome: `${original.nome.trim()} (cópia)`,
          descricao: original.descricao,
          objetivo: original.objetivo,
          categoria: original.categoria,
          metaKcal: original.metaKcal,
          publicado: false,
          restricoes: original.restricoes,
          refeicoes: original.refeicoes.map((refeicao) => ({
            refeicaoId: refeicao.refeicaoId,
            nome: refeicao.nome,
            descricao: refeicao.descricao,
            tipo: refeicao.tipo as "preparada" | "composta",
            categoria: refeicao.categoria as CategoriaRefeicao,
            horario: refeicao.horario,
            ordem: refeicao.ordem,
            porcaoGramas: refeicao.porcaoGramas,
            energiaKcal: refeicao.energiaKcal,
            proteinaG: refeicao.proteinaG,
            lipidiosG: refeicao.lipidiosG,
            carboidratoG: refeicao.carboidratoG,
            fibraG: refeicao.fibraG,
            sodioMg: refeicao.sodioMg,
            itens: refeicao.itens.map((item) => ({ ...item })),
          })),
        },
        ownerId,
      );
    },

    /**
     * Aplica o modelo a um paciente: cria o plano do paciente como CÓPIA
     * (versaoDe aponta para o modelo, mas o conteúdo já é independente).
     * O plano do paciente não é um modelo e não aparece na biblioteca.
     */
    async aplicarTemplate(
      id: string,
      pacienteId: string,
      ownerId: string,
      refeicaoIds?: string[],
    ): Promise<{ planoId: string; nome: string } | null> {
      const original = await findTemplate(id);
      if (!original) return null;
      // Seleção de refeições: sem a lista, aplicam-se todas; com a lista,
      // só as refeições do modelo cujos ids foram selecionados.
      const refeicoes =
        refeicaoIds === undefined
          ? original.refeicoes
          : original.refeicoes.filter((refeicao) =>
              refeicaoIds.includes(refeicao.id),
            );
      const created = await db.plano.create({
        data: {
          modelo: false,
          pacienteId,
          versaoDe: id,
          nome: original.nome,
          descricao: original.descricao,
          objetivo: original.objetivo,
          categoria: original.categoria,
          metaKcal: original.metaKcal,
          publicado: false,
          restricoes: original.restricoes,
          criadoPor: ownerId,
          refeicaoPlanos: {
            create: refeicoes.map((refeicao) =>
              toRefeicaoPlanoCreate({
                refeicaoId: refeicao.refeicaoId,
                nome: refeicao.nome,
                descricao: refeicao.descricao,
                tipo: refeicao.tipo as "preparada" | "composta",
                categoria: refeicao.categoria as CategoriaRefeicao,
                horario: refeicao.horario,
                ordem: refeicao.ordem,
                porcaoGramas: refeicao.porcaoGramas,
                energiaKcal: refeicao.energiaKcal,
                proteinaG: refeicao.proteinaG,
                lipidiosG: refeicao.lipidiosG,
                carboidratoG: refeicao.carboidratoG,
                fibraG: refeicao.fibraG,
                sodioMg: refeicao.sodioMg,
                itens: refeicao.itens.map((item) => ({ ...item })),
              }),
            ),
          },
        },
        select: { id: true, nome: true },
      });
      return { planoId: created.id, nome: created.nome };
    },

    /**
     * Receita com os itens e os valores nutricionais dos alimentos, para o
     * serviço montar o snapshot da refeição no plano.
     */
    async findRecipeForSnapshot(refeicaoId: string) {
      const row = await db.refeicao.findUnique({
        where: { id: refeicaoId },
        select: {
          id: true,
          nome: true,
          descricao: true,
          tipo: true,
          porcaoGramas: true,
          energiaKcal: true,
          proteinaG: true,
          lipidiosG: true,
          carboidratoG: true,
          fibraG: true,
          sodioMg: true,
          arquivadoEm: true,
          itens: {
            orderBy: { ordem: "asc" },
            select: {
              alimentoId: true,
              nome: true,
              gramas: true,
              medidaId: true,
              medidaDescricao: true,
              quantidadeMedida: true,
              ordem: true,
              // Descrição atual da medida: fallback do snapshot para
              // itens de receita antigos, sem medidaDescricao gravada.
              medida: { select: { descricao: true } },
              alimento: {
                select: {
                  nome: true,
                  porcaoReferencia: true,
                  energiaKcal: true,
                  proteinaG: true,
                  lipidiosG: true,
                  carboidratoG: true,
                  fibraG: true,
                  sodioMg: true,
                },
              },
            },
          },
        },
      });
      return row;
    },

    /** Alimentos com valores nutricionais, para o snapshot de itens livres. */
    async findFoodsForSnapshot(ids: string[]) {
      if (ids.length === 0) return [];
      return db.alimento.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          nome: true,
          porcaoReferencia: true,
          energiaKcal: true,
          proteinaG: true,
          lipidiosG: true,
          carboidratoG: true,
          fibraG: true,
          sodioMg: true,
          arquivadoEm: true,
        },
      });
    },
  };
}
