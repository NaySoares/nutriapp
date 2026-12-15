import { Prisma, type CategoriaRefeicao, type PrismaClient } from "@prisma/client";
import {
  distribuicaoMacrosSchema,
  listarDadosAusentes,
  somarNutrientes,
  substitutoPlanoSchema,
  refeicaoEspecialPlanoSchema,
  type DistribuicaoMacros,
  type ItemRefeicaoPlanoRecord,
  type PlanoModeloTotais,
  type PlanoPacientePage,
  type PlanoPacienteRecord,
  type PlanoPacienteResumo,
  type RefeicaoEspecialPlano,
  type RefeicaoPlanoRecord,
  type SubstitutoPlano,
} from "@salgaapp/shared";
import type { RefeicaoPlanoSnapshot } from "./planRepository.js";

export type { RefeicaoPlanoSnapshot } from "./planRepository.js";

type Db = Pick<
  PrismaClient,
  "plano" | "refeicaoPlano" | "itemRefeicaoPlano" | "refeicao" | "itemRefeicao" | "alimento"
> & {
  $transaction: PrismaClient["$transaction"];
};

export type PlanoPacienteFilters = {
  q?: string;
  page?: number; // começa em 1
  pageSize?: number; // padrão 50, máximo 100
};

export type PlanoPacienteCreateData = {
  nome: string;
  descricao: string | null;
  objetivo: string | null;
  categoria: string | null;
  metaKcal: number | null;
  distribuicaoMacros: DistribuicaoMacros | null;
  refeicoes: RefeicaoPlanoSnapshot[];
};

export type PlanoPacienteUpdateData = Partial<
  Omit<PlanoPacienteCreateData, "refeicoes">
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
  pacienteId: true,
  nome: true,
  descricao: true,
  objetivo: true,
  categoria: true,
  metaKcal: true,
  distribuicaoMacros: true,
  versaoDe: true,
  criadoPor: true,
  criadoEm: true,
  atualizadoEm: true,
  refeicaoPlanos: {
    orderBy: { ordem: "asc" },
    select: refeicaoPlanoSelect,
  },
} satisfies Prisma.PlanoSelect;

type Row = Prisma.PlanoGetPayload<{ select: typeof planoSelect }>;

const num = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());

/**
 * Lê a distribuição de macros gravada (JSON). Valor fora do formato
 * esperado é tratado como ausente, nunca quebra a leitura do plano.
 */
const parseDistribuicaoMacros = (
  value: unknown,
): DistribuicaoMacros | null => {
  const parsed = distribuicaoMacrosSchema.nullable().safeParse(value);
  return parsed.success ? parsed.data : null;
};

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

