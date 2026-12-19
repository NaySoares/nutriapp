import { describe, expect, it, vi } from "vitest";
import { createPacientePermissaoGuard } from "./pacientePermissao.js";

const DIA = 24 * 60 * 60 * 1000;

function contaComAssinatura(assinatura: unknown, deletadoEm: Date | null = null) {
  return {
    paciente: {
      nutricionista: {
        deletadoEm,
        papel: "NUTRICIONISTA",
        restauradaEm: null,
        assinatura,
      },
    },
  };
}

function guardCom(conta: unknown, permissao: "marcarConsulta" | "enviarMensagem") {
  return createPacientePermissaoGuard({
    contasPaciente: {
      findSessaoValidaById: vi.fn(async () => ({
        id: "sessao-1",
        contaPaciente: conta,
      })) as never,
    },
    permissao,
    cobrancaConfigurada: true,
    suporteEmail: "suporte@axioslab.com.br",
  });
}

function requestFake() {
  return { pacienteSession: "sessao-1" } as never;
}

function replyFake() {
  const reply = {
    statusCode: 0,
    body: null as unknown,
    status(code: number) {
      reply.statusCode = code;
      return reply;
    },
    send(body: unknown) {
      reply.body = body;
      return reply;
    },
  };
  return reply;
}

const assinaturaAtiva = {
  status: "ativa",
  currentPeriodEnd: new Date(Date.now() + 20 * DIA),
  trialFimEm: null,
  cancelAtPeriodEnd: false,
  atualizadoEm: new Date(),
  cobrancas: [],
};

const assinaturaAtrasadaAlemDaCarencia = {
  status: "inadimplente",
  currentPeriodEnd: new Date(Date.now() - 10 * DIA),
  trialFimEm: null,
  cancelAtPeriodEnd: false,
  atualizadoEm: new Date(),
  cobrancas: [{ vencimento: new Date(Date.now() - 10 * DIA) }],
};

describe("guard de permissão do paciente (consultas/mensagens futuras)", () => {
  it("atendimento ativo libera marcar consulta e enviar mensagem", async () => {
    for (const permissao of ["marcarConsulta", "enviarMensagem"] as const) {
      const reply = replyFake();
      await guardCom(contaComAssinatura(assinaturaAtiva), permissao)(
        requestFake(),
        reply as never,
      );
      expect(reply.statusCode).toBe(0);
    }
  });

  it("pausado recusa com 403 acolhedor, sem motivo financeiro", async () => {
    for (const permissao of ["marcarConsulta", "enviarMensagem"] as const) {
      const reply = replyFake();
      await guardCom(
        contaComAssinatura(assinaturaAtrasadaAlemDaCarencia),
        permissao,
      )(requestFake(), reply as never);
      expect(reply.statusCode).toBe(403);
      expect(reply.body).toMatchObject({ codigo: "ATENDIMENTO_PAUSADO" });
      expect(JSON.stringify(reply.body)).not.toMatch(
        /assinatura|pagamento|atraso|inadimpl/i,
      );
    }
  });

  it("encerrado recusa com 403 ATENDIMENTO_ENCERRADO", async () => {
    const reply = replyFake();
    await guardCom(
      contaComAssinatura(assinaturaAtiva, new Date()),
      "marcarConsulta",
    )(requestFake(), reply as never);
    expect(reply.statusCode).toBe(403);
    expect(reply.body).toMatchObject({ codigo: "ATENDIMENTO_ENCERRADO" });
  });

  it("sem sessão do paciente responde 401", async () => {
    const reply = replyFake();
    await guardCom(contaComAssinatura(assinaturaAtiva), "enviarMensagem")(
      { pacienteSession: null } as never,
      reply as never,
    );
    expect(reply.statusCode).toBe(401);
  });
});
