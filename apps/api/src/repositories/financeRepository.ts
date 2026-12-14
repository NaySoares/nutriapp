import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  DespesaRecorrenteCreate,
  DespesaRecorrenteRecord,
  DespesaRecorrenteUpdate,
  FormaPagamento,
  LancamentoFinanceiroCreate,
  LancamentoFinanceiroRecord,
  LancamentoFinanceiroUpdate,
  StatusLancamento,
  StatusLancamentoArmazenado,
  TipoLancamento,
} from "@salgaapp/shared";
import {
  derivarStatusLancamento,
  formaPagamentoSchema,
  intervaloDoMes,
} from "@salgaapp/shared";

type Db = Pick<PrismaClient, "lancamentoFinanceiro" | "despesaRecorrente">;

export type FinanceRepository = ReturnType<typeof createFinanceRepository>;

export type FinanceFilters = {
  mes?: string; // AAAA-MM
  /** Intervalo de datas (AAAA-MM-DD) — tem precedência sobre `mes`. */
  inicio?: string;
  fim?: string;
  tipo?: TipoLancamento;
  status?: StatusLancamento; // efetivo (vencido já considerado)
  formaPagamento?: FormaPagamento;
  q?: string;
};

/** Dados de criação vindos do serviço (vencimento e vínculos resolvidos). */
export type FinanceCreateInput = Omit<
  LancamentoFinanceiroCreate,
  "dataVencimento" | "status"
> & {
  dataVencimento: string;
  status: StatusLancamentoArmazenado;
  pacienteNome: string | null;
  agendamentoId: string | null;
};

/** Dados de atualização vindos do serviço (nome salvo resolvido junto). */
export type FinanceUpdateInput = LancamentoFinanceiroUpdate & {
  pacienteNome?: string | null;
};

const financeSelect = {
  id: true,
  nutricionistaId: true,
  tipo: true,
  descricao: true,
  valor: true,
  data: true,
  dataVencimento: true,
  categoria: true,
  formaPagamento: true,
  status: true,
  pacienteNome: true,
  pacienteId: true,
  agendamentoId: true,
  codigoVerificadorRecibo: true,
  nfseNumero: true,
  nfseUrl: true,
  criadoEm: true,
  atualizadoEm: true,
  paciente: { select: { nome: true } },
} satisfies Prisma.LancamentoFinanceiroSelect;

type FinanceRow = Prisma.LancamentoFinanceiroGetPayload<{
  select: typeof financeSelect;
}>;

/**
 * O enum do banco ainda guarda `boleto`/`transferencia` de lançamentos
 * antigos (removidos das opções); na leitura eles viram null — o mesmo
 * filtro que `settingsRepository` aplica às formas aceitas.
 */
function formaPagamentoLegivel(
  forma: string | null,
): FormaPagamento | null {
  return forma !== null && formaPagamentoSchema.safeParse(forma).success
    ? (forma as FormaPagamento)
    : null;
}

const toRecord = (
  row: FinanceRow,
  hoje: string,
): LancamentoFinanceiroRecord => {
  const data = row.data.toISOString().slice(0, 10);
  const dataVencimento = row.dataVencimento.toISOString().slice(0, 10);
  return {
    id: row.id,
    nutricionistaId: row.nutricionistaId,
    tipo: row.tipo,
    descricao: row.descricao,
    valor: row.valor.toNumber(),
    data,
    dataVencimento,
    categoria: row.categoria,
    formaPagamento: formaPagamentoLegivel(row.formaPagamento),
    status: derivarStatusLancamento(row.status, dataVencimento, hoje),
    pacienteId: row.pacienteId,
    pacienteNome: row.paciente?.nome ?? row.pacienteNome,
    agendamentoId: row.agendamentoId,
    codigoVerificadorRecibo: row.codigoVerificadorRecibo,
    nfseNumero: row.nfseNumero,
    nfseUrl: row.nfseUrl,
    criadoEm: row.criadoEm,
    atualizadoEm: row.atualizadoEm,
  };
};

const recorrenciaSelect = {
  id: true,
  nutricionistaId: true,
  descricao: true,
  valor: true,
  categoria: true,
  formaPagamento: true,
  diaVencimento: true,
  ativa: true,
  criadoEm: true,
  atualizadoEm: true,
} satisfies Prisma.DespesaRecorrenteSelect;

type RecorrenciaRow = Prisma.DespesaRecorrenteGetPayload<{
  select: typeof recorrenciaSelect;
}>;

