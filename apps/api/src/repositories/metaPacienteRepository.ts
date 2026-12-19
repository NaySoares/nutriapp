import type { PrismaClient } from "@prisma/client";

/**
 * Metas do paciente (pacote 6 — ver docs/decisoes.md): conjunto
 * individual (metas ativas + arquivadas para reativar sem perder o
 * histórico), anotações por período e as leituras que alimentam a
 * sugestão do plano, a meta automática da consulta e o fuso/semana
 * das Configurações da nutricionista.
 */

type Db = Pick<
  PrismaClient,
  | "metaPaciente"
  | "registroMetaPaciente"
  | "plano"
  | "agendamento"
  | "configuracaoNutricionista"
  | "registroDiario"
  | "$transaction"
>;

export type MetaPacienteRow = {
  id: string;
  pacienteId: string;
  codigo: string;
  alvoValor: number | null;
  alvoMin: number | null;
  alvoMax: number | null;
  observacao: string | null;
  ordem: number;
  arquivadaEm: Date | null;
};

export type RegistroMetaRow = {
  id: string;
  metaId: string;
  pacienteId: string;
  data: Date;
  valor: number | null;
  feito: boolean | null;
  nota: string | null;
  atualizadoEm: Date;
};

export type MetaConjuntoGravar = {
  codigo: string;
  alvoValor: number | null;
  alvoMin: number | null;
  alvoMax: number | null;
  observacao: string | null;
  ordem: number;
  atualizadoPorId: string;
};

const metaSelect = {
  id: true,
  pacienteId: true,
  codigo: true,
  alvoValor: true,
  alvoMin: true,
  alvoMax: true,
  observacao: true,
  ordem: true,
  arquivadaEm: true,
} as const;

const registroSelect = {
  id: true,
  metaId: true,
  pacienteId: true,
  data: true,
  valor: true,
  feito: true,
  nota: true,
  atualizadoEm: true,
} as const;

type DecimalLike = { toNumber: () => number } | number | null;
const numero = (valor: DecimalLike): number | null =>
  valor === null ? null : typeof valor === "number" ? valor : valor.toNumber();

function toMetaRow(row: {
  id: string;
  pacienteId: string;
  codigo: string;
  alvoValor: DecimalLike;
  alvoMin: DecimalLike;
  alvoMax: DecimalLike;
  observacao: string | null;
  ordem: number;
  arquivadaEm: Date | null;
}): MetaPacienteRow {
  return {
    ...row,
    alvoValor: numero(row.alvoValor),
    alvoMin: numero(row.alvoMin),
    alvoMax: numero(row.alvoMax),
  };
}

function toRegistroRow(row: {
  id: string;
  metaId: string;
  pacienteId: string;
  data: Date;
  valor: DecimalLike;
  feito: boolean | null;
  nota: string | null;
  atualizadoEm: Date;
}): RegistroMetaRow {
  return { ...row, valor: numero(row.valor) };
}

export type MetaPacienteRepository = ReturnType<
  typeof createMetaPacienteRepository
>;

