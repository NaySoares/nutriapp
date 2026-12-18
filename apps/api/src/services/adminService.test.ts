import argon2 from "argon2";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminService, calcularMetricasAdmin, calcularFinanceiroAdmin, calcularRelatorioPlataforma } from "./adminService.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  AdminUserRow,
  NutritionistRepository,
} from "../repositories/nutritionistRepository.js";
import type { AuditRecorder } from "./auditService.js";
import type { SubscriptionRepository, SubscriptionRow } from "../repositories/subscriptionRepository.js";
import type { ChargeRepository, ChargeRow } from "../repositories/chargeRepository.js";
import type { AdminPlatformRepository } from "../repositories/adminPlatformRepository.js";
import type {
  EmailBroadcastCreateInput,
  EmailBroadcastRepository,
} from "../repositories/emailBroadcastRepository.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const SESSION_ID = "session-id";

function adminRow(
  overrides: Partial<AdminUserRow> = {}
): AdminUserRow {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    nome: "Ana Souza",
    prefixoNome: null,
    email: "ana@example.com",
    crn: "CRN-3 12345",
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

function nutritionistsMock(
  overrides: Partial<NutritionistRepository> = {}
): NutritionistRepository {
  return {
    create: async () => ({
      id: "new-id",
      nome: "Novo",
      email: "novo@example.com",
    }),
    findNutritionistByEmail: async () => null,
    findSenhaHash: async () => null,
    updatePassword: async () => undefined,
    // M9: o serviço revalida o papel — o dono da sessão dos testes é admin.
    findProfile: async () => ({
      id: OWNER_ID,
      email: "admin@salgaapp.local",
      nome: "Admin",
      crn: null,
      logoPath: null,
      papel: "ADMINISTRADOR" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    updateProfile: async () => ({
      id: OWNER_ID,
      email: "admin@salgaapp.local",
      nome: "Admin",
      crn: null,
      logoPath: null,
      papel: "ADMINISTRADOR" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    updateLogoPath: async () => ({
      id: OWNER_ID,
      email: "admin@salgaapp.local",
      nome: "Admin",
      crn: null,
      logoPath: null,
      papel: "ADMINISTRADOR" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    listAllWithSubscription: async () => [],
    countAllWithSubscription: async () => 0,
    findAllWithSubscription: async () => [],
    findWithSubscription: async () => null,
    countAdmins: async () => 1,
    updatePapel: async (
      id: string,
      papel: "NUTRICIONISTA" | "ADMINISTRADOR"
    ) => adminRow({ id, papel }),
    bloquear: async (id: string, motivo: string) =>
      adminRow({
        id,
        bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
        bloqueioMotivo: motivo,
      }),
    desbloquear: async (id: string) => adminRow({ id }),
    ...overrides,
  } as unknown as NutritionistRepository;
}

function subscriptionsMock(
  overrides: Partial<SubscriptionRepository> = {}
): SubscriptionRepository {
  return {
    findAll: async () => [],
    findByNutritionistId: async () => null,
    findByAsaasSubscriptionId: async () => null,
    upsertByNutritionistId: async () => {
      throw new Error("upsert não mockado neste teste");
    },
    cancelar: async () => null,
    concederVip: async () => {
      throw new Error("concederVip não mockado neste teste");
    },
    ...overrides,
  } as unknown as SubscriptionRepository;
}

function cobrancasMock(
  overrides: Partial<ChargeRepository> = {}
): ChargeRepository {
  return {
    upsertByGatewayPaymentId: async () => {
      throw new Error("upsert não mockado neste teste");
    },
    findByGatewayPaymentId: async () => null,
    listByAssinaturaId: async () => [],
    findAll: async () => [],
    ...overrides,
  } as unknown as ChargeRepository;
}

function plataformaMock(
  overrides: Partial<AdminPlatformRepository> = {}
): AdminPlatformRepository {
  return {
    listPacientes: async () => [],
    listAgendamentos: async () => [],
    listMedicoes: async () => [],
    listPlanos: async () => [],
    ...overrides,
  } as unknown as AdminPlatformRepository;
}

function configuracoesSistemaMock(
  overrides: {
    senhaPadrao?: string | null;
    updateSenhaPadrao?: (senha: string) => Promise<string>;
  } = {}
) {
  let senhaPadrao =
    "senhaPadrao" in overrides
      ? (overrides.senhaPadrao ?? null)
      : "senha-padrao-123";
  return {
    getSenhaPadrao: async () => senhaPadrao,
    updateSenhaPadrao: overrides.updateSenhaPadrao ?? (async (senha: string) => {
      senhaPadrao = senha;
      return senhaPadrao;
    }),
  };
}

function broadcastsEmailMock(
  overrides: Partial<EmailBroadcastRepository> = {}
): EmailBroadcastRepository {
  return {
    criar: async (input: EmailBroadcastCreateInput) => ({
      id: "00000000-0000-4000-8000-000000000201",
      remetenteId: input.remetenteId,
      remetenteNome: "Admin",
      assunto: input.assunto,
      texto: input.texto,
      totalDestinatarios: input.totalDestinatarios,
      enviados: input.enviados,
      falhas: input.falhas,
      status: input.status,
      destinatarios: input.destinatarios.map((destinatario) => ({
        nutricionistaId: destinatario.nutricionistaId,
        nome: "Nutricionista",
        email: destinatario.email,
      })),
      criadoEm: new Date("2026-12-13T10:00:00.000Z").toISOString(),
    }),
    listar: async () => ({ items: [], total: 0 }),
    ...overrides,
  } as unknown as EmailBroadcastRepository;
}

describe("adminService.listUsers", () => {
  it("devolve usuários mapeados com paginação", async () => {
    const rows = [
      adminRow({
        assinatura: {
          planoId: "unico",
          status: "ativa",
          currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      }),
      adminRow({
        id: "00000000-0000-4000-8000-000000000102",
        nome: "Bruno",
        email: "bruno@example.com",
        papel: "ADMINISTRADOR",
        assinatura: null,
      }),
    ];
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        listAllWithSubscription: async () => rows,
        countAllWithSubscription: async () => 2,
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.listUsers(SESSION_ID, {
      page: 1,
      pageSize: 20,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuarios.total).toBe(2);
    expect(result.data.usuarios.items[0]).toEqual({
      id: rows[0]!.id,
      nome: "Ana Souza",
      email: "ana@example.com",
      crn: "CRN-3 12345",
      papel: "NUTRICIONISTA",
      criadoEm: "2026-12-01T10:00:00.000Z",
      planoId: "unico",
      planoNome: "Único",
      statusPagamento: "ativa",
      bloqueado: false,
      bloqueioMotivo: null,
      cancelamentoMotivo: null,
      deveTrocarSenha: false,
    });
    expect(result.data.usuarios.items[1]!.statusPagamento).toBe("sem_plano");
    expect(result.data.usuarios.items[1]!.planoId).toBeNull();
  });

  it("repassa os filtros ao repositório", async () => {
    const listAll = vi.fn(async () => []);
    const countAll = vi.fn(async () => 0);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        listAllWithSubscription: listAll,
        countAllWithSubscription: countAll,
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    await service.listUsers(SESSION_ID, {
      page: 2,
      pageSize: 10,
      busca: "ana",
      statusPagamento: "inadimplente",
      papel: "NUTRICIONISTA",
    });

    expect(listAll).toHaveBeenCalledWith(
      { busca: "ana", statusPagamento: "inadimplente", papel: "NUTRICIONISTA" },
      10,
      10
    );
    expect(countAll).toHaveBeenCalledWith({
      busca: "ana",
      statusPagamento: "inadimplente",
      papel: "NUTRICIONISTA",
    });
  });

  it("recusa sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.listUsers(SESSION_ID, {
      page: 1,
      pageSize: 20,
    });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService.updateRole", () => {
  function setup(overrides: Partial<NutritionistRepository> = {}) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit,
    });
    return { service, record };
  }

  it("concede administrador e registra na auditoria", async () => {
    const target = adminRow();
    const updatePapel = vi.fn(async (_id: string, papel: "NUTRICIONISTA" | "ADMINISTRADOR") =>
      adminRow({ papel })
    );
    const { service, record } = setup({
      findWithSubscription: async () => target,
      updatePapel,
    });

    const result = await service.updateRole(SESSION_ID, target.id, {
      papel: "ADMINISTRADOR",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.papel).toBe("ADMINISTRADOR");
    expect(updatePapel).toHaveBeenCalledWith(target.id, "ADMINISTRADOR");
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PAPEL_ALTERADO",
      entidade: "nutricionista",
      entidadeId: target.id,
      detalhes: "Ana Souza: Nutricionista → Administrador",
    });
  });

  it("revoga administrador quando há outro admin", async () => {
    const target = adminRow({ papel: "ADMINISTRADOR" });
    const { service } = setup({
      findWithSubscription: async () => target,
      countAdmins: async () => 2,
      updatePapel: async (_id, papel) => adminRow({ papel }),
    });

    const result = await service.updateRole(SESSION_ID, target.id, {
      papel: "NUTRICIONISTA",
    });

    expect(result.success).toBe(true);
  });

  it("recusa alterar o próprio papel", async () => {
    const target = adminRow({ id: OWNER_ID, papel: "ADMINISTRADOR" });
    const { service, record } = setup({
      findWithSubscription: async () => target,
    });

    const result = await service.updateRole(SESSION_ID, OWNER_ID, {
      papel: "NUTRICIONISTA",
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Você não pode alterar o próprio papel.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa papel igual ao atual", async () => {
    const target = adminRow();
    const { service } = setup({
      findWithSubscription: async () => target,
    });

    const result = await service.updateRole(SESSION_ID, target.id, {
      papel: "NUTRICIONISTA",
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
  });

  it("recusa remover o último administrador", async () => {
    const target = adminRow({ papel: "ADMINISTRADOR" });
    const { service, record } = setup({
      findWithSubscription: async () => target,
      countAdmins: async () => 1,
    });

    const result = await service.updateRole(SESSION_ID, target.id, {
      papel: "NUTRICIONISTA",
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Não é possível remover o último administrador do sistema.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("responde NOT_FOUND para usuário inexistente", async () => {
    const { service } = setup({
      findWithSubscription: async () => null,
    });

    const result = await service.updateRole(
      SESSION_ID,
      "00000000-0000-4000-8000-000000000199",
      { papel: "ADMINISTRADOR" }
    );

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });

  it("recusa sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.updateRole(SESSION_ID, "any-id", {
      papel: "ADMINISTRADOR",
    });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService persona", () => {
  const ALVO_ID = "00000000-0000-4000-8000-000000000101";

  function setup(overrides: Partial<NutritionistRepository> = {}) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit,
    });
    return { service, record };
  }

  it("iniciarPersona devolve o alvo e registra PERSONA_INICIADA com o admin como ator", async () => {
    const target = adminRow({ id: ALVO_ID });
    const { service, record } = setup({
      findWithSubscription: async () => target,
    });

    const result = await service.iniciarPersona(SESSION_ID, ALVO_ID);

    expect(result).toEqual({
      success: true,
      data: {
        persona: {
          nutricionistaId: ALVO_ID,
          nome: "Ana Souza",
          email: "ana@example.com",
        },
      },
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PERSONA_INICIADA",
      entidade: "nutricionista",
      entidadeId: ALVO_ID,
      detalhes: "Modo persona iniciado em nome de Ana Souza (ana@example.com)",
    });
  });

  it("encerrarPersona registra PERSONA_ENCERRADA com o admin como ator", async () => {
    const target = adminRow({ id: ALVO_ID });
    const { service, record } = setup({
      findWithSubscription: async () => target,
    });

    const result = await service.encerrarPersona(SESSION_ID, ALVO_ID);

    expect(result.success).toBe(true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "PERSONA_ENCERRADA",
      entidade: "nutricionista",
      entidadeId: ALVO_ID,
      detalhes: "Modo persona encerrado (em nome de Ana Souza, ana@example.com)",
    });
  });

  it.each(["iniciarPersona", "encerrarPersona"] as const)(
    "%s responde NOT_FOUND para alvo inexistente",
    async (metodo) => {
      const { service, record } = setup({
        findWithSubscription: async () => null,
      });

      const result = await service[metodo](SESSION_ID, ALVO_ID);

      expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
      expect(record).not.toHaveBeenCalled();
    }
  );

  it.each(["iniciarPersona", "encerrarPersona"] as const)(
    "%s recusa agir como si mesmo",
    async (metodo) => {
      const { service, record } = setup({
        findWithSubscription: async () => adminRow({ id: OWNER_ID }),
      });

      const result = await service[metodo](SESSION_ID, OWNER_ID);

      expect(result).toEqual({
        success: false,
        reason: "INVALID_INPUT",
        mensagem: "Você não pode entrar no modo persona como você mesmo.",
      });
      expect(record).not.toHaveBeenCalled();
    }
  );

  it.each(["iniciarPersona", "encerrarPersona"] as const)(
    "%s recusa alvo administrador",
    async (metodo) => {
      const { service, record } = setup({
        findWithSubscription: async () =>
          adminRow({ id: ALVO_ID, papel: "ADMINISTRADOR" }),
      });

      const result = await service[metodo](SESSION_ID, ALVO_ID);

      expect(result).toEqual({
        success: false,
        reason: "INVALID_INPUT",
        mensagem: "O modo persona só pode ser usado em nome de um nutricionista.",
      });
      expect(record).not.toHaveBeenCalled();
    }
  );

  it.each(["iniciarPersona", "encerrarPersona"] as const)(
    "%s responde UNAUTHORIZED sem sessão",
    async (metodo) => {
      const service = createAdminService({
        sessions: sessionsMock(null),
        nutritionists: nutritionistsMock(),
        subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
        configuracoesSistema: configuracoesSistemaMock(),
        broadcastsEmail: broadcastsEmailMock(),
        audit: { record: async () => undefined },
      });

      const result = await service[metodo](SESSION_ID, ALVO_ID);

      expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
    }
  );
});

describe("calcularMetricasAdmin", () => {
  it("agrega totais, inadimplentes, planos, status e cancelamentos", () => {
    const rows = [
      adminRow({
        assinatura: {
          planoId: "unico",
          status: "ativa",
          currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      }),
      adminRow({
        id: "00000000-0000-4000-8000-000000000102",
        nome: "Bruno",
        email: "bruno@example.com",
        criadoEm: new Date("2026-12-05T10:00:00.000Z"),
        atualizadoEm: new Date("2026-12-05T10:00:00.000Z"),
        assinatura: {
          planoId: "unico",
          status: "inadimplente",
          currentPeriodEnd: new Date("2026-12-20T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      }),
      adminRow({
        id: "00000000-0000-4000-8000-000000000103",
        nome: "Carla",
        email: "carla@example.com",
        criadoEm: new Date("2026-11-20T10:00:00.000Z"),
        atualizadoEm: new Date("2026-12-03T10:00:00.000Z"),
        assinatura: {
          planoId: "unico",
          status: "cancelada",
          currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      }),
      adminRow({
        id: "00000000-0000-4000-8000-000000000104",
        nome: "Diego",
        email: "diego@example.com",
        assinatura: null,
      }),
    ];

    const metricas = calcularMetricasAdmin(
      rows,
      new Date("2026-12-09T12:00:00.000Z")
    );

    expect(metricas.totalUsuarios).toBe(4);
    expect(metricas.usuariosAtivos).toBe(1);
    expect(metricas.novosNoMes).toBe(3);
    expect(metricas.inadimplentes.total).toBe(1);
    expect(metricas.inadimplentes.usuarios[0]).toEqual({
      id: rows[1]!.id,
      nome: "Bruno",
      email: "bruno@example.com",
      planoNome: "Único",
      renovacaoEm: "2026-12-20T00:00:00.000Z",
    });
    expect(metricas.porPlano).toEqual([
      { planoId: "unico", planoNome: "Único", total: 3 },
    ]);
    expect(metricas.porStatus).toEqual([
      { status: "sem_plano", total: 1 },
      { status: "ativa", total: 1 },
      { status: "inadimplente", total: 1 },
      { status: "cancelada", total: 1 },
      { status: "teste", total: 0 },
      { status: "vip", total: 0 },
    ]);
    expect(metricas.canceladosRecentes).toEqual([
      {
        id: rows[2]!.id,
        nome: "Carla",
        email: "carla@example.com",
        planoNome: "Único",
        atualizadoEm: "2026-12-03T10:00:00.000Z",
      },
    ]);
  });

  it("compõe o prefixo Dr./Dra. no nome exibido, sem duplicar o já escrito", () => {
    const assinatura = (status: "inadimplente" | "cancelada") => ({
      planoId: "unico",
      status,
      currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      cancelamentoMotivo: null,
      trialInicioEm: null,
      trialFimEm: null,
    });
    const metricas = calcularMetricasAdmin(
      [
        adminRow({
          nome: "Bruno",
          prefixoNome: "dr",
          email: "bruno@example.com",
          assinatura: assinatura("inadimplente"),
        }),
        adminRow({
          id: "00000000-0000-4000-8000-000000000103",
          nome: "Dra. Carla",
          prefixoNome: "dra",
          email: "carla@example.com",
          assinatura: assinatura("cancelada"),
        }),
      ],
      new Date("2026-12-09T12:00:00.000Z")
    );

    expect(metricas.inadimplentes.usuarios[0]?.nome).toBe("Dr. Bruno");
    expect(metricas.canceladosRecentes[0]?.nome).toBe("Dra. Carla");
  });

  it("conta o VIP como ativo e o teste expirado como sem plano", () => {
    const rows = [
      adminRow({
        id: "00000000-0000-4000-8000-000000000101",
        assinatura: {
          planoId: "unico",
          status: "vip",
          currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      }),
      adminRow({
        id: "00000000-0000-4000-8000-000000000102",
        nome: "Bruno",
        email: "bruno@example.com",
        assinatura: {
          planoId: "unico",
          status: "teste",
          currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: new Date("2026-11-20T00:00:00.000Z"),
          trialFimEm: new Date("2026-12-05T00:00:00.000Z"),
        },
      }),
      adminRow({
        id: "00000000-0000-4000-8000-000000000103",
        nome: "Carla",
        email: "carla@example.com",
        assinatura: {
          planoId: "unico",
          status: "teste",
          currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: new Date("2026-12-01T00:00:00.000Z"),
          trialFimEm: new Date("2026-12-16T00:00:00.000Z"),
        },
      }),
    ];

    const metricas = calcularMetricasAdmin(
      rows,
      new Date("2026-12-09T12:00:00.000Z"),
    );

    expect(metricas.usuariosAtivos).toBe(2);
    expect(metricas.porStatus).toEqual([
      { status: "sem_plano", total: 1 },
      { status: "ativa", total: 0 },
      { status: "inadimplente", total: 0 },
      { status: "cancelada", total: 0 },
      { status: "teste", total: 1 },
      { status: "vip", total: 1 },
    ]);
  });

  it("limita os cancelamentos recentes a 5, do mais recente ao mais antigo", () => {
    const rows = Array.from({ length: 7 }, (_, index) =>
      adminRow({
        id: `00000000-0000-4000-8000-00000000020${index}`,
        nome: `Usuário ${index}`,
        email: `usuario${index}@example.com`,
        atualizadoEm: new Date(`2026-12-0${index + 1}T10:00:00.000Z`),
        assinatura: {
          planoId: "unico",
          status: "cancelada",
          currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      })
    );

    const metricas = calcularMetricasAdmin(
      rows,
      new Date("2026-12-09T12:00:00.000Z")
    );

    expect(metricas.canceladosRecentes).toHaveLength(5);
    expect(metricas.canceladosRecentes[0]!.nome).toBe("Usuário 6");
    expect(metricas.canceladosRecentes[4]!.nome).toBe("Usuário 2");
  });
});

describe("adminService.metrics", () => {
  it("devolve as métricas agregadas", async () => {
    const rows = [
      adminRow({
        assinatura: {
          planoId: "unico",
          status: "ativa",
          currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
          cancelamentoMotivo: null,
          trialInicioEm: null,
          trialFimEm: null,
        },
      }),
    ];
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findAllWithSubscription: async () => rows,
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.metrics(SESSION_ID);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.metricas.totalUsuarios).toBe(1);
    expect(result.data.metricas.usuariosAtivos).toBe(1);
  });

  it("recusa sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.metrics(SESSION_ID);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService.cancelarAssinatura", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const MOTIVO = "Inadimplência reiterada.";

  function setup(
    overrides: Partial<NutritionistRepository> = {},
    extras: {
      gateway?: { configured: boolean; cancelSubscription: (input: { subscriptionId: string }) => Promise<void> };
      subscriptions?: Partial<SubscriptionRepository>;
    } = {},
    emailsAssinatura?: {
      notificarAssinaturaCancelada: ReturnType<typeof vi.fn>;
    },
  ) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const cancelar = vi.fn(async () => null);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock({ cancelar, ...extras.subscriptions }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit,
      gateway: extras.gateway,
      emailsAssinatura,
    });
    return { service, record, cancelar };
  }

  function alvoComAssinatura(
    overrides: Partial<AdminUserRow> = {}
  ): AdminUserRow {
    return adminRow({
      id: TARGET_ID,
      assinatura: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
      ...overrides,
    });
  }

  it("cancela a assinatura e registra ASSINATURA_CANCELADA com o motivo", async () => {
    const alvo = alvoComAssinatura();
    const cancelado = alvoComAssinatura({
      assinatura: {
        planoId: "unico",
        status: "cancelada",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: MOTIVO,
        trialInicioEm: null,
        trialFimEm: null,
      },
    });
    const { service, record, cancelar } = setup({
      findWithSubscription: vi
        .fn()
        .mockResolvedValueOnce(alvo)
        .mockResolvedValueOnce(cancelado),
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.statusPagamento).toBe("cancelada");
    expect(result.data.usuario.cancelamentoMotivo).toBe(MOTIVO);
    expect(cancelar).toHaveBeenCalledWith(TARGET_ID, MOTIVO);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "ASSINATURA_CANCELADA",
      entidade: "nutricionista",
      entidadeId: TARGET_ID,
      detalhes: `Assinatura cancelada. Motivo: ${MOTIVO}`,
    });
  });

  it("avisa o cancelamento por e-mail, sem o motivo interno", async () => {
    const alvo = alvoComAssinatura();
    const notificarAssinaturaCancelada = vi.fn<
      (dados: {
        nutricionistaId: string;
        chave: string;
        periodoPagoAte: Date | null;
        vip: boolean;
      }) => Promise<void>
    >(async () => undefined);
    const { service } = setup(
      {
        findWithSubscription: vi
          .fn()
          .mockResolvedValueOnce(alvo)
          .mockResolvedValueOnce(alvo),
      },
      {},
      { notificarAssinaturaCancelada },
    );

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    expect(notificarAssinaturaCancelada).toHaveBeenCalledTimes(1);
    const aviso = notificarAssinaturaCancelada.mock.calls[0]![0];
    expect(aviso.nutricionistaId).toBe(TARGET_ID);
    expect(aviso.chave).toMatch(/^assinatura-cancelada:admin:/);
    // Cancelamento pelo admin é imediato: sem promessa de período.
    expect(aviso.periodoPagoAte).toBeNull();
    expect(aviso.vip).toBe(false);
    expect(JSON.stringify(aviso)).not.toContain(MOTIVO);
  });

  it("falha no e-mail de cancelamento não derruba a ação do admin", async () => {
    const alvo = alvoComAssinatura();
    const notificarAssinaturaCancelada = vi.fn(async () => {
      throw new Error("SES fora do ar");
    });
    const { service } = setup(
      {
        findWithSubscription: vi
          .fn()
          .mockResolvedValueOnce(alvo)
          .mockResolvedValueOnce(alvo),
      },
      {},
      { notificarAssinaturaCancelada },
    );

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
  });

  it("recusa cancelar quando o usuário não tem assinatura", async () => {
    const { service, record, cancelar } = setup({
      findWithSubscription: async () => adminRow({ id: TARGET_ID }),
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Este usuário não possui assinatura para cancelar.",
    });
    expect(cancelar).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa cancelar uma assinatura já cancelada", async () => {
    const { service, record, cancelar } = setup({
      findWithSubscription: async () =>
        alvoComAssinatura({
          assinatura: {
            planoId: "unico",
            status: "cancelada",
            currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
            cancelamentoMotivo: MOTIVO,
            trialInicioEm: null,
            trialFimEm: null,
          },
        }),
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "A assinatura deste usuário já está cancelada.",
    });
    expect(cancelar).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa cancelar a própria assinatura", async () => {
    const { service, record, cancelar } = setup({
      findWithSubscription: async () =>
        alvoComAssinatura({ id: OWNER_ID }),
    });

    const result = await service.cancelarAssinatura(SESSION_ID, OWNER_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Você não pode cancelar a própria assinatura.",
    });
    expect(cancelar).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("responde NOT_FOUND para usuário inexistente", async () => {
    const { service, record } = setup({
      findWithSubscription: async () => null,
    });

    const result = await service.cancelarAssinatura(
      SESSION_ID,
      "00000000-0000-4000-8000-000000000199",
      { observacoes: MOTIVO }
    );

    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService — dinheiro no gateway (cancelar e VIP)", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const MOTIVO = "Pedido do usuário.";

  function assinaturaPagaRow(): SubscriptionRow {
    return {
      id: "assinatura-1",
      nutricionistaId: TARGET_ID,
      asaasCustomerId: "cus_123",
      asaasSubscriptionId: "sub_123",
      planoId: "unico",
      status: "inadimplente",
      currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      cancelAtPeriodEnd: false,
      cancelamentoMotivo: null,
      trialInicioEm: null,
      trialFimEm: null,
      proximaFormaPagamento: "pix",
      criadoEm: new Date("2026-12-01T10:00:00.000Z"),
      atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    };
  }

  function alvo(status: "inadimplente" | "cancelada" | "vip"): AdminUserRow {
    return adminRow({
      id: TARGET_ID,
      assinatura: {
        planoId: "unico",
        status,
        currentPeriodEnd:
          status === "vip" ? null : new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    });
  }

  it("cancelar com cobrança aberta cancela antes no Asaas e só então no sistema", async () => {
    const ordem: string[] = [];
    const cancelSubscription = vi.fn(async () => {
      ordem.push("gateway");
    });
    const cancelar = vi.fn(async () => {
      ordem.push("local");
      return null;
    });
    const record = vi.fn(async () => undefined);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findWithSubscription: vi
          .fn()
          .mockResolvedValueOnce(alvo("inadimplente"))
          .mockResolvedValueOnce(alvo("cancelada")),
      }),
      subscriptions: subscriptionsMock({
        cancelar,
        findByNutritionistId: async () => assinaturaPagaRow(),
      }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record },
      gateway: { configured: true, cancelSubscription },
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    expect(cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
    });
    expect(ordem).toEqual(["gateway", "local"]);
  });

  it("se o Asaas falhar, cancelar não altera nada e avisa o admin", async () => {
    const cancelar = vi.fn(async () => null);
    const record = vi.fn(async () => undefined);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findWithSubscription: async () => alvo("inadimplente"),
      }),
      subscriptions: subscriptionsMock({
        cancelar,
        findByNutritionistId: async () => assinaturaPagaRow(),
      }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record },
      gateway: {
        configured: true,
        cancelSubscription: async () => {
          throw new Error("Pagamento: erro interno XYZ");
        },
      },
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(result.mensagem).not.toContain("XYZ");
    expect(cancelar).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("conceder VIP sobre assinatura paga cancela a cobrança no Asaas e desfaz o vínculo", async () => {
    const cancelSubscription = vi.fn(async () => {});
    const concederVip = vi.fn(
      async () =>
        null as unknown as import("../repositories/subscriptionRepository.js").SubscriptionRow,
    );
    const record = vi.fn(async () => undefined);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findWithSubscription: vi
          .fn()
          .mockResolvedValueOnce(alvo("inadimplente"))
          .mockResolvedValueOnce(alvo("vip")),
      }),
      subscriptions: subscriptionsMock({
        concederVip,
        findByNutritionistId: async () => assinaturaPagaRow(),
      }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record },
      gateway: { configured: true, cancelSubscription },
    });

    const result = await service.concederVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    expect(cancelSubscription).toHaveBeenCalledWith({
      subscriptionId: "sub_123",
    });
    // true = vínculo com o gateway desfeito (cobrança cancelada lá).
    expect(concederVip).toHaveBeenCalledWith(TARGET_ID, true);
  });

  it("se o Asaas falhar, conceder VIP não acontece e a cobrança atual continua", async () => {
    const concederVip = vi.fn(
      async () =>
        null as unknown as import("../repositories/subscriptionRepository.js").SubscriptionRow,
    );
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findWithSubscription: async () => alvo("inadimplente"),
      }),
      subscriptions: subscriptionsMock({
        concederVip,
        findByNutritionistId: async () => assinaturaPagaRow(),
      }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
      gateway: {
        configured: true,
        cancelSubscription: async () => {
          throw new Error("rede fora");
        },
      },
    });

    const result = await service.concederVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("GATEWAY_ERRO");
    expect(concederVip).not.toHaveBeenCalled();
  });
});

describe("adminService.concederVip e revogarVip", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const MOTIVO = "Parceira do lançamento.";

  function setup(
    overrides: Partial<NutritionistRepository> = {},
    extras: {
      gateway?: { configured: boolean; cancelSubscription: (input: { subscriptionId: string }) => Promise<void> };
      subscriptions?: Partial<SubscriptionRepository>;
    } = {},
    emailsAssinatura?: {
      notificarAssinaturaCancelada: ReturnType<typeof vi.fn>;
    },
  ) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const concederVip = vi.fn(
      async () => null as unknown as import("../repositories/subscriptionRepository.js").SubscriptionRow,
    );
    const cancelar = vi.fn(async () => null);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock({
        concederVip,
        cancelar,
        ...extras.subscriptions,
      }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit,
      gateway: extras.gateway,
      emailsAssinatura,
    });
    return { service, record, concederVip, cancelar };
  }

  function alvoVip(): AdminUserRow {
    return adminRow({
      id: TARGET_ID,
      assinatura: {
        planoId: "unico",
        status: "vip",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    });
  }

  it("concede o VIP e registra VIP_CONCEDIDO com o nome e o motivo", async () => {
    const alvo = adminRow({ id: TARGET_ID });
    const vip = alvoVip();
    const { service, record, concederVip } = setup({
      findWithSubscription: vi
        .fn()
        .mockResolvedValueOnce(alvo)
        .mockResolvedValueOnce(vip),
    });

    const result = await service.concederVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.statusPagamento).toBe("vip");
    expect(concederVip).toHaveBeenCalledWith(TARGET_ID, true);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "VIP_CONCEDIDO",
      entidade: "nutricionista",
      entidadeId: TARGET_ID,
      detalhes: `Assinatura VIP concedida a Ana Souza. Motivo: ${MOTIVO}`,
    });
  });

  it("recusa conceder VIP a quem já tem VIP", async () => {
    const { service, record, concederVip } = setup({
      findWithSubscription: async () => alvoVip(),
    });

    const result = await service.concederVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Este usuário já tem assinatura VIP.",
    });
    expect(concederVip).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa conceder VIP a si mesmo", async () => {
    const { service, record, concederVip } = setup({
      findWithSubscription: async () => adminRow({ id: OWNER_ID }),
    });

    const result = await service.concederVip(SESSION_ID, OWNER_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Você não pode conceder VIP a si mesmo.",
    });
    expect(concederVip).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("revoga o VIP, marca cancelada e registra VIP_REVOGADO", async () => {
    const vip = alvoVip();
    const cancelado = adminRow({
      id: TARGET_ID,
      assinatura: {
        planoId: "unico",
        status: "cancelada",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: MOTIVO,
        trialInicioEm: null,
        trialFimEm: null,
      },
    });
    const { service, record, cancelar } = setup({
      findWithSubscription: vi
        .fn()
        .mockResolvedValueOnce(vip)
        .mockResolvedValueOnce(cancelado),
    });

    const result = await service.revogarVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.statusPagamento).toBe("cancelada");
    expect(cancelar).toHaveBeenCalledWith(TARGET_ID, MOTIVO);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "VIP_REVOGADO",
      entidade: "nutricionista",
      entidadeId: TARGET_ID,
      detalhes: `Assinatura VIP revogada de Ana Souza. Motivo: ${MOTIVO}`,
    });
  });

  it("avisa a revogação do VIP por e-mail", async () => {
    const vip = alvoVip();
    const notificarAssinaturaCancelada = vi.fn<
      (dados: {
        nutricionistaId: string;
        chave: string;
        periodoPagoAte: Date | null;
        vip: boolean;
      }) => Promise<void>
    >(async () => undefined);
    const { service } = setup(
      {
        findWithSubscription: vi
          .fn()
          .mockResolvedValueOnce(vip)
          .mockResolvedValueOnce(vip),
      },
      {},
      { notificarAssinaturaCancelada },
    );

    const result = await service.revogarVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result.success).toBe(true);
    expect(notificarAssinaturaCancelada).toHaveBeenCalledTimes(1);
    const aviso = notificarAssinaturaCancelada.mock.calls[0]![0];
    expect(aviso.vip).toBe(true);
    expect(aviso.periodoPagoAte).toBeNull();
  });

  it("recusa revogar VIP de quem não tem VIP", async () => {
    const { service, record, cancelar } = setup({
      findWithSubscription: async () => adminRow({ id: TARGET_ID }),
    });

    const result = await service.revogarVip(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Este usuário não tem assinatura VIP para revogar.",
    });
    expect(cancelar).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });
});

