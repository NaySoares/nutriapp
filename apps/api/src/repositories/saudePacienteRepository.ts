import type { PrismaClient } from "@prisma/client";
import type {
  DocumentoPacienteInput,
  RegistroSaudeInput,
  TipoDocumentoPaciente,
} from "@salgaapp/shared";

/**
 * Saúde e evolução do paciente (pacote 7 — ver docs/decisoes.md):
 * anotações diárias do paciente, documentos enviados por ele e as
 * leituras que alimentam o gráfico (pesos das medições clínicas da
 * nutricionista e meta de peso da ficha).
 */

type Db = Pick<
  PrismaClient,
  "registroSaudePaciente" | "documentoPaciente" | "medicao" | "paciente"
>;

export type RegistroSaudeRow = {
  id: string;
  pacienteId: string;
  data: Date;
  pesoKg: number | null;
  cinturaCm: number | null;
  quadrilCm: number | null;
  bracoCm: number | null;
  coxaCm: number | null;
  sonoHoras: number | null;
  qualidadeSono: number | null;
  disposicao: number | null;
  sintomas: string | null;
  observacao: string | null;
  atualizadoEm: Date;
};

export type DocumentoPacienteRow = {
  id: string;
  pacienteId: string;
  titulo: string;
  tipo: TipoDocumentoPaciente;
  dataDocumento: Date | null;
  observacao: string | null;
  arquivoChave: string;
  nomeArquivo: string;
  mime: string;
  tamanhoBytes: number;
  criadoEm: Date;
};

const registroSelect = {
  id: true,
  pacienteId: true,
  data: true,
  pesoKg: true,
  cinturaCm: true,
  quadrilCm: true,
  bracoCm: true,
  coxaCm: true,
  sonoHoras: true,
  qualidadeSono: true,
  disposicao: true,
  sintomas: true,
  observacao: true,
  atualizadoEm: true,
} as const;

const documentoSelect = {
  id: true,
  pacienteId: true,
  titulo: true,
  tipo: true,
  dataDocumento: true,
  observacao: true,
  arquivoChave: true,
  nomeArquivo: true,
  mime: true,
  tamanhoBytes: true,
  criadoEm: true,
} as const;

type DecimalLike = { toNumber: () => number } | number | null;
const numero = (valor: DecimalLike): number | null =>
  valor === null ? null : typeof valor === "number" ? valor : valor.toNumber();

function toRegistroRow(row: {
  id: string;
  pacienteId: string;
  data: Date;
  pesoKg: DecimalLike;
  cinturaCm: DecimalLike;
  quadrilCm: DecimalLike;
  bracoCm: DecimalLike;
  coxaCm: DecimalLike;
  sonoHoras: DecimalLike;
  qualidadeSono: number | null;
  disposicao: number | null;
  sintomas: string | null;
  observacao: string | null;
  atualizadoEm: Date;
}): RegistroSaudeRow {
  return {
    ...row,
    pesoKg: numero(row.pesoKg),
    cinturaCm: numero(row.cinturaCm),
    quadrilCm: numero(row.quadrilCm),
    bracoCm: numero(row.bracoCm),
    coxaCm: numero(row.coxaCm),
    sonoHoras: numero(row.sonoHoras),
  };
}

const dataUtc = (data: string): Date => new Date(`${data}T00:00:00.000Z`);

/** Teto de anotações devolvidas de uma vez (histórico recente). */
export const LIMITE_REGISTROS_SAUDE = 180;

export type SaudePacienteRepository = ReturnType<
  typeof createSaudePacienteRepository
>;

export function createSaudePacienteRepository(db: Db) {
  return {
    /** Anotações do paciente, mais recentes primeiro. */
    listRegistros: async (pacienteId: string): Promise<RegistroSaudeRow[]> => {
      const rows = await db.registroSaudePaciente.findMany({
        where: { pacienteId },
        orderBy: [{ data: "desc" }],
        take: LIMITE_REGISTROS_SAUDE,
        select: registroSelect,
      });
      return rows.map(toRegistroRow);
    },

    /** Anota (ou corrige) o dia: uma anotação por paciente e data. */
    upsertRegistro: async (
      pacienteId: string,
      input: RegistroSaudeInput,
    ): Promise<RegistroSaudeRow> => {
      const data = dataUtc(input.data);
      const valores = {
        pesoKg: input.pesoKg,
        cinturaCm: input.cinturaCm,
        quadrilCm: input.quadrilCm,
        bracoCm: input.bracoCm,
        coxaCm: input.coxaCm,
        sonoHoras: input.sonoHoras,
        qualidadeSono: input.qualidadeSono,
        disposicao: input.disposicao,
        sintomas: input.sintomas,
        observacao: input.observacao,
      };
      const row = await db.registroSaudePaciente.upsert({
        where: { pacienteId_data: { pacienteId, data } },
        create: { pacienteId, data, ...valores },
        update: valores,
        select: registroSelect,
      });
      return toRegistroRow(row);
    },

    /** Exclui uma anotação do próprio paciente. */
    deleteRegistro: async (
      registroId: string,
      pacienteId: string,
    ): Promise<number> => {
      const result = await db.registroSaudePaciente.deleteMany({
        where: { id: registroId, pacienteId },
      });
      return result.count;
    },

    /** Documentos do paciente, mais recentes primeiro. */
    listDocumentos: async (
      pacienteId: string,
    ): Promise<DocumentoPacienteRow[]> =>
      db.documentoPaciente.findMany({
        where: { pacienteId },
        orderBy: [{ criadoEm: "desc" }],
        select: documentoSelect,
      }),

    findDocumentoDoPaciente: async (
      documentoId: string,
      pacienteId: string,
    ): Promise<DocumentoPacienteRow | null> =>
      db.documentoPaciente.findFirst({
        where: { id: documentoId, pacienteId },
        select: documentoSelect,
      }),

    createDocumento: async (
      pacienteId: string,
      input: DocumentoPacienteInput,
      arquivo: {
        arquivoChave: string;
        nomeArquivo: string;
        mime: string;
        tamanhoBytes: number;
      },
    ): Promise<DocumentoPacienteRow> =>
      db.documentoPaciente.create({
        data: {
          pacienteId,
          titulo: input.titulo,
          tipo: input.tipo,
          dataDocumento: input.dataDocumento
            ? dataUtc(input.dataDocumento)
            : null,
          observacao: input.observacao,
          ...arquivo,
        },
        select: documentoSelect,
      }),

    deleteDocumento: async (
      documentoId: string,
      pacienteId: string,
    ): Promise<number> => {
      const result = await db.documentoPaciente.deleteMany({
        where: { id: documentoId, pacienteId },
      });
      return result.count;
    },

    /** Pesos das medições clínicas (pontos "Na consulta" do gráfico). */
    pesosDasMedicoes: async (
      pacienteId: string,
    ): Promise<Array<{ data: Date; pesoKg: number }>> => {
      const rows = await db.medicao.findMany({
        where: { pacienteId },
        orderBy: [{ data: "asc" }],
        select: { data: true, pesoKg: true },
      });
      return rows.map((row) => ({
        data: row.data,
        pesoKg: numero(row.pesoKg) ?? 0,
      }));
    },

    /** Meta de peso combinada na ficha (referência do gráfico). */
    metaPesoDoPaciente: async (pacienteId: string): Promise<number | null> => {
      const paciente = await db.paciente.findUnique({
        where: { id: pacienteId },
        select: { metaPesoKg: true },
      });
      return numero(paciente?.metaPesoKg ?? null);
    },
  };
}
