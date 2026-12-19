import type { Prisma, PrismaClient } from "@prisma/client";
import {
  refeicaoEspecialPlanoSchema,
  substitutoPlanoSchema,
  UPCOMING_STATUSES,
  type CategoriaRefeicaoPaciente,
  type ItemPlanoPaciente,
  type PlanoPacienteApp,
  type PorcaoPaciente,
  type ProximaConsultaPaciente,
  type RefeicaoListaComprasInput,
} from "@salgaapp/shared";

type Db = Pick<
  PrismaClient,
  "plano" | "agendamento" | "marcacaoListaComprasPaciente"
>;

/**
 * Plano alimentar visto pelo paciente no aplicativo (pacote 4 — ver
 * docs/decisoes.md).
 *
 * Escopo é sempre o paciente da sessão: toda consulta filtra por
 * `pacienteId` + `modelo = false` — plano de outro paciente e plano
 * modelo simplesmente não existem aqui (404 genérico no controlador).
 *
 * O select NÃO traz nutriente, meta energética nem distribuição de
 * macros: a visão do paciente segue o PDF do paciente (alimento,
 * medida caseira + gramas, observações), e o que não é lido não vaza.
 * Os `alimentoId` internos servem só à derivação da lista de compras
 * (chave estável) e não saem na resposta do plano.
 */

const planoPacienteSelect = {
  id: true,
  nome: true,
  descricao: true,
  objetivo: true,
  atualizadoEm: true,
  refeicaoPlanos: {
    orderBy: { ordem: "asc" },
    select: {
      id: true,
      nome: true,
      descricao: true,
      tipo: true,
      categoria: true,
      horario: true,
      ordem: true,
      itens: {
        orderBy: { ordem: "asc" },
        select: {
          alimentoId: true,
          alimentoNome: true,
          gramas: true,
          medidaDescricao: true,
          quantidadeMedida: true,
          substitutos: true,
          refeicaoEspecial: true,
        },
      },
    },
  },
} satisfies Prisma.PlanoSelect;

type PlanoRow = Prisma.PlanoGetPayload<{ select: typeof planoPacienteSelect }>;
type ItemRow = PlanoRow["refeicaoPlanos"][number]["itens"][number];

/** Plano interno: a visão do paciente + os vínculos para a lista de compras. */
export type PlanoPacienteInterno = {
  plano: PlanoPacienteApp;
  refeicoesListaCompras: RefeicaoListaComprasInput[];
};

const num = (value: Prisma.Decimal | null) =>
  value === null ? null : value.toNumber();

function porcaoDe(input: {
  gramas: number;
  medidaDescricao?: string | null;
  quantidadeMedida?: number | null;
}): PorcaoPaciente {
  return {
    gramas: input.gramas,
    medidaDescricao: input.medidaDescricao ?? null,
    quantidadeMedida: input.quantidadeMedida ?? null,
  };
}