describe("adminService.bloquearUsuario e desbloquearUsuario", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const MOTIVO = "Uso indevido da conta.";

  function setup(overrides: Partial<NutritionistRepository> = {}) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const revokeSessions = vi.fn(async () => 2);
    const sessions = { ...sessionsMock(OWNER_ID), revokeSessions };
    const service = createAdminService({
      sessions,
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit,
    });
    return { service, record, revokeSessions };
  }

  it("bloqueia, revoga as sessões e registra USUARIO_BLOQUEADO com o nome e o motivo", async () => {
    const { service, record, revokeSessions } = setup({
      findWithSubscription: async () => adminRow({ id: TARGET_ID }),
    });

    const result = await service.bloquearUsuario(
      SESSION_ID,
      TARGET_ID,
      { observacoes: MOTIVO }
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.bloqueado).toBe(true);
    expect(result.data.usuario.bloqueioMotivo).toBe(MOTIVO);
    expect(revokeSessions).toHaveBeenCalledWith(TARGET_ID);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "USUARIO_BLOQUEADO",
      entidade: "nutricionista",
      entidadeId: TARGET_ID,
      detalhes: `Usuário bloqueado: Ana Souza. Motivo: ${MOTIVO}`,
    });
  });

  it("recusa bloquear um usuário já bloqueado", async () => {
    const { service, record, revokeSessions } = setup({
      findWithSubscription: async () =>
        adminRow({
          id: TARGET_ID,
          bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
          bloqueioMotivo: MOTIVO,
        }),
    });

    const result = await service.bloquearUsuario(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Este usuário já está bloqueado.",
    });
    expect(revokeSessions).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa bloquear a si mesmo", async () => {
    const { service, record } = setup({
      findWithSubscription: async () => adminRow({ id: OWNER_ID }),
    });

    const result = await service.bloquearUsuario(SESSION_ID, OWNER_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Você não pode bloquear a si mesmo.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("recusa bloquear o último administrador", async () => {
    const { service, record } = setup({
      findWithSubscription: async () =>
        adminRow({ id: TARGET_ID, papel: "ADMINISTRADOR" }),
      countAdmins: async () => 1,
    });

    const result = await service.bloquearUsuario(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Não é possível bloquear o último administrador do sistema.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("desbloqueia e registra USUARIO_DESBLOQUEADO com o motivo", async () => {
    const { service, record } = setup({
      findWithSubscription: async () =>
        adminRow({
          id: TARGET_ID,
          bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
          bloqueioMotivo: MOTIVO,
        }),
    });

    const result = await service.desbloquearUsuario(SESSION_ID, TARGET_ID, {
      observacoes: "Regularizado.",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.bloqueado).toBe(false);
    expect(result.data.usuario.bloqueioMotivo).toBeNull();
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "USUARIO_DESBLOQUEADO",
      entidade: "nutricionista",
      entidadeId: TARGET_ID,
      detalhes: "Usuário desbloqueado. Motivo: Regularizado.",
    });
  });

  it("recusa desbloquear um usuário que não está bloqueado", async () => {
    const { service, record } = setup({
      findWithSubscription: async () => adminRow({ id: TARGET_ID }),
    });

    const result = await service.desbloquearUsuario(SESSION_ID, TARGET_ID, {
      observacoes: "Regularizado.",
    });

    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Este usuário não está bloqueado.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("cancelar e bloquear são independentes: cancelar não bloqueia e bloquear não cancela", async () => {
    const alvo = adminRow({
      id: TARGET_ID,
      assinatura: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    });
    const cancelado = adminRow({
      id: TARGET_ID,
      assinatura: {
        planoId: "unico",
        status: "cancelada",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: MOTIVO,
        trialInicioEm: null,
        trialFimEm: null,
      },
    });
    const serviceCancelar = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findWithSubscription: vi
          .fn()
          .mockResolvedValueOnce(alvo)
          .mockResolvedValueOnce(cancelado),
      }),
      subscriptions: subscriptionsMock({ cancelar: async () => null }),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const canceladoResult = await serviceCancelar.cancelarAssinatura(
      SESSION_ID,
      TARGET_ID,
      { observacoes: MOTIVO }
    );
    expect(canceladoResult.success).toBe(true);
    if (!canceladoResult.success) return;
    expect(canceladoResult.data.usuario.bloqueado).toBe(false);
    expect(canceladoResult.data.usuario.statusPagamento).toBe("cancelada");

    const { service: serviceBloquear } = setup({
      findWithSubscription: async () => alvo,
      bloquear: async (_id: string, motivo: string) =>
        adminRow({
          ...alvo,
          bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
          bloqueioMotivo: motivo,
        }),
    });
    const bloqueadoResult = await serviceBloquear.bloquearUsuario(
      SESSION_ID,
      TARGET_ID,
      { observacoes: MOTIVO }
    );
    expect(bloqueadoResult.success).toBe(true);
    if (!bloqueadoResult.success) return;
    expect(bloqueadoResult.data.usuario.bloqueado).toBe(true);
    expect(bloqueadoResult.data.usuario.statusPagamento).toBe("ativa");
  });
});

describe("adminService senha padrão", () => {
  function setup(senhaPadrao: string | null = "senha-padrao-123") {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const configuracoes = configuracoesSistemaMock({ senhaPadrao });
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoes,
      broadcastsEmail: broadcastsEmailMock(),
      audit,
    });
    return { service, record, configuracoes };
  }

  it("devolve a senha padrão atual", async () => {
    const { service } = setup("minha-senha-padrao");
    const result = await service.getSenhaPadrao(SESSION_ID);
    expect(result).toEqual({
      success: true,
      data: { senhaPadrao: "minha-senha-padrao" },
    });
  });

  it("devolve null sem senha padrão definida", async () => {
    const { service } = setup(null);
    const result = await service.getSenhaPadrao(SESSION_ID);
    expect(result).toEqual({
      success: true,
      data: { senhaPadrao: null },
    });
  });

  it("responde UNAUTHORIZED sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });
    await expect(service.getSenhaPadrao(SESSION_ID)).resolves.toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
    await expect(
      service.atualizarSenhaPadrao(SESSION_ID, {
        senhaPadrao: "nova-senha-padrao",
      })
    ).resolves.toEqual({ success: false, reason: "UNAUTHORIZED" });
  });

  it("altera a senha padrão e registra SENHA_PADRAO_ALTERADA", async () => {
    const { service, record } = setup("senha-padrao-123");
    const result = await service.atualizarSenhaPadrao(SESSION_ID, {
      senhaPadrao: "outra-senha-padrao",
    });
    expect(result).toEqual({
      success: true,
      data: { senhaPadrao: "outra-senha-padrao" },
    });
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "SENHA_PADRAO_ALTERADA",
      entidade: "configuracoes",
      entidadeId: null,
      detalhes: "Senha padrão do reset alterada.",
    });
    await expect(service.getSenhaPadrao(SESSION_ID)).resolves.toEqual({
      success: true,
      data: { senhaPadrao: "outra-senha-padrao" },
    });
  });
});

