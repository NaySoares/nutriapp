import { describe, expect, it, vi } from "vitest";
import { createRequireAdmin } from "./requireAdmin.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";

const SESSION_ID = "session-id";
const OWNER_ID = "owner-id";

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
  papel: "NUTRICIONISTA" | "ADMINISTRADOR" | null
): NutritionistRepository {
  return {
    create: async () => ({ id: OWNER_ID, nome: "Maria", email: "maria@example.com" }),
    findNutritionistByEmail: async () => null,
    findSenhaHash: async () => null,
    updatePassword: async () => ({
      id: OWNER_ID,
      email: "maria@example.com",
      senhaHash: "hash",
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
    }),
    updateEmail: async (_id: string, email: string) => ({
      id: OWNER_ID,
      email,
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA",
      deletadoEm: null,
      restauradaEm: null,
    }),
    resetPasswordToDefault: async (id: string) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: "maria@example.com",
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: new Date(),
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    clearDeveTrocarSenha: async () => ({ id: OWNER_ID }),
    markEmailVerified: async (id: string) => ({ id }),
    findProfile: async () =>
      papel === null
        ? null
        : {
            id: OWNER_ID,
            email: "maria@example.com",
            nome: "Maria",
            prefixoNome: null,
            crn: null,
            logoPath: null,
            papel,
            deletadoEm: null,
            restauradaEm: null,
          },
    updateProfile: async () => ({
      id: OWNER_ID,
      email: "maria@example.com",
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath: null,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    findCadastro: async () => ({
      cpf: null,
      anoNascimento: null,
      telefone: null,
      enderecoCep: null,
      enderecoRua: null,
      enderecoNumero: null,
      enderecoComplemento: null,
      enderecoBairro: null,
      enderecoCidade: null,
      enderecoUf: null,
    }),
    updateCadastro: async (_id: string, data: Record<string, unknown>) => ({
      cpf: null,
      anoNascimento: null,
      telefone: null,
      enderecoCep: null,
      enderecoRua: null,
      enderecoNumero: null,
      enderecoComplemento: null,
      enderecoBairro: null,
      enderecoCidade: null,
      enderecoUf: null,
      ...data,
    }),
    updateLogoPath: async (_id: string, logoPath: string | null) => ({
      id: OWNER_ID,
      email: "maria@example.com",
      nome: "Maria",
      prefixoNome: null,
      crn: null,
      logoPath,
      papel: "NUTRICIONISTA" as const,
      deletadoEm: null,
      restauradaEm: null,
    }),
    listAllWithSubscription: async () => [],
    countAllWithSubscription: async () => 0,
    findAllWithSubscription: async () => [],
    findWithSubscription: async () => null,
    findAtivos: async () => [],
    countAdmins: async () => 1,
    updatePapel: async (
      id: string,
      papel: "NUTRICIONISTA" | "ADMINISTRADOR"
    ) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: "maria@example.com",
      crn: null,
      papel,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    bloquear: async (id: string, motivo: string) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: "maria@example.com",
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: new Date(),
      bloqueioMotivo: motivo,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    desbloquear: async (id: string) => ({
      id,
      nome: "Maria",
      prefixoNome: null,
      email: "maria@example.com",
      crn: null,
      papel: "NUTRICIONISTA" as const,
      bloqueadoEm: null,
      bloqueioMotivo: null,
      deveTrocarSenhaEm: null,
      deletadoEm: null,
      ultimoLoginEm: null,
      restauradaEm: null,
      emailVerificadoEm: null,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      assinatura: null,
    }),
    registrarUltimoLogin: async (id: string) => ({ id }),
    listContasApagadas: async () => [],
    listContasInativas: async () => [],
  };
}

function fakeReply() {
  const reply = {
    status: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
  return reply;
}

describe("requireAdmin", () => {
  it("deixa passar quem tem papel ADMINISTRADOR", async () => {
    const requireAdmin = createRequireAdmin({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });
    const reply = fakeReply();

    const result = await requireAdmin(
      { authSession: SESSION_ID } as never,
      reply as never
    );

    expect(result).toBeUndefined();
    expect(reply.status).not.toHaveBeenCalled();
    expect(reply.send).not.toHaveBeenCalled();
  });

  it("responde 403 para nutricionista comum", async () => {
    const requireAdmin = createRequireAdmin({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock("NUTRICIONISTA"),
    });
    const reply = fakeReply();

    await requireAdmin(
      { authSession: SESSION_ID } as never,
      reply as never
    );

    expect(reply.status).toHaveBeenCalledWith(403);
    expect(reply.send).toHaveBeenCalledWith({
      codigo: "ACESSO_NEGADO",
      mensagem: "Acesso restrito a administradores.",
    });
  });

  it("responde 403 quando a sessão não tem dono", async () => {
    const requireAdmin = createRequireAdmin({
      sessions: sessionsMock(null),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });
    const reply = fakeReply();

    await requireAdmin(
      { authSession: SESSION_ID } as never,
      reply as never
    );

    expect(reply.status).toHaveBeenCalledWith(403);
  });

  it("responde 403 quando o perfil não existe", async () => {
    const requireAdmin = createRequireAdmin({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock(null),
    });
    const reply = fakeReply();

    await requireAdmin(
      { authSession: SESSION_ID } as never,
      reply as never
    );

    expect(reply.status).toHaveBeenCalledWith(403);
  });

  it("lança 401 quando não há sessão (a guarda roda depois do authenticate)", async () => {
    const requireAdmin = createRequireAdmin({
      sessions: sessionsMock(OWNER_ID),
      nutritionists: nutritionistsMock("ADMINISTRADOR"),
    });

    await expect(
      requireAdmin({ authSession: null } as never, fakeReply() as never)
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});
