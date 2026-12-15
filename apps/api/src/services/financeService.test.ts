import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ACTIVITY_FACTORS,
  DEFAULT_SETTINGS,
  mesAnterior,
  mesAtual,
} from "@salgaapp/shared";
import type {
  DespesaRecorrenteRecord,
  LancamentoFinanceiroCreate,
  LancamentoFinanceiroRecord,
  LancamentoFinanceiroUpdate,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { createFinanceService, gerarCodigoVerificadorRecibo } from "./financeService.js";

const OWNER_ID = "owner-id";
const SESSION_ID = "session-id";

function lancamentoRecord(
  overrides: Partial<LancamentoFinanceiroRecord> = {},
): LancamentoFinanceiroRecord {
  return {
    id: "lancamento-id",
    nutricionistaId: OWNER_ID,
    tipo: "receita",
    descricao: "Consulta",
    valor: 220,
    data: "2026-12-05",
    dataVencimento: "2026-12-05",
    categoria: "Consulta",
    formaPagamento: "pix",
    status: "pago",
    pacienteId: "patient-id",
    pacienteNome: "Maria Silva",
    agendamentoId: null,
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
    criadoEm: new Date("2026-12-05T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  };
}

function recorrenciaRecord(
  overrides: Partial<DespesaRecorrenteRecord> = {},
): DespesaRecorrenteRecord {
  return {
    id: "recorrencia-id",
    nutricionistaId: OWNER_ID,
    descricao: "Aluguel",
    valor: 1500,
    categoria: "Aluguel",
    formaPagamento: null,
    diaVencimento: 10,
    ativa: true,
    criadoEm: new Date("2026-11-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-11-01T10:00:00.000Z"),
    ...overrides,
  };
}

function sessionsMock(ownerId: string | null): SessionRepository {
  return {
    createSession: async () => ({ id: SESSION_ID, nutricionistaId: OWNER_ID }),
    findValidSession: async () => null,
    findSessionOwner: async () => ownerId,
    rotateSession: async () => 1,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
  };
}

function lancamentosMock(
  overrides: Partial<FinanceRepository> = {},
): FinanceRepository {
  return {
    listLancamentos: async () => [lancamentoRecord()],
    createLancamento: async () => lancamentoRecord(),
    findLancamento: async () => lancamentoRecord(),
    findLancamentoByAgendamento: async () => null,
    updateLancamento: async () => lancamentoRecord(),
    deleteLancamento: async () => true,
    listRecorrencias: async () => [],
    createRecorrencia: async () => recorrenciaRecord(),
    findRecorrencia: async () => recorrenciaRecord(),
    updateRecorrencia: async () => recorrenciaRecord(),
    deleteRecorrencia: async () => true,
    garantirLancamentoRecorrente: async () => lancamentoRecord(),
    garantirCodigoVerificadorRecibo: async () => lancamentoRecord(),
    findReciboPorCodigoVerificador: async () => null,
    ...overrides,
  };
}

function patientsMock(
  overrides: Partial<PatientRepository> = {},
): PatientRepository {
  return {
    findPatientOwner: async () => ({
      id: "patient-id",
      nome: "Maria Silva",
      contato: "maria@example.com",
      dataNascimento: "1990-05-20",
      sexo: "F",
      status: "ativo",
    }),
    createPatient: async () => {
      throw new Error("não usado neste teste");
    },
    listPatients: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }),
    findPatient: async () => null,
    updatePatient: async () => {
      throw new Error("não usado neste teste");
    },
    archivePatient: async () => true,
    restorePatient: async () => {
      throw new Error("não usado neste teste");
    },
    ...overrides,
  };
}

function settingsMock(
  overrides: Partial<SettingsRepository> = {},
): SettingsRepository {
  return {
    findNutritionistSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      timezone: "America/Sao_Paulo",
    }),
    findSettings: async () => ({ ...DEFAULT_SETTINGS }),
    updateSettings: async () => ({ ...DEFAULT_SETTINGS }),
    ...overrides,
  };
}

function createInput(
  overrides: Partial<LancamentoFinanceiroCreate> = {},
): LancamentoFinanceiroCreate {
  return {
    tipo: "receita",
    descricao: "Consulta",
    valor: 220,
    data: "2026-12-05",
    categoria: "Consulta",
    formaPagamento: "pix",
    ...overrides,
  };
}