describe("adminService.resetarSenha", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const SENHA_PADRAO = "senha-padrao-123";

  function setup(overrides: {
    senhaPadrao?: string | null;
    alvo?: ReturnType<typeof adminRow> | null;
  } = {}) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const revokeSessions = vi.fn(async () => 2);
    const sessions = { ...sessionsMock(OWNER_ID), revokeSessions };
    const resetPasswordToDefault = vi.fn<
      (id: string, senhaHash: string) => Promise<AdminUserRow>
    >(
      async (id: string) =>
        adminRow({
          id,
          deveTrocarSenhaEm: new Date("2026-12-11T10:00:00.000Z"),
          deletadoEm: null,
          ultimoLoginEm: null,
          restauradaEm: null,
        })
    );
    const service = createAdminService({
      sessions,
      nutritionists: nutritionistsMock({
        findWithSubscription: async () =>
          overrides.alvo === undefined
            ? adminRow({ id: TARGET_ID })
            : overrides.alvo,
        resetPasswordToDefault,
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock({
        senhaPadrao:
          "senhaPadrao" in overrides
            ? (overrides.senhaPadrao ?? null)
            : SENHA_PADRAO,
      }),
      broadcastsEmail: broadcastsEmailMock(),
      audit,
    });
    return { service, record, revokeSessions, resetPasswordToDefault };
  }

  it("responde UNAUTHORIZED sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });
    await expect(service.resetarSenha(SESSION_ID, TARGET_ID)).resolves.toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });

  it("responde NOT_FOUND para alvo inexistente", async () => {
    const { service } = setup({ alvo: null });
    await expect(service.resetarSenha(SESSION_ID, TARGET_ID)).resolves.toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
  });

  it("recusa resetar a própria senha", async () => {
    const { service } = setup({
      alvo: adminRow({ id: OWNER_ID, papel: "ADMINISTRADOR" }),
    });
    const result = await service.resetarSenha(SESSION_ID, OWNER_ID);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    expect(result.mensagem).toMatch(/própria senha/);
  });

  it("recusa resetar sem senha padrão definida", async () => {
    const { service, resetPasswordToDefault } = setup({ senhaPadrao: null });
    const result = await service.resetarSenha(SESSION_ID, TARGET_ID);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
    expect(result.mensagem).toMatch(/senha padrão/);
    expect(resetPasswordToDefault).not.toHaveBeenCalled();
  });

  it("reseta para a senha padrão, marca a troca, revoga sessões e audita", async () => {
    const { service, record, revokeSessions, resetPasswordToDefault } =
      setup();
    const result = await service.resetarSenha(SESSION_ID, TARGET_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.usuario.deveTrocarSenha).toBe(true);
    expect(resetPasswordToDefault).toHaveBeenCalledTimes(1);
    const hash = resetPasswordToDefault.mock.calls[0]![1]!;
    expect(await argon2.verify(hash, SENHA_PADRAO)).toBe(true);
    expect(revokeSessions).toHaveBeenCalledWith(TARGET_ID);
    expect(record).toHaveBeenCalledWith({
      nutricionistaId: OWNER_ID,
      acao: "SENHA_RESETADA_PELO_ADMIN",
      entidade: "nutricionista",
      entidadeId: TARGET_ID,
      detalhes:
        "Senha de Ana Souza redefinida para a senha padrão. Troca obrigatória no próximo login.",
    });
  });
});

