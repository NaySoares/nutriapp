import { Prisma, type PrismaClient } from "@prisma/client";
import { normalizeSearchName } from "@salgaapp/shared";

type Db = Pick<
  PrismaClient,
  "registroDiario" | "itemRegistroDiario" | "alimento" | "medidaCaseira" | "plano" | "itemRefeicaoPlano"
> & {
  $transaction: PrismaClient["$transaction"];
};

/**
 * Diário alimentar do paciente (pacote 5 — ver docs/decisoes.md).
 * Toda leitura/escrita filtra pelo `pacienteId` dono do diário: o
 * paciente só mexe nos próprios registros e a nutricionista só lê os
 * dos próprios pacientes (a posse da ficha é conferida no serviço,
 * como nos lembretes). Itens são snapshot (nome, porção, nutrientes),
 * no padrão do item do plano.
 */

const itemSelect = {
  id: true,
  alimentoId: true,
  alimentoNome: true,
  origem: true,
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
} satisfies Prisma.ItemRegistroDiarioSelect;

const registroSelect = {
  id: true,
  pacienteId: true,
  data: true,
  categoria: true,
  horario: true,
  observacao: true,
  sintomas: true,
  fotoChave: true,
  criadoEm: true,
  atualizadoEm: true,
  itens: { orderBy: { ordem: "asc" }, select: itemSelect },
} satisfies Prisma.RegistroDiarioSelect;

type RegistroRow = Prisma.RegistroDiarioGetPayload<{
  select: typeof registroSelect;
}>;

const num = (value: Prisma.Decimal | null) =>
  value === null ? null : value.toNumber();

export type ItemDiarioGravado = {
  alimentoId: string | null;
  alimentoNome: string;
  origem: "plano" | "busca" | "livre";
  gramas: number | null;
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
};

export type RegistroDiarioRow = {
  id: string;
  pacienteId: string;
  /** Dia em AAAA-MM-DD. */
  data: string;
  categoria: RegistroRow["categoria"];
  horario: string | null;
  observacao: string | null;
  sintomas: string | null;
  fotoChave: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
  itens: Array<
    Omit<ItemDiarioGravado, "medidaId"> & { id: string; medidaId: string | null }
  >;
};

function toRow(row: RegistroRow): RegistroDiarioRow {
  return {
    id: row.id,
    pacienteId: row.pacienteId,
    data: row.data.toISOString().slice(0, 10),
    categoria: row.categoria,
    horario: row.horario,
    observacao: row.observacao,
    sintomas: row.sintomas,
    fotoChave: row.fotoChave,
    criadoEm: row.criadoEm,
    atualizadoEm: row.atualizadoEm,
    itens: row.itens.map((item) => ({
      id: item.id,
      alimentoId: item.alimentoId,
      alimentoNome: item.alimentoNome,
      origem: item.origem,
      gramas: num(item.gramas),
      medidaId: item.medidaId,
      medidaDescricao: item.medidaDescricao,
      quantidadeMedida: num(item.quantidadeMedida),
      ordem: item.ordem,
      energiaKcal: num(item.energiaKcal),
      proteinaG: num(item.proteinaG),
      lipidiosG: num(item.lipidiosG),
      carboidratoG: num(item.carboidratoG),
      fibraG: num(item.fibraG),
      sodioMg: num(item.sodioMg),
    })),
  };
}

const dataUtc = (data: string) => new Date(`${data}T00:00:00.000Z`);

/** Ordenação do dia: horário (sem horário por último), depois criação. */
const ordenacaoDia: Prisma.RegistroDiarioOrderByWithRelationInput[] = [
  { horario: { sort: "asc", nulls: "last" } },
  { criadoEm: "asc" },
  { id: "asc" },
];

export type AlimentoDiarioRow = {
  id: string;
  nome: string;
  grupo: string | null;
  porcaoReferencia: number;
  energiaKcal: number | null;
  proteinaG: number | null;
  lipidiosG: number | null;
  carboidratoG: number | null;
  fibraG: number | null;
  sodioMg: number | null;
  arquivadoEm: Date | null;
};

