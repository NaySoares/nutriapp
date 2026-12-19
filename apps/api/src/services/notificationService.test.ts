import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import type {
  AdminBroadcast,
  AppointmentRecord,
  LancamentoFinanceiroRecord,
  NotificationCreateInput,
  NotificationRecord,
  PatientRecord,
} from "@salgaapp/shared";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { MeasurementRepository } from "../repositories/measurementRepository.js";
import type { NotificationRepository } from "../repositories/notificationRepository.js";
import type {
  NotificacaoDispensa,
  RegistrarDispensaInput,
} from "../repositories/notificationRepository.js";
import type { AdminUserRow, NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { PatientActivity, ReportRepository } from "../repositories/reportRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import {
  createNotificationService,
  INTERVALO_MINIMO_REGRAS_LEITURA_MS,
  pagamentoPendenteNotificationInput,
} from "./notificationService.js";
import type { AuditRecorder } from "./auditService.js";

function auditMock(): AuditRecorder & { record: ReturnType<typeof vi.fn> } {
  return { record: vi.fn(async () => undefined) };
}

// Relógio fixo: 2026-12-09T15:30:00Z = 12:30 em America/Sao_Paulo.
// "Hoje" é 2026-12-09 e "amanhã" é 2026-12-10 no fuso do consultório.
const AGORA = new Date("2026-12-09T15:30:00Z");
const OWNER_ID = "owner-id";
const ADMIN_ID = "admin-id";
const SESSION_ID = "session-id";
const ADMIN_SESSION_ID = "admin-session-id";

