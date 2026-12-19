import type { PrismaClient } from "@prisma/client";
import type { PreferenciasNotificacaoPaciente } from "@salgaapp/shared";

/**
 * Notificações do paciente no aplicativo (pacote 10 — ver
 * docs/decisoes.md): preferências por tipo + silêncio, aparelhos
 * registrados para push, registro de envios (dedupe do agendador) e
 * as leituras dos lembretes derivados das superfícies que já
 * existem (agenda, diário e metas). O token do aparelho só sai
 * daqui para o envio ao Expo — nunca para resposta HTTP nem log.
 */

type Db = Pick<
  PrismaClient,
  | "preferenciaNotificacaoPaciente"
  | "dispositivoPaciente"
  | "envioNotificacaoPaciente"
  | "contaPaciente"
  | "agendamento"
  | "metaPaciente"
  | "registroDiario"
  | "configuracaoNutricionista"
>;

export type DispositivoPacienteRow = {
  id: string;
  contaPacienteId: string;
  token: string;
  plataforma: "ios" | "android";
  revogadoEm: Date | null;
};

/** Conta pronta para receber lembrete derivado (agendador). */
export type ContaLembreteRow = {
  contaPacienteId: string;
  pacienteId: string;
  nutricionistaId: string;
  nomePaciente: string;
  nomeNutricionista: string;
  preferencias: PreferenciasNotificacaoPaciente | null;
  dispositivos: DispositivoPacienteRow[];
};

export type ConsultaLembreteRow = {
  id: string;
  /** AAAA-MM-DD */
  data: string;
  /** HH:MM */
  horario: string;
};

const preferenciasSelect = {
  consulta: true,
  refeicao: true,
  metas: true,
  mensagens: true,
  silencioAtivo: true,
  silencioInicio: true,
  silencioFim: true,
  horarioRefeicao: true,
  horarioMetas: true,
} as const;

const dispositivoSelect = {
  id: true,
  contaPacienteId: true,
  token: true,
  plataforma: true,
  revogadoEm: true,
} as const;

function toDispositivo(row: {
  id: string;
  contaPacienteId: string;
  token: string;
  plataforma: string;
  revogadoEm: Date | null;
}): DispositivoPacienteRow {
  return {
    ...row,
    plataforma: row.plataforma === "ios" ? "ios" : "android",
  };
}

