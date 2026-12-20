import type { PrismaClient } from "@prisma/client";
import type { AutorMensagem } from "@salgaapp/shared";

/**
 * Caixa de correios paciente–nutricionista (pacote 9 — ver
 * docs/decisoes.md): histórico cronológico do paciente, marcação de
 * leitura do outro lado e criação da mensagem. Sem edição nem
 * exclusão: o que foi enviado fica no histórico dos dois lados.
 */

type Db = Pick<PrismaClient, "mensagemPaciente">;

export type MensagemPacienteRow = {
  id: string;
  pacienteId: string;
  autor: AutorMensagem;
  autorId: string | null;
  texto: string;
  lidaEm: Date | null;
  criadoEm: Date;
};

const mensagemSelect = {
  id: true,
  pacienteId: true,
  autor: true,
  autorId: true,
  texto: true,
  lidaEm: true,
  criadoEm: true,
} as const;

export type MensagemPacienteRepository = ReturnType<
  typeof createMensagemPacienteRepository
>;

export function createMensagemPacienteRepository(db: Db) {
  return {
    /**
     * As mensagens mais recentes do paciente, em ordem cronológica
     * (a mais antiga primeiro): busca as últimas `limite` e inverte.
     */
    async listByPacienteId(
      pacienteId: string,
      limite: number,
    ): Promise<MensagemPacienteRow[]> {
      const rows = await db.mensagemPaciente.findMany({
        where: { pacienteId },
        orderBy: { criadoEm: "desc" },
        take: limite,
        select: mensagemSelect,
      });
      return rows.reverse();
    },

    /** Mensagens de `autor` ainda não lidas pelo outro lado. */
    async contarNaoLidas(
      pacienteId: string,
      autor: AutorMensagem,
    ): Promise<number> {
      return db.mensagemPaciente.count({
        where: { pacienteId, autor, lidaEm: null },
      });
    },

    /** Todas as mensagens da caixa do paciente. */
    async contarTodas(pacienteId: string): Promise<number> {
      return db.mensagemPaciente.count({ where: { pacienteId } });
    },

    /** Mensagem mais recente da caixa; null sem nenhuma. */
    async ultimaByPacienteId(
      pacienteId: string,
    ): Promise<MensagemPacienteRow | null> {
      return db.mensagemPaciente.findFirst({
        where: { pacienteId },
        orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
        select: mensagemSelect,
      });
    },

    /** Marca como lidas as mensagens de `autor` (quem abriu a caixa). */
    async marcarLidas(
      pacienteId: string,
      autor: AutorMensagem,
      quando: Date,
    ): Promise<void> {
      await db.mensagemPaciente.updateMany({
        where: { pacienteId, autor, lidaEm: null },
        data: { lidaEm: quando },
      });
    },

    async criar(input: {
      pacienteId: string;
      autor: AutorMensagem;
      autorId: string | null;
      texto: string;
    }): Promise<MensagemPacienteRow> {
      return db.mensagemPaciente.create({
        data: input,
        select: mensagemSelect,
      });
    },
  };
}
