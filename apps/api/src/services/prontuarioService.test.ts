import { describe, expect, it, vi } from "vitest";
import type { PatientRecord, ProntuarioUpsertInput } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { ProntuarioRepository } from "../repositories/prontuarioRepository.js";
import type { ProntuarioRow } from "../types/prontuario.js";
import type { AuditRecorder } from "./auditService.js";
import { createProntuarioService } from "./prontuarioService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";
const PATIENT_ID = "patient-1";

function patientRecord(): PatientRecord {
  return {
    id: PATIENT_ID,
    nutricionistaId: OWNER_ID,
    nome: "Maria Silva",
    dataNascimento: "1990-05-10",
    sexo: "F",
    contato: "(91) 99999-1111",
    email: "maria@example.com",
    telefone: "(91) 99999-1111",
    cpf: "12345678909",
    metaPesoKg: null,
    metaPesoData: null,
    status: "ativo",
    arquivadoEm: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
  };
}

function prontuarioRow(overrides: Partial<ProntuarioRow> = {}): ProntuarioRow {
  return {
    id: "prontuario-1",
    pacienteId: PATIENT_ID,
    nivelAtividade: "Moderadamente ativo",
    esporte: "Musculação",
    frequenciaSemanal: "4 vezes por semana",
    duracaoMediaMin: 60,
    tempoSentado: "8 horas",
    sonoHoras: { toNumber: () => 7 } as unknown as ProntuarioRow["sonoHoras"],
    aguaLitros: { toNumber: () => 2 } as unknown as ProntuarioRow["aguaLitros"],
    alergias: ["Leite e derivados"],
    medicamentos: "Nenhum medicamento informado.",
    precaucoes: "Investigar desconforto gastrointestinal.",
    anamnese: "Prefere refeições práticas.",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function sessionsMock(): SessionRepository {
  return {
    findSessionOwner: async (sessionId: string) =>
      sessionId === SESSION_ID ? OWNER_ID : null,
  } as unknown as SessionRepository;
}

function patientsMock(owned: boolean): PatientRepository {
  return {
    findPatientOwner: async () => (owned ? patientRecord() : null),
  } as unknown as PatientRepository;
}

function prontuariosMock(
  initial: ProntuarioRow | null = null,
): ProntuarioRepository & { store: ProntuarioRow | null } {
  let store = initial;
  return {
    store,
    findByPacienteId: async () => store,
    upsertByPacienteId: async (_pacienteId: string, input: ProntuarioUpsertInput) => {
      store = prontuarioRow({
        nivelAtividade: input.nivelAtividade ?? store?.nivelAtividade ?? null,
        esporte: input.esporte ?? store?.esporte ?? null,
        frequenciaSemanal:
          input.frequenciaSemanal ?? store?.frequenciaSemanal ?? null,
        duracaoMediaMin: input.duracaoMediaMin ?? store?.duracaoMediaMin ?? null,
        tempoSentado: input.tempoSentado ?? store?.tempoSentado ?? null,
        sonoHoras:
          input.sonoHoras === undefined
            ? (store?.sonoHoras ?? null)
            : ({ toNumber: () => input.sonoHoras as number } as unknown as ProntuarioRow["sonoHoras"]),
        aguaLitros:
          input.aguaLitros === undefined
            ? (store?.aguaLitros ?? null)
            : ({ toNumber: () => input.aguaLitros as number } as unknown as ProntuarioRow["aguaLitros"]),
        alergias: input.alergias ?? store?.alergias ?? [],
        medicamentos: input.medicamentos ?? store?.medicamentos ?? null,
        precaucoes: input.precaucoes ?? store?.precaucoes ?? null,
        anamnese: input.anamnese ?? store?.anamnese ?? null,
      });
      return store;
    },
  } as unknown as ProntuarioRepository & { store: ProntuarioRow | null };
}

function montarServico(overrides: {
  owned?: boolean;
  initial?: ProntuarioRow | null;
} = {}) {
  const prontuarios = prontuariosMock(overrides.initial ?? null);
  const audit = { record: vi.fn(async () => undefined) };
  const service = createProntuarioService({
    sessions: sessionsMock(),
    patients: patientsMock(overrides.owned ?? true),
    prontuarios,
    audit: audit as unknown as AuditRecorder,
  });
  return { service, prontuarios, audit };
}

describe("prontuarioService.get", () => {
  it("devolve null quando o paciente ainda não tem prontuário", async () => {
    const { service } = montarServico();
    const result = await service.get(SESSION_ID, PATIENT_ID);
    expect(result).toEqual({ success: true, data: null });
  });

  it("devolve o prontuário com alergias e números convertidos", async () => {
    const { service } = montarServico({ initial: prontuarioRow() });
    const result = await service.get(SESSION_ID, PATIENT_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data?.alergias).toEqual(["Leite e derivados"]);
    expect(result.data?.sonoHoras).toBe(7);
    expect(result.data?.aguaLitros).toBe(2);
    expect(result.data?.nivelAtividade).toBe("Moderadamente ativo");
  });

  it("sem sessão devolve UNAUTHORIZED", async () => {
    const { service } = montarServico();
    expect(await service.get("sessao-invalida", PATIENT_ID)).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });

  it("paciente de outro nutricionista devolve PATIENT_NOT_FOUND", async () => {
    const { service } = montarServico({ owned: false });
    expect(await service.get(SESSION_ID, PATIENT_ID)).toEqual({
      success: false,
      reason: "PATIENT_NOT_FOUND",
    });
  });
});

describe("prontuarioService.upsert", () => {
  it("cria o prontuário quando não existe e registra auditoria", async () => {
    const { service, audit } = montarServico();
    const result = await service.upsert(SESSION_ID, PATIENT_ID, {
      nivelAtividade: "Muito ativo",
      esporte: "Corrida",
      alergias: ["Amendoim"],
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.nivelAtividade).toBe("Muito ativo");
    expect(result.data.alergias).toEqual(["Amendoim"]);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "PRONTUARIO_ATUALIZADO",
        entidade: "prontuario",
        entidadeId: PATIENT_ID,
      }),
    );
  });

  it("atualiza só os campos enviados, mantendo os demais", async () => {
    const { service } = montarServico({ initial: prontuarioRow() });
    const result = await service.upsert(SESSION_ID, PATIENT_ID, {
      esporte: "Natação",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.esporte).toBe("Natação");
    expect(result.data.nivelAtividade).toBe("Moderadamente ativo");
    expect(result.data.alergias).toEqual(["Leite e derivados"]);
  });

  it("sem sessão devolve UNAUTHORIZED e paciente de outro devolve PATIENT_NOT_FOUND", async () => {
    const { service } = montarServico();
    expect(
      await service.upsert("sessao-invalida", PATIENT_ID, { esporte: "Yoga" }),
    ).toEqual({ success: false, reason: "UNAUTHORIZED" });
    const outro = montarServico({ owned: false });
    expect(
      await outro.service.upsert(SESSION_ID, PATIENT_ID, { esporte: "Yoga" }),
    ).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });
});