function serviceWith(overrides: {
  sessions?: SessionRepository;
  lancamentos?: FinanceRepository;
  patients?: PatientRepository;
  settings?: SettingsRepository;
  audit?: AuditRecorder;
} = {}) {
  return createFinanceService({
    sessions: overrides.sessions ?? sessionsMock(OWNER_ID),
    lancamentos: overrides.lancamentos ?? lancamentosMock(),
    patients: overrides.patients ?? patientsMock(),
    settings: overrides.settings ?? settingsMock(),
    audit: overrides.audit,
  });
}

function auditMock(): { audit: AuditRecorder; record: ReturnType<typeof vi.fn> } {
  const record = vi.fn(async () => {});
  return { audit: { record }, record };
}

describe("financeService.list", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.list(SESSION_ID, { mes: "2026-12" });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("devolve os lançamentos do nutricionista", async () => {
    const service = serviceWith();

    const result = await service.list(SESSION_ID, { mes: "2026-12" });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.descricao).toBe("Consulta");
  });
});

describe("financeService.create", () => {
  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.create(SESSION_ID, createInput());

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("usa a própria data como vencimento e nasce pendente quando não informados", async () => {
    const created: Array<unknown> = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        createLancamento: async (_ownerId, data) => {
          created.push(data);
          return lancamentoRecord();
        },
      }),
      patients: patientsMock({
        findPatientOwner: async () => ({
          id: "patient-id",
          nome: "Maria Silva",
          contato: "maria@example.com",
          dataNascimento: "1990-05-20",
          sexo: "F",
          status: "ativo",
        }),
      }),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "patient-id" }),
    );

    expect(result.success).toBe(true);
    const sent = created[0] as {
      dataVencimento: string;
      status: string;
      pacienteNome: string | null;
      agendamentoId: string | null;
    };
    expect(sent.dataVencimento).toBe("2026-12-05");
    expect(sent.status).toBe("pendente");
    expect(sent.pacienteNome).toBe("Maria Silva");
    expect(sent.agendamentoId).toBeNull();
  });

  it("responde PATIENT_NOT_FOUND quando o paciente não pertence ao nutricionista", async () => {
    const service = serviceWith({
      patients: patientsMock({ findPatientOwner: async () => null }),
    });

    const result = await service.create(
      SESSION_ID,
      createInput({ pacienteId: "123e4567-e89b-12d3-a456-426614174001" }),
    );

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("cria despesa sem paciente e sem forma de pagamento", async () => {
    const service = serviceWith();

    const result = await service.create(
      SESSION_ID,
      createInput({
        tipo: "despesa",
        descricao: "Aluguel do consultório",
        valor: 1500,
        categoria: "Aluguel",
        formaPagamento: null,
        pacienteId: null,
      }),
    );

    expect(result.success).toBe(true);
  });
});

describe("financeService.update", () => {
  it("responde NOT_FOUND quando o lançamento não existe", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({ findLancamento: async () => null }),
    });

    const update: LancamentoFinanceiroUpdate = { status: "pago" };
    const result = await service.update(SESSION_ID, "lancamento-id", update);

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("dá baixa marcando como pago", async () => {
    const updated: Array<unknown> = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        findLancamento: async () =>
          lancamentoRecord({ status: "pendente" }),
        updateLancamento: async (_ownerId, _id, data) => {
          updated.push(data);
          return lancamentoRecord({ status: "pago" });
        },
      }),
    });

    const result = await service.update(SESSION_ID, "lancamento-id", {
      status: "pago",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.status).toBe("pago");
    expect(updated[0]).toMatchObject({ status: "pago" });
  });

  it("responde PATIENT_NOT_FOUND ao vincular paciente de outro nutricionista", async () => {
    const service = serviceWith({
      patients: patientsMock({ findPatientOwner: async () => null }),
    });

    const result = await service.update(SESSION_ID, "lancamento-id", {
      pacienteId: "123e4567-e89b-12d3-a456-426614174001",
    });

    expect(result).toEqual({ success: false, reason: "PATIENT_NOT_FOUND" });
  });
});

