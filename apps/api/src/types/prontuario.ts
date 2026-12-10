import type { Prisma } from "@prisma/client";

export type ProntuarioSelect = {
  id: true;
  pacienteId: true;
  nivelAtividade: true;
  esporte: true;
  frequenciaSemanal: true;
  duracaoMediaMin: true;
  tempoSentado: true;
  sonoHoras: true;
  aguaLitros: true;
  alergias: true;
  medicamentos: true;
  precaucoes: true;
  anamnese: true;
  criadoEm: true;
  atualizadoEm: true;
};

export type ProntuarioRow = {
  id: string;
  pacienteId: string;
  nivelAtividade: string | null;
  esporte: string | null;
  frequenciaSemanal: string | null;
  duracaoMediaMin: number | null;
  tempoSentado: string | null;
  sonoHoras: Prisma.Decimal | null;
  aguaLitros: Prisma.Decimal | null;
  alergias: Prisma.JsonValue;
  medicamentos: string | null;
  precaucoes: string | null;
  anamnese: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
};