export function createNotificacaoPacienteRepository(db: Db) {
  return {
    getPreferencias: async (
      contaPacienteId: string,
    ): Promise<PreferenciasNotificacaoPaciente | null> =>
      db.preferenciaNotificacaoPaciente.findUnique({
        where: { contaPacienteId },
        select: preferenciasSelect,
      }),

    salvarPreferencias: async (
      contaPacienteId: string,
      preferencias: PreferenciasNotificacaoPaciente,
    ): Promise<PreferenciasNotificacaoPaciente> =>
      db.preferenciaNotificacaoPaciente.upsert({
        where: { contaPacienteId },
        create: { contaPacienteId, ...preferencias },
        update: { ...preferencias },
        select: preferenciasSelect,
      }),

    listDispositivosAtivos: async (
      contaPacienteId: string,
    ): Promise<DispositivoPacienteRow[]> => {
      const rows = await db.dispositivoPaciente.findMany({
        where: { contaPacienteId, revogadoEm: null },
        select: dispositivoSelect,
        orderBy: { criadoEm: "asc" },
      });
      return rows.map(toDispositivo);
    },

    /**
     * Registra (ou reativa) o aparelho. O token é único no sistema:
     * o mesmo aparelho entrando com outra conta muda o registro de
     * conta — aviso nunca vai para a conta anterior daquele aparelho.
     */
    registrarDispositivo: async (
      contaPacienteId: string,
      token: string,
      plataforma: "ios" | "android",
    ): Promise<DispositivoPacienteRow> => {
      const row = await db.dispositivoPaciente.upsert({
        where: { token },
        create: { contaPacienteId, token, plataforma },
        update: {
          contaPacienteId,
          plataforma,
          revogadoEm: null,
          ultimoUsoEm: new Date(),
        },
        select: dispositivoSelect,
      });
      return toDispositivo(row);
    },

    /** Desliga o aparelho desta conta (idempotente). */
    removerDispositivo: async (
      contaPacienteId: string,
      token: string,
    ): Promise<void> => {
      await db.dispositivoPaciente.updateMany({
        where: { contaPacienteId, token, revogadoEm: null },
        data: { revogadoEm: new Date() },
      });
    },

    /** Expo devolveu DeviceNotRegistered: o aparelho não existe mais. */
    revogarDispositivo: async (dispositivoId: string): Promise<void> => {
      await db.dispositivoPaciente.updateMany({
        where: { id: dispositivoId, revogadoEm: null },
        data: { revogadoEm: new Date() },
      });
    },

    /**
     * Marca o aviso como enviado para este aparelho. Retorna false
     * quando a chave já existia (outra passada do agendador já
     * enviou) — é o dedupe, sem precisar travar nada.
     */
    registrarEnvio: async (input: {
      contaPacienteId: string;
      dispositivoId: string;
      tipo: string;
      chaveUnica: string;
    }): Promise<boolean> => {
      const criado = await db.envioNotificacaoPaciente.createMany({
        data: [input],
        skipDuplicates: true,
      });
      return criado.count > 0;
    },

    /** Este aviso já saiu para este aparelho? (checagem antes do push) */
    envioJaRegistrado: async (chaveUnica: string): Promise<boolean> => {
      const existente = await db.envioNotificacaoPaciente.findUnique({
        where: { chaveUnica },
        select: { id: true },
      });
      return existente !== null;
    },

    /**
     * Contas que podem receber lembrete derivado agora: acesso ativo,
     * ficha não arquivada, nutricionista não bloqueada nem deletada
     * (atendimento encerrado não recebe lembrete) e pelo menos um
     * aparelho registrado. Atendimento PAUSADO continua recebendo
     * lembrete de consulta já marcada, refeição e metas — são do
     * paciente (decisão de 2026-12-19); mensagem nova pausada nem
     * existe para avisar.
     */
    listContasParaLembretes: async (): Promise<ContaLembreteRow[]> => {
      const contas = await db.contaPaciente.findMany({
        where: {
          revogadoEm: null,
          deveTrocarSenhaEm: null,
          paciente: {
            arquivadoEm: null,
            nutricionista: { bloqueadoEm: null, deletadoEm: null },
          },
          dispositivos: { some: { revogadoEm: null } },
        },
        select: {
          id: true,
          pacienteId: true,
          preferenciasNotificacao: { select: preferenciasSelect },
          dispositivos: {
            where: { revogadoEm: null },
            select: dispositivoSelect,
          },
          paciente: {
            select: {
              nome: true,
              nutricionistaId: true,
              nutricionista: { select: { nome: true } },
            },
          },
        },
      });
      return contas.map((conta) => ({
        contaPacienteId: conta.id,
        pacienteId: conta.pacienteId,
        nutricionistaId: conta.paciente.nutricionistaId,
        nomePaciente: conta.paciente.nome,
        nomeNutricionista: conta.paciente.nutricionista.nome,
        preferencias: conta.preferenciasNotificacao,
        dispositivos: conta.dispositivos.map(toDispositivo),
      }));
    },

    /** Conta + preferências + aparelhos para o gancho de mensagem nova. */
    findContaParaEnvio: async (
      contaPacienteId: string,
    ): Promise<ContaLembreteRow | null> => {
      const conta = await db.contaPaciente.findFirst({
        where: {
          id: contaPacienteId,
          revogadoEm: null,
          paciente: {
            arquivadoEm: null,
            nutricionista: { bloqueadoEm: null, deletadoEm: null },
          },
        },
        select: {
          id: true,
          pacienteId: true,
          preferenciasNotificacao: { select: preferenciasSelect },
          dispositivos: {
            where: { revogadoEm: null },
            select: dispositivoSelect,
          },
          paciente: {
            select: {
              nome: true,
              nutricionistaId: true,
              nutricionista: { select: { nome: true } },
            },
          },
        },
      });
      if (!conta) return null;
      return {
        contaPacienteId: conta.id,
        pacienteId: conta.pacienteId,
        nutricionistaId: conta.paciente.nutricionistaId,
        nomePaciente: conta.paciente.nome,
        nomeNutricionista: conta.paciente.nutricionista.nome,
        preferencias: conta.preferenciasNotificacao,
        dispositivos: conta.dispositivos.map(toDispositivo),
      };
    },

    /** Fuso das Configurações da nutricionista (padrão São Paulo). */
    timezoneDaNutricionista: async (
      nutricionistaId: string,
    ): Promise<string> => {
      const config = await db.configuracaoNutricionista.findUnique({
        where: { nutricionistaId },
        select: { timezone: true },
      });
      return config?.timezone ?? "America/Sao_Paulo";
    },

    /** Consultas marcadas do paciente nas datas pedidas (hoje/amanhã). */
    consultasNasDatas: async (
      pacienteId: string,
      datas: string[],
    ): Promise<ConsultaLembreteRow[]> => {
      const rows = await db.agendamento.findMany({
        where: {
          pacienteId,
          data: {
            in: datas.map((data) => new Date(`${data}T00:00:00.000Z`)),
          },
          status: { in: ["confirmada", "aguardando_confirmacao"] },
        },
        orderBy: [{ data: "asc" }, { horario: "asc" }],
        select: { id: true, data: true, horario: true },
      });
      return rows.map((row) => ({
        id: row.id,
        data: row.data.toISOString().slice(0, 10),
        horario: row.horario,
      }));
    },

    /** O paciente tem meta ativa no conjunto? (sem meta, sem lembrete) */
    temMetaAtiva: async (pacienteId: string): Promise<boolean> => {
      const meta = await db.metaPaciente.findFirst({
        where: { pacienteId, arquivadaEm: null },
        select: { id: true },
      });
      return meta !== null;
    },

    /** Já registrou o almoço de hoje no diário? (então não lembra) */
    registrouAlmocoEm: async (
      pacienteId: string,
      data: string,
    ): Promise<boolean> => {
      const registro = await db.registroDiario.findFirst({
        where: {
          pacienteId,
          data: new Date(`${data}T00:00:00.000Z`),
          categoria: "almoco",
        },
        select: { id: true },
      });
      return registro !== null;
    },
  };
}

export type NotificacaoPacienteRepository = ReturnType<
  typeof createNotificacaoPacienteRepository
>;