function appointmentRecord(
  overrides: Partial<AppointmentRecord> = {}
): AppointmentRecord {
  return {
    id: "appointment-id",
    nutricionistaId: OWNER_ID,
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    data: "2026-12-10",
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function patientRecord(
  overrides: Omit<Partial<PatientRecord>, "arquivadoEm"> = {}
): PatientRecord {
  return {
    id: "patient-1",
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
    ...overrides,
  };
}

function lancamentoRecord(
  overrides: Partial<LancamentoFinanceiroRecord> = {}
): LancamentoFinanceiroRecord {
  return {
    id: "lancamento-id",
    nutricionistaId: OWNER_ID,
    tipo: "receita",
    descricao: "Consulta",
    valor: 150,
    data: "2026-12-01",
    dataVencimento: "2026-12-01",
    categoria: "Consulta",
    formaPagamento: "pix",
    status: "pendente",
    pacienteId: "patient-1",
    pacienteNome: "Maria Silva",
    agendamentoId: null,
    codigoVerificadorRecibo: null,
    nfseNumero: null,
    nfseUrl: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function adminUserRow(overrides: Partial<AdminUserRow> = {}): AdminUserRow {
  return {
    id: "nutri-1",
    nome: "Dra. Ana",
    prefixoNome: null,
    email: "ana@example.com",
    crn: "12345",
    papel: "NUTRICIONISTA",
    bloqueadoEm: null,
    bloqueioMotivo: null,
    deveTrocarSenhaEm: null,
    deletadoEm: null,
    ultimoLoginEm: null,
    restauradaEm: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    assinatura: null,
    ...overrides,
  };
}

function notificationRecord(
  overrides: Partial<NotificationRecord> = {}
): NotificationRecord {
  return {
    id: "notificacao-id",
    nutricionistaId: OWNER_ID,
    tipo: "aviso",
    titulo: "Aviso",
    mensagem: "Mensagem.",
    lida: false,
    link: null,
    agendamentoId: null,
    pacienteId: null,
    acoes: [],
    remetenteId: null,
    loteId: null,
    criadoEm: "2026-12-09T12:00:00.000Z",
    atualizadoEm: "2026-12-09T12:00:00.000Z",
    ...overrides,
  };
}

/** Repositório em memória: guarda por `chave` (idempotência) e registra chamadas. */
function notificacoesMock(): NotificationRepository & {
  criados: NotificationCreateInput[];
  sincronizados: NotificationCreateInput[];
  removidosPorChave: string[];
  store: NotificationRecord[];
  dispensas: NotificacaoDispensa[];
} {
  const store: NotificationRecord[] = [];
  const criados: NotificationCreateInput[] = [];
  const sincronizados: NotificationCreateInput[] = [];
  const removidosPorChave: string[] = [];
  const dispensas: NotificacaoDispensa[] = [];
  let seq = 0;

  function chaveDe(item: NotificationRecord): string {
    return (item as NotificationRecord & { chave?: string }).chave ?? "";
  }

  function paraDispensa(item: NotificationRecord) {
    return {
      chave: chaveDe(item),
      titulo: item.titulo,
      mensagem: item.mensagem,
      criadoEm: new Date(item.criadoEm),
      remetenteId: item.remetenteId,
      loteId: item.loteId,
    };
  }

  const repo = {
    store,
    criados,
    sincronizados,
    removidosPorChave,
    dispensas,
    criarSeNaoExiste: async (input: NotificationCreateInput) => {
      criados.push(input);
      const existente = store.find(
        (item) =>
          (item as NotificationRecord & { chave?: string }).chave ===
          input.chave
      );
      if (existente) return existente;
      seq += 1;
      const record = notificationRecord({
        id: `notificacao-${seq}`,
        nutricionistaId: input.nutricionistaId,
        tipo: input.tipo,
        titulo: input.titulo,
        mensagem: input.mensagem,
        link: input.link ?? null,
        agendamentoId: input.agendamentoId ?? null,
        pacienteId: input.pacienteId ?? null,
        acoes: input.acoes ?? [],
        remetenteId: input.remetenteId ?? null,
        loteId: input.loteId ?? null,
      });
      (record as NotificationRecord & { chave?: string }).chave = input.chave;
      store.push(record);
      return record;
    },
    sincronizar: async (input: NotificationCreateInput) => {
      sincronizados.push(input);
      const existente = store.find(
        (item) =>
          (item as NotificationRecord & { chave?: string }).chave ===
          input.chave
      );
      if (existente) {
        existente.titulo = input.titulo;
        existente.mensagem = input.mensagem;
        existente.link = input.link ?? null;
        existente.acoes = input.acoes ?? [];
        return existente;
      }
      return repo.criarSeNaoExiste(input);
    },
    removerPorChave: async (_ownerId: string, chave: string) => {
      removidosPorChave.push(chave);
      const index = store.findIndex(
        (item) => (item as NotificationRecord & { chave?: string }).chave === chave
      );
      if (index === -1) return false;
      store.splice(index, 1);
      return true;
    },
    list: async () => ({ items: [...store], total: store.length }),
    listByRemetente: async (remetenteId: string) =>
      store.filter((item) => item.remetenteId === remetenteId),
    countUnread: async () => store.filter((item) => !item.lida).length,
    markAsRead: async (_ownerId: string, id: string) => {
      const item = store.find((entry) => entry.id === id) ?? null;
      if (item) item.lida = true;
      return item;
    },
    markAllAsRead: async () => {
      let count = 0;
      for (const item of store) {
        if (!item.lida) {
          item.lida = true;
          count += 1;
        }
      }
      return count;
    },
    remove: async (_ownerId: string, id: string) => {
      const index = store.findIndex((item) => item.id === id);
      if (index === -1) return false;
      store.splice(index, 1);
      return true;
    },
    removerPorLote: async (remetenteId: string, loteId: string) => {
      const antes = store.length;
      for (let i = store.length - 1; i >= 0; i -= 1) {
        const item = store[i]!;
        if (
          item.remetenteId === remetenteId &&
          item.loteId === loteId &&
          item.tipo === "aviso"
        ) {
          store.splice(i, 1);
        }
      }
      return antes - store.length;
    },
    removerLidas: async (nutricionistaId: string) => {
      const antes = store.length;
      for (let i = store.length - 1; i >= 0; i -= 1) {
        const item = store[i]!;
        if (item.nutricionistaId === nutricionistaId && item.lida) {
          store.splice(i, 1);
        }
      }
      return antes - store.length;
    },
    buscarDispensa: async (nutricionistaId: string, chave: string) =>
      dispensas.find(
        (item) =>
          item.nutricionistaId === nutricionistaId && item.chave === chave
      ) ?? null,
    registrarDispensa: async (input: RegistrarDispensaInput) => {
      const existente = dispensas.find(
        (item) =>
          item.nutricionistaId === input.nutricionistaId &&
          item.chave === input.chave
      );
      if (existente) {
        Object.assign(existente, input);
        return;
      }
      dispensas.push({ ...input, dispensadaEm: new Date() });
    },
    removerDispensa: async (nutricionistaId: string, chave: string) => {
      const index = dispensas.findIndex(
        (item) =>
          item.nutricionistaId === nutricionistaId && item.chave === chave
      );
      if (index !== -1) dispensas.splice(index, 1);
    },
    buscarParaDispensa: async (nutricionistaId: string, id: string) => {
      const item = store.find(
        (entry) => entry.id === id && entry.nutricionistaId === nutricionistaId
      );
      return item ? paraDispensa(item) : null;
    },
    listarLidasParaDispensa: async (nutricionistaId: string) =>
      store
        .filter(
          (item) => item.nutricionistaId === nutricionistaId && item.lida
        )
        .map(paraDispensa),
    listarDispensasPorRemetente: async (remetenteId: string) =>
      dispensas.filter((item) => item.remetenteId === remetenteId),
    removerDispensasPorLote: async (remetenteId: string, loteId: string) => {
      const antes = dispensas.length;
      for (let i = dispensas.length - 1; i >= 0; i -= 1) {
        const item = dispensas[i]!;
        if (
          item.remetenteId === remetenteId &&
          item.loteId === loteId
        ) {
          dispensas.splice(i, 1);
        }
      }
      return antes - dispensas.length;
    },
  };
  return repo as unknown as NotificationRepository & {
    criados: NotificationCreateInput[];
    sincronizados: NotificationCreateInput[];
    removidosPorChave: string[];
    store: NotificationRecord[];
    dispensas: NotificacaoDispensa[];
  };
}

function appointmentsMock(
  porData: Record<string, AppointmentRecord[]>
): AppointmentRepository {
  return {
    createAppointment: async () => appointmentRecord(),
    listAppointments: async (_ownerId: string, filters?: { from?: string }) =>
      porData[filters?.from ?? ""] ?? [],
    findAppointment: async () => appointmentRecord(),
    updateAppointment: async () => appointmentRecord(),
    deleteAppointment: async () => true,
    cancelUpcomingByPatient: async () => 0,
    findConflicts: async () => [],
    findUpcomingByPatient: async () => null,
    findSummaryByPatientIds: async () => new Map(),
    listByPatient: async () => [],
  };
}

function patientsMock(patients: PatientRecord[]): PatientRepository {
  return {
    createPatient: async () => patientRecord(),
    findPatient: async (_ownerId: string, id: string) =>
      patients.find((item) => item.id === id) ?? null,
    findPatientOwner: async (_ownerId: string, id: string) => id,
    listPatients: async () => ({ items: patients, total: patients.length, page: 1, pageSize: 100 }),
    updatePatient: async () => patientRecord(),
    archivePatient: async () => true,
    restorePatient: async () => patientRecord(),
  } as unknown as PatientRepository;
}

function settingsMock(): SettingsRepository {
  return {
    findNutritionistSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_SETTINGS.fatoresAtividade },
      timezone: "America/Sao_Paulo",
    }),
    findSettings: async () => ({ ...DEFAULT_SETTINGS }),
    updateSettings: async () => ({ ...DEFAULT_SETTINGS }),
  };
}

function measurementsMock(semMedicoes: Set<string>): MeasurementRepository {
  return {
    hasMeasurements: async (_ownerId: string, patientId: string) =>
      !semMedicoes.has(patientId),
  } as unknown as MeasurementRepository;
}

function lancamentosMock(items: LancamentoFinanceiroRecord[]): FinanceRepository {
  return {
    listLancamentos: async () => items,
    createLancamento: async () => lancamentoRecord(),
    findLancamento: async () => lancamentoRecord(),
    findLancamentoByAgendamento: async () => null,
    updateLancamento: async () => lancamentoRecord(),
    deleteLancamento: async () => true,
    listRecorrencias: async () => [],
    createRecorrencia: async () => lancamentoRecord() as never,
    findRecorrencia: async () => null,
    updateRecorrencia: async () => lancamentoRecord() as never,
    deleteRecorrencia: async () => true,
    garantirLancamentoRecorrente: async () => lancamentoRecord(),
    garantirCodigoVerificadorRecibo: async () => lancamentoRecord(),
    findReciboPorCodigoVerificador: async () => null,
  } as unknown as FinanceRepository;
}

function reportsMock(
  ativos: { id: string; nome: string; contato: string }[],
  atividade: Map<string, PatientActivity>
): ReportRepository {
  return {
    findCompletedPatientIdsBefore: async () => new Set<string>(),
    listActivePatients: async () => ativos,
    findPatientActivity: async () => atividade,
    findMeasurementsInPeriod: async () => [],
    findLatestImcByPatient: async () => [],
  } as unknown as ReportRepository;
}

function nutritionistsMock(rows: AdminUserRow[]): NutritionistRepository {
  return {
    // M9: o serviço revalida o papel na central de avisos.
    findProfile: async (id: string) => {
      const row = rows.find((item) => item.id === id);
      return row
        ? {
            id: row.id,
            email: row.email,
            nome: row.nome,
            crn: row.crn,
            logoPath: null,
            papel: row.papel,
            deletadoEm: null,
            restauradaEm: null,
          }
        : null;
    },
    findAllWithSubscription: async () => rows,
    findWithSubscription: async (id: string) =>
      rows.find((row) => row.id === id) ?? null,
  } as unknown as NutritionistRepository;
}

function sessionsMock(): SessionRepository {
  return {
    findSessionOwner: async (sessionId: string) => {
      if (sessionId === SESSION_ID) return OWNER_ID;
      if (sessionId === ADMIN_SESSION_ID) return ADMIN_ID;
      return null;
    },
  } as unknown as SessionRepository;
}

function montarServico(overrides: {
  appointments?: AppointmentRepository;
  patients?: PatientRepository;
  lancamentos?: FinanceRepository;
  reports?: ReportRepository;
  nutritionists?: NutritionistRepository;
  measurements?: MeasurementRepository;
  notificacoes?: ReturnType<typeof notificacoesMock>;
  emails?: { enviarPendentes: () => Promise<{ enviados: number; ignorados: number; falhas: number }> };
} = {}) {
  const notificacoes = overrides.notificacoes ?? notificacoesMock();
  const audit = auditMock();
  const service = createNotificationService({
    sessions: sessionsMock(),
    notificacoes,
    appointments:
      overrides.appointments ?? appointmentsMock({}),
    settings: settingsMock(),
    patients:
      overrides.patients ?? patientsMock([]),
    measurements:
      overrides.measurements ?? measurementsMock(new Set()),
    lancamentos: overrides.lancamentos ?? lancamentosMock([]),
    reports:
      overrides.reports ?? reportsMock([], new Map()),
    nutritionists:
      overrides.nutritionists ??
      nutritionistsMock([
        adminUserRow({ id: ADMIN_ID, nome: "Admin", papel: "ADMINISTRADOR" }),
        adminUserRow({ id: "nutri-1", nome: "Dra. Ana" }),
        adminUserRow({ id: "nutri-2", nome: "Dr. Bruno" }),
      ]),
    audit,
    emails: overrides.emails,
  });
  return { service, notificacoes, audit };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AGORA);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("rodarRegrasParaTodos (motor de regras)", () => {
  const pacientes = [
    patientRecord({
      id: "patient-1",
      nome: "Maria Silva",
      telefone: "(91) 99999-1111",
      email: "maria@example.com",
      cpf: "12345678909",
    }),
    patientRecord({
      id: "patient-2",
      nome: "João Santos",
      telefone: null,
      email: null,
      cpf: null,
      contato: "sem-numero",
    }),
    patientRecord({
      id: "patient-3",
      nome: "Ana Costa",
      telefone: "(91) 98888-2222",
      email: "ana@example.com",
      cpf: "98765432100",
    }),
  ];

  function montarMotor() {
    return montarServico({
      // Um único nutricionista: `rodarRegrasParaTodos` roda o motor uma
      // vez (a lista padrão tem 3, o que triplicaria as contagens).
      nutritionists: nutritionistsMock([
        adminUserRow({ id: OWNER_ID, nome: "Dra. Ana" }),
      ]),
      appointments: appointmentsMock({
        "2026-12-10": [
          appointmentRecord({
            id: "appt-amanha-1",
            data: "2026-12-10",
            horario: "09:00",
            tipoConsulta: "primeira_consulta",
            status: "confirmada",
            pacienteNome: "Maria Silva",
          }),
          appointmentRecord({
            id: "appt-amanha-2",
            data: "2026-12-10",
            horario: "10:00",
            tipoConsulta: "consulta_de_retorno",
            status: "aguardando_confirmacao",
            pacienteNome: "João Santos",
          }),
          appointmentRecord({
            id: "appt-amanha-3",
            data: "2026-12-10",
            horario: "11:00",
            status: "cancelada",
            pacienteNome: "Cancelada",
          }),
        ],
        "2026-12-09": [
          appointmentRecord({
            id: "appt-vencida-1",
            pacienteId: "patient-1",
            data: "2026-12-09",
            horario: "09:00",
            status: "confirmada",
            pacienteNome: "Maria Silva",
          }),
          appointmentRecord({
            id: "appt-vencida-2",
            pacienteId: "patient-2",
            data: "2026-12-09",
            horario: "11:00",
            status: "aguardando_confirmacao",
            pacienteNome: "João Santos",
          }),
          appointmentRecord({
            id: "appt-futura",
            pacienteId: "patient-1",
            data: "2026-12-09",
            horario: "14:00",
            status: "confirmada",
            pacienteNome: "Maria Silva",
          }),
          appointmentRecord({
            id: "appt-concluida",
            pacienteId: "patient-1",
            data: "2026-12-09",
            horario: "08:00",
            status: "concluida",
            pacienteNome: "Maria Silva",
          }),
        ],
      }),
      patients: patientsMock(pacientes),
      measurements: measurementsMock(new Set(["patient-1", "patient-2"])),
      lancamentos: lancamentosMock([
        lancamentoRecord({
          id: "lanc-vencido",
          tipo: "receita",
          descricao: "Consulta",
          valor: 150,
          dataVencimento: "2026-12-01",
          pacienteNome: "Maria Silva",
        }),
        lancamentoRecord({
          id: "lanc-despesa",
          tipo: "despesa",
          descricao: "Aluguel",
          valor: 1000,
          dataVencimento: "2026-12-01",
          pacienteNome: null,
        }),
      ]),
      reports: reportsMock(
        [
          { id: "patient-1", nome: "Maria Silva", contato: "(91) 99999-1111" },
          { id: "patient-3", nome: "Ana Costa", contato: "(91) 98888-2222" },
        ],
        new Map<string, PatientActivity>([
          ["patient-1", { pacienteId: "patient-1", ultimaConcluida: "2026-10-01", proximoAgendamento: null }],
          ["patient-3", { pacienteId: "patient-3", ultimaConcluida: "2026-12-01", proximoAgendamento: null }],
        ])
      ),
    });
  }

  it("gera consulta amanhã (com texto de retorno corrigido) e ignora cancelada", async () => {
    const { service, notificacoes } = montarMotor();
    await service.rodarRegrasParaTodos(AGORA);
    const amanha = notificacoes.criados.filter((item) =>
      ["consulta", "retorno"].includes(item.tipo)
    );
    expect(amanha).toHaveLength(2);
    expect(amanha[0]?.titulo).toBe("Consulta amanhã com Maria Silva");
    expect(amanha[1]?.titulo).toBe("Consulta de retorno amanhã com João Santos");
    expect(amanha[1]?.mensagem).toBe(
      "Consulta de retorno amanhã, às 10:00."
    );
  });

  it("gera consulta vencida com ações (contato só quando há telefone)", async () => {
    const { service, notificacoes } = montarMotor();
    await service.rodarRegrasParaTodos(AGORA);
    const vencidas = notificacoes.criados.filter(
      (item) => item.tipo === "consulta_vencida"
    );
    expect(vencidas).toHaveLength(2);
    const comContato = vencidas.find(
      (item) => item.agendamentoId === "appt-vencida-1"
    );
    expect(comContato?.acoes?.map((acao) => acao.id)).toEqual([
      "contato",
      "concluir",
      "remarcar",
      "falta",
    ]);
    expect(
      comContato?.acoes?.find((acao) => acao.id === "contato")?.url
    ).toBe("https://wa.me/5591999991111");
    const semContato = vencidas.find(
      (item) => item.agendamentoId === "appt-vencida-2"
    );
    expect(semContato?.acoes?.map((acao) => acao.id)).toEqual([
      "concluir",
      "remarcar",
      "falta",
    ]);
  });

  it("gera dados faltando por paciente e remove quando tudo é preenchido", async () => {
    const { service, notificacoes } = montarMotor();
    await service.rodarRegrasParaTodos(AGORA);
    const dados = notificacoes.sincronizados.filter(
      (item) => item.tipo === "dados_faltando"
    );
    expect(dados).toHaveLength(2);
    const maria = dados.find((item) => item.pacienteId === "patient-1");
    expect(maria?.mensagem).toBe("Faltam: medições.");
    const joao = dados.find((item) => item.pacienteId === "patient-2");
    expect(joao?.mensagem).toBe(
      "Faltam: telefone, e-mail, CPF, medições."
    );
    expect(notificacoes.removidosPorChave).toContain(
      "dados-faltando:patient-3"
    );
  });

  it("gera pagamento vencido só para receita e retorno vencido pela regra dos Relatórios", async () => {
    const { service, notificacoes } = montarMotor();
    await service.rodarRegrasParaTodos(AGORA);
    const pagamentos = notificacoes.criados.filter(
      (item) => item.tipo === "pagamento_vencido"
    );
    expect(pagamentos).toHaveLength(1);
    expect(pagamentos[0]?.titulo).toBe("Pagamento vencido de Maria Silva");
    const retornos = notificacoes.criados.filter(
      (item) => item.tipo === "retorno_vencido"
    );
    expect(retornos).toHaveLength(1);
    expect(retornos[0]?.titulo).toBe("Retorno vencido de Maria Silva");
    expect(retornos[0]?.mensagem).toContain("69 dias");
  });

  it("nunca gera notificação de falta e é idempotente ao rodar duas vezes", async () => {
    const { service, notificacoes } = montarMotor();
    await service.rodarRegrasParaTodos(AGORA);
    await service.rodarRegrasParaTodos(AGORA);
    expect(
      notificacoes.criados.some((item) => item.tipo === "falta")
    ).toBe(false);
    expect(notificacoes.store).toHaveLength(8);
  });

  it("uma regra falhar não impede as demais", async () => {
    const lancamentosQueFalham = lancamentosMock([]);
    lancamentosQueFalham.listLancamentos = async () => {
      throw new Error("banco fora do ar");
    };
    const { service } = montarServico({
      appointments: appointmentsMock({ "2026-12-10": [] }),
      patients: patientsMock([]),
      lancamentos: lancamentosQueFalham,
      reports: reportsMock([], new Map()),
      nutritionists: nutritionistsMock([adminUserRow({ id: OWNER_ID })]),
    });
    await expect(service.rodarRegrasParaTodos(AGORA)).resolves.toBeUndefined();
  });
});

describe("list (derivação na leitura)", () => {
  it("gera os avisos de janelas perdidas antes de listar", async () => {
    const { service, notificacoes } = montarServico({
      appointments: appointmentsMock({
        "2026-12-10": [
          appointmentRecord({
            id: "appt-amanha-1",
            data: "2026-12-10",
            horario: "09:00",
            pacienteNome: "Maria Silva",
          }),
        ],
      }),
    });
    const result = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.total).toBe(1);
    expect(result.data.naoLidas).toBe(1);
    expect(notificacoes.criados).toHaveLength(1);
  });

  it("retorna UNAUTHORIZED sem sessão", async () => {
    const { service } = montarServico();
    const result = await service.list("sessao-invalida", {
      page: 1,
      pageSize: 50,
    });
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("markAsRead, markAllAsRead e remove respeitam o dono", async () => {
    const { service, notificacoes } = montarServico();
    await notificacoes.criarSeNaoExiste({
      nutricionistaId: OWNER_ID,
      tipo: "aviso",
      titulo: "Aviso",
      mensagem: "Mensagem.",
      chave: "aviso:1",
    });
    const id = notificacoes.store[0]!.id;
    const lida = await service.markAsRead(SESSION_ID, id);
    expect(lida.success).toBe(true);
    const todas = await service.markAllAsRead(SESSION_ID);
    expect(todas).toEqual({ success: true, data: { atualizadas: 0 } });
    const removida = await service.remove(SESSION_ID, id);
    expect(removida).toEqual({ success: true });
    const inexistente = await service.remove(SESSION_ID, id);
    expect(inexistente).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("list (throttle do motor de regras)", () => {
  it("não roda o motor a cada leitura: dentro do intervalo mínimo, a condição nova espera", async () => {
    const porData: Record<string, AppointmentRecord[]> = {};
    const { service, notificacoes } = montarServico({
      appointments: appointmentsMock(porData),
    });

    const primeira = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(primeira.success).toBe(true);
    if (!primeira.success) return;
    expect(primeira.data.total).toBe(0);

    // Surge uma consulta amanhã, mas a leitura seguinte está dentro
    // do intervalo mínimo: o motor não roda e nada é derivado ainda.
    porData["2026-12-10"] = [
      appointmentRecord({
        id: "appt-amanha-1",
        data: "2026-12-10",
        horario: "09:00",
        pacienteNome: "Maria Silva",
      }),
    ];
    const segunda = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(segunda.success).toBe(true);
    if (!segunda.success) return;
    expect(segunda.data.total).toBe(0);
    expect(notificacoes.criados).toHaveLength(0);

    // Passado o intervalo, a leitura volta a derivar.
    vi.setSystemTime(AGORA.getTime() + INTERVALO_MINIMO_REGRAS_LEITURA_MS);
    const terceira = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(terceira.success).toBe(true);
    if (!terceira.success) return;
    expect(terceira.data.total).toBe(1);
    expect(notificacoes.criados).toHaveLength(1);
  });

  it("o agendador roda sempre e alimenta o throttle da leitura", async () => {
    const porData: Record<string, AppointmentRecord[]> = {
      "2026-12-10": [
        appointmentRecord({
          id: "appt-amanha-1",
          data: "2026-12-10",
          horario: "09:00",
          pacienteNome: "Maria Silva",
        }),
      ],
    };
    const { service, notificacoes } = montarServico({
      appointments: appointmentsMock(porData),
      nutritionists: nutritionistsMock([
        adminUserRow({ id: OWNER_ID, nome: "Maria" }),
      ]),
    });

    await service.rodarRegrasParaTodos(AGORA);
    expect(notificacoes.criados).toHaveLength(1);

    // Leitura logo depois do agendador não repete o motor (a condição
    // nova espera o intervalo), mas lista o que já foi derivado.
    porData["2026-12-10"] = [
      ...porData["2026-12-10"]!,
      appointmentRecord({
        id: "appt-amanha-2",
        data: "2026-12-10",
        horario: "10:00",
        pacienteNome: "João Santos",
      }),
    ];
    const leitura = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(leitura.success).toBe(true);
    if (!leitura.success) return;
    expect(leitura.data.total).toBe(1);
    expect(notificacoes.criados).toHaveLength(1);

    // E o agendador, mesmo dentro do intervalo, roda de novo: a
    // segunda consulta de amanhã vira aviso (o mock conta também a
    // re-tentativa da primeira, deduplicada pela chave no store).
    await service.rodarRegrasParaTodos(AGORA);
    expect(notificacoes.store).toHaveLength(2);
  });

  it("evento imediato (criar) não passa pelo throttle", async () => {
    const { service, notificacoes } = montarServico();
    await service.list(SESSION_ID, { page: 1, pageSize: 50 });

    await service.criar({
      nutricionistaId: OWNER_ID,
      tipo: "pagamento",
      titulo: "Pagamento pendente",
      mensagem: "Consulta concluída sem pagamento.",
      chave: "pagamento-pendente:appt-1",
    });

    const leitura = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(leitura.success).toBe(true);
    if (!leitura.success) return;
    expect(leitura.data.total).toBe(1);
    expect(notificacoes.criados).toHaveLength(1);
  });
});

describe("criar (eventos reais)", () => {
  it("cria a notificação e nunca lança, mesmo se o repositório falhar", async () => {
    const { service, notificacoes } = montarServico();
    await service.criar({
      nutricionistaId: OWNER_ID,
      tipo: "pagamento",
      titulo: "Pagamento pendente",
      mensagem: "R$ 150,00 ainda não foi pago.",
      chave: "pagamento-pendente:appt-1",
    });
    expect(notificacoes.store).toHaveLength(1);
    const falho = notificacoesMock();
    falho.criarSeNaoExiste = async () => {
      throw new Error("banco fora do ar");
    };
    const { service: comFalha } = montarServico({ notificacoes: falho });
    await expect(
      comFalha.criar({
        nutricionistaId: OWNER_ID,
        tipo: "pagamento",
        titulo: "Pagamento pendente",
        mensagem: "R$ 150,00 ainda não foi pago.",
        chave: "pagamento-pendente:appt-1",
      })
    ).resolves.toBeUndefined();
  });
});

describe("pagamentoPendenteNotificationInput", () => {
  it("monta título, mensagem e chave do pagamento pendente", () => {
    const input = pagamentoPendenteNotificationInput(
      OWNER_ID,
      appointmentRecord({
        id: "appt-1",
        data: "2026-12-09",
        pacienteNome: "Maria Silva",
        tipoConsulta: "primeira_consulta",
      }),
      150
    );
    expect(input).toMatchObject({
      nutricionistaId: OWNER_ID,
      tipo: "pagamento",
      titulo: "Pagamento pendente de Maria Silva",
      chave: "pagamento:appt-1",
    });
    // `formatarReais` usa espaço inseparável entre R$ e o valor.
    expect(input.mensagem).toContain("150,00");
  });
});

describe("criarAviso (central do admin)", () => {
  it("envia para todos, exceto o próprio remetente, com o mesmo lote", async () => {
    const { service, notificacoes } = montarServico();
    const result = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      destino: { tipo: "todos" },
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.total).toBe(2);
    expect(notificacoes.criados).toHaveLength(2);
    const loteIds = new Set(
      notificacoes.criados.map((item) => item.loteId)
    );
    expect(loteIds.size).toBe(1);
    expect(
      notificacoes.criados.every((item) => item.tipo === "aviso")
    ).toBe(true);
    expect(
      notificacoes.criados.some(
        (item) => item.nutricionistaId === ADMIN_ID
      )
    ).toBe(false);
  });

  it("envia para um nutricionista específico e retorna NOT_FOUND se não existir", async () => {
    const { service, notificacoes } = montarServico();
    const result = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Aviso",
      mensagem: "Mensagem.",
      destino: { tipo: "nutricionista", nutricionistaId: "nutri-2" },
    });
    expect(result.success).toBe(true);
    expect(notificacoes.criados).toHaveLength(1);
    expect(notificacoes.criados[0]?.nutricionistaId).toBe("nutri-2");
    const inexistente = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Aviso",
      mensagem: "Mensagem.",
      destino: { tipo: "nutricionista", nutricionistaId: "nao-existe" },
    });
    expect(inexistente).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("retorna UNAUTHORIZED sem sessão", async () => {
    const { service } = montarServico();
    const result = await service.criarAviso("sessao-invalida", {
      titulo: "Aviso",
      mensagem: "Mensagem.",
      destino: { tipo: "todos" },
    });
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("listarAvisos (central do admin)", () => {
  it("agrupa por lote e conta quem leu", async () => {
    const { service, notificacoes } = montarServico();
    const criado = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      destino: { tipo: "todos" },
    });
    expect(criado.success).toBe(true);
    // Um destinatário leu o aviso.
    notificacoes.store[0]!.lida = true;
    const result = await service.listarAvisos(ADMIN_SESSION_ID, 1, 20);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.total).toBe(1);
    const aviso: AdminBroadcast = result.data.items[0]!;
    expect(aviso.total).toBe(2);
    expect(aviso.lidas).toBe(1);
    expect(aviso.todosReceberam).toBe(false);
    expect(aviso.destinatarios).toHaveLength(2);
    expect(aviso.destinatarios.map((item) => item.nome).sort()).toEqual([
      "Dr. Bruno",
      "Dra. Ana",
    ]);
  });

  it("pagina os lotes", async () => {
    const { service } = montarServico();
    await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Aviso 1",
      mensagem: "Primeiro.",
      destino: { tipo: "todos" },
    });
    await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Aviso 2",
      mensagem: "Segundo.",
      destino: { tipo: "todos" },
    });
    const pagina1 = await service.listarAvisos(ADMIN_SESSION_ID, 1, 1);
    expect(pagina1.success).toBe(true);
    if (!pagina1.success) return;
    expect(pagina1.data.total).toBe(2);
    expect(pagina1.data.items).toHaveLength(1);
    const pagina2 = await service.listarAvisos(ADMIN_SESSION_ID, 2, 1);
    if (!pagina2.success) return;
    expect(pagina2.data.items).toHaveLength(1);
    expect(pagina2.data.items[0]?.loteId).not.toBe(
      pagina1.data.items[0]?.loteId
    );
  });
});