export function createMetaPacienteRepository(db: Db) {
  return {
    /** Conjunto do paciente, incluindo arquivadas (para reativar). */
    listByPacienteId: async (
      pacienteId: string,
    ): Promise<MetaPacienteRow[]> => {
      const rows = await db.metaPaciente.findMany({
        where: { pacienteId },
        orderBy: [{ arquivadaEm: "asc" }, { ordem: "asc" }, { criadoEm: "asc" }],
        select: metaSelect,
      });
      return rows.map(toMetaRow);
    },

    findAtivaDoPaciente: async (
      metaId: string,
      pacienteId: string,
    ): Promise<MetaPacienteRow | null> => {
      const row = await db.metaPaciente.findFirst({
        where: { id: metaId, pacienteId, arquivadaEm: null },
        select: metaSelect,
      });
      return row ? toMetaRow(row) : null;
    },

    /**
     * Aplica o conjunto montado na ficha numa transação: arquiva as
     * que saíram, atualiza/reativa as que ficaram ou voltaram e cria
     * as novas. O histórico de registros nunca é apagado aqui.
     */
    aplicarConjunto: async (
      pacienteId: string,
      input: {
        arquivarIds: string[];
        atualizar: Array<{ id: string; dados: MetaConjuntoGravar }>;
        criar: MetaConjuntoGravar[];
      },
    ): Promise<void> => {
      await db.$transaction(async (tx) => {
        if (input.arquivarIds.length > 0) {
          await tx.metaPaciente.updateMany({
            where: { id: { in: input.arquivarIds }, pacienteId },
            data: { arquivadaEm: new Date() },
          });
        }
        for (const item of input.atualizar) {
          await tx.metaPaciente.update({
            where: { id: item.id },
            data: { ...item.dados, arquivadaEm: null },
          });
        }
        for (const dados of input.criar) {
          await tx.metaPaciente.create({
            data: { pacienteId, ...dados },
          });
        }
      });
    },

    /** Anotações das metas nas datas de período pedidas (hoje/semana). */
    listRegistros: async (
      metaIds: string[],
      datas: string[],
    ): Promise<RegistroMetaRow[]> => {
      if (metaIds.length === 0 || datas.length === 0) return [];
      const rows = await db.registroMetaPaciente.findMany({
        where: {
          metaId: { in: metaIds },
          data: { in: datas.map((data) => new Date(`${data}T00:00:00.000Z`)) },
        },
        select: registroSelect,
      });
      return rows.map(toRegistroRow);
    },

    /** Anota (ou corrige) o período: um registro por meta e período. */
    upsertRegistro: async (input: {
      metaId: string;
      pacienteId: string;
      data: string;
      valor: number | null;
      feito: boolean | null;
      nota: string | null;
    }): Promise<RegistroMetaRow> => {
      const data = new Date(`${input.data}T00:00:00.000Z`);
      const row = await db.registroMetaPaciente.upsert({
        where: { metaId_data: { metaId: input.metaId, data } },
        create: {
          metaId: input.metaId,
          pacienteId: input.pacienteId,
          data,
          valor: input.valor,
          feito: input.feito,
          nota: input.nota,
        },
        update: {
          valor: input.valor,
          feito: input.feito,
          nota: input.nota,
        },
        select: registroSelect,
      });
      return toRegistroRow(row);
    },

    /** Desfazer a anotação do período apaga só aquela linha. */
    deleteRegistro: async (metaId: string, data: string): Promise<number> => {
      const result = await db.registroMetaPaciente.deleteMany({
        where: {
          metaId,
          data: new Date(`${data}T00:00:00.000Z`),
        },
      });
      return result.count;
    },

    /** Plano mais recente do paciente com meta de kcal (base da sugestão). */
    planoBaseDoPaciente: async (
      pacienteId: string,
    ): Promise<{
      nome: string;
      metaKcal: number;
      distribuicaoMacros: { proteinaPct: number } | null;
    } | null> => {
      const plano = await db.plano.findFirst({
        where: { pacienteId, modelo: false, metaKcal: { not: null } },
        orderBy: { criadoEm: "desc" },
        select: { nome: true, metaKcal: true, distribuicaoMacros: true },
      });
      if (!plano?.metaKcal) return null;
      const distribuicao = plano.distribuicaoMacros as {
        proteinaPct?: unknown;
      } | null;
      return {
        nome: plano.nome,
        metaKcal: numero(plano.metaKcal) ?? 0,
        distribuicaoMacros:
          distribuicao && typeof distribuicao.proteinaPct === "number"
            ? { proteinaPct: distribuicao.proteinaPct }
            : null,
      };
    },

    /** Próxima consulta marcada e última realizada/faltada (meta automática). */
    consultasDoPaciente: async (
      pacienteId: string,
      hoje: string,
    ): Promise<{
      proximaData: string | null;
      proximaHorario: string | null;
      ultimaData: string | null;
      ultimaStatus:
        | "confirmada"
        | "aguardando_confirmacao"
        | "concluida"
        | "falta"
        | "cancelada"
        | null;
    }> => {
      const hojeData = new Date(`${hoje}T00:00:00.000Z`);
      const [proxima, ultima] = await Promise.all([
        db.agendamento.findFirst({
          where: {
            pacienteId,
            data: { gte: hojeData },
            status: { in: ["confirmada", "aguardando_confirmacao"] },
          },
          orderBy: [{ data: "asc" }, { horario: "asc" }],
          select: { data: true, horario: true },
        }),
        db.agendamento.findFirst({
          where: {
            pacienteId,
            data: { lte: hojeData },
            status: { in: ["concluida", "falta"] },
          },
          orderBy: [{ data: "desc" }, { horario: "desc" }],
          select: { data: true, status: true },
        }),
      ]);
      return {
        proximaData: proxima ? proxima.data.toISOString().slice(0, 10) : null,
        proximaHorario: proxima?.horario ?? null,
        ultimaData: ultima ? ultima.data.toISOString().slice(0, 10) : null,
        ultimaStatus: ultima?.status ?? null,
      };
    },

    /**
     * Soma do diário do paciente num dia, para as metas automáticas
     * de calorias e proteína (fechamento de 2026-12-19): só itens com
     * o valor nutricional entram na soma — anotação livre sem dados
     * conta em `itensSemEnergia`/`itensSemProteina` para a tela
     * declarar que ficou fora, nunca como zero inventado.
     */
    totaisDiarioDoDia: async (
      pacienteId: string,
      data: string,
    ): Promise<{
      registros: number;
      energiaKcal: number;
      proteinaG: number;
      itensSemEnergia: number;
      itensSemProteina: number;
    }> => {
      const rows = await db.registroDiario.findMany({
        where: {
          pacienteId,
          data: new Date(`${data}T00:00:00.000Z`),
        },
        select: {
          id: true,
          itens: { select: { energiaKcal: true, proteinaG: true } },
        },
      });
      let energiaKcal = 0;
      let proteinaG = 0;
      let itensSemEnergia = 0;
      let itensSemProteina = 0;
      for (const row of rows) {
        for (const item of row.itens) {
          const energia = numero(item.energiaKcal);
          if (energia === null) itensSemEnergia += 1;
          else energiaKcal += energia;
          const proteina = numero(item.proteinaG);
          if (proteina === null) itensSemProteina += 1;
          else proteinaG += proteina;
        }
      }
      const arredondar = (valor: number) => Math.round(valor * 100) / 100;
      return {
        registros: rows.length,
        energiaKcal: arredondar(energiaKcal),
        proteinaG: arredondar(proteinaG),
        itensSemEnergia,
        itensSemProteina,
      };
    },

    /** Fuso e primeiro dia da semana das Configurações da nutricionista. */
    configuracaoDaNutricionista: async (
      nutricionistaId: string,
    ): Promise<{
      timezone: string;
      primeiroDiaSemana: "domingo" | "segunda";
    }> => {
      const config = await db.configuracaoNutricionista.findUnique({
        where: { nutricionistaId },
        select: { timezone: true, primeiroDiaSemana: true },
      });
      return {
        timezone: config?.timezone ?? "America/Sao_Paulo",
        primeiroDiaSemana:
          config?.primeiroDiaSemana === "domingo" ? "domingo" : "segunda",
      };
    },
  };
}
