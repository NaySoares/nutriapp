import argon2 from "argon2";
import { describe, expect, it, vi } from "vitest";
import { createAdminService, calcularMetricasAdmin } from "./adminService.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  AdminUserRow,
  NutritionistRepository,
} from "../repositories/nutritionistRepository.js";
import type { AuditRecorder } from "./auditService.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";

const OWNER_ID = "00000000-0000-4000-8000-000000000001";
const SESSION_ID = "session-id";

function adminRow(
  overrides: Partial<AdminUserRow> = {}
): AdminUserRow {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    nome: "Ana Souza",
    email: "ana@example.com",
    crn: "CRN-3 12345",
    papel: "NUTRICIONISTA",
    bloqueadoEm: null,
    bloqueioMotivo: null,
    deveTrocarSenhaEm: null,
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
    findProfile: async () => null,
    updateProfile: async () => ({
      id: OWNER_ID,
      email: "admin@salgaapp.local",
      nome: "Admin",
      crn: null,
      logoPath: null,
      papel: "ADMINISTRADOR" as const,
    }),
    updateLogoPath: async () => ({
      id: OWNER_ID,
      email: "admin@salgaapp.local",
      nome: "Admin",
      crn: null,
      logoPath: null,
      papel: "ADMINISTRADOR" as const,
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

describe("adminService.listUsers", () => {
  it("devolve usuários mapeados com paginação", async () => {
    const rows = [
      adminRow({
        assinatura: {
          planoId: "unico",
          status: "ativa",
          currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
        configuracoesSistema: configuracoesSistemaMock(),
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

  it("conta o VIP como ativo e o teste expirado como sem plano", () => {
    const rows = [
      adminRow({
        id: "00000000-0000-4000-8000-000000000101",
        assinatura: {
          planoId: "unico",
          status: "vip",
          currentPeriodEnd: null,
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.metrics(SESSION_ID);

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService.cancelarAssinatura", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const MOTIVO = "Inadimplência reiterada.";

  function setup(overrides: Partial<NutritionistRepository> = {}) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const cancelar = vi.fn(async () => null);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock({ cancelar }),
      configuracoesSistema: configuracoesSistemaMock(),
      audit,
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
      configuracoesSistema: configuracoesSistemaMock(),
      audit: { record: async () => undefined },
    });

    const result = await service.cancelarAssinatura(SESSION_ID, TARGET_ID, {
      observacoes: MOTIVO,
    });

    expect(result).toEqual({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("adminService.concederVip e revogarVip", () => {
  const TARGET_ID = "00000000-0000-4000-8000-000000000101";
  const MOTIVO = "Parceira do lançamento.";

  function setup(overrides: Partial<NutritionistRepository> = {}) {
    const record = vi.fn(async () => undefined);
    const audit: AuditRecorder = { record };
    const concederVip = vi.fn(
      async () => null as unknown as import("../repositories/subscriptionRepository.js").SubscriptionRow,
    );
    const cancelar = vi.fn(async () => null);
    const service = createAdminService({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(overrides),
      subscriptions: subscriptionsMock({ concederVip, cancelar }),
      configuracoesSistema: configuracoesSistemaMock(),
      audit,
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
    expect(concederVip).toHaveBeenCalledWith(TARGET_ID);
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoes,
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
      configuracoesSistema: configuracoesSistemaMock(),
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
      configuracoesSistema: configuracoesSistemaMock({
        senhaPadrao:
          "senhaPadrao" in overrides
            ? (overrides.senhaPadrao ?? null)
            : SENHA_PADRAO,
      }),
      audit,
    });
    return { service, record, revokeSessions, resetPasswordToDefault };
  }

  it("responde UNAUTHORIZED sem sessão", async () => {
    const service = createAdminService({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock(),
      subscriptions: subscriptionsMock(),
      configuracoesSistema: configuracoesSistemaMock(),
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