const toRecord = (row: Row): PlanoPacienteRecord => {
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
  // Planos de paciente (modelo = false) sempre têm paciente; null aqui é
  // inconsistência de dados e não deve virar um registro sem paciente.
  if (!row.pacienteId) throw new Error(`Plano sem paciente: ${row.id}`);
  return {
    id: row.id,
    pacienteId: row.pacienteId,
    nome: row.nome,
    descricao: row.descricao,
    objetivo: row.objetivo,
    categoria: row.categoria,
    metaKcal: num(row.metaKcal),
    distribuicaoMacros: parseDistribuicaoMacros(row.distribuicaoMacros),
    versaoDe: row.versaoDe,
    criadoPor: row.criadoPor,
    criadoEm: row.criadoEm,
    atualizadoEm: row.atualizadoEm,
    refeicoes,
    totais,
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

/** Converte um record devolvido pela API de volta para snapshot (duplicar). */
const toSnapshot = (refeicao: RefeicaoPlanoRecord): RefeicaoPlanoSnapshot => ({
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
});

/**
 * Resumo do plano com o alvo calórico: meta do plano quando definida,
 * senão o GET da última medição. `getKcal`/`tmbKcal` vêm da medição
 * mais recente (data desc); sem medição, o alvo é só a meta do plano.
 */
export function resumoPlanoPaciente(
  plano: PlanoPacienteRecord,
  ultimaMedicao: { getKcal: number; tmbKcal: number; data: Date } | null,
): PlanoPacienteResumo {
  const alvoKcal = plano.metaKcal ?? ultimaMedicao?.getKcal ?? null;
  const dadosAusentes = listarDadosAusentes(
    plano.refeicoes.flatMap((refeicao) => refeicao.itens),
  );
  return {
    planoId: plano.id,
    totais: plano.totais,
    metaKcal: plano.metaKcal,
    getKcal: ultimaMedicao?.getKcal ?? null,
    tmbKcal: ultimaMedicao?.tmbKcal ?? null,
    ultimaMedicaoEm: ultimaMedicao?.data ?? null,
    alvoKcal,
    diferencaKcal:
      alvoKcal === null ? null : Math.round(plano.totais.energiaKcal - alvoKcal),
    dadosAusentes,
  };
}

export type PatientPlanRepository = ReturnType<typeof createPatientPlanRepository>;

export function createPatientPlanRepository(db: Db) {
  /**
   * Plano do paciente, sempre com `modelo = false` e do nutricionista da
   * sessão: um plano de outro nutricionista (ou um modelo) não existe aqui.
   */
  const findPatientPlan = async (
    id: string,
    ownerId: string,
  ): Promise<PlanoPacienteRecord | null> => {
    const row = await db.plano.findFirst({
      where: { id, modelo: false, criadoPor: ownerId },
      select: planoSelect,
    });
    return row && toRecord(row);
  };

  const createPatientPlan = async (
    pacienteId: string,
    data: PlanoPacienteCreateData,
    ownerId: string,
    versaoDe: string | null = null,
  ): Promise<PlanoPacienteRecord> => {
    const row = await db.plano.create({
      data: {
        modelo: false,
        pacienteId,
        versaoDe,
        nome: data.nome,
        descricao: data.descricao,
        objetivo: data.objetivo,
        categoria: data.categoria,
        metaKcal: data.metaKcal,
        distribuicaoMacros: data.distribuicaoMacros ?? undefined,
        publicado: false,
        restricoes: [],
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
    findPatientPlan,
    createPatientPlan,

    async listPatientPlans(
      pacienteId: string,
      ownerId: string,
      filters: PlanoPacienteFilters = {},
    ): Promise<PlanoPacientePage> {
      const pageSize = Math.min(Math.max(filters.pageSize ?? 50, 1), 100);
      const page = Math.max(filters.page ?? 1, 1);

      const where: Prisma.PlanoWhereInput = {
        modelo: false,
        pacienteId,
        criadoPor: ownerId,
        ...(filters.q
          ? {
              OR: [
                { nome: { contains: filters.q, mode: "insensitive" } },
                { descricao: { contains: filters.q, mode: "insensitive" } },
              ],
            }
          : {}),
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

    async updatePatientPlan(
      id: string,
      ownerId: string,
      data: PlanoPacienteUpdateData,
    ): Promise<PlanoPacienteRecord | null> {
      const existing = await findPatientPlan(id, ownerId);
      if (!existing) return null;
      const { refeicoes, distribuicaoMacros, ...rest } = data;
      // A coluna é JSONB: undefined = não tocar, null = limpar, valor = gravar.
      const updateData: Prisma.PlanoUpdateInput = {
        ...rest,
        ...(distribuicaoMacros === undefined
          ? {}
          : distribuicaoMacros === null
            ? { distribuicaoMacros: Prisma.JsonNull }
            : {
                distribuicaoMacros:
                  distribuicaoMacros as Prisma.InputJsonValue,
              }),
      };
      if (refeicoes !== undefined) {
        await db.$transaction([
          db.plano.update({ where: { id }, data: updateData }),
          db.refeicaoPlano.deleteMany({ where: { planoId: id } }),
          ...refeicoes.map((refeicao) =>
            db.refeicaoPlano.create({
              data: { planoId: id, ...toRefeicaoPlanoCreate(refeicao) },
            }),
          ),
        ]);
      } else {
        await db.plano.update({ where: { id }, data: updateData });
      }
      const updated = await findPatientPlan(id, ownerId);
      if (!updated) throw new Error(`Plano do paciente não encontrado: ${id}`);
      return updated;
    },

    async removePatientPlan(id: string, ownerId: string): Promise<boolean> {
      const { count } = await db.plano.deleteMany({
        where: { id, modelo: false, criadoPor: ownerId },
      });
      return count === 1;
    },

    /** Cópia do plano do paciente, como versão do original. */
    async duplicatePatientPlan(
      id: string,
      ownerId: string,
    ): Promise<PlanoPacienteRecord | null> {
      const original = await findPatientPlan(id, ownerId);
      if (!original) return null;
      if (!original.pacienteId) return null;
      return createPatientPlan(
        original.pacienteId,
        {
          nome: `${original.nome.trim()} (cópia)`,
          descricao: original.descricao,
          objetivo: original.objetivo,
          categoria: original.categoria,
          metaKcal: original.metaKcal,
          distribuicaoMacros: original.distribuicaoMacros,
          refeicoes: original.refeicoes.map(toSnapshot),
        },
        ownerId,
        id,
      );
    },

    /**
     * Substitui as refeições e os itens do plano (PUT /plans/:id/meals).
     * O conteúdo continua sendo snapshot: os valores já chegam resolvidos.
     */
    async replacePatientPlanMeals(
      id: string,
      ownerId: string,
      refeicoes: RefeicaoPlanoSnapshot[],
    ): Promise<PlanoPacienteRecord | null> {
      const existing = await findPatientPlan(id, ownerId);
      if (!existing) return null;
      await db.$transaction([
        db.refeicaoPlano.deleteMany({ where: { planoId: id } }),
        ...refeicoes.map((refeicao) =>
          db.refeicaoPlano.create({
            data: { planoId: id, ...toRefeicaoPlanoCreate(refeicao) },
          }),
        ),
      ]);
      const updated = await findPatientPlan(id, ownerId);
      if (!updated) throw new Error(`Plano do paciente não encontrado: ${id}`);
      return updated;
    },

    /** Resumo do plano com o alvo calórico (função pura em resumoPlanoPaciente). */
    toResumo: resumoPlanoPaciente,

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
