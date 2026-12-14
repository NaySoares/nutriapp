import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { DURACAO_TESTE_DIAS } from "@salgaapp/shared";
import type { PasswordResetEmail, VerificationEmail } from "../email.js";
import { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { SessionRepository } from "../repositories/sessionRepository.js";
import { PasswordResetRepository } from "../repositories/passwordResetRepository.js";
import type { EmailVerificationRepository } from "../repositories/emailVerificationRepository.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";
import type { AuditRecorder } from "./auditService.js";
import {
  AccountRateLimiter,
  EMAIL_ACCOUNT_LIMIT,
  LOGIN_ACCOUNT_LIMIT,
} from "../accountRateLimit.js";

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
/** Mesmo prazo do reset de senha: 1h, uso único (ver docs/decisoes.md). */
const EMAIL_VERIFICATION_TTL_MS = 60 * 60 * 1000;

/**
 * Resultado do login: `null` = credenciais inválidas (genérico, sem
 * revelar se o e-mail existe); `limitado` = limite por conta ativo;
 * `bloqueado`/`naoVerificado` = senha certa, sem sessão; senão, sessão
 * criada.
 */
export type LoginResult =
  | null
  | { limitado: true; retryAfterMs: number }
  | { bloqueado: true }
  | { naoVerificado: true; email: string }
  | {
      nutricionista: {
        id: string;
        email: string;
        nome: string;
        role: "NUTRICIONISTA" | "ADMINISTRADOR";
      };
      session: { id: string; refreshToken: string };
      acesso: {
        bloqueado: boolean;
        assinaturaCancelada: boolean;
        deveTrocarSenha: boolean;
      };
    };

export type AuthEmailSenders = {
  sendResetEmail: (email: PasswordResetEmail) => Promise<void>;
  sendVerificationEmail: (email: VerificationEmail) => Promise<void>;
};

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
  emailVerifications: EmailVerificationRepository;
  audit?: AuditRecorder;
  // Opcional: sem ele o cadastro não inicia o teste gratuito.
  subscriptions?: SubscriptionRepository;
  /**
   * Limites por conta (e-mail alvo), complementares ao limite por IP
   * das rotas — ver accountRateLimit.ts. Injetáveis para os testes
   * usarem relógio manual; em produção nascem aqui, em memória.
   */
  accountLimits?: {
    login?: AccountRateLimiter;
    forgotPassword?: AccountRateLimiter;
    resendVerification?: AccountRateLimiter;
  };
};