const alimentoSelect = {
  id: true,
  nome: true,
  grupo: true,
  porcaoReferencia: true,
  energiaKcal: true,
  proteinaG: true,
  lipidiosG: true,
  carboidratoG: true,
  fibraG: true,
  sodioMg: true,
  arquivadoEm: true,
} satisfies Prisma.AlimentoSelect;

type AlimentoPayload = Prisma.AlimentoGetPayload<{
  select: typeof alimentoSelect;
}>;

function toAlimento(row: AlimentoPayload): AlimentoDiarioRow {
  return {
    id: row.id,
    nome: row.nome.trim(),
    grupo: row.grupo?.trim() ? row.grupo.trim() : null,
    // Base antiga pode não ter porção de referência: valores são por
    // 100 g (convenção da TACO e do item de receita).
    porcaoReferencia:
      row.porcaoReferencia && row.porcaoReferencia > 0
        ? row.porcaoReferencia
        : 100,
    energiaKcal: num(row.energiaKcal),
    proteinaG: num(row.proteinaG),
    lipidiosG: num(row.lipidiosG),
    carboidratoG: num(row.carboidratoG),
    fibraG: num(row.fibraG),
    sodioMg: num(row.sodioMg),
    arquivadoEm: row.arquivadoEm,
  };
}

export type MedidaDiarioRow = {
  id: string;
  alimentoId: string;
  descricao: string;
  gramas: number;
  padrao: boolean;
};

export type DiarioRepository = ReturnType<typeof createDiarioRepository>;