describe("financeService.remove", () => {
  it("responde NOT_FOUND quando nada foi apagado", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({ deleteLancamento: async () => false }),
    });

    const result = await service.remove(SESSION_ID, "lancamento-id");

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("apaga e responde sucesso", async () => {
    const service = serviceWith();

    const result = await service.remove(SESSION_ID, "lancamento-id");

    expect(result).toEqual({ success: true });
  });
});

describe("financeService.summary", () => {
  it("soma receitas e despesas pagas, saldo e a receber do mês", async () => {
    const rows = [
      lancamentoRecord({
        id: "1",
        tipo: "receita",
        valor: 220,
        status: "pago",
      }),
      lancamentoRecord({
        id: "2",
        tipo: "receita",
        valor: 150,
        status: "pendente",
        dataVencimento: "2026-12-20",
      }),
      lancamentoRecord({
        id: "3",
        tipo: "receita",
        valor: 100,
        status: "vencido",
        dataVencimento: "2026-12-01",
      }),
      lancamentoRecord({
        id: "4",
        tipo: "despesa",
        descricao: "Aluguel",
        valor: 120,
        status: "pago",
        categoria: "Aluguel",
      }),
      lancamentoRecord({
        id: "5",
        tipo: "despesa",
        descricao: "Software",
        valor: 50,
        status: "pendente",
        categoria: "Software",
      }),
    ];
    const service = serviceWith({
      lancamentos: lancamentosMock({ listLancamentos: async () => rows }),
    });

    const result = await service.summary(SESSION_ID, "2026-12");

    expect(result).toEqual({
      success: true,
      data: {
        mes: "2026-12",
        receitas: 220,
        despesas: 120,
        saldo: 100,
        aReceber: 250,
        aReceberQuantidade: 2,
        vencido: 100,
        vencidoQuantidade: 1,
      },
    });
  });

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.summary(SESSION_ID, "2026-12");

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("financeService.evolution", () => {
  it("soma receitas e despesas pagas por mês, do mais antigo ao mais recente", async () => {
    const mesCorrente = mesAtual("America/Sao_Paulo");
    const mesAnteriorAtual = mesAnterior(mesCorrente);
    const service = serviceWith({
      lancamentos: lancamentosMock({
        listLancamentos: async (_owner, filters) => {
          if (filters.mes === mesCorrente) {
            return [
              lancamentoRecord({ tipo: "receita", valor: 220, status: "pago" }),
              lancamentoRecord({ tipo: "despesa", valor: 120, status: "pago" }),
              lancamentoRecord({ tipo: "receita", valor: 150, status: "pendente" }),
            ];
          }
          return [];
        },
      }),
    });

    const result = await service.evolution(SESSION_ID, 2);

    expect(result).toEqual({
      success: true,
      data: [
        { mes: mesAnteriorAtual, receitas: 0, despesas: 0 },
        { mes: mesCorrente, receitas: 220, despesas: 120 },
      ],
    });
  });

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    const result = await service.evolution(SESSION_ID, 2);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("financeService — despesas recorrentes", () => {
  it("gera o lançamento da recorrência ativa ao listar o mês, limitando o dia ao último dia do mês", async () => {
    const gerados: { recorrenciaId: string; data: string }[] = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        listRecorrencias: async () => [
          recorrenciaRecord({
            id: "rec-1",
            diaVencimento: 31,
            criadoEm: new Date("2026-01-15T10:00:00.000Z"),
          }),
        ],
        garantirLancamentoRecorrente: async (_owner, recorrencia, data) => {
          gerados.push({ recorrenciaId: recorrencia.id, data });
          return lancamentoRecord({ descricao: recorrencia.descricao });
        },
      }),
    });

    await service.list(SESSION_ID, { mes: "2026-02" });

    expect(gerados).toEqual([{ recorrenciaId: "rec-1", data: "2026-02-28" }]);
  });

  it("não gera lançamento de recorrência inativa nem de mês anterior à criação", async () => {
    const gerados: string[] = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        listRecorrencias: async () => [
          recorrenciaRecord({ id: "rec-inativa", ativa: false }),
          recorrenciaRecord({
            id: "rec-nova",
            criadoEm: new Date("2026-12-01T10:00:00.000Z"),
          }),
        ],
        garantirLancamentoRecorrente: async (_owner, recorrencia) => {
          gerados.push(recorrencia.id);
          return lancamentoRecord();
        },
      }),
    });

    await service.list(SESSION_ID, { mes: "2026-11" });

    expect(gerados).toEqual([]);
  });

  it("não gera lançamento para mês futuro", async () => {
    const mesCorrente = mesAtual("America/Sao_Paulo");
    const [ano, mesNum] = mesCorrente.split("-").map(Number);
    const proximoMes =
      mesNum === 12
        ? `${ano! + 1}-01`
        : `${ano}-${String(mesNum! + 1).padStart(2, "0")}`;
    const gerados: string[] = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        listRecorrencias: async () => [recorrenciaRecord()],
        garantirLancamentoRecorrente: async (_owner, recorrencia) => {
          gerados.push(recorrencia.id);
          return lancamentoRecord();
        },
      }),
    });

    await service.list(SESSION_ID, { mes: proximoMes });

    expect(gerados).toEqual([]);
  });

  it("o resumo também gera as recorrências do mês", async () => {
    const gerados: string[] = [];
    const service = serviceWith({
      lancamentos: lancamentosMock({
        listLancamentos: async () => [],
        listRecorrencias: async () => [recorrenciaRecord()],
        garantirLancamentoRecorrente: async (_owner, recorrencia) => {
          gerados.push(recorrencia.id);
          return lancamentoRecord();
        },
      }),
    });

    await service.summary(SESSION_ID, mesAtual("America/Sao_Paulo"));

    expect(gerados).toEqual(["recorrencia-id"]);
  });
});

