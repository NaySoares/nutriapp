import { describe, expect, it, vi } from "vitest";
import { createLgpdService } from "./lgpdService.js";
import {
  montarEmailPedidoLgpdAdmin,
  montarEmailPedidoLgpdResposta,
} from "../email.js";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN_ID = "00000000-0000-4000-8000-000000000002";
const PEDIDO_ID = "00000000-0000-4000-8000-000000000010";

function montar(overrides: Record<string, unknown> = {}) {
  const consentimentos: Array<Record<string, unknown>> = [];
  const pedidos: Array<Record<string, unknown>> = [];
  const dono = {
    id: USER_ID,
    nome: "Ana Souza",
    email: "ana@example.com",
    papel: "NUTRICIONISTA",
    deletadoEm: null,
  };
  const admin = {
    id: ADMIN_ID,
    nome: "Admin",
    email: "admin@example.com",
    papel: "ADMINISTRADOR",
    deletadoEm: null,
  };
  const lgpd = {
    findConsentimento: vi.fn(
      async (nutricionistaId: string, versaoTermo: string) =>
        consentimentos.find(
          (c) =>
            c.nutricionistaId === nutricionistaId &&
            c.versaoTermo === versaoTermo,
        ) ?? null,
    ),
    findUltimoConsentimento: vi.fn(async () => consentimentos[0] ?? null),
    createConsentimento: vi.fn(async (data: Record<string, unknown>) => {
      const criado = { ...data };
      consentimentos.push(criado);
      return criado;
    }),
    findPedidoPendente: vi.fn(
      async (nutricionistaId: string, tipo: string) =>
        pedidos.find(
          (p) =>
            p.nutricionistaId === nutricionistaId &&
            p.tipo === tipo &&
            p.status === "pendente",
        ) ?? null,
    ),
    createPedido: vi.fn(async (data: Record<string, unknown>) => {
      const pedido = {
        id: PEDIDO_ID,
        ...data,
        status: "pendente",
        criadoEm: new Date("2026-12-18T10:00:00.000Z"),
        avaliadoEm: null,
        avaliadoPorId: null,
        observacaoAvaliacao: null,
      };
      pedidos.push(pedido);
      return pedido;
    }),
    listPedidosDoUsuario: vi.fn(async () => pedidos),
    listPedidosAdmin: vi.fn(async () =>
      pedidos.map((p) => ({ ...p, nutricionista: { ...dono } })),
    ),
    findPedido: vi.fn(async (id: string) => {
      const pedido = pedidos.find((p) => p.id === id);
      return pedido ? { ...pedido, nutricionista: { ...dono } } : null;
    }),
    avaliarPedido: vi.fn(
      async (id: string, data: Record<string, unknown>) => {
        const pedido = pedidos.find((p) => p.id === id);
        if (!pedido || pedido.status !== "pendente") return null;
        Object.assign(pedido, data);
        return { ...pedido, nutricionista: { ...dono } };
      },
    ),
    exportarDados: vi.fn(async () => ({
      conta: { id: USER_ID, email: dono.email },
      pacientes: [{ nome: "Paciente Um" }],
    })),
    ...(overrides.lgpd as object | undefined),
  };
  const account = {
    deletarContaPorPedidoLgpd: vi.fn(async () => ({
      success: true as const,
      data: { status: "ok" as const },
    })),
    ...(overrides.account as object | undefined),
  };
  const sendPedidoAdminEmail = vi.fn(async () => undefined);
  const sendPedidoRespostaEmail = vi.fn(async () => undefined);
  const service = createLgpdService({
    sessions: {
      findSessionOwner: vi.fn(async (sessionId: string) =>
        sessionId === "sessao-admin" ? ADMIN_ID : USER_ID,
      ),
    } as never,
    nutritionists: {
      findWithSubscription: vi.fn(async (id: string) =>
        id === ADMIN_ID ? admin : dono,
      ),
    } as never,
    lgpd: lgpd as never,
    account: account as never,
    sendPedidoAdminEmail:
      (overrides.sendPedidoAdminEmail as never) ?? sendPedidoAdminEmail,
    sendPedidoRespostaEmail:
      (overrides.sendPedidoRespostaEmail as never) ??
      sendPedidoRespostaEmail,
  });
  return {
    service,
    lgpd,
    account,
    pedidos,
    consentimentos,
    sendPedidoAdminEmail,
    sendPedidoRespostaEmail,
  };
}