describe("removerAviso (central do admin)", () => {
  it("apaga o lote inteiro, audita e não toca em notificações automáticas", async () => {
    const { service, notificacoes, audit } = montarServico();
    const criado = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      destino: { tipo: "todos" },
    });
    expect(criado.success).toBe(true);
    if (!criado.success) return;
    const loteId = criado.data.loteId;
    // Uma notificação automática com o mesmo lote (não deveria existir
    // na prática) não pode ser apagada junto com o aviso.
    notificacoes.store.push(
      notificationRecord({
        id: "notificacao-automatica",
        nutricionistaId: "nutri-1",
        tipo: "pagamento",
        titulo: "Pagamento pendente",
        loteId,
        remetenteId: ADMIN_ID,
      })
    );

    const result = await service.removerAviso(ADMIN_SESSION_ID, loteId);
    expect(result).toEqual({
      success: true,
      data: { loteId, titulo: "Manutenção", removidas: 2 },
    });
    expect(notificacoes.store).toHaveLength(1);
    expect(notificacoes.store[0]?.tipo).toBe("pagamento");
    expect(audit.record).toHaveBeenCalledWith({
      nutricionistaId: ADMIN_ID,
      acao: "AVISO_EXCLUIDO",
      entidade: "notificacao",
      entidadeId: loteId,
      detalhes:
        'Aviso "Manutenção" excluído — 2 cópias removidas dos sinos.',
    });
  });

  it("retorna NOT_FOUND para lote de outro admin e para lote inexistente", async () => {
    const { service, notificacoes, audit } = montarServico();
    notificacoes.store.push(
      notificationRecord({
        id: "notificacao-outro-admin",
        nutricionistaId: "nutri-1",
        tipo: "aviso",
        titulo: "Aviso de outro admin",
        loteId: "lote-outro-admin",
        remetenteId: "outro-admin",
      })
    );

    const deOutro = await service.removerAviso(
      ADMIN_SESSION_ID,
      "lote-outro-admin"
    );
    expect(deOutro).toEqual({ success: false, reason: "NOT_FOUND" });
    const inexistente = await service.removerAviso(
      ADMIN_SESSION_ID,
      "lote-inexistente"
    );
    expect(inexistente).toEqual({ success: false, reason: "NOT_FOUND" });
    // Nada apagado e nada auditado no caminho rejeitado.
    expect(notificacoes.store).toHaveLength(1);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("retorna UNAUTHORIZED sem sessão", async () => {
    const { service } = montarServico();
    const result = await service.removerAviso("sessao-invalida", "lote-1");
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("limparLidas (sino)", () => {
  it("apaga só as lidas e preserva as não lidas", async () => {
    const { service, notificacoes } = montarServico();
    for (const chave of ["aviso:1", "aviso:2", "aviso:3"]) {
      await notificacoes.criarSeNaoExiste({
        nutricionistaId: OWNER_ID,
        tipo: "aviso",
        titulo: "Aviso",
        mensagem: "Mensagem.",
        chave,
      });
    }
    notificacoes.store[0]!.lida = true;
    notificacoes.store[1]!.lida = true;

    const result = await service.limparLidas(SESSION_ID);
    expect(result).toEqual({ success: true, data: { removidas: 2 } });
    expect(notificacoes.store).toHaveLength(1);
    expect(notificacoes.store[0]?.lida).toBe(false);
  });

  it("retorna 0 sem nenhuma lida", async () => {
    const { service, notificacoes } = montarServico();
    await notificacoes.criarSeNaoExiste({
      nutricionistaId: OWNER_ID,
      tipo: "aviso",
      titulo: "Aviso",
      mensagem: "Mensagem.",
      chave: "aviso:1",
    });

    const result = await service.limparLidas(SESSION_ID);
    expect(result).toEqual({ success: true, data: { removidas: 0 } });
    expect(notificacoes.store).toHaveLength(1);
  });

  it("retorna UNAUTHORIZED sem sessão", async () => {
    const { service } = montarServico();
    const result = await service.limparLidas("sessao-invalida");
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("dispensa de derivadas (o sino não volta após limpar)", () => {
  function montarComConsultaAmanha() {
    return montarServico({
      appointments: appointmentsMock({
        "2026-12-10": [
          appointmentRecord({
            id: "appt-amanha-1",
            data: "2026-12-10",
            horario: "09:00",
            pacienteNome: "Maria Silva",
          }),
        ],
      }),
    });
  }

  it("limpar lidas não recria a derivada com a mesma condição na próxima leitura", async () => {
    const { service, notificacoes } = montarComConsultaAmanha();
    const primeira = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(primeira.success).toBe(true);
    expect(notificacoes.store).toHaveLength(1);
    expect(notificacoes.criados).toHaveLength(1);

    await service.markAllAsRead(SESSION_ID);
    const limpas = await service.limparLidas(SESSION_ID);
    expect(limpas).toEqual({ success: true, data: { removidas: 1 } });
    expect(notificacoes.store).toHaveLength(0);
    expect(notificacoes.dispensas).toHaveLength(1);

    // A leitura seguinte (passado o throttle da derivação) roda o
    // motor de regras de novo: a mesma consulta de amanhã não pode
    // voltar.
    vi.setSystemTime(AGORA.getTime() + INTERVALO_MINIMO_REGRAS_LEITURA_MS);
    const segunda = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(segunda.success).toBe(true);
    if (!segunda.success) return;
    expect(segunda.data.total).toBe(0);
    expect(segunda.data.naoLidas).toBe(0);
    expect(notificacoes.criados).toHaveLength(1);
    expect(notificacoes.store).toHaveLength(0);
  });

  it("excluir uma derivada (DELETE) também impede a recriação", async () => {
    const { service, notificacoes } = montarComConsultaAmanha();
    await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    const id = notificacoes.store[0]!.id;

    const removida = await service.remove(SESSION_ID, id);
    expect(removida).toEqual({ success: true });
    expect(notificacoes.dispensas).toHaveLength(1);

    vi.setSystemTime(AGORA.getTime() + INTERVALO_MINIMO_REGRAS_LEITURA_MS);
    await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(notificacoes.store).toHaveLength(0);
    expect(notificacoes.criados).toHaveLength(1);
  });

  it("marcar como lida sem limpar mantém a notificação lida, sem duplicar", async () => {
    const { service, notificacoes } = montarComConsultaAmanha();
    await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    const id = notificacoes.store[0]!.id;
    await service.markAsRead(SESSION_ID, id);

    const segunda = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(segunda.success).toBe(true);
    if (!segunda.success) return;
    expect(segunda.data.total).toBe(1);
    expect(segunda.data.naoLidas).toBe(0);
    expect(notificacoes.store).toHaveLength(1);
  });

  it("conteúdo alterado recria a derivada (a dispensa antiga não bloqueia)", async () => {
    const paciente = patientRecord({
      id: "patient-2",
      nome: "João Santos",
      telefone: null,
      email: null,
      cpf: null,
      contato: "sem-numero",
    });
    const { service, notificacoes } = montarServico({
      patients: patientsMock([paciente]),
      measurements: measurementsMock(new Set(["patient-2"])),
    });
    await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(notificacoes.store).toHaveLength(1);
    expect(notificacoes.store[0]?.mensagem).toBe(
      "Faltam: telefone, e-mail, CPF, medições."
    );

    await service.markAllAsRead(SESSION_ID);
    await service.limparLidas(SESSION_ID);
    expect(notificacoes.store).toHaveLength(0);

    // O paciente cadastrou o telefone: a condição mudou (outro
    // conteúdo), então o aviso volta — agora com a lista atualizada.
    // (Passado o throttle da derivação na leitura.)
    paciente.telefone = "(91) 99999-2222";
    vi.setSystemTime(AGORA.getTime() + INTERVALO_MINIMO_REGRAS_LEITURA_MS);
    const segunda = await service.list(SESSION_ID, { page: 1, pageSize: 50 });
    expect(segunda.success).toBe(true);
    if (!segunda.success) return;
    expect(segunda.data.total).toBe(1);
    expect(notificacoes.store[0]?.mensagem).toBe(
      "Faltam: e-mail, CPF, medições."
    );
    // A dispensa antiga foi descartada ao recriar com outro conteúdo.
    expect(notificacoes.dispensas).toHaveLength(0);
  });
});

describe("listarAvisos — todosReceberam e dispensas", () => {
  it("marca Todos receberam quando todos leram", async () => {
    const { service, notificacoes } = montarServico();
    await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      destino: { tipo: "todos" },
    });
    for (const item of notificacoes.store) item.lida = true;

    const result = await service.listarAvisos(ADMIN_SESSION_ID, 1, 20);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const aviso = result.data.items[0]!;
    expect(aviso.total).toBe(2);
    expect(aviso.lidas).toBe(2);
    expect(aviso.todosReceberam).toBe(true);
  });

  it("não marca Todos receberam enquanto alguém não leu", async () => {
    const { service, notificacoes } = montarServico();
    await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      destino: { tipo: "todos" },
    });
    notificacoes.store[0]!.lida = true;

    const result = await service.listarAvisos(ADMIN_SESSION_ID, 1, 20);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const aviso = result.data.items[0]!;
    expect(aviso.total).toBe(2);
    expect(aviso.lidas).toBe(1);
    expect(aviso.todosReceberam).toBe(false);
  });

  it("conta quem apagou a cópia: leu + apagou = todos receberam", async () => {
    const { service, notificacoes } = montarServico();
    const criado = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      destino: { tipo: "todos" },
    });
    expect(criado.success).toBe(true);
    if (!criado.success) return;
    const loteId = criado.data.loteId;
    // Dra. Ana leu; Dr. Bruno leu e apagou a cópia do sino.
    notificacoes.store[0]!.lida = true;
    const indiceBruno = notificacoes.store.findIndex(
      (item) => item.nutricionistaId === "nutri-2"
    );
    notificacoes.store.splice(indiceBruno, 1);
    notificacoes.dispensas.push({
      nutricionistaId: "nutri-2",
      chave: `aviso:${loteId}:nutri-2`,
      conteudoHash: "hash",
      titulo: "Manutenção",
      mensagem: "Sistema fora do ar no sábado.",
      criadoEm: new Date("2026-12-09T12:00:00.000Z"),
      remetenteId: ADMIN_ID,
      loteId,
      dispensadaEm: new Date("2026-12-09T13:00:00.000Z"),
    });

    const result = await service.listarAvisos(ADMIN_SESSION_ID, 1, 20);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const aviso = result.data.items[0]!;
    expect(aviso.total).toBe(2);
    expect(aviso.lidas).toBe(2);
    expect(aviso.todosReceberam).toBe(true);
    expect(aviso.destinatarios.map((item) => item.nome).sort()).toEqual([
      "Dr. Bruno",
      "Dra. Ana",
    ]);
  });

  it("lote com todas as cópias apagadas continua na lista como Todos receberam", async () => {
    const { service, notificacoes } = montarServico();
    const criado = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Aviso individual",
      mensagem: "Só para você.",
      destino: { tipo: "nutricionista", nutricionistaId: "nutri-2" },
    });
    expect(criado.success).toBe(true);
    if (!criado.success) return;
    const loteId = criado.data.loteId;
    // O único destinatário apagou a cópia: nenhuma linha sobrevive.
    notificacoes.store.length = 0;
    notificacoes.dispensas.push({
      nutricionistaId: "nutri-2",
      chave: `aviso:${loteId}:nutri-2`,
      conteudoHash: "hash",
      titulo: "Aviso individual",
      mensagem: "Só para você.",
      criadoEm: new Date("2026-12-09T12:00:00.000Z"),
      remetenteId: ADMIN_ID,
      loteId,
      dispensadaEm: new Date("2026-12-09T13:00:00.000Z"),
    });

    const result = await service.listarAvisos(ADMIN_SESSION_ID, 1, 20);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.total).toBe(1);
    const aviso = result.data.items[0]!;
    expect(aviso.total).toBe(1);
    expect(aviso.lidas).toBe(1);
    expect(aviso.todosReceberam).toBe(true);
    expect(aviso.destinatarios).toHaveLength(1);
    expect(aviso.destinatarios[0]?.nome).toBe("Dr. Bruno");
  });

  it("removerAviso exclui o lote sem cópias sobreviventes e limpa as dispensas", async () => {
    const { service, notificacoes, audit } = montarServico();
    const criado = await service.criarAviso(ADMIN_SESSION_ID, {
      titulo: "Aviso individual",
      mensagem: "Só para você.",
      destino: { tipo: "nutricionista", nutricionistaId: "nutri-2" },
    });
    expect(criado.success).toBe(true);
    if (!criado.success) return;
    const loteId = criado.data.loteId;
    notificacoes.store.length = 0;
    notificacoes.dispensas.push({
      nutricionistaId: "nutri-2",
      chave: `aviso:${loteId}:nutri-2`,
      conteudoHash: "hash",
      titulo: "Aviso individual",
      mensagem: "Só para você.",
      criadoEm: new Date("2026-12-09T12:00:00.000Z"),
      remetenteId: ADMIN_ID,
      loteId,
      dispensadaEm: new Date("2026-12-09T13:00:00.000Z"),
    });

    const result = await service.removerAviso(ADMIN_SESSION_ID, loteId);
    expect(result).toEqual({
      success: true,
      data: { loteId, titulo: "Aviso individual", removidas: 0 },
    });
    expect(notificacoes.dispensas).toHaveLength(0);
    expect(audit.record).toHaveBeenCalled();
    const lista = await service.listarAvisos(ADMIN_SESSION_ID, 1, 20);
    expect(lista.success).toBe(true);
    if (!lista.success) return;
    expect(lista.data.total).toBe(0);
  });
});