describe("financeService — CRUD de recorrências", () => {
  it("lista, cria, atualiza e exclui recorrências", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({
        listRecorrencias: async () => [recorrenciaRecord()],
      }),
    });

    const listagem = await service.listRecurring(SESSION_ID);
    expect(listagem).toEqual({
      success: true,
      data: [recorrenciaRecord()],
    });

    const criacao = await service.createRecurring(SESSION_ID, {
      descricao: "Aluguel",
      valor: 1500,
      categoria: "Aluguel",
      diaVencimento: 10,
    });
    expect(criacao.success).toBe(true);

    const atualizacao = await service.updateRecurring(SESSION_ID, "recorrencia-id", {
      valor: 1600,
    });
    expect(atualizacao.success).toBe(true);

    const exclusao = await service.removeRecurring(SESSION_ID, "recorrencia-id");
    expect(exclusao).toEqual({ success: true });
  });

  it("update e remove respondem NOT_FOUND quando a recorrência não existe", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({
        updateRecorrencia: async () => null,
        deleteRecorrencia: async () => false,
      }),
    });

    expect(
      await service.updateRecurring(SESSION_ID, "inexistente", { valor: 1 }),
    ).toEqual({ success: false, reason: "NOT_FOUND" });
    expect(await service.removeRecurring(SESSION_ID, "inexistente")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("responde UNAUTHORIZED quando a sessão não tem dono", async () => {
    const service = serviceWith({ sessions: sessionsMock(null) });

    expect(await service.listRecurring(SESSION_ID)).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
    expect(
      await service.createRecurring(SESSION_ID, {
        descricao: "Aluguel",
        valor: 1500,
        categoria: "Aluguel",
        diaVencimento: 10,
      }),
    ).toEqual({ success: false, reason: "UNAUTHORIZED" });
    expect(
      await service.updateRecurring(SESSION_ID, "recorrencia-id", {
        valor: 1,
      }),
    ).toEqual({ success: false, reason: "UNAUTHORIZED" });
    expect(await service.removeRecurring(SESSION_ID, "recorrencia-id")).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });
});