describe("consentimento LGPD", () => {
  it("sem aceite da versão vigente fica pendente; consentir registra versão/data/IP e libera", async () => {
    const { service, consentimentos } = montar();
    const antes = await service.statusTermos("sessao");
    expect(antes?.consentimentoPendente).toBe(true);
    expect(antes?.aceite).toBeNull();

    const resultado = await service.consentir(
      "sessao",
      { versaoTermo: "1", aceito: true },
      "203.0.113.10",
    );
    expect(resultado.success).toBe(true);
    expect(consentimentos).toHaveLength(1);
    expect(consentimentos[0]).toMatchObject({
      nutricionistaId: USER_ID,
      versaoTermo: "1",
      ip: "203.0.113.10",
    });

    const depois = await service.statusTermos("sessao");
    expect(depois?.consentimentoPendente).toBe(false);
    expect(depois?.aceite?.versaoTermo).toBe("1");
  });

  it("consentir de novo na mesma versão é idempotente e versão antiga é recusada", async () => {
    const { service, consentimentos } = montar();
    await service.consentir("sessao", { versaoTermo: "1", aceito: true }, "1.2.3.4");
    const deNovo = await service.consentir(
      "sessao",
      { versaoTermo: "1", aceito: true },
      "5.6.7.8",
    );
    expect(deNovo.success).toBe(true);
    expect(consentimentos).toHaveLength(1);

    const antiga = await service.consentir(
      "sessao",
      { versaoTermo: "0", aceito: true },
      "1.2.3.4",
    );
    expect(antiga).toMatchObject({ success: false, reason: "INVALID_INPUT" });
  });
});