/** Substitutos gravados (JSON); fora do formato = lista vazia, sem quebrar. */
function parseSubstitutos(value: unknown) {
  const parsed = substitutoPlanoSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** Receita dentro do item (JSON); fora do formato = ausente, sem quebrar. */
function parseRefeicaoEspecial(value: unknown) {
  const parsed = refeicaoEspecialPlanoSchema.nullable().safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toItemPaciente(item: ItemRow): ItemPlanoPaciente {
  const especial = parseRefeicaoEspecial(item.refeicaoEspecial);
  return {
    nome: item.alimentoNome,
    porcao: porcaoDe({
      gramas: item.gramas.toNumber(),
      medidaDescricao: item.medidaDescricao,
      quantidadeMedida: num(item.quantidadeMedida),
    }),
    // Receita com alimentos lançados mostra a composição; preparada sem
    // alimentos (ou item comum) não inventa composição.
    composicao:
      especial && especial.itens.length > 0
        ? especial.itens.map((alimento) => ({
            nome: alimento.alimentoNome,
            porcao: porcaoDe(alimento),
          }))
        : null,
    substitutos: parseSubstitutos(item.substitutos).map((substituto) => ({
      nome: substituto.alimentoNome,
      porcao: porcaoDe(substituto),
    })),
  };
}

function toPlanoInterno(row: PlanoRow): PlanoPacienteInterno {
  return {
    plano: {
      id: row.id,
      nome: row.nome,
      descricao: row.descricao,
      objetivo: row.objetivo,
      atualizadoEm: row.atualizadoEm.toISOString(),
      refeicoes: row.refeicaoPlanos.map((refeicao) => ({
        id: refeicao.id,
        nome: refeicao.nome,
        descricao: refeicao.descricao,
        categoria: refeicao.categoria as CategoriaRefeicaoPaciente,
        // Horário gravado fora de "HH:mm" não vira horário inventado.
        horario:
          refeicao.horario &&
          /^([01]\d|2[0-3]):[0-5]\d$/.test(refeicao.horario)
            ? refeicao.horario
            : null,
        itens: refeicao.itens.map(toItemPaciente),
      })),
    },
    refeicoesListaCompras: row.refeicaoPlanos.map((refeicao) => ({
      nome: refeicao.nome,
      itens: refeicao.itens.map((item) => {
        const especial = parseRefeicaoEspecial(item.refeicaoEspecial);
        return {
          alimentoId: item.alimentoId,
          nome: item.alimentoNome,
          porcao: porcaoDe({
            gramas: item.gramas.toNumber(),
            medidaDescricao: item.medidaDescricao,
            quantidadeMedida: num(item.quantidadeMedida),
          }),
          composicao:
            especial && especial.itens.length > 0
              ? especial.itens.map((alimento) => ({
                  alimentoId: alimento.alimentoId ?? null,
                  nome: alimento.alimentoNome,
                  porcao: porcaoDe(alimento),
                }))
              : null,
        };
      }),
    })),
  };
}

export type PacientePlanoRepository = ReturnType<
  typeof createPacientePlanoRepository
>;

export function createPacientePlanoRepository(db: Db) {
  return {
    /**
     * Todos os planos do paciente, do mais recentemente atualizado para
     * o mais antigo — o primeiro é o atual (mesma regra do "plano
     * vigente" da ficha), os demais são os anteriores.
     */
    async listPlanosDoPaciente(
      pacienteId: string,
    ): Promise<PlanoPacienteInterno[]> {
      const rows = await db.plano.findMany({
        where: { pacienteId, modelo: false },
        orderBy: [{ atualizadoEm: "desc" }, { id: "asc" }],
        select: planoPacienteSelect,
      });
      return rows.map(toPlanoInterno);
    },

    /** Um plano do próprio paciente; de outro paciente/modelo = null. */
    async findPlanoDoPaciente(
      pacienteId: string,
      planoId: string,
    ): Promise<PlanoPacienteInterno | null> {
      const row = await db.plano.findFirst({
        where: { id: planoId, pacienteId, modelo: false },
        select: planoPacienteSelect,
      });
      return row ? toPlanoInterno(row) : null;
    },

    /**
     * Próxima consulta já marcada do paciente (hoje ainda por vir ou
     * futura), nos status que ainda vão acontecer. Só leitura para o
     * resumo do dia — marcar/remarcar é do pacote de consultas.
     */
    async findProximaConsulta(
      pacienteId: string,
      dataLocal: string,
      horaLocal: string,
    ): Promise<ProximaConsultaPaciente | null> {
      const hoje = new Date(`${dataLocal}T00:00:00.000Z`);
      const row = await db.agendamento.findFirst({
        where: {
          pacienteId,
          status: { in: [...UPCOMING_STATUSES] },
          OR: [
            { data: { gt: hoje } },
            { data: hoje, horario: { gte: horaLocal } },
          ],
        },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        select: {
          data: true,
          horario: true,
          status: true,
          tipoConsulta: true,
          atendimento: true,
          local: true,
        },
      });
      if (!row) return null;
      return {
        data: row.data.toISOString().slice(0, 10),
        horario: row.horario,
        status: row.status as ProximaConsultaPaciente["status"],
        tipoConsulta: row.tipoConsulta,
        atendimento: row.atendimento,
        local: row.local,
      };
    },

    /** Chaves marcadas pelo paciente neste plano. */
    async listChavesMarcadas(
      pacienteId: string,
      planoId: string,
    ): Promise<Set<string>> {
      const rows = await db.marcacaoListaComprasPaciente.findMany({
        where: { pacienteId, planoId },
        select: { chave: true },
      });
      return new Set(rows.map((row) => row.chave));
    },

    /** Marca (presença da linha) ou desmarca (apaga a linha) um item. */
    async definirMarcacao(
      pacienteId: string,
      planoId: string,
      chave: string,
      marcado: boolean,
    ): Promise<void> {
      if (marcado) {
        await db.marcacaoListaComprasPaciente.upsert({
          where: {
            pacienteId_planoId_chave: { pacienteId, planoId, chave },
          },
          create: { pacienteId, planoId, chave },
          update: {},
        });
      } else {
        await db.marcacaoListaComprasPaciente.deleteMany({
          where: { pacienteId, planoId, chave },
        });
      }
    },

    /** Desmarca tudo neste plano (botão "Desmarcar tudo" da lista). */
    async limparMarcacoes(pacienteId: string, planoId: string): Promise<void> {
      await db.marcacaoListaComprasPaciente.deleteMany({
        where: { pacienteId, planoId },
      });
    },
  };
}