describe("financeService — auditoria", () => {
  it("registra criação, atualização e exclusão de lançamento com valor e paciente", async () => {
    const { audit, record } = auditMock();
    const service = serviceWith({ audit });

    await service.create(SESSION_ID, createInput());
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "LANCAMENTO_CRIADO",
      entidade: "lancamento",
      entidadeId: "lancamento-id",
      detalhes: "Receita R$ 220,00 — Consulta (Maria Silva)",
    });

    await service.update(SESSION_ID, "lancamento-id", { status: "pago" });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "LANCAMENTO_ATUALIZADO",
      entidade: "lancamento",
      entidadeId: "lancamento-id",
      detalhes: "Receita R$ 220,00 — Consulta (Maria Silva)",
    });

    await service.remove(SESSION_ID, "lancamento-id");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "LANCAMENTO_EXCLUIDO",
      entidade: "lancamento",
      entidadeId: "lancamento-id",
      detalhes: "Receita R$ 220,00 — Consulta (Maria Silva)",
    });
  });

  it("registra o ciclo de vida da despesa recorrente com valor e vencimento", async () => {
    const { audit, record } = auditMock();
    const service = serviceWith({ audit });

    await service.createRecurring(SESSION_ID, {
      descricao: "Aluguel",
      valor: 1500,
      categoria: "Aluguel",
      diaVencimento: 10,
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "DESPESA_RECORRENTE_CRIADA",
      entidade: "despesa_recorrente",
      entidadeId: "recorrencia-id",
      detalhes: "Aluguel — R$ 1.500,00/mês, vence dia 10",
    });

    await service.updateRecurring(SESSION_ID, "recorrencia-id", { valor: 1600 });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "DESPESA_RECORRENTE_ATUALIZADA",
    }));

    await service.removeRecurring(SESSION_ID, "recorrencia-id");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      acao: "DESPESA_RECORRENTE_EXCLUIDA",
    }));
  });

  it("não registra quando a operação falha", async () => {
    const { audit, record } = auditMock();
    const service = serviceWith({
      audit,
      lancamentos: lancamentosMock({ findLancamento: async () => null }),
    });

    await service.update(SESSION_ID, "lancamento-id", { status: "pago" });
    expect(record).not.toHaveBeenCalled();
  });
});

describe("financeService em modo persona", () => {
  const ADMIN_ID = "admin-id";
  const ALVO_ID = "00000000-0000-4000-8000-000000000010";

  function nutritionistsMock() {
    return {
      findProfile: async (id: string) => {
        if (id === ADMIN_ID)
          return {
            id: ADMIN_ID,
            email: "admin@salgaapp.local",
            nome: "Admin",
            crn: null,
            logoPath: null,
            papel: "ADMINISTRADOR" as const,
          };
        if (id === ALVO_ID)
          return {
            id: ALVO_ID,
            email: "ana@example.com",
            nome: "Ana Souza",
            crn: "CRN-3 12345",
            logoPath: null,
            papel: "NUTRICIONISTA" as const,
          };
        return null;
      },
    };
  }

  function serviceEmPersona(
    audit?: AuditRecorder,
    sessionsOwner: string | null = ADMIN_ID,
  ) {
    return createFinanceService({
      sessions: sessionsMock(sessionsOwner),
      lancamentos: lancamentosMock({
        createLancamento: async () =>
          lancamentoRecord({ nutricionistaId: ALVO_ID }),
      }),
      patients: patientsMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock() as never,
      audit,
    });
  }

  it("cria o lançamento em nome do alvo e audita no id do admin", async () => {
    const { audit, record } = auditMock();
    const service = serviceEmPersona(audit);

    const result = await service.create(SESSION_ID, createInput(), ALVO_ID);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.nutricionistaId).toBe(ALVO_ID);
    }
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: ADMIN_ID,
      acao: "LANCAMENTO_CRIADO",
      entidade: "lancamento",
      entidadeId: "lancamento-id",
      detalhes:
        "Receita R$ 220,00 — Consulta (Maria Silva) — em modo persona, em nome de Ana Souza",
    });
  });

  it("lista os lançamentos do alvo", async () => {
    const listLancamentos = vi.fn(async () => []);
    const service = createFinanceService({
      sessions: sessionsMock(ADMIN_ID),
      lancamentos: lancamentosMock({ listLancamentos }),
      patients: patientsMock(),
      settings: settingsMock(),
      nutritionists: nutritionistsMock() as never,
    });

    const result = await service.list(SESSION_ID, {}, ALVO_ID);

    expect(result.success).toBe(true);
    expect(listLancamentos).toHaveBeenCalledWith(
      ALVO_ID,
      {},
      expect.any(String),
    );
  });

  it("rejeita persona quando quem chama não é administrador", async () => {
    const service = serviceEmPersona(undefined, OWNER_ID);

    const result = await service.create(SESSION_ID, createInput(), ALVO_ID);

    expect(result).toEqual({ success: false, reason: "PERSONA_INVALIDA" });
  });
});

