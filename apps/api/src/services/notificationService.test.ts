import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import type {
  AppointmentRecord,
  NotificationCreateInput,
  NotificationRecord,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { NotificationRepository } from "../repositories/notificationRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import { createNotificationService } from "./notificationService.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const SESSION_ID = "session-id";

function notificationRecord(
  overrides: Partial<NotificationRecord> = {}
): NotificationRecord {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    nutricionistaId: OWNER_ID,
    tipo: "falta",
    titulo: "Maria Silva faltou à consulta",
    mensagem: "Consulta de 09/12/2026 às 09:00 não foi realizada.",
    lida: false,
    link: "/app/agenda",
    agendamentoId: "22222222-2222-4222-8222-222222222222",
    pacienteId: "33333333-3333-4333-8333-333333333333",
    criadoEm: "2026-12-09T12:00:00.000Z",
    atualizadoEm: "2026-12-09T12:00:00.000Z",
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

// Amanhã no fuso UTC (o mock de settings usa timezone "UTC", então o
// "hoje" do serviço é a data UTC corrente).
function amanha(): string {
  const hoje = new Date();
  hoje.setUTCDate(hoje.getUTCDate() + 1);
  return hoje.toISOString().slice(0, 10);
}

function appointmentRecord(
  overrides: Partial<AppointmentRecord> = {}
): AppointmentRecord {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    nutricionistaId: OWNER_ID,
    pacienteId: "33333333-3333-4333-8333-333333333333",
    pacienteNome: "Maria Silva",
    data: amanha(),
    horario: "09:00",
    duracao: 60,
    atendimento: "particular",
    tipoConsulta: "primeira_consulta",
    local: "consultorio",
    note: null,
    status: "aguardando_confirmacao",
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function appointmentsMock(
  overrides: Partial<AppointmentRepository> = {}
): AppointmentRepository {
  return {
    createAppointment: async () => appointmentRecord(),
    listAppointments: async () => [],
    findAppointment: async () => appointmentRecord(),
    updateAppointment: async () => appointmentRecord(),
    deleteAppointment: async () => true,
    findConflicts: async () => [],
    findSummaryByPatientIds: async () => new Map(),
    ...overrides,
  };
}

function settingsMock(): SettingsRepository {
  return {
    findNutritionistSettings: async () => ({
      formulaPadrao: "mifflin",
      fatoresAtividade: { ...DEFAULT_SETTINGS.fatoresAtividade },
      timezone: "UTC",
    }),
    findSettings: async () => ({ ...DEFAULT_SETTINGS, timezone: "UTC" }),
    updateSettings: async () => ({ ...DEFAULT_SETTINGS, timezone: "UTC" }),
  };
}

function notificacoesMock(
  overrides: Partial<NotificationRepository> = {}
): NotificationRepository & { criadas: NotificationCreateInput[] } {
  const criadas: NotificationCreateInput[] = [];
  const rows = [notificationRecord()];
  return {
    criadas,
    criarSeNaoExiste: async (input) => {
      criadas.push(input);
      return notificationRecord({
        tipo: input.tipo,
        titulo: input.titulo,
        mensagem: input.mensagem,
        link: input.link ?? null,
        agendamentoId: input.agendamentoId ?? null,
        pacienteId: input.pacienteId ?? null,
      });
    },
    list: async () => ({ items: rows, total: rows.length }),
    countUnread: async () => rows.filter((row) => !row.lida).length,
    markAsRead: async () => notificationRecord({ lida: true }),
    markAllAsRead: async () => 1,
    remove: async () => true,
    ...overrides,
  };
}

function buildService(
  deps: {
    sessions?: SessionRepository;
    notificacoes?: NotificationRepository;
    appointments?: AppointmentRepository;
    settings?: SettingsRepository;
  } = {}
) {
  return createNotificationService({
    sessions: deps.sessions ?? sessionsMock(OWNER_ID),
    notificacoes: deps.notificacoes ?? notificacoesMock(),
    appointments: deps.appointments ?? appointmentsMock(),
    settings: deps.settings ?? settingsMock(),
  });
}

describe("notificationService.list", () => {
  it("lista as notificações do nutricionista com a contagem de não lidas", async () => {
    const service = buildService();

    const result = await service.list(SESSION_ID, {
      page: 1,
      pageSize: 20,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.items).toHaveLength(1);
    expect(result.data.total).toBe(1);
    expect(result.data.naoLidas).toBe(1);
  });

  it("gera a notificação de consulta de amanhã na leitura (sem duplicar)", async () => {
    const notificacoes = notificacoesMock();
    const service = buildService({
      notificacoes,
      appointments: appointmentsMock({
        listAppointments: async () => [appointmentRecord()],
      }),
    });

    await service.list(SESSION_ID, { page: 1, pageSize: 20 });
    await service.list(SESSION_ID, { page: 1, pageSize: 20 });

    expect(notificacoes.criadas).toHaveLength(2);
    expect(notificacoes.criadas[0]!.tipo).toBe("consulta");
    expect(notificacoes.criadas[0]!.titulo).toBe(
      "Consulta amanhã com Maria Silva"
    );
    expect(notificacoes.criadas[0]!.chave).toBe(
      `consulta-amanha:22222222-2222-4222-8222-222222222222:${amanha()}`
    );
    expect(notificacoes.criadas[0]!.chave).toBe(notificacoes.criadas[1]!.chave);
  });

  it("gera retorno vencendo para consulta_de_retorno de amanhã", async () => {
    const notificacoes = notificacoesMock();
    const service = buildService({
      notificacoes,
      appointments: appointmentsMock({
        listAppointments: async () => [
          appointmentRecord({ tipoConsulta: "consulta_de_retorno" }),
        ],
      }),
    });

    await service.list(SESSION_ID, { page: 1, pageSize: 20 });

    expect(notificacoes.criadas).toHaveLength(1);
    expect(notificacoes.criadas[0]!.tipo).toBe("retorno");
    expect(notificacoes.criadas[0]!.titulo).toBe(
      "Retorno de Maria Silva amanhã"
    );
  });

  it("não gera derivadas para consultas canceladas ou concluídas", async () => {
    const notificacoes = notificacoesMock();
    const service = buildService({
      notificacoes,
      appointments: appointmentsMock({
        listAppointments: async () => [
          appointmentRecord({ status: "cancelada" }),
          appointmentRecord({
            id: "44444444-4444-4444-8444-444444444444",
            status: "concluida",
          }),
        ],
      }),
    });

    await service.list(SESSION_ID, { page: 1, pageSize: 20 });

    expect(notificacoes.criadas).toHaveLength(0);
  });

  it("retorna UNAUTHORIZED sem sessão válida", async () => {
    const service = buildService({ sessions: sessionsMock(null) });

    const result = await service.list(SESSION_ID, { page: 1, pageSize: 20 });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("notificationService.markAsRead", () => {
  it("marca uma notificação como lida", async () => {
    const service = buildService();

    const result = await service.markAsRead(
      SESSION_ID,
      "11111111-1111-4111-8111-111111111111"
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.lida).toBe(true);
  });

  it("retorna NOT_FOUND para notificação de outro nutricionista", async () => {
    const service = buildService({
      notificacoes: notificacoesMock({ markAsRead: async () => null }),
    });

    const result = await service.markAsRead(
      SESSION_ID,
      "11111111-1111-4111-8111-111111111111"
    );

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("notificationService.markAllAsRead", () => {
  it("marca todas como lidas e devolve quantas foram atualizadas", async () => {
    const service = buildService();

    const result = await service.markAllAsRead(SESSION_ID);

    expect(result).toEqual({ success: true, data: { atualizadas: 1 } });
  });
});

describe("notificationService.remove", () => {
  it("remove a notificação do nutricionista", async () => {
    const service = buildService();

    const result = await service.remove(
      SESSION_ID,
      "11111111-1111-4111-8111-111111111111"
    );

    expect(result).toEqual({ success: true });
  });
});

describe("notificationService.criar", () => {
  it("não lança quando a criação falha (best-effort)", async () => {
    const service = buildService({
      notificacoes: notificacoesMock({
        criarSeNaoExiste: async () => {
          throw new Error("banco fora do ar");
        },
      }),
    });

    await expect(
      service.criar({
        nutricionistaId: OWNER_ID,
        tipo: "falta",
        titulo: "Falta",
        mensagem: "Faltou.",
        chave: "falta:1",
      })
    ).resolves.toBeUndefined();
  });

  it("chama o repositório com a entrada recebida", async () => {
    const criar = vi.fn(async () => notificationRecord());
    const service = buildService({
      notificacoes: notificacoesMock({ criarSeNaoExiste: criar }),
    });

    await service.criar({
      nutricionistaId: OWNER_ID,
      tipo: "pagamento",
      titulo: "Pagamento pendente",
      mensagem: "Pendente.",
      chave: "pagamento:1",
    });

    expect(criar).toHaveBeenCalledTimes(1);
  });
});
