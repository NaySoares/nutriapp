import { describe, expect, it, vi } from "vitest";
import type {
  LembreteCreateInput,
  LembreteUpdateInput,
  PatientRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { LembreteRepository } from "../repositories/lembreteRepository.js";
import type { LembreteRow } from "../types/lembrete.js";
import type { AuditRecorder } from "./auditService.js";
import { createLembreteService } from "./lembreteService.js";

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

function lembreteRow(overrides: Partial<LembreteRow> = {}): LembreteRow {
  return {
    id: "lembrete-1",
    pacienteId: PATIENT_ID,
    nutricionistaId: OWNER_ID,
    titulo: "Revisar tolerância ao plano",
    descricao: null,
    data: new Date("2026-12-20T00:00:00.000Z"),
    concluido: false,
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

function lembretesMock(
  initial: LembreteRow[] = [],
): LembreteRepository & { store: LembreteRow[] } {
  const store = [...initial];
  let seq = store.length;
  return {
    store,
    listByPacienteId: async (pacienteId: string) =>
      store.filter((item) => item.pacienteId === pacienteId),
    createLembrete: async (
      pacienteId: string,
      nutricionistaId: string,
      input: LembreteCreateInput,
    ) => {
      seq += 1;
      const row = lembreteRow({
        id: `lembrete-${seq}`,
        pacienteId,
        nutricionistaId,
        titulo: input.titulo,
        descricao: input.descricao ?? null,
        data: input.data ? new Date(`${input.data}T00:00:00.000Z`) : null,
      });
      store.push(row);
      return row;
    },
    findOwned: async (nutricionistaId: string, lembreteId: string) =>
      store.find(
        (item) =>
          item.id === lembreteId && item.nutricionistaId === nutricionistaId,
      ) ?? null,
    updateLembrete: async (
      lembreteId: string,
      input: LembreteUpdateInput,
    ) => {
      const row = store.find((item) => item.id === lembreteId);
      if (!row) throw new Error("lembrete não encontrado no mock");
      row.concluido = input.concluido;
      return row;
    },
    deleteLembrete: async (lembreteId: string) => {
      const index = store.findIndex((item) => item.id === lembreteId);
      if (index !== -1) store.splice(index, 1);
    },
  } as unknown as LembreteRepository & { store: LembreteRow[] };
}

function montarServico(overrides: {
  owned?: boolean;
  initial?: LembreteRow[];
} = {}) {
  const lembretes = lembretesMock(overrides.initial ?? []);
  const audit = { record: vi.fn(async () => undefined) };
  const service = createLembreteService({
    sessions: sessionsMock(),
    patients: patientsMock(overrides.owned ?? true),
    lembretes,
    audit: audit as unknown as AuditRecorder,
  });
  return { service, lembretes, audit };
}

describe("lembreteService.list", () => {
  it("lista os lembretes do paciente", async () => {
    const { service } = montarServico({ initial: [lembreteRow()] });
    const result = await service.list(SESSION_ID, PATIENT_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.titulo).toBe("Revisar tolerância ao plano");
    expect(result.data[0]?.data).toBe("2026-12-20");
  });

  it("sem sessão devolve UNAUTHORIZED e paciente de outro devolve PATIENT_NOT_FOUND", async () => {
    const { service } = montarServico();
    expect(await service.list("sessao-invalida", PATIENT_ID)).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
    const outro = montarServico({ owned: false });
    expect(await outro.service.list(SESSION_ID, PATIENT_ID)).toEqual({
      success: false,
      reason: "PATIENT_NOT_FOUND",
    });
  });
});

describe("lembreteService.create", () => {
  it("cria o lembrete com data e registra auditoria", async () => {
    const { service, audit } = montarServico();
    const result = await service.create(SESSION_ID, PATIENT_ID, {
      titulo: "Ligar para a paciente",
      data: "2026-12-18",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.titulo).toBe("Ligar para a paciente");
    expect(result.data.data).toBe("2026-12-18");
    expect(result.data.concluido).toBe(false);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "LEMBRETE_CRIADO",
        entidade: "lembrete",
      }),
    );
  });

  it("cria sem data quando não informada", async () => {
    const { service } = montarServico();
    const result = await service.create(SESSION_ID, PATIENT_ID, {
      titulo: "Sem data",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.data).toBeNull();
  });
});

describe("lembreteService.update/remove", () => {
  it("marca como concluído e desmarca", async () => {
    const { service } = montarServico({ initial: [lembreteRow()] });
    const feito = await service.update(SESSION_ID, "lembrete-1", {
      concluido: true,
    });
    expect(feito.success).toBe(true);
    if (!feito.success) return;
    expect(feito.data.concluido).toBe(true);
    const desfeito = await service.update(SESSION_ID, "lembrete-1", {
      concluido: false,
    });
    expect(desfeito.success).toBe(true);
    if (!desfeito.success) return;
    expect(desfeito.data.concluido).toBe(false);
  });

  it("lembrete inexistente ou de outro nutricionista devolve LEMBRETE_NOT_FOUND", async () => {
    const { service } = montarServico({ initial: [lembreteRow()] });
    expect(
      await service.update(SESSION_ID, "lembrete-inexistente", {
        concluido: true,
      }),
    ).toEqual({ success: false, reason: "LEMBRETE_NOT_FOUND" });
    expect(await service.remove(SESSION_ID, "lembrete-inexistente")).toEqual({
      success: false,
      reason: "LEMBRETE_NOT_FOUND",
    });
    const deOutro = montarServico({
      initial: [
        lembreteRow({ id: "lembrete-2", nutricionistaId: "outro-id" }),
      ],
    });
    expect(
      await deOutro.service.update(SESSION_ID, "lembrete-2", {
        concluido: true,
      }),
    ).toEqual({ success: false, reason: "LEMBRETE_NOT_FOUND" });
    expect(await deOutro.service.remove(SESSION_ID, "lembrete-2")).toEqual({
      success: false,
      reason: "LEMBRETE_NOT_FOUND",
    });
  });

  it("remove o lembrete e registra auditoria", async () => {
    const { service, lembretes, audit } = montarServico({
      initial: [lembreteRow()],
    });
    const result = await service.remove(SESSION_ID, "lembrete-1");
    expect(result).toEqual({ success: true });
    expect(lembretes.store).toHaveLength(0);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "LEMBRETE_EXCLUIDO",
        entidade: "lembrete",
        entidadeId: "lembrete-1",
      }),
    );
  });
});