export function createDiarioRepository(db: Db) {
  return {
    /** Registros de um dia do paciente (só os dele). */
    async listByPacienteData(
      pacienteId: string,
      data: string,
    ): Promise<RegistroDiarioRow[]> {
      const rows = await db.registroDiario.findMany({
        where: { pacienteId, data: dataUtc(data) },
        orderBy: ordenacaoDia,
        select: registroSelect,
      });
      return rows.map(toRow);
    },

    /** Registros de um mês (AAAA-MM) para o calendário/histórico. */
    async listByPacienteMes(
      pacienteId: string,
      mes: string,
    ): Promise<RegistroDiarioRow[]> {
      const [ano, mesNumero] = mes.split("-").map(Number);
      const inicio = new Date(Date.UTC(ano!, mesNumero! - 1, 1));
      const fim = new Date(Date.UTC(ano!, mesNumero!, 1));
      const rows = await db.registroDiario.findMany({
        where: { pacienteId, data: { gte: inicio, lt: fim } },
        orderBy: [{ data: "asc" }, ...ordenacaoDia],
        select: registroSelect,
      });
      return rows.map(toRow);
    },

    /** Dia (AAAA-MM-DD) do registro mais recente; null sem registro. */
    async ultimaDataByPacienteId(
      pacienteId: string,
    ): Promise<string | null> {
      const row = await db.registroDiario.findFirst({
        where: { pacienteId },
        orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
        select: { data: true },
      });
      return row ? row.data.toISOString().slice(0, 10) : null;
    },

    /** Registro do próprio paciente (edição/exclusão); null se de outro. */
    async findOwned(
      pacienteId: string,
      registroId: string,
    ): Promise<RegistroDiarioRow | null> {
      const row = await db.registroDiario.findFirst({
        where: { id: registroId, pacienteId },
        select: registroSelect,
      });
      return row ? toRow(row) : null;
    },

    async createRegistro(input: {
      pacienteId: string;
      data: string;
      categoria: RegistroRow["categoria"];
      horario: string | null;
      observacao: string | null;
      sintomas: string | null;
      itens: ItemDiarioGravado[];
    }): Promise<RegistroDiarioRow> {
      const { itens, data, ...registro } = input;
      const row = await db.registroDiario.create({
        data: {
          ...registro,
          data: dataUtc(data),
          itens: { create: itens },
        },
        select: registroSelect,
      });
      return toRow(row);
    },

    /** Edição substitui os itens na mesma transação (padrão do plano). */
    async updateRegistro(
      registroId: string,
      input: {
        data: string;
        categoria: RegistroRow["categoria"];
        horario: string | null;
        observacao: string | null;
        sintomas: string | null;
        itens: ItemDiarioGravado[];
      },
    ): Promise<RegistroDiarioRow> {
      const { itens, data, ...registro } = input;
      const row = await db.$transaction(async (tx) => {
        await tx.itemRegistroDiario.deleteMany({ where: { registroId } });
        return tx.registroDiario.update({
          where: { id: registroId },
          data: {
            ...registro,
            data: dataUtc(data),
            itens: { create: itens },
          },
          select: registroSelect,
        });
      });
      return toRow(row);
    },

    async deleteRegistro(registroId: string): Promise<void> {
      await db.registroDiario.delete({ where: { id: registroId } });
    },

    /**
     * Grava (ou limpa, com null) a chave da foto da refeição. A posse
     * do registro é conferida no serviço antes; aqui só a coluna muda
     * — itens e snapshot ficam intactos.
     */
    async atualizarFotoChave(
      registroId: string,
      fotoChave: string | null,
    ): Promise<RegistroDiarioRow> {
      const row = await db.registroDiario.update({
        where: { id: registroId },
        data: { fotoChave },
        select: registroSelect,
      });
      return toRow(row);
    },

    /**
     * Busca livre na base: só alimentos ativos, nome sem acento como
     * no catálogo da web. Nutrientes nulos são preservados (a busca
     * da web converte para zero; no diário, ausente não vira zero).
     */
    async buscarAlimentos(
      q: string,
      limite: number,
    ): Promise<AlimentoDiarioRow[]> {
      const busca = normalizeSearchName(q);
      if (!busca) return [];
      const rows = await db.alimento.findMany({
        where: {
          arquivadoEm: null,
          nomeBusca: { contains: busca, mode: "insensitive" },
        },
        orderBy: [{ nomeBusca: "asc" }, { id: "asc" }],
        take: limite,
        select: alimentoSelect,
      });
      return rows.map(toAlimento);
    },

    async findAlimento(alimentoId: string): Promise<AlimentoDiarioRow | null> {
      const row = await db.alimento.findUnique({
        where: { id: alimentoId },
        select: alimentoSelect,
      });
      return row ? toAlimento(row) : null;
    },

    /**
     * Medidas caseiras visíveis para o vínculo: padrão do sistema +
     * pessoais da nutricionista vinculada (mesma governança da web —
     * a pessoal de outra nutricionista nunca aparece para o paciente).
     */
    async listMedidasVisiveis(
      alimentoIds: string[],
      nutricionistaId: string,
    ): Promise<Map<string, MedidaDiarioRow[]>> {
      const porAlimento = new Map<string, MedidaDiarioRow[]>();
      if (alimentoIds.length === 0) return porAlimento;
      const rows = await db.medidaCaseira.findMany({
        where: {
          alimentoId: { in: alimentoIds },
          arquivadoEm: null,
          OR: [{ criadoPor: null }, { criadoPor: nutricionistaId }],
        },
        orderBy: [
          { criadoPor: { sort: "asc", nulls: "first" } },
          { descricao: "asc" },
          { id: "asc" },
        ],
        select: {
          id: true,
          alimentoId: true,
          descricao: true,
          gramas: true,
          criadoPor: true,
        },
      });
      for (const row of rows) {
        const lista = porAlimento.get(row.alimentoId) ?? [];
        lista.push({
          id: row.id,
          alimentoId: row.alimentoId,
          descricao: row.descricao.trim(),
          gramas: row.gramas.toNumber(),
          padrao: row.criadoPor === null,
        });
        porAlimento.set(row.alimentoId, lista);
      }
      return porAlimento;
    },

    /** Medida visível para o vínculo (validação ao gravar o item). */
    async findMedidaVisivel(
      medidaId: string,
      nutricionistaId: string,
    ): Promise<MedidaDiarioRow | null> {
      const row = await db.medidaCaseira.findFirst({
        where: {
          id: medidaId,
          arquivadoEm: null,
          OR: [{ criadoPor: null }, { criadoPor: nutricionistaId }],
        },
        select: {
          id: true,
          alimentoId: true,
          descricao: true,
          gramas: true,
          criadoPor: true,
        },
      });
      if (!row) return null;
      return {
        id: row.id,
        alimentoId: row.alimentoId,
        descricao: row.descricao.trim(),
        gramas: row.gramas.toNumber(),
        padrao: row.criadoPor === null,
      };
    },

    /**
     * Item do plano para o atalho: só se o plano for do próprio
     * paciente (item de plano de outro paciente não existe aqui).
     */
    async findItemPlanoDoPaciente(pacienteId: string, itemPlanoId: string) {
      const item = await db.itemRefeicaoPlano.findFirst({
        where: {
          id: itemPlanoId,
          refeicaoPlano: { plano: { pacienteId, modelo: false } },
        },
        select: {
          id: true,
          alimentoId: true,
          alimentoNome: true,
          gramas: true,
          medidaId: true,
          medidaDescricao: true,
          quantidadeMedida: true,
          energiaKcal: true,
          proteinaG: true,
          lipidiosG: true,
          carboidratoG: true,
          fibraG: true,
          sodioMg: true,
        },
      });
      if (!item) return null;
      return {
        id: item.id,
        alimentoId: item.alimentoId,
        alimentoNome: item.alimentoNome,
        gramas: item.gramas.toNumber(),
        medidaId: item.medidaId,
        medidaDescricao: item.medidaDescricao,
        quantidadeMedida: num(item.quantidadeMedida),
        energiaKcal: num(item.energiaKcal),
        proteinaG: num(item.proteinaG),
        lipidiosG: num(item.lipidiosG),
        carboidratoG: num(item.carboidratoG),
        fibraG: num(item.fibraG),
        sodioMg: num(item.sodioMg),
      };
    },

    /**
     * Plano vigente do paciente para os atalhos: o mais recentemente
     * atualizado (mesma convenção do Resumo da ficha), com refeições
     * e itens em snapshot.
     */
    async findPlanoVigenteAtalhos(pacienteId: string) {
      const plano = await db.plano.findFirst({
        where: { pacienteId, modelo: false },
        orderBy: [{ atualizadoEm: "desc" }, { id: "asc" }],
        select: {
          id: true,
          nome: true,
          atualizadoEm: true,
          refeicaoPlanos: {
            orderBy: { ordem: "asc" },
            select: {
              id: true,
              nome: true,
              categoria: true,
              horario: true,
              itens: {
                orderBy: { ordem: "asc" },
                select: {
                  id: true,
                  alimentoId: true,
                  alimentoNome: true,
                  gramas: true,
                  medidaDescricao: true,
                  quantidadeMedida: true,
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
      if (!plano) return null;
      return {
        id: plano.id,
        nome: plano.nome,
        atualizadoEm: plano.atualizadoEm,
        refeicoes: plano.refeicaoPlanos.map((refeicao) => ({
          id: refeicao.id,
          nome: refeicao.nome,
          categoria: refeicao.categoria,
          horario: refeicao.horario,
          itens: refeicao.itens.map((item) => ({
            itemPlanoId: item.id,
            alimentoId: item.alimentoId,
            alimentoNome: item.alimentoNome,
            gramas: item.gramas.toNumber(),
            medidaDescricao: item.medidaDescricao,
            quantidadeMedida: num(item.quantidadeMedida),
            energiaKcal: num(item.energiaKcal),
            proteinaG: num(item.proteinaG),
            lipidiosG: num(item.lipidiosG),
            carboidratoG: num(item.carboidratoG),
            fibraG: num(item.fibraG),
            sodioMg: num(item.sodioMg),
          })),
        })),
      };
    },
  };
}