const AGORA_FINANCEIRO = new Date("2026-12-12T10:00:00.000Z");

const ANA_ID = "00000000-0000-4000-8000-000000000201";
const BRUNO_ID = "00000000-0000-4000-8000-000000000202";
const CARLA_ID = "00000000-0000-4000-8000-000000000203";
const DIEGO_ID = "00000000-0000-4000-8000-000000000204";
const ELISA_ID = "00000000-0000-4000-8000-000000000205";
const FABIO_ID = "00000000-0000-4000-8000-000000000206";

function assinaturaRow(overrides: Partial<SubscriptionRow> = {}): SubscriptionRow {
  return {
    id: "00000000-0000-4000-8000-000000000301",
    nutricionistaId: ANA_ID,
    asaasCustomerId: null,
    asaasSubscriptionId: null,
    planoId: "unico",
    status: "ativa",
    currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
    cancelAtPeriodEnd: false,
    cancelamentoMotivo: null,
    trialInicioEm: null,
    trialFimEm: null,
    proximaFormaPagamento: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function cobrancaRow(overrides: Partial<ChargeRow> = {}): ChargeRow {
  return {
    id: "00000000-0000-4000-8000-000000000401",
    assinaturaId: "00000000-0000-4000-8000-000000000301",
    asaasPaymentId: null,
    valor: 35,
    vencimento: new Date("2026-12-05T00:00:00.000Z"),
    formaPagamento: "pix",
    status: "paga",
    pagoEm: new Date("2026-12-05T10:00:00.000Z"),
    ...overrides,
  };
}

function usuariosFinanceiro(): AdminUserRow[] {
  return [
    adminRow({
      id: ANA_ID,
      nome: "Ana Souza",
      email: "ana@example.com",
      assinatura: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    }),
    adminRow({
      id: BRUNO_ID,
      nome: "Bruno",
      email: "bruno@example.com",
      criadoEm: new Date("2026-12-02T10:00:00.000Z"),
      atualizadoEm: new Date("2026-12-02T10:00:00.000Z"),
      assinatura: {
        planoId: "unico",
        status: "teste",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: new Date("2026-11-30T00:00:00.000Z"),
        trialFimEm: new Date("2026-12-15T00:00:00.000Z"),
      },
    }),
    adminRow({
      id: CARLA_ID,
      nome: "Carla",
      email: "carla@example.com",
      assinatura: {
        planoId: "unico",
        status: "vip",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    }),
    adminRow({
      id: DIEGO_ID,
      nome: "Diego",
      email: "diego@example.com",
      assinatura: {
        planoId: "unico",
        status: "inadimplente",
        currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: null,
        trialFimEm: null,
      },
    }),
    adminRow({
      id: ELISA_ID,
      nome: "Elisa",
      email: "elisa@example.com",
      assinatura: null,
    }),
    adminRow({
      id: FABIO_ID,
      nome: "Fábio",
      email: "fabio@example.com",
      assinatura: {
        planoId: "unico",
        status: "teste",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        trialInicioEm: new Date("2026-11-16T00:00:00.000Z"),
        trialFimEm: new Date("2026-12-01T00:00:00.000Z"),
      },
    }),
  ];
}

function assinaturasFinanceiro(): SubscriptionRow[] {
  return [
    assinaturaRow({ id: "00000000-0000-4000-8000-000000000301", nutricionistaId: ANA_ID, status: "ativa" }),
    assinaturaRow({
      id: "00000000-0000-4000-8000-000000000302",
      nutricionistaId: BRUNO_ID,
      status: "teste",
      currentPeriodEnd: null,
      trialInicioEm: new Date("2026-11-30T00:00:00.000Z"),
      trialFimEm: new Date("2026-12-15T00:00:00.000Z"),
    }),
    assinaturaRow({
      id: "00000000-0000-4000-8000-000000000303",
      nutricionistaId: CARLA_ID,
      status: "vip",
      currentPeriodEnd: null,
      atualizadoEm: new Date("2026-12-10T10:00:00.000Z"),
    }),
    assinaturaRow({
      id: "00000000-0000-4000-8000-000000000304",
      nutricionistaId: DIEGO_ID,
      status: "inadimplente",
      currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z"),
    }),
    assinaturaRow({
      id: "00000000-0000-4000-8000-000000000305",
      nutricionistaId: FABIO_ID,
      status: "teste",
      currentPeriodEnd: null,
      trialInicioEm: new Date("2026-11-16T00:00:00.000Z"),
      trialFimEm: new Date("2026-12-01T00:00:00.000Z"),
    }),
  ];
}

function cobrancasFinanceiro(): ChargeRow[] {
  return [
    cobrancaRow({
      id: "00000000-0000-4000-8000-000000000401",
      assinaturaId: "00000000-0000-4000-8000-000000000301",
      valor: 35,
      vencimento: new Date("2026-12-05T00:00:00.000Z"),
      status: "paga",
      pagoEm: new Date("2026-12-05T10:00:00.000Z"),
    }),
    cobrancaRow({
      id: "00000000-0000-4000-8000-000000000402",
      assinaturaId: "00000000-0000-4000-8000-000000000301",
      valor: 35,
      vencimento: new Date("2027-01-05T00:00:00.000Z"),
      formaPagamento: "cartao",
      status: "pendente",
      pagoEm: null,
    }),
    cobrancaRow({
      id: "00000000-0000-4000-8000-000000000403",
      assinaturaId: "00000000-0000-4000-8000-000000000304",
      valor: 35,
      vencimento: new Date("2026-11-05T00:00:00.000Z"),
      status: "pendente",
      pagoEm: null,
    }),
    cobrancaRow({
      id: "00000000-0000-4000-8000-000000000404",
      assinaturaId: "00000000-0000-4000-8000-000000000304",
      valor: 35,
      vencimento: new Date("2026-11-05T00:00:00.000Z"),
      status: "paga",
      pagoEm: new Date("2026-11-20T10:00:00.000Z"),
    }),
  ];
}

describe("calcularFinanceiroAdmin", () => {
  it("agrega receita, a receber, vencido, recorrência e evolução do mês", () => {
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios: usuariosFinanceiro(),
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    expect(financeiro.mes).toBe("2026-12");
    expect(financeiro.receitaRecebida).toBe(35);
    expect(financeiro.receitaRecebidaQuantidade).toBe(1);
    expect(financeiro.aReceber).toBe(0);
    expect(financeiro.aReceberQuantidade).toBe(0);
    // Pendente com vencimento passado conta como vencida (derivação).
    expect(financeiro.vencido).toBe(35);
    expect(financeiro.vencidoQuantidade).toBe(1);
    expect(financeiro.assinaturasPagasAtivas).toBe(1);
    expect(financeiro.receitaMensalRecorrente).toBe(35);
    const dezembro = financeiro.evolucao.find((item) => item.mes === "2026-12");
    const novembro = financeiro.evolucao.find((item) => item.mes === "2026-11");
    expect(financeiro.evolucao).toHaveLength(12);
    expect(dezembro).toEqual({ mes: "2026-12", recebido: 35, quantidade: 1 });
    expect(novembro).toEqual({ mes: "2026-11", recebido: 35, quantidade: 1 });
  });

  it("conta por status com o teste expirado como sem plano", () => {
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios: usuariosFinanceiro(),
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    const porStatus = new Map(
      financeiro.porStatus.map((item) => [item.status, item.total])
    );
    expect(porStatus.get("ativa")).toBe(1);
    expect(porStatus.get("teste")).toBe(1);
    expect(porStatus.get("vip")).toBe(1);
    expect(porStatus.get("inadimplente")).toBe(1);
    expect(porStatus.get("sem_plano")).toBe(2);
    expect(porStatus.get("cancelada")).toBe(0);
  });

  it("lista testes expirando, VIPs e inadimplentes com o vencido", () => {
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios: usuariosFinanceiro(),
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    expect(financeiro.testesAtivos).toBe(1);
    expect(financeiro.testesExpirando).toEqual([
      {
        id: BRUNO_ID,
        nome: "Bruno",
        email: "bruno@example.com",
        trialFimEm: "2026-12-15T00:00:00.000Z",
        diasRestantes: 3,
      },
    ]);
    expect(financeiro.vips).toEqual([
      {
        id: CARLA_ID,
        nome: "Carla",
        email: "carla@example.com",
        concedidoEm: "2026-12-10T10:00:00.000Z",
      },
    ]);
    expect(financeiro.inadimplentes).toEqual([
      {
        id: DIEGO_ID,
        nome: "Diego",
        email: "diego@example.com",
        valorVencido: 35,
        vencimentoMaisAntigo: "2026-11-05",
      },
    ]);
  });

  it("agrega por nutricionista com a próxima cobrança", () => {
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios: usuariosFinanceiro(),
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    const porNutricionista = new Map(
      financeiro.porNutricionista.map((item) => [item.id, item])
    );
    expect(porNutricionista.get(ANA_ID)).toEqual({
      id: ANA_ID,
      nome: "Ana Souza",
      email: "ana@example.com",
      statusPagamento: "ativa",
      recebidoNoMes: 35,
      aReceber: 0,
      vencido: 0,
      proximaCobranca: {
        vencimento: "2027-01-05",
        valor: 35,
        formaPagamento: "cartao",
      },
    });
    expect(porNutricionista.get(DIEGO_ID)).toMatchObject({
      recebidoNoMes: 0,
      aReceber: 0,
      vencido: 35,
      proximaCobranca: null,
    });
    expect(financeiro.cobrancasRecentes).toHaveLength(4);
    expect(financeiro.cobrancasRecentes[0]?.vencimento).toBe("2027-01-05");
    expect(financeiro.cobrancasRecentes[0]?.status).toBe("pendente");
    expect(
      financeiro.cobrancasRecentes.find(
        (item) => item.id === "00000000-0000-4000-8000-000000000403"
      )?.status
    ).toBe("vencida");
  });

  it("sem dados devolve zeros e listas vazias", () => {
    const financeiro = calcularFinanceiroAdmin(
      { usuarios: [], assinaturas: [], cobrancas: [] },
      "2026-12",
      AGORA_FINANCEIRO
    );

    expect(financeiro.receitaRecebida).toBe(0);
    expect(financeiro.vencido).toBe(0);
    expect(financeiro.receitaMensalRecorrente).toBe(0);
    expect(financeiro.evolucao).toHaveLength(12);
    expect(financeiro.evolucao.every((item) => item.recebido === 0)).toBe(true);
    expect(financeiro.porNutricionista).toEqual([]);
    expect(financeiro.cobrancasRecentes).toEqual([]);
    expect(financeiro.cobrancasFiltradasTotal).toBe(0);
    expect(financeiro.totalCobrancasRegistradas).toBe(0);
  });

  it("não conta administradores nas contagens nem na receita prevista", () => {
    const usuarios = [
      ...usuariosFinanceiro(),
      adminRow({
        id: "00000000-0000-4000-8000-000000000207",
        nome: "Admin",
        email: "admin@example.com",
        papel: "ADMINISTRADOR",
        assinatura: null,
      }),
    ];
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios,
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    const porStatus = new Map(
      financeiro.porStatus.map((item) => [item.status, item.total])
    );
    expect(porStatus.get("sem_plano")).toBe(2);
    expect(financeiro.porNutricionista).toHaveLength(6);
    expect(financeiro.totalCobrancasRegistradas).toBe(4);
  });

  it("inadimplente sem cobrança vencida registrada não ganha data inventada", () => {
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios: usuariosFinanceiro(),
        assinaturas: assinaturasFinanceiro(),
        cobrancas: [],
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    expect(financeiro.inadimplentes).toEqual([
      {
        id: DIEGO_ID,
        nome: "Diego",
        email: "diego@example.com",
        valorVencido: 0,
        vencimentoMaisAntigo: null,
      },
    ]);
    expect(financeiro.totalCobrancasRegistradas).toBe(0);
  });

  it("cobrança vencida coloca na inadimplência mesmo sem status marcado", () => {
    const usuarios = usuariosFinanceiro().map((row) =>
      row.id === DIEGO_ID && row.assinatura
        ? { ...row, assinatura: { ...row.assinatura, status: "ativa" as const } }
        : row
    );
    const financeiro = calcularFinanceiroAdmin(
      {
        usuarios,
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
      },
      "2026-12",
      AGORA_FINANCEIRO
    );

    expect(financeiro.inadimplentes).toEqual([
      expect.objectContaining({ id: DIEGO_ID, valorVencido: 35 }),
    ]);
  });

  it("filtra as cobranças por situação e busca sem mexer nos KPIs", () => {
    const base = {
      usuarios: usuariosFinanceiro(),
      assinaturas: assinaturasFinanceiro(),
      cobrancas: cobrancasFinanceiro(),
    };

    const vencidas = calcularFinanceiroAdmin(base, "2026-12", AGORA_FINANCEIRO, {
      cobrancaStatus: "vencida",
    });
    expect(vencidas.cobrancasRecentes).toHaveLength(1);
    expect(vencidas.cobrancasRecentes[0]).toMatchObject({
      nutricionistaNome: "Diego",
      nutricionistaEmail: "diego@example.com",
      status: "vencida",
    });
    expect(vencidas.cobrancasFiltradasTotal).toBe(1);
    expect(vencidas.totalCobrancasRegistradas).toBe(4);
    expect(vencidas.receitaRecebida).toBe(35);

    const porBusca = calcularFinanceiroAdmin(base, "2026-12", AGORA_FINANCEIRO, {
      busca: "ANA@EXAMPLE",
    });
    expect(porBusca.cobrancasRecentes).toHaveLength(2);
    expect(
      porBusca.cobrancasRecentes.every(
        (item) => item.nutricionistaId === ANA_ID
      )
    ).toBe(true);

    const semResultado = calcularFinanceiroAdmin(
      base,
      "2026-12",
      AGORA_FINANCEIRO,
      { busca: "ninguem" }
    );
    expect(semResultado.cobrancasRecentes).toEqual([]);
    expect(semResultado.cobrancasFiltradasTotal).toBe(0);
    expect(semResultado.totalCobrancasRegistradas).toBe(4);
  });
});

describe("calcularRelatorioPlataforma", () => {
  it("agrega cadastros, atendimentos, medições, planos e receita no período", () => {
    const relatorio = calcularRelatorioPlataforma(
      {
        usuarios: usuariosFinanceiro(),
        assinaturas: assinaturasFinanceiro(),
        cobrancas: cobrancasFinanceiro(),
        pacientes: [
          {
            id: "00000000-0000-4000-8000-000000000501",
            nutricionistaId: ANA_ID,
            criadoEm: new Date("2026-12-03T10:00:00.000Z"),
            arquivadoEm: null,
          },
          {
            id: "00000000-0000-4000-8000-000000000502",
            nutricionistaId: ANA_ID,
            criadoEm: new Date("2026-11-20T10:00:00.000Z"),
            arquivadoEm: new Date("2026-12-05T10:00:00.000Z"),
          },
          {
            id: "00000000-0000-4000-8000-000000000503",
            nutricionistaId: BRUNO_ID,
            criadoEm: new Date("2026-12-10T10:00:00.000Z"),
            arquivadoEm: null,
          },
        ],
        agendamentos: [
          {
            nutricionistaId: ANA_ID,
            pacienteId: "00000000-0000-4000-8000-000000000501",
            data: new Date("2026-12-02T00:00:00.000Z"),
            status: "concluida",
            tipoConsulta: "primeira_consulta",
          },
          {
            nutricionistaId: ANA_ID,
            pacienteId: "00000000-0000-4000-8000-000000000501",
            data: new Date("2026-12-05T00:00:00.000Z"),
            status: "falta",
            tipoConsulta: "acompanhamento",
          },
          {
            nutricionistaId: ANA_ID,
            pacienteId: null,
            data: new Date("2026-12-08T00:00:00.000Z"),
            status: "cancelada",
            tipoConsulta: "acompanhamento",
          },
          {
            nutricionistaId: BRUNO_ID,
            pacienteId: "00000000-0000-4000-8000-000000000503",
            data: new Date("2026-12-11T00:00:00.000Z"),
            status: "concluida",
            tipoConsulta: "primeira_consulta",
          },
        ],
        medicoes: [
          {
            pacienteId: "00000000-0000-4000-8000-000000000501",
            nutricionistaId: ANA_ID,
            data: new Date("2026-12-02T00:00:00.000Z"),
          },
          {
            pacienteId: "00000000-0000-4000-8000-000000000501",
            nutricionistaId: ANA_ID,
            data: new Date("2026-12-09T00:00:00.000Z"),
          },
          {
            pacienteId: "00000000-0000-4000-8000-000000000503",
            nutricionistaId: BRUNO_ID,
            data: new Date("2026-12-11T00:00:00.000Z"),
          },
        ],
        planos: [
          { nutricionistaId: ANA_ID, criadoEm: new Date("2026-12-04T10:00:00.000Z"), modelo: false },
          { nutricionistaId: ANA_ID, criadoEm: new Date("2026-11-25T10:00:00.000Z"), modelo: true },
          { nutricionistaId: BRUNO_ID, criadoEm: new Date("2026-12-10T10:00:00.000Z"), modelo: false },
        ],
      },
      "2026-12-01",
      "2026-12-31",
      AGORA_FINANCEIRO
    );

    expect(relatorio.nutricionistas).toEqual({
      total: 6,
      ativos: 3,
      novosNoPeriodo: 6,
    });
    expect(relatorio.pacientes).toEqual({
      total: 3,
      ativos: 2,
      novosNoPeriodo: 2,
    });
    expect(relatorio.atendimentos).toEqual({
      concluidos: 2,
      faltas: 1,
      cancelamentos: 1,
      agendados: 4,
    });
    expect(relatorio.medicoes).toEqual({ total: 3, pacientesComMedicao: 2 });
    expect(relatorio.planos).toEqual({
      total: 3,
      criadosNoPeriodo: 2,
      modelos: 1,
    });
    expect(relatorio.assinaturas).toEqual({
      receitaRecebida: 35,
      aReceber: 0,
      vencido: 35,
    });
    const porNutricionista = new Map(
      relatorio.porNutricionista.map((item) => [item.id, item])
    );
    expect(porNutricionista.get(ANA_ID)).toEqual({
      id: ANA_ID,
      nome: "Ana Souza",
      email: "ana@example.com",
      statusPagamento: "ativa",
      pacientesAtivos: 1,
      consultasConcluidas: 1,
      faltas: 1,
      planos: 2,
      medicoes: 2,
      receitaRecebida: 35,
    });
    expect(porNutricionista.get(BRUNO_ID)).toMatchObject({
      pacientesAtivos: 1,
      consultasConcluidas: 1,
      faltas: 0,
      planos: 1,
      medicoes: 1,
      receitaRecebida: 0,
    });
  });
});

describe("adminService.financeiroAdmin", () => {
  it("devolve o financeiro agregado do mês pedido", async () => {
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findAllWithSubscription: async () => usuariosFinanceiro(),
      }),
      subscriptions: subscriptionsMock({
        findAll: async () => assinaturasFinanceiro(),
      }),
      cobrancas: cobrancasMock({
        findAll: async () => cobrancasFinanceiro(),
      }),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.financeiroAdmin(SESSION_ID, {
      mes: "2026-12",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.financeiro.mes).toBe("2026-12");
    expect(result.data.financeiro.receitaRecebida).toBe(35);
    expect(result.data.financeiro.vencido).toBe(35);
  });

  it("recusa sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.financeiroAdmin(SESSION_ID, {});

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService.relatorioPlataforma", () => {
  it("devolve o relatório agregado do período pedido", async () => {
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findAllWithSubscription: async () => usuariosFinanceiro(),
      }),
      subscriptions: subscriptionsMock({
        findAll: async () => assinaturasFinanceiro(),
      }),
      cobrancas: cobrancasMock({
        findAll: async () => cobrancasFinanceiro(),
      }),
      plataforma: plataformaMock({
        listPacientes: async () => [
          {
            id: "00000000-0000-4000-8000-000000000501",
            nutricionistaId: ANA_ID,
            criadoEm: new Date("2026-12-03T10:00:00.000Z"),
            arquivadoEm: null,
          },
        ],
        listAgendamentos: async () => [
          {
            nutricionistaId: ANA_ID,
            pacienteId: "00000000-0000-4000-8000-000000000501",
            data: new Date("2026-12-02T00:00:00.000Z"),
            status: "concluida",
            tipoConsulta: "primeira_consulta",
          },
        ],
        listMedicoes: async () => [
          {
            pacienteId: "00000000-0000-4000-8000-000000000501",
            nutricionistaId: ANA_ID,
            data: new Date("2026-12-02T00:00:00.000Z"),
          },
        ],
        listPlanos: async () => [
          {
            nutricionistaId: ANA_ID,
            criadoEm: new Date("2026-12-04T10:00:00.000Z"),
            modelo: false,
          },
        ],
      }),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.relatorioPlataforma(SESSION_ID, {
      inicio: "2026-12-01",
      fim: "2026-12-31",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.relatorio.inicio).toBe("2026-12-01");
    expect(result.data.relatorio.fim).toBe("2026-12-31");
    expect(result.data.relatorio.atendimentos.concluidos).toBe(1);
    expect(result.data.relatorio.pacientes.ativos).toBe(1);
    expect(result.data.relatorio.assinaturas.receitaRecebida).toBe(35);
  });

  it("recusa sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.relatorioPlataforma(SESSION_ID, {});

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService broadcast de e-mail", () => {
  const ADMIN_ID = OWNER_ID;
  const NUTRI_A = "00000000-0000-4000-8000-000000000301";
  const NUTRI_B = "00000000-0000-4000-8000-000000000302";
  const INPUT = {
    assunto: "Manutenção no sábado",
    texto: "O sistema ficará fora do ar.",
    destino: { tipo: "todos" } as const,
  };
  const INPUT_INDIVIDUAL = {
    assunto: "Sobre a sua conta",
    texto: "Precisamos conversar.",
    destino: { tipo: "nutricionista", nutricionistaId: NUTRI_A } as const,
  };

  let prevSesFrom: string | undefined;
  let prevSesRegion: string | undefined;
  let prevAwsRegion: string | undefined;

  beforeEach(() => {
    prevSesFrom = process.env.SES_FROM;
    prevSesRegion = process.env.SES_REGION;
    prevAwsRegion = process.env.AWS_DEFAULT_REGION;
    process.env.SES_FROM = "noreply@axioslab.com.br";
    process.env.SES_REGION = "us-east-1";
  });

  afterEach(() => {
    if (prevSesFrom === undefined) delete process.env.SES_FROM;
    else process.env.SES_FROM = prevSesFrom;
    if (prevSesRegion === undefined) delete process.env.SES_REGION;
    else process.env.SES_REGION = prevSesRegion;
    if (prevAwsRegion === undefined) delete process.env.AWS_DEFAULT_REGION;
    else process.env.AWS_DEFAULT_REGION = prevAwsRegion;
  });

  function setup(overrides: {
    ownerId?: string | null;
    ativos?: { id: string; nome: string; email: string }[];
    alvo?: AdminUserRow | null;
    enviarEmail?: (email: { to: string; subject: string; text: string }) => Promise<void>;
    broadcasts?: Partial<EmailBroadcastRepository>;
    sesConfigurado?: boolean;
  } = {}) {
    if (overrides.sesConfigurado === false) {
      delete process.env.SES_FROM;
      delete process.env.SES_REGION;
      delete process.env.AWS_DEFAULT_REGION;
    }
    const enviarEmail =
      overrides.enviarEmail ?? vi.fn(async () => undefined);
    const record = vi.fn(async () => undefined);
    const criar = vi.fn(async (input: {
      remetenteId: string;
      assunto: string;
      texto: string;
      totalDestinatarios: number;
      enviados: number;
      falhas: number;
      status: "enviado" | "parcial" | "falha";
      destinatarios: { nutricionistaId: string; email: string }[];
    }) => ({
      id: "00000000-0000-4000-8000-000000000201",
      remetenteId: input.remetenteId,
      remetenteNome: "Admin",
      assunto: input.assunto,
      texto: input.texto,
      totalDestinatarios: input.totalDestinatarios,
      enviados: input.enviados,
      falhas: input.falhas,
      status: input.status,
      destinatarios: input.destinatarios.map((destinatario) => ({
        nutricionistaId: destinatario.nutricionistaId,
        nome:
          destinatario.email === "ana@example.com"
            ? "Ana Souza"
            : "Bruno Lima",
        email: destinatario.email,
      })),
      criadoEm: new Date("2026-12-13T10:00:00.000Z").toISOString(),
    }));
    const listar = vi.fn(async () => ({ items: [], total: 0 }));
    const service = createAdminService({
      sessions: sessionsMock(
        overrides.ownerId === undefined ? ADMIN_ID : overrides.ownerId
      ),
      nutritionists: nutritionistsMock({
        findAtivos: async () =>
          overrides.ativos ?? [
            { id: NUTRI_A, nome: "Ana Souza", email: "ana@example.com" },
            { id: NUTRI_B, nome: "Bruno Lima", email: "bruno@example.com" },
          ],
        findWithSubscription: async () =>
          overrides.alvo === undefined
            ? adminRow({ id: NUTRI_A })
            : overrides.alvo,
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock({
        criar,
        listar,
        ...overrides.broadcasts,
      }),
      audit: { record },
      enviarEmail,
    });
    return { service, enviarEmail, record, criar, listar };
  }

  it("responde UNAUTHORIZED sem sessão", async () => {
    const { service, enviarEmail, criar } = setup({ ownerId: null });
    const result = await service.criarBroadcastEmail(SESSION_ID, INPUT);
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("recusa quando o SES não está configurado", async () => {
    const { service, enviarEmail, criar } = setup({ sesConfigurado: false });
    const result = await service.criarBroadcastEmail(SESSION_ID, INPUT);
    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "O envio de e-mail ainda não está configurado (SES).",
    });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("recusa quando não há nutricionista ativo", async () => {
    const { service, enviarEmail, criar } = setup({ ativos: [] });
    const result = await service.criarBroadcastEmail(SESSION_ID, INPUT);
    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Nenhum nutricionista ativo para receber o e-mail.",
    });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("envia para os ativos, registra como enviado e audita", async () => {
    const { service, enviarEmail, record, criar } = setup({
      ativos: [
        { id: ADMIN_ID, nome: "Admin", email: "admin@salgaapp.local" },
        { id: NUTRI_A, nome: "Ana Souza", email: "ana@example.com" },
        { id: NUTRI_B, nome: "Bruno Lima", email: "bruno@example.com" },
      ],
    });
    const result = await service.criarBroadcastEmail(SESSION_ID, INPUT);
    expect(result.success).toBe(true);
    if (!result.success) return;
    // O próprio admin não recebe o broadcast.
    expect(enviarEmail).toHaveBeenCalledTimes(2);
    expect(enviarEmail).toHaveBeenCalledWith({
      to: "ana@example.com",
      subject: INPUT.assunto,
      text: INPUT.texto,
    });
    expect(enviarEmail).toHaveBeenCalledWith({
      to: "bruno@example.com",
      subject: INPUT.assunto,
      text: INPUT.texto,
    });
    expect(criar).toHaveBeenCalledWith(
      expect.objectContaining({
        remetenteId: ADMIN_ID,
        assunto: INPUT.assunto,
        texto: INPUT.texto,
        totalDestinatarios: 2,
        enviados: 2,
        falhas: 0,
        status: "enviado",
      })
    );
    expect(result.data.broadcast.status).toBe("enviado");
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "EMAIL_BROADCAST_ENVIADO",
        entidade: "broadcast_email",
      })
    );
  });

  it("falha de um destinatário não cancela os demais: status parcial", async () => {
    const enviarEmail = vi.fn(
      async ({ to }: { to: string; subject: string; text: string }) => {
        if (to === "bruno@example.com") throw new Error("SES rejeitou o envio.");
      }
    );
    const { service, criar } = setup({ enviarEmail });
    const result = await service.criarBroadcastEmail(SESSION_ID, INPUT);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broadcast.status).toBe("parcial");
    expect(result.data.broadcast.enviados).toBe(1);
    expect(result.data.broadcast.falhas).toBe(1);
    const criado = criar.mock.calls[0]![0] as unknown as {
      destinatarios: { email: string; enviado: boolean; erro: string | null }[];
    };
    expect(
      criado.destinatarios.find((item) => item.email === "bruno@example.com")
    ).toMatchObject({ enviado: false, erro: "SES rejeitou o envio." });
    expect(
      criado.destinatarios.find((item) => item.email === "ana@example.com")
    ).toMatchObject({ enviado: true, erro: null });
  });

  it("falha de todos os destinatários: status falha", async () => {
    const { service } = setup({
      enviarEmail: async () => {
        throw new Error("SES indisponível.");
      },
    });
    const result = await service.criarBroadcastEmail(SESSION_ID, INPUT);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broadcast.status).toBe("falha");
    expect(result.data.broadcast.enviados).toBe(0);
    expect(result.data.broadcast.falhas).toBe(2);
  });

  it("individual envia uma vez só para o escolhido, registra e audita", async () => {
    const { service, enviarEmail, record, criar } = setup();
    const result = await service.criarBroadcastEmail(
      SESSION_ID,
      INPUT_INDIVIDUAL
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(enviarEmail).toHaveBeenCalledWith({
      to: "ana@example.com",
      subject: INPUT_INDIVIDUAL.assunto,
      text: INPUT_INDIVIDUAL.texto,
    });
    expect(criar).toHaveBeenCalledWith(
      expect.objectContaining({
        totalDestinatarios: 1,
        enviados: 1,
        falhas: 0,
        status: "enviado",
        destinatarios: [
          expect.objectContaining({
            nutricionistaId: NUTRI_A,
            email: "ana@example.com",
            enviado: true,
          }),
        ],
      })
    );
    expect(result.data.broadcast.destinatarios).toEqual([
      {
        nutricionistaId: NUTRI_A,
        nome: "Ana Souza",
        email: "ana@example.com",
      },
    ]);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        acao: "EMAIL_INDIVIDUAL_ENVIADO",
        entidade: "broadcast_email",
        detalhes: expect.stringContaining("Ana Souza (ana@example.com)"),
      })
    );
  });

  it("individual responde NOT_FOUND para alvo inexistente, sem enviar", async () => {
    const { service, enviarEmail, criar } = setup({ alvo: null });
    const result = await service.criarBroadcastEmail(
      SESSION_ID,
      INPUT_INDIVIDUAL
    );
    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("individual recusa nutricionista bloqueado, como no broadcast", async () => {
    const { service, enviarEmail, criar } = setup({
      alvo: adminRow({
        id: NUTRI_A,
        bloqueadoEm: new Date("2026-12-10T10:00:00.000Z"),
        bloqueioMotivo: "Uso indevido da conta.",
      }),
    });
    const result = await service.criarBroadcastEmail(
      SESSION_ID,
      INPUT_INDIVIDUAL
    );
    expect(result).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem:
        "Este nutricionista está bloqueado e não recebe e-mails do administrador.",
    });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(criar).not.toHaveBeenCalled();
  });

  it("individual recusa outro administrador e o próprio admin", async () => {
    const outroAdmin = setup({
      alvo: adminRow({ id: NUTRI_B, papel: "ADMINISTRADOR" }),
    });
    expect(
      await outroAdmin.service.criarBroadcastEmail(SESSION_ID, {
        ...INPUT_INDIVIDUAL,
        destino: { tipo: "nutricionista", nutricionistaId: NUTRI_B },
      })
    ).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem:
        "O e-mail individual só pode ser enviado para um nutricionista.",
    });
    expect(outroAdmin.enviarEmail).not.toHaveBeenCalled();

    const siMesmo = setup({ alvo: adminRow({ id: ADMIN_ID }) });
    expect(
      await siMesmo.service.criarBroadcastEmail(SESSION_ID, {
        ...INPUT_INDIVIDUAL,
        destino: { tipo: "nutricionista", nutricionistaId: ADMIN_ID },
      })
    ).toEqual({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: "Você não pode enviar e-mail para você mesmo.",
    });
    expect(siMesmo.enviarEmail).not.toHaveBeenCalled();
  });

  it("individual com falha do SES registra status falha e audita", async () => {
    const { service, record } = setup({
      enviarEmail: async () => {
        throw new Error("SES indisponível.");
      },
    });
    const result = await service.criarBroadcastEmail(
      SESSION_ID,
      INPUT_INDIVIDUAL
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.broadcast.status).toBe("falha");
    expect(result.data.broadcast.enviados).toBe(0);
    expect(result.data.broadcast.falhas).toBe(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "EMAIL_INDIVIDUAL_ENVIADO" })
    );
  });

  it("listarBroadcastsEmail devolve a página pedida", async () => {
    const listarOverride = vi.fn(async () => ({
      items: [
        {
          id: "00000000-0000-4000-8000-000000000201",
          remetenteId: ADMIN_ID,
          remetenteNome: "Admin",
          assunto: "Manutenção no sábado",
          texto: "O sistema ficará fora do ar.",
          totalDestinatarios: 2,
          enviados: 2,
          falhas: 0,
          status: "enviado" as const,
          destinatarios: [
            {
              nutricionistaId: NUTRI_A,
              nome: "Ana Souza",
              email: "ana@example.com",
            },
            {
              nutricionistaId: NUTRI_B,
              nome: "Bruno Lima",
              email: "bruno@example.com",
            },
          ],
          criadoEm: new Date("2026-12-13T10:00:00.000Z").toISOString(),
        },
      ],
      total: 1,
    }));
    const { service } = setup({
      broadcasts: {
        listar: listarOverride,
      },
    });
    const result = await service.listarBroadcastsEmail(SESSION_ID, 2, 20);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(listarOverride).toHaveBeenCalledWith(20, 20);
    expect(result.data.broadcasts).toEqual({
      items: expect.arrayContaining([
        expect.objectContaining({ assunto: "Manutenção no sábado" }),
      ]),
      page: 2,
      pageSize: 20,
      total: 1,
    });
  });

  it("listarBroadcastsEmail responde UNAUTHORIZED sem sessão", async () => {
    const { service } = setup({ ownerId: null });
    const result = await service.listarBroadcastsEmail(SESSION_ID, 1, 20);
    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService — revalidação de papel no serviço (M9)", () => {
  function servicoComoNutricionista() {
    const record = vi.fn(async () => undefined);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        findProfile: async () => ({
          id: OWNER_ID,
          email: "nutri@exemplo.com",
          nome: "Nutri",
          prefixoNome: null,
          crn: "12345",
          logoPath: null,
          papel: "NUTRICIONISTA" as const,
          deletadoEm: null,
          restauradaEm: null,
        }),
        findWithSubscription: async () => adminRow(),
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record },
    });
    return { service, record };
  }

  const recusado = {
    success: false,
    reason: "FORBIDDEN",
    mensagem: "Acesso restrito a administradores.",
  };

  it("não-admin chamando o serviço direto é recusado em leitura e escrita", async () => {
    const { service, record } = servicoComoNutricionista();
    const alvoId = adminRow().id;

    expect(await service.listUsers(SESSION_ID, { page: 1, pageSize: 20 })).toEqual(recusado);
    expect(
      await service.updateRole(SESSION_ID, alvoId, { papel: "ADMINISTRADOR" })
    ).toEqual(recusado);
    expect(await service.metrics(SESSION_ID)).toEqual(recusado);
    expect(await service.getSenhaPadrao(SESSION_ID)).toEqual(recusado);
    expect(await service.emailStatus(SESSION_ID)).toEqual(recusado);
    expect(
      await service.criarBroadcastEmail(SESSION_ID, {
        assunto: "Assunto",
        texto: "Texto.",
        destino: { tipo: "nutricionista", nutricionistaId: alvoId },
      })
    ).toEqual(recusado);
    expect(await service.listarBroadcastsEmail(SESSION_ID, 1, 20)).toEqual(recusado);
    expect(
      await service.iniciarPersona(SESSION_ID, alvoId)
    ).toEqual(recusado);
    expect(record).not.toHaveBeenCalled();
  });
});