const toRecorrenciaRecord = (
  row: RecorrenciaRow,
): DespesaRecorrenteRecord => ({
  id: row.id,
  nutricionistaId: row.nutricionistaId,
  descricao: row.descricao,
  valor: row.valor.toNumber(),
  categoria: row.categoria,
  formaPagamento: formaPagamentoLegivel(row.formaPagamento),
  diaVencimento: row.diaVencimento,
  ativa: row.ativa,
  criadoEm: row.criadoEm,
  atualizadoEm: row.atualizadoEm,
});

/**
 * Linha mínima para a conferência pública do recibo: só o que a
 * página sem login pode mostrar (o serviço monta as iniciais e o
 * status válido/cancelado; descrição/categoria não saem daqui).
 */
export type ReciboPublicoRow = {
  id: string;
  tipo: TipoLancamento;
  valor: number;
  data: string;
  status: StatusLancamentoArmazenado;
  pacienteNome: string | null;
  nfseNumero: string | null;
  profissionalNome: string;
  profissionalPrefixoNome: "dr" | "dra" | null;
  profissionalCrn: string | null;
};

export function createFinanceRepository(db: Db) {
  const findLancamento = async (
    nutritionistId: string,
    lancamentoId: string,
    hoje: string,
  ) =>
    db.lancamentoFinanceiro
      .findFirst({
        where: { id: lancamentoId, nutricionistaId: nutritionistId },
        select: financeSelect,
      })
      .then((row) => (row ? toRecord(row, hoje) : null));

  return {
    listLancamentos: async (
      nutritionistId: string,
      filters: FinanceFilters,
      hoje: string,
    ): Promise<LancamentoFinanceiroRecord[]> => {
      const where: Prisma.LancamentoFinanceiroWhereInput = {
        nutricionistaId: nutritionistId,
        ...(filters.inicio || filters.fim
          ? {
              data: {
                ...(filters.inicio
                  ? { gte: new Date(`${filters.inicio}T00:00:00.000Z`) }
                  : {}),
                ...(filters.fim
                  ? { lte: new Date(`${filters.fim}T00:00:00.000Z`) }
                  : {}),
              },
            }
          : filters.mes
            ? (() => {
                const { inicio, fim } = intervaloDoMes(filters.mes);
                return {
                  data: {
                    gte: new Date(`${inicio}T00:00:00.000Z`),
                    lte: new Date(`${fim}T00:00:00.000Z`),
                  },
                };
              })()
            : {}),
        ...(filters.tipo ? { tipo: filters.tipo } : {}),
        ...(filters.formaPagamento
          ? { formaPagamento: filters.formaPagamento }
          : {}),
        ...(filters.q
          ? {
              OR: [
                { descricao: { contains: filters.q, mode: "insensitive" } },
                {
                  paciente: { nome: { contains: filters.q, mode: "insensitive" } },
                },
                {
                  pacienteNome: { contains: filters.q, mode: "insensitive" },
                },
              ],
            }
          : {}),
      };

      const rows = await db.lancamentoFinanceiro.findMany({
        where,
        orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
        select: financeSelect,
      });

      const records = rows.map((row) => toRecord(row, hoje));

      // "Vencido" é derivado na leitura, sem coluna no banco: o filtro por
      // status efetivo acontece em memória, sobre o mês já filtrado.
      return filters.status
        ? records.filter((record) => record.status === filters.status)
        : records;
    },

    createLancamento: async (
      nutritionistId: string,
      data: FinanceCreateInput,
      hoje: string,
    ): Promise<LancamentoFinanceiroRecord> => {
      const row = await db.lancamentoFinanceiro.create({
        data: {
          nutricionista: { connect: { id: nutritionistId } },
          tipo: data.tipo,
          descricao: data.descricao,
          valor: data.valor,
          data: new Date(`${data.data}T00:00:00.000Z`),
          dataVencimento: new Date(`${data.dataVencimento}T00:00:00.000Z`),
          categoria: data.categoria,
          formaPagamento: data.formaPagamento ?? null,
          status: data.status,
          pacienteNome: data.pacienteNome,
          nfseNumero: data.nfseNumero ?? null,
          nfseUrl: data.nfseUrl ?? null,
          ...(data.pacienteId
            ? { paciente: { connect: { id: data.pacienteId } } }
            : {}),
          ...(data.agendamentoId
            ? { agendamento: { connect: { id: data.agendamentoId } } }
            : {}),
        },
        select: financeSelect,
      });
      return toRecord(row, hoje);
    },

    findLancamento,

    findLancamentoByAgendamento: async (
      nutritionistId: string,
      agendamentoId: string,
      hoje: string,
    ) =>
      db.lancamentoFinanceiro
        .findFirst({
          where: {
            agendamentoId: agendamentoId,
            nutricionistaId: nutritionistId,
          },
          select: financeSelect,
        })
        .then((row) => (row ? toRecord(row, hoje) : null)),

    updateLancamento: async (
      nutritionistId: string,
      lancamentoId: string,
      data: FinanceUpdateInput,
      hoje: string,
    ): Promise<LancamentoFinanceiroRecord | null> => {
      const { data: dataLancamento, dataVencimento, ...rest } = data;
      const result = await db.lancamentoFinanceiro.updateMany({
        where: { id: lancamentoId, nutricionistaId: nutritionistId },
        data: {
          ...rest,
          ...(dataLancamento
            ? { data: new Date(`${dataLancamento}T00:00:00.000Z`) }
            : {}),
          ...(dataVencimento
            ? { dataVencimento: new Date(`${dataVencimento}T00:00:00.000Z`) }
            : {}),
        },
      });
      return result.count === 1
        ? findLancamento(nutritionistId, lancamentoId, hoje)
        : null;
    },

    deleteLancamento: async (
      nutritionistId: string,
      lancamentoId: string,
    ): Promise<boolean> =>
      (
        await db.lancamentoFinanceiro.deleteMany({
          where: { id: lancamentoId, nutricionistaId: nutritionistId },
        })
      ).count === 1,

    listRecorrencias: async (
      nutritionistId: string,
    ): Promise<DespesaRecorrenteRecord[]> => {
      const rows = await db.despesaRecorrente.findMany({
        where: { nutricionistaId: nutritionistId },
        orderBy: [{ ativa: "desc" }, { descricao: "asc" }],
        select: recorrenciaSelect,
      });
      return rows.map(toRecorrenciaRecord);
    },

    createRecorrencia: async (
      nutritionistId: string,
      data: DespesaRecorrenteCreate,
    ): Promise<DespesaRecorrenteRecord> => {
      const row = await db.despesaRecorrente.create({
        data: {
          nutricionista: { connect: { id: nutritionistId } },
          descricao: data.descricao,
          valor: data.valor,
          categoria: data.categoria,
          formaPagamento: data.formaPagamento ?? null,
          diaVencimento: data.diaVencimento,
        },
        select: recorrenciaSelect,
      });
      return toRecorrenciaRecord(row);
    },

    findRecorrencia: async (
      nutritionistId: string,
      recorrenciaId: string,
    ): Promise<DespesaRecorrenteRecord | null> => {
      const row = await db.despesaRecorrente.findFirst({
        where: { id: recorrenciaId, nutricionistaId: nutritionistId },
        select: recorrenciaSelect,
      });
      return row ? toRecorrenciaRecord(row) : null;
    },

    updateRecorrencia: async (
      nutritionistId: string,
      recorrenciaId: string,
      data: DespesaRecorrenteUpdate,
    ): Promise<DespesaRecorrenteRecord | null> => {
      const result = await db.despesaRecorrente.updateMany({
        where: { id: recorrenciaId, nutricionistaId: nutritionistId },
        data: {
          ...(data.descricao !== undefined
            ? { descricao: data.descricao }
            : {}),
          ...(data.valor !== undefined ? { valor: data.valor } : {}),
          ...(data.categoria !== undefined
            ? { categoria: data.categoria }
            : {}),
          ...(data.formaPagamento !== undefined
            ? { formaPagamento: data.formaPagamento }
            : {}),
          ...(data.diaVencimento !== undefined
            ? { diaVencimento: data.diaVencimento }
            : {}),
          ...(data.ativa !== undefined ? { ativa: data.ativa } : {}),
        },
      });
      if (result.count !== 1) return null;
      const row = await db.despesaRecorrente.findFirst({
        where: { id: recorrenciaId, nutricionistaId: nutritionistId },
        select: recorrenciaSelect,
      });
      return row ? toRecorrenciaRecord(row) : null;
    },

    deleteRecorrencia: async (
      nutritionistId: string,
      recorrenciaId: string,
    ): Promise<boolean> =>
      (
        await db.despesaRecorrente.deleteMany({
          where: { id: recorrenciaId, nutricionistaId: nutritionistId },
        })
      ).count === 1,

    /**
     * Garante o código verificador do recibo de forma idempotente:
     * se já existe, devolve o mesmo (regerar o PDF nunca troca o
     * código); se não existe — inclusive lançamento antigo, anterior
     * a esta coluna — gera e grava uma única vez. O `updateMany` com
     * `codigoVerificadorRecibo: null` no filtro faz a corrida entre
     * duas emissões simultâneas convergir para um código só: quem
     * perde relê e devolve o código do vencedor. Colisão do código
     * aleatório com outro lançamento (índice único) tenta um novo.
     */
    garantirCodigoVerificadorRecibo: async (
      nutritionistId: string,
      lancamentoId: string,
      gerarCodigo: () => string,
      hoje: string,
    ): Promise<LancamentoFinanceiroRecord | null> => {
      const existente = await findLancamento(nutritionistId, lancamentoId, hoje);
      if (!existente) return null;
      if (existente.codigoVerificadorRecibo) return existente;

      for (let tentativa = 0; tentativa < 5; tentativa++) {
        try {
          const result = await db.lancamentoFinanceiro.updateMany({
            where: {
              id: lancamentoId,
              nutricionistaId: nutritionistId,
              codigoVerificadorRecibo: null,
            },
            data: { codigoVerificadorRecibo: gerarCodigo() },
          });
          if (result.count === 1) {
            return findLancamento(nutritionistId, lancamentoId, hoje);
          }
          // Outra emissão simultânea gravou primeiro: vale o dela.
          const atual = await findLancamento(nutritionistId, lancamentoId, hoje);
          if (atual?.codigoVerificadorRecibo) return atual;
          if (!atual) return null;
        } catch (error) {
          const code = (error as { code?: string }).code;
          if (code !== "P2002") throw error;
          // Código sorteado colidiu com outro lançamento: sorteia outro.
        }
      }
      return findLancamento(nutritionistId, lancamentoId, hoje);
    },

    /**
     * Busca pelo código verificador para a conferência pública, sem
     * filtro de nutricionista (o código aleatório longo é a
     * credencial). Devolve só os campos mínimos da página pública.
     */
    findReciboPorCodigoVerificador: async (
      codigo: string,
    ): Promise<ReciboPublicoRow | null> => {
      const row = await db.lancamentoFinanceiro.findUnique({
        where: { codigoVerificadorRecibo: codigo },
        select: {
          id: true,
          tipo: true,
          valor: true,
          data: true,
          status: true,
          pacienteNome: true,
          nfseNumero: true,
          paciente: { select: { nome: true } },
          nutricionista: {
            select: { nome: true, prefixoNome: true, crn: true },
          },
        },
      });
      if (!row) return null;
      return {
        id: row.id,
        tipo: row.tipo,
        valor: row.valor.toNumber(),
        data: row.data.toISOString().slice(0, 10),
        status: row.status === "pago" ? "pago" : "pendente",
        pacienteNome: row.paciente?.nome ?? row.pacienteNome,
        nfseNumero: row.nfseNumero,
        profissionalNome: row.nutricionista.nome,
        profissionalPrefixoNome: row.nutricionista.prefixoNome,
        profissionalCrn: row.nutricionista.crn,
      };
    },

    /**
     * Garante o lançamento da recorrência na data informada (um por
     * recorrência e mês): cria se não existir, devolve o existente se
     * já houver. O `upsert` sobre a chave única (recorrencia_id, data)
     * torna a operação segura contra geração duplicada.
     */
    garantirLancamentoRecorrente: async (
      nutritionistId: string,
      recorrencia: DespesaRecorrenteRecord,
      data: string,
      hoje: string,
    ): Promise<LancamentoFinanceiroRecord> => {
      const row = await db.lancamentoFinanceiro.upsert({
        where: {
          recorrenciaId_data: {
            recorrenciaId: recorrencia.id,
            data: new Date(`${data}T00:00:00.000Z`),
          },
        },
        update: {},
        create: {
          nutricionista: { connect: { id: nutritionistId } },
          tipo: "despesa",
          descricao: recorrencia.descricao,
          valor: recorrencia.valor,
          data: new Date(`${data}T00:00:00.000Z`),
          dataVencimento: new Date(`${data}T00:00:00.000Z`),
          categoria: recorrencia.categoria,
          formaPagamento: recorrencia.formaPagamento ?? null,
          status: "pendente",
          pacienteNome: null,
          recorrencia: { connect: { id: recorrencia.id } },
        },
        select: financeSelect,
      });
      return toRecord(row, hoje);
    },
  };
}