describe("pedidos de direitos", () => {
  it("criar pedido registra, avisa o admin e não duplica pendente do mesmo tipo", async () => {
    const { service, pedidos, sendPedidoAdminEmail } = montar();
    const primeiro = await service.criarPedido("sessao", "exportacao");
    expect(primeiro.success).toBe(true);
    if (primeiro.success) {
      expect(primeiro.data.emailDestino).toBe("ana@example.com");
      expect(primeiro.data.pedido.status).toBe("pendente");
    }
    expect(sendPedidoAdminEmail).toHaveBeenCalledWith({
      nome: "Ana Souza",
      email: "ana@example.com",
      tipo: "exportacao",
    });

    const duplicado = await service.criarPedido("sessao", "exportacao");
    expect(duplicado.success).toBe(true);
    expect(pedidos).toHaveLength(1);
    expect(sendPedidoAdminEmail).toHaveBeenCalledTimes(1);
  });

  it("admin confirma exportação: gera os dados e envia ao e-mail cadastrado", async () => {
    const { service, sendPedidoRespostaEmail, pedidos } = montar();
    await service.criarPedido("sessao", "exportacao");
    const resultado = await service.avaliarPedido("sessao-admin", PEDIDO_ID, {
      acao: "confirmar",
    });
    expect(resultado.success).toBe(true);
    expect(pedidos[0]?.status).toBe("confirmado");
    const envio = (
      sendPedidoRespostaEmail.mock.calls as unknown[][]
    )[0]?.[0] as { to: string; dadosExportados?: Buffer };
    expect(envio.to).toBe("ana@example.com");
    expect(envio.dadosExportados?.toString("utf8")).toContain(
      "Paciente Um",
    );
  });

  it("falha no e-mail da exportação mantém o pedido pendente", async () => {
    const { service, pedidos } = montar({
      sendPedidoRespostaEmail: vi.fn(async () => {
        throw new Error("SES fora");
      }),
    });
    await service.criarPedido("sessao", "exportacao");
    const resultado = await service.avaliarPedido("sessao-admin", PEDIDO_ID, {
      acao: "confirmar",
    });
    expect(resultado).toMatchObject({ success: false, reason: "EMAIL_ERRO" });
    expect(pedidos[0]?.status).toBe("pendente");
  });

  it("admin confirma exclusão: executa o soft-delete existente", async () => {
    const { service, account, pedidos } = montar();
    await service.criarPedido("sessao", "exclusao");
    const resultado = await service.avaliarPedido("sessao-admin", PEDIDO_ID, {
      acao: "confirmar",
    });
    expect(resultado.success).toBe(true);
    expect(account.deletarContaPorPedidoLgpd).toHaveBeenCalledWith(USER_ID);
    expect(pedidos[0]?.status).toBe("confirmado");
  });

  it("gateway recusando a exclusão mantém o pedido pendente", async () => {
    const { service, pedidos } = montar({
      account: {
        deletarContaPorPedidoLgpd: vi.fn(async () => ({
          success: false as const,
          reason: "GATEWAY_ERRO" as const,
          mensagem: "Gateway fora.",
        })),
      },
    });
    await service.criarPedido("sessao", "exclusao");
    const resultado = await service.avaliarPedido("sessao-admin", PEDIDO_ID, {
      acao: "confirmar",
    });
    expect(resultado).toMatchObject({
      success: false,
      reason: "GATEWAY_ERRO",
    });
    expect(pedidos[0]?.status).toBe("pendente");
  });

  it("recusar registra o motivo e responde ao usuário; avaliar de novo é recusado", async () => {
    const { service, sendPedidoRespostaEmail, pedidos } = montar();
    await service.criarPedido("sessao", "exclusao");
    const resultado = await service.avaliarPedido("sessao-admin", PEDIDO_ID, {
      acao: "recusar",
      observacao: "Pedido duplicado do mês passado.",
    });
    expect(resultado.success).toBe(true);
    expect(pedidos[0]).toMatchObject({
      status: "recusado",
      observacaoAvaliacao: "Pedido duplicado do mês passado.",
    });
    expect(sendPedidoRespostaEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ana@example.com",
        acao: "recusar",
        observacao: "Pedido duplicado do mês passado.",
      }),
    );

    const deNovo = await service.avaliarPedido("sessao-admin", PEDIDO_ID, {
      acao: "confirmar",
    });
    expect(deNovo).toMatchObject({ success: false, reason: "JA_AVALIADO" });
  });
});

describe("e-mails dos pedidos LGPD", () => {
  it("aviso ao admin identifica quem pediu e o tipo", () => {
    const email = montarEmailPedidoLgpdAdmin(
      { nome: "Ana Souza", email: "ana@example.com", tipo: "exclusao" },
      "https://example.com/app/admin",
      "suporte@axioslab.com.br",
    );
    expect(email.subject).toContain("exclusão da conta");
    expect(email.text).toContain("ana@example.com");
    expect(email.text).toContain("Pedidos LGPD");
  });

  it("resposta da exportação avisa do anexo; a da exclusão fala da retenção de 1 ano", () => {
    const exportacao = montarEmailPedidoLgpdResposta(
      { nome: "Ana Souza", tipo: "exportacao", acao: "confirmar" },
      "suporte@axioslab.com.br",
    );
    expect(exportacao.text).toContain("anexo");
    const exclusao = montarEmailPedidoLgpdResposta(
      { nome: "Ana Souza", tipo: "exclusao", acao: "confirmar" },
      "suporte@axioslab.com.br",
    );
    expect(exclusao.text).toContain("1 ano");
    expect(exclusao.text).toContain("5 anos");
  });
});