export function createAuthService({ nutritionists, sessions, passwordResets, emailVerifications, audit, subscriptions, accountLimits }: AuthServiceDependencies, { sendResetEmail, sendVerificationEmail }: AuthEmailSenders) {
  const loginLimit = accountLimits?.login ?? new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT);
  const forgotLimit = accountLimits?.forgotPassword ?? new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT);
  const resendLimit = accountLimits?.resendVerification ?? new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT);
  return {
    // Cadastro (ver docs/decisoes.md): a conta nasce sem sessão — o
    // login só é liberado depois da confirmação do e-mail. O envio do
    // link é best-effort, como o teste gratuito: se o SES ou o banco
    // de tokens falhar, a conta continua criada e o usuário pede um
    // novo link na tela de login (reenvio) — o cadastro nunca trava
    // por falha do envio.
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

      try {
        const token = randomBytes(32).toString("base64url");
        await emailVerifications.createEmailVerification({
          nutricionistaId: nutricionist.id,
          tokenHash: tokenHash(token),
          expiraEm: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
        });
        await sendVerificationEmail({ to: nutricionist.email, token });
      } catch {
        // Sem link: a conta existe sem verificação e o usuário pede
        // um novo link na tela de login.
      }

      await audit?.record({
        nutricionistaId: nutricionist.id,
        acao: "CADASTRO",
        entidade: "nutricionista",
        entidadeId: nutricionist.id,
      });

      return {
        nutricionist,
        precisaVerificarEmail: true as const,
      };
    },

    // Login (ver docs/decisoes.md): usuário bloqueado não ganha sessão
    // — a senha confere, mas a resposta é 403 no controller, sem o
    // motivo do bloqueio (o motivo fica só no admin e na auditoria).
    // Assinatura cancelada não impede o login: a sessão é criada e o
    // `acesso` avisa o web, que mostra o modal da assinatura.
    async login(input: { email: string; senha: string }): Promise<LoginResult> {
      const email = input.email.toLowerCase();
      // Limite por conta (além do por IP da rota): falhas repetidas
      // contra o mesmo e-mail — de qualquer IP — bloqueiam novas
      // tentativas por um prazo crescente (ver accountRateLimit.ts).
      // A checagem é pelo e-mail tentado, exista a conta ou não, e a
      // resposta é a mesma mensagem genérica do limite por IP: não
      // revela se a conta existe. Durante o bloqueio nem a senha
      // certa entra (é o que trava a força bruta distribuída), mas o
      // prazo nunca se estende e o sucesso zera o histórico.
      const limite = loginLimit.verificar(email);
      if (limite.bloqueado) {
        return { limitado: true as const, retryAfterMs: limite.retryAfterMs };
      }
      const nutricionista = await nutritionists.findNutritionistByEmail(email);
      if (!nutricionista || !(await argon2.verify(nutricionista.senhaHash, input.senha))) {
        loginLimit.registrarTentativa(email);
        // Falha de login é registrada mesmo sem usuário conhecido (é o
        // evento que alimenta o KPI de falhas da tela de auditoria);
        await audit?.record({
          nutricionistaId: nutricionista?.id ?? null,
          acao: "LOGIN_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
          detalhes: email,
        });
        return null;
      }
      // A senha conferiu: zera o histórico de falhas da conta, mesmo
      // se o login parar nos avisos de bloqueado/não verificado.
      loginLimit.registrarSucesso(email);
      if (nutricionista.bloqueadoEm !== null) {
        return {
          bloqueado: true as const,
        };
      }
      // E-mail não confirmado: a senha confere, mas não há sessão — o
      // web mostra o aviso com o botão de reenvio do link (ver
      // docs/decisoes.md). Contas de antes desta PR já nascem
      // verificadas (migração), então só cadastros novos caem aqui.
      if (nutricionista.emailVerificadoEm === null) {
        return {
          naoVerificado: true as const,
          email: nutricionista.email,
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

    async verifyEmail(token: string) {
      const hash = tokenHash(token);
      const verification = await emailVerifications.findValidEmailVerification(hash);
      if (!verification) {
        await audit?.record({
          nutricionistaId: null,
          acao: "EMAIL_VERIFICACAO_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
        });
        return false;
      }
      if (await emailVerifications.claimEmailVerification(verification.id, hash, new Date()) !== 1) return false;
      await nutritionists.markEmailVerified(verification.nutricionistaId);
      await audit?.record({
        nutricionistaId: verification.nutricionistaId,
        acao: "EMAIL_VERIFICADO",
        entidade: "nutricionista",
        entidadeId: verification.nutricionistaId,
      });
      return true;
    },

    // Reenvio do link de verificação. Sem enumeração, como a
    // recuperação de senha: e-mail desconhecido ou já verificado não
    // revela nada e não envia nada.
    async resendVerification(email: string) {
      // Limite por conta alvo (além do por IP): pedidos repetidos
      // para o mesmo e-mail param de enviar em silêncio, com a mesma
      // resposta genérica — sem revelar se o e-mail existe.
      const alvo = email.toLowerCase();
      if (resendLimit.verificar(alvo).bloqueado) return;
      resendLimit.registrarTentativa(alvo);
      const nutricionista = await nutritionists.findNutritionistByEmail(alvo);
      if (!nutricionista || nutricionista.emailVerificadoEm !== null) return;
      const token = randomBytes(32).toString("base64url");
      await emailVerifications.createEmailVerification({
        nutricionistaId: nutricionista.id,
        tokenHash: tokenHash(token),
        expiraEm: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
      });
      await audit?.record({
        nutricionistaId: nutricionista.id,
        acao: "EMAIL_VERIFICACAO_REENVIADA",
        entidade: "nutricionista",
        entidadeId: nutricionista.id,
      });
      await sendVerificationEmail({ to: nutricionista.email, token });
    },

    async requestPasswordReset(email: string) {
      // Limite por conta alvo (além do por IP): pedidos repetidos
      // para o mesmo e-mail param de enviar em silêncio, com a mesma
      // resposta genérica — sem revelar se o e-mail existe. O pedido
      // conta mesmo para e-mail inexistente, para o comportamento
      // ser idêntico nos dois casos.
      const alvo = email.toLowerCase();
      if (forgotLimit.verificar(alvo).bloqueado) return;
      forgotLimit.registrarTentativa(alvo);
      const nutricionista = await nutritionists.findNutritionistByEmail(alvo);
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
