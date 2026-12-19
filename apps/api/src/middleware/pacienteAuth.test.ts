import { describe, expect, it, vi } from "vitest";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import {
  createAccessToken,
  createPacienteAccessToken,
  readAccessToken,
  readPacienteAccessToken,
} from "../sessionSecret.js";
import { createPacienteAuthGuard } from "./pacienteAuth.js";

process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ??
  "segredo-de-teste-com-mais-de-32-caracteres!!";

const SESSAO_ID = "123e4567-e89b-12d3-a456-426614174000";

function contaFake(overrides: Record<string, unknown> = {}) {
  return {
    id: "conta-1",
    pacienteId: "paciente-1",
    email: "maria@example.com",
    senhaHash: "hash",
    deveTrocarSenhaEm: null,
    liberadoEm: new Date(),
    revogadoEm: null,
    ultimoLoginEm: null,
    paciente: {
      id: "paciente-1",
      nome: "Maria",
      email: "maria@example.com",
      arquivadoEm: null,
      nutricionistaId: "nutri-1",
      nutricionista: {
        id: "nutri-1",
        nome: "Ana",
        prefixoNome: null,
        bloqueadoEm: null as Date | null,
        deletadoEm: null as Date | null,
      },
    },
    ...overrides,
  };
}

function guardCom(conta: ReturnType<typeof contaFake> | null, consentiu = true) {
  return createPacienteAuthGuard({
    contasPaciente: {
      findSessaoValidaById: vi.fn(async () =>
        conta
          ? {
              id: SESSAO_ID,
              contaPacienteId: conta.id,
              criadoEm: new Date(),
              contaPaciente: conta,
            }
          : null,
      ) as never,
      findConsentimento: vi.fn(async () =>
        consentiu
          ? { versaoTermo: TERMO_VERSAO_ATUAL, aceitoEm: new Date(), ip: "127.0.0.1" }
          : null,
      ) as never,
    },
  });
}

function requestFake(url: string, token?: string) {
  return {
    url,
    method: "GET",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    pacienteSession: null,
  } as never;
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

describe("tokens de paciente x nutricionista", () => {
  it("token de paciente não vale como sessão web e vice-versa", () => {
    const paciente = createPacienteAccessToken(SESSAO_ID);
    const web = createAccessToken(SESSAO_ID);
    expect(readPacienteAccessToken(paciente)).toBe(SESSAO_ID);
    expect(readAccessToken(paciente)).toBeUndefined();
    expect(readAccessToken(web)).toBe(SESSAO_ID);
    expect(readPacienteAccessToken(web)).toBeUndefined();
  });
});

describe("guard do paciente (sessão limitada com pendências)", () => {
  it("sem Bearer válido responde 401", async () => {
    const guard = guardCom(contaFake());
    const reply = replyFake();
    await guard(requestFake("/paciente/me"), reply as never);
    expect(reply.statusCode).toBe(401);
  });

  it("com troca de senha pendente, só perfil/senha/consentimento/logout passam", async () => {
    const guard = guardCom(contaFake({ deveTrocarSenhaEm: new Date() }), false);
    const token = createPacienteAccessToken(SESSAO_ID);
    for (const url of [
      "/paciente/me",
      "/paciente/senha",
      "/paciente/consentimento",
      "/paciente/auth/logout",
    ]) {
      const reply = replyFake();
      await guard(requestFake(url, token), reply as never);
      expect(reply.statusCode, url).toBe(0);
    }
    const reply = replyFake();
    await guard(requestFake("/paciente/plano", token), reply as never);
    expect(reply.statusCode).toBe(403);
    expect(reply.body).toMatchObject({ codigo: "TROCA_SENHA_PENDENTE" });
  });

  it("senha trocada mas sem consentimento: 403 CONSENTIMENTO_PENDENTE fora da allowlist", async () => {
    const guard = guardCom(contaFake(), false);
    const token = createPacienteAccessToken(SESSAO_ID);
    const reply = replyFake();
    await guard(requestFake("/paciente/diario", token), reply as never);
    expect(reply.statusCode).toBe(403);
    expect(reply.body).toMatchObject({ codigo: "CONSENTIMENTO_PENDENTE" });

    const ok = replyFake();
    await guard(requestFake("/paciente/consentimento", token), ok as never);
    expect(ok.statusCode).toBe(0);
  });

  it("sem pendências passa; conta revogada/arquivada derruba com 401", async () => {
    const token = createPacienteAccessToken(SESSAO_ID);
    const ok = replyFake();
    await guardCom(contaFake())(
      requestFake("/paciente/plano", token),
      ok as never,
    );
    expect(ok.statusCode).toBe(0);

    const revogada = replyFake();
    await guardCom(contaFake({ revogadoEm: new Date() }))(
      requestFake("/paciente/me", token),
      revogada as never,
    );
    expect(revogada.statusCode).toBe(401);
  });

  it("nutricionista deletada: sessão limitada ao perfil mínimo e ao logout (aviso + resgate)", async () => {
    const token = createPacienteAccessToken(SESSAO_ID);
    const conta = contaFake();
    conta.paciente.nutricionista.deletadoEm = new Date();
    const guard = guardCom(conta);

    for (const url of ["/paciente/me", "/paciente/auth/logout"]) {
      const reply = replyFake();
      await guard(requestFake(url, token), reply as never);
      expect(reply.statusCode, url).toBe(0);
    }
    for (const url of [
      "/paciente/plano",
      "/paciente/diario",
      "/paciente/senha",
      "/paciente/consentimento",
    ]) {
      const reply = replyFake();
      await guard(requestFake(url, token), reply as never);
      expect(reply.statusCode, url).toBe(403);
      expect(reply.body).toMatchObject({ codigo: "ATENDIMENTO_ENCERRADO" });
    }
  });
});