describe("enviarEmailsPendentes", () => {
  it("não faz nada sem o serviço de e-mail", async () => {
    const { service } = montarServico();
    await expect(service.enviarEmailsPendentes()).resolves.toEqual({
      enviados: 0,
      ignorados: 0,
      falhas: 0,
    });
  });

  it("delega para o serviço de e-mail quando presente", async () => {
    const enviarPendentes = vi.fn(async () => ({
      enviados: 2,
      ignorados: 1,
      falhas: 0,
    }));
    const { service } = montarServico({ emails: { enviarPendentes } });
    await expect(service.enviarEmailsPendentes()).resolves.toEqual({
      enviados: 2,
      ignorados: 1,
      falhas: 0,
    });
    expect(enviarPendentes).toHaveBeenCalledTimes(1);
  });
});

describe("central de avisos — revalidação de papel no serviço (M9)", () => {
  const recusado = {
    success: false,
    reason: "FORBIDDEN",
    mensagem: "Acesso restrito a administradores.",
  };

  it("não-admin chamando criarAviso/listarAvisos/removerAviso direto é recusado", async () => {
    const { service } = montarServico({
      nutritionists: nutritionistsMock([
        adminUserRow({ id: OWNER_ID, nome: "Nutri", papel: "NUTRICIONISTA" }),
        adminUserRow({ id: "nutri-1", nome: "Dra. Ana" }),
      ]),
    });

    // SESSION_ID é a sessão do nutricionista comum (OWNER_ID).
    expect(
      await service.criarAviso(SESSION_ID, {
        titulo: "Aviso",
        mensagem: "Mensagem",
        destino: { tipo: "todos" },
      })
    ).toEqual(recusado);
    expect(await service.listarAvisos(SESSION_ID, 1, 20)).toEqual(recusado);
    expect(await service.removerAviso(SESSION_ID, "lote-1")).toEqual(recusado);
  });
});
