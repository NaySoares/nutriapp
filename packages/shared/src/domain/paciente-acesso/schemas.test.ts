import { describe, expect, it } from "vitest";
import {
  acessoPacienteAppResponseSchema,
  pacienteAppLoginInputSchema,
  pacienteAppLoginResponseSchema,
  pacienteAppSenhaInputSchema,
} from "./schemas.js";

const UUID = "123e4567-e89b-12d3-a456-426614174000";

describe("schemas de contas do paciente no aplicativo", () => {
  it("aceita o estado do acesso sem expor senha", () => {
    const parsed = acessoPacienteAppResponseSchema.parse({
      acesso: {
        status: "liberado",
        emailLogin: "paciente@example.com",
        emailFicha: "paciente@example.com",
        deveTrocarSenha: true,
        consentimentoPendente: true,
        liberadoEm: "2026-12-19T12:00:00.000Z",
        revogadoEm: null,
        ultimoLoginEm: null,
        senhaPadraoConfigurada: true,
      },
    });
    expect(parsed.acesso.status).toBe("liberado");
    expect(JSON.stringify(parsed)).not.toContain("senhaHash");
  });

  it("login exige e-mail válido e senha dentro do teto", () => {
    expect(
      pacienteAppLoginInputSchema.safeParse({
        email: "paciente@example.com",
        senha: "qualquer",
      }).success,
    ).toBe(true);
    expect(
      pacienteAppLoginInputSchema.safeParse({
        email: "sem-arroba",
        senha: "qualquer",
      }).success,
    ).toBe(false);
    expect(
      pacienteAppLoginInputSchema.safeParse({
        email: "paciente@example.com",
        senha: "x".repeat(129),
      }).success,
    ).toBe(false);
  });

  it("resposta do login traz tokens Bearer e pendências do primeiro acesso", () => {
    const parsed = pacienteAppLoginResponseSchema.parse({
      accessToken: "access",
      refreshToken: "refresh",
      accessTokenExpiraEmSegundos: 900,
      paciente: { id: UUID, nome: "Maria", email: "maria@example.com" },
      nutricionista: { nome: "Ana Souza", prefixoNome: "dra" },
      pendencias: {
        deveTrocarSenha: true,
        consentimentoPendente: true,
        versaoTermoAtual: "1",
      },
      atendimento: {
        estado: "pausado",
        podeUsarDiarioPlanoHistorico: true,
        podeMarcarConsulta: false,
        podeEnviarMensagem: false,
        suporteEmail: "suporte@axioslab.com.br",
      },
    });
    expect(parsed.pendencias.deveTrocarSenha).toBe(true);
    // Pausado não expõe motivo financeiro: só estado e permissões.
    expect(parsed.atendimento.estado).toBe("pausado");
    expect(JSON.stringify(parsed.atendimento)).not.toMatch(
      /assinatura|pagamento|atraso|somente/i,
    );
  });

  it("troca de senha segue a política vigente (mín. 8, número e símbolo, sem comum)", () => {
    expect(
      pacienteAppSenhaInputSchema.safeParse({
        senhaAtual: "padrao",
        senhaNova: "minha-senha-42!",
      }).success,
    ).toBe(true);
    for (const senhaNova of ["curta1!", "semnumero!", "semsimb0lo", "senha123!"]) {
      expect(
        pacienteAppSenhaInputSchema.safeParse({
          senhaAtual: "padrao",
          senhaNova,
        }).success,
      ).toBe(false);
    }
  });
});