describe("financeService — recibo verificável (layout R1)", () => {
  it("gera código aleatório longo no formato agrupado, sem repetir", () => {
    const codigos = new Set(
      Array.from({ length: 200 }, () => gerarCodigoVerificadorRecibo()),
    );
    expect(codigos.size).toBe(200);
    for (const codigo of codigos) {
      expect(codigo).toMatch(/^SALG(-[A-Z2-7]{4}){5}$/);
    }
  });

  it("emitirRecibo garante o código e devolve o lançamento com ele", async () => {
    const comCodigo = lancamentoRecord({
      codigoVerificadorRecibo: "SALG-7K2P-QX4A-BCDE-FGHJ-KMNP",
    });
    const garantirCodigoVerificadorRecibo = vi.fn(async () => comCodigo);
    const service = serviceWith({
      lancamentos: lancamentosMock({ garantirCodigoVerificadorRecibo }),
    });

    const result = await service.emitirRecibo(SESSION_ID, "lancamento-id");

    expect(result).toEqual({ success: true, data: comCodigo });
    expect(garantirCodigoVerificadorRecibo).toHaveBeenCalledWith(
      OWNER_ID,
      "lancamento-id",
      expect.any(Function),
      expect.any(String),
    );
  });

  it("emitirRecibo recusa despesa e receita não paga, e lançamento de outro dono", async () => {
    const despesa = serviceWith({
      lancamentos: lancamentosMock({
        findLancamento: async () => lancamentoRecord({ tipo: "despesa" }),
      }),
    });
    expect(await despesa.emitirRecibo(SESSION_ID, "lancamento-id")).toEqual({
      success: false,
      reason: "RECIBO_INDISPONIVEL",
    });

    const pendente = serviceWith({
      lancamentos: lancamentosMock({
        findLancamento: async () => lancamentoRecord({ status: "pendente" }),
      }),
    });
    expect(await pendente.emitirRecibo(SESSION_ID, "lancamento-id")).toEqual({
      success: false,
      reason: "RECIBO_INDISPONIVEL",
    });

    const outroDono = serviceWith({
      lancamentos: lancamentosMock({ findLancamento: async () => null }),
    });
    expect(await outroDono.emitirRecibo(SESSION_ID, "lancamento-id")).toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("verificarReciboPublico devolve o mínimo, com iniciais e status válido", async () => {
    const service = serviceWith({
      lancamentos: lancamentosMock({
        findReciboPorCodigoVerificador: async () => ({
          id: "abc12345-0000-0000-0000-000000000000",
          tipo: "receita" as const,
          valor: 250,
          data: "2026-12-05",
          status: "pago" as const,
          pacienteNome: "Maria Clara Silva",
          nfseNumero: "000123",
          profissionalNome: "Ana Nutri",
          profissionalPrefixoNome: "dra" as const,
          profissionalCrn: "123456",
        }),
      }),
    });

    const result = await service.verificarReciboPublico(
      "salg7k2pqx4abcdefghjkmnp",
    );

    expect(result).toEqual({
      success: true,
      data: {
        status: "valido",
        numero: "abc12345",
        profissionalNome: "Dra. Ana Nutri",
        crn: "123456",
        valor: 250,
        data: "2026-12-05",
        pacienteIniciais: "M. S.",
        nfseNumero: "000123",
      },
    });
  });

  it("código malformado nem consulta o banco; inexistente é o mesmo genérico", async () => {
    const findReciboPorCodigoVerificador = vi.fn(async () => null);
    const service = serviceWith({
      lancamentos: lancamentosMock({ findReciboPorCodigoVerificador }),
    });

    expect(await service.verificarReciboPublico("123")).toEqual({
      success: false,
      reason: "RECIBO_NAO_ENCONTRADO",
    });
    expect(findReciboPorCodigoVerificador).not.toHaveBeenCalled();
    expect(
      await service.verificarReciboPublico("SALG-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ"),
    ).toEqual({ success: false, reason: "RECIBO_NAO_ENCONTRADO" });
  });
});