describe("adminService contas apagadas/inativas", () => {
  function serviceComContas() {
    const agora = Date.now();
    const dia = 86_400_000;
    return createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock({
        listContasApagadas: async () => [
          adminRow({
            id: "apagada-1",
            nome: "Apagada",
            email: "apagada@example.com",
            deletadoEm: new Date(agora - 12 * dia),
          }),
        ],
        listContasInativas: async () => [
          adminRow({
            id: "inativa-1",
            nome: "Inativa",
            email: "inativa@example.com",
            ultimoLoginEm: new Date(agora - 20 * dia),
            criadoEm: new Date(agora - 60 * dia),
          }),
          adminRow({
            id: "inativa-2",
            nome: "Nunca Logou",
            email: "nunca@example.com",
            ultimoLoginEm: null,
            criadoEm: new Date(agora - 15 * dia),
          }),
          adminRow({
            id: "ativa-1",
            nome: "Recente",
            email: "recente@example.com",
            ultimoLoginEm: new Date(agora - 3 * dia),
            criadoEm: new Date(agora - 60 * dia),
          }),
        ],
      }),
      subscriptions: subscriptionsMock(),
      cobrancas: cobrancasMock(),
      plataforma: plataformaMock(),
      configuracoesSistema: configuracoesSistemaMock(),
      broadcastsEmail: broadcastsEmailMock(),
      audit: { record: async () => undefined },
    });
  }

  it("lista apagadas com dias desde a exclusão", async () => {
    const result = await serviceComContas().listarContasApagadas(SESSION_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.contas).toHaveLength(1);
    expect(result.data.contas[0]?.diasDesdeExclusao).toBe(12);
  });

  it("lista inativas >= 10 dias, nunca logou conta do cadastro", async () => {
    const result = await serviceComContas().listarContasInativas(SESSION_ID);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.contas.map((conta) => conta.id)).toEqual([
      "inativa-1",
      "inativa-2",
    ]);
    expect(result.data.contas[0]?.diasSemLogin).toBe(20);
    expect(result.data.contas[0]?.nuncaLogou).toBe(false);
    expect(result.data.contas[1]?.diasSemLogin).toBe(15);
    expect(result.data.contas[1]?.nuncaLogou).toBe(true);
  });
});
