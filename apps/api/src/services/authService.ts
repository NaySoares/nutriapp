import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { DURACAO_TESTE_DIAS } from "@salgaapp/shared";
import type { PasswordResetEmail } from "../email.js";
import { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PasswordResetRepository } from "../repositories/passwordResetRepository.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";
import type { AuditRecorder } from "./auditService.js";

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

/** Fim do teste gratuito de uma conta nova (hoje + 15 dias). */
export function fimTesteGratuito(inicio = new Date()): Date {
  const fim = new Date(inicio);
  fim.setDate(fim.getDate() + DURACAO_TESTE_DIAS);
  return fim;
}

export const tokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

type AuthServiceDependencies = {
  nutritionists: NutritionistRepository;
  sessions: SessionRepository;
  passwordResets: PasswordResetRepository;
  audit?: AuditRecorder;
  // Opcional: sem ele o cadastro não inicia o teste gratuito.
  subscriptions?: SubscriptionRepository;
};

export function createAuthService({ nutritionists, sessions, passwordResets, audit, subscriptions }: AuthServiceDependencies, sendResetEmail: (email: PasswordResetEmail) => Promise<void>) {
  return {
    async register(input: { email: string; senha: string; nome: string }) {
      const senhaHash = await argon2.hash(input.senha, { type: argon2.argon2id });
      const nutricionist = await nutritionists.create({
        email: input.email.toLowerCase(),
        senhaHash,
        nome: input.nome,
      });

      // Conta nova começa o teste gratuito de 15 dias (ver
      // docs/decisoes.md). Best-effort: se a gravação falhar, o
      // cadastro continua e o usuário fica sem plano — o teste não
      // pode impedir ninguém de criar a conta.
      if (subscriptions) {
        try {
          const inicio = new Date();
          await subscriptions.upsertByNutritionistId(nutricionist.id, {
            planoId: "unico",
            status: "teste",
            trialInicioEm: inicio,
            trialFimEm: fimTesteGratuito(inicio),
          });
        } catch {
          // Sem teste: a conta existe e funciona como sem plano.
        }
      }

      await audit?.record({
        nutricionistaId: nutricionist.id,
        acao: "CADASTRO",
        entidade: "nutricionista",
        entidadeId: nutricionist.id,
      });

      return {
        nutricionist,
        session: await createSession(sessions, nutricionist.id)
      };
    },

    // Login (ver docs/decisoes.md): usuário bloqueado não ganha sessão
    // — a senha confere, mas a resposta é 403 no controller, sem o
    // motivo do bloqueio (o motivo fica só no admin e na auditoria).
    // Assinatura cancelada não impede o login: a sessão é criada e o
    // `acesso` avisa o web, que mostra o modal da assinatura.
    async login(input: { email: string; senha: string }) {
      const nutricionista = await nutritionists.findNutritionistByEmail(input.email.toLowerCase());
      if (!nutricionista || !(await argon2.verify(nutricionista.senhaHash, input.senha))) {
        // Falha de login é registrada mesmo sem usuário conhecido (é o
        // evento que alimenta o KPI de falhas da tela de auditoria);
        await audit?.record({
          nutricionistaId: nutricionista?.id ?? null,
          acao: "LOGIN_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
          detalhes: input.email.toLowerCase(),
        });
        return null;
      }
      if (nutricionista.bloqueadoEm !== null) {
        return {
          bloqueado: true as const,
        };
      }
      await audit?.record({
        nutricionistaId: nutricionista.id,
        acao: "LOGIN_SUCESSO",
        entidade: "nutricionista",
        entidadeId: nutricionista.id,
      });
      return {
        nutricionista: { id: nutricionista.id, email: nutricionista.email, nome: nutricionista.nome, role: nutricionista.papel },
        session: await createSession(sessions, nutricionista.id),
        acesso: {
          bloqueado: false,
          assinaturaCancelada: nutricionista.assinatura?.status === "cancelada",
          // Reset pelo admin: o web mostra o modal de troca obrigatória
          // e o usuário só usa o sistema depois de criar uma senha
          // própria (ver docs/decisoes.md).
          deveTrocarSenha: nutricionista.deveTrocarSenhaEm !== null,
        },
      };
    },

    async requestPasswordReset(email: string) {
      const nutricionista = await nutritionists.findNutritionistByEmail(email.toLowerCase());
      if (!nutricionista) return;
      const token = randomBytes(32).toString("base64url");
      await passwordResets.createPasswordReset({
        nutricionistaId: nutricionista.id,
        tokenHash: tokenHash(token),
        expiraEm: new Date(Date.now() + PASSWORD_RESET_TTL_MS)
      });
      await audit?.record({
        nutricionistaId: nutricionista.id,
        acao: "SENHA_RECUPERACAO_SOLICITADA",
        entidade: "nutricionista",
        entidadeId: nutricionista.id,
      });
      await sendResetEmail({ to: nutricionista.email, token });
    },

    async resetPassword(token: string, novaSenha: string) {
      const hash = tokenHash(token);
      const reset = await passwordResets.findValidPasswordReset(hash);
      if (!reset) {
        await audit?.record({
          nutricionistaId: null,
          acao: "SENHA_RESET_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
        });
        return false;
      }
      if (await passwordResets.claimPasswordReset(reset.id, hash, new Date()) !== 1) return false;
      const senhaHash = await argon2.hash(novaSenha, { type: argon2.argon2id });
      await nutritionists.updatePassword(reset.nutricionistaId, senhaHash);
      // Redefinição por token é uma senha escolhida pelo próprio usuário:
      // limpa a troca obrigatória de um eventual reset do admin.
      await nutritionists.clearDeveTrocarSenha(reset.nutricionistaId);
      await sessions.revokeSessions(reset.nutricionistaId);
      await audit?.record({
        nutricionistaId: reset.nutricionistaId,
        acao: "SENHA_REDEFINIDA",
        entidade: "nutricionista",
        entidadeId: reset.nutricionistaId,
      });
      return true;
    },

    async refresh(refreshToken: string) {
      const session = await sessions.findValidSession(tokenHash(refreshToken));
      if (!session) return null;
      const newRefreshToken = randomBytes(32).toString("base64url");
      const rotated = await sessions.rotateSession(
        session.id,
        tokenHash(refreshToken),
        tokenHash(newRefreshToken),
        new Date(Date.now() + REFRESH_TTL_MS)
      );
      return rotated === 1 ? { sessionId: session.id, refreshToken: newRefreshToken } : null;
    },

    async revokeSession(sessionId: string | undefined, refreshToken: string | undefined) {
      let nutricionistaId: string | null = null;
      let revoked: number;
      if (sessionId) {
        nutricionistaId = await sessions.findSessionOwner(sessionId);
        revoked = await sessions.revokeSession({ id: sessionId });
      } else if (refreshToken) {
        const session = await sessions.findValidSession(tokenHash(refreshToken));
        nutricionistaId = session?.nutricionistaId ?? null;
        revoked = await sessions.revokeSession({ refreshTokenHash: tokenHash(refreshToken) });
      } else {
        return 0;
      }
      await audit?.record({
        nutricionistaId,
        acao: "LOGOUT",
        entidade: "sessao",
        entidadeId: sessionId ?? null,
      });
      return revoked;
    }
  };
}

async function createSession(repository: SessionRepository, nutricionistaId: string) {
  const refreshToken = randomBytes(32).toString("base64url");
  const session = await repository.createSession({
    nutricionistaId,
    refreshTokenHash: tokenHash(refreshToken),
    expiraEm: new Date(Date.now() + REFRESH_TTL_MS)
  });
  return { id: session.id, refreshToken };
}

export type AuthService = ReturnType<typeof createAuthService>;
