import argon2 from "argon2";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { DURACAO_TESTE_DIAS } from "@salgaapp/shared";
import type { AccountRestoreEmail, ExistingAccountNoticeEmail, PasswordResetEmail, VerificationEmail } from "../email.js";
import type { ContaRepository } from "../repositories/contaRepository.js";
import {
  acessoAssinaturaParaResposta,
  avaliarAcessoAssinatura,
  cobrancaAsaasConfigurada,
} from "./acessoAssinatura.js";
import { prazoRestauracaoVencido } from "./retencaoService.js";
import { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type {
  AuthSessionRepository,
  SessionRepository,
} from "../repositories/sessionRepository.js";
import {
  REFRESH_TTL_MS,
  sessionAbsoluteExpiry,
} from "../sessionPolicy.js";
import { PasswordResetRepository } from "../repositories/passwordResetRepository.js";
import type { EmailVerificationRepository } from "../repositories/emailVerificationRepository.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";
import type { AuditRecorder } from "./auditService.js";
import {
  AccountRateLimiter,
  EMAIL_ACCOUNT_LIMIT,
  LOGIN_ACCOUNT_LIMIT,
} from "../accountRateLimit.js";

export { ACCESS_TTL_SECONDS, REFRESH_TTL_MS } from "../sessionPolicy.js";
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
        prefixoNome: "dr" | "dra" | null;
        role: "NUTRICIONISTA" | "ADMINISTRADOR";
      };
      session: { id: string; refreshToken: string };
      acesso: {
        bloqueado: boolean;
        assinaturaCancelada: boolean;
        deveTrocarSenha: boolean;
      } & ReturnType<typeof acessoAssinaturaParaResposta>;
    };

export type AuthEmailSenders = {
  sendResetEmail: (email: PasswordResetEmail) => Promise<void>;
  sendVerificationEmail: (email: VerificationEmail) => Promise<void>;
  /**
   * Aviso ao dono quando um cadastro usa um e-mail que já tem conta
   * (segurança A2). Opcional para não quebrar quem monta o serviço
   * sem ele (testes); em produção o `app.ts` sempre passa o envio
   * real. Sem ele, o cadastro duplicado só responde genérico.
   */
  sendExistingAccountEmail?: (email: ExistingAccountNoticeEmail) => Promise<void>;
  /**
   * Link de restauração ao dono do e-mail de uma conta DELETADA
   * quando alguém se cadastra com ele: a resposta do cadastro
   * continua genérica e a escolha (restaurar ou começar do zero) só
   * aparece depois da prova de posse do e-mail. Opcional como o
   * aviso acima; sem ele, o cadastro duplicado só avisa o dono.
   */
  sendAccountRestoreEmail?: (email: AccountRestoreEmail) => Promise<void>;
};

/** Fim do teste gratuito de uma conta nova (hoje + 15 dias). */
export function fimTesteGratuito(inicio = new Date()): Date {
  const fim = new Date(inicio);
  fim.setDate(fim.getDate() + DURACAO_TESTE_DIAS);
  return fim;
}

export const tokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

/**
 * Detalhe da LOGIN_FALHA sem o e-mail cru (B3): HMAC-SHA256 do e-mail
 * normalizado com o SESSION_SECRET como pepper (segredo já existente,
 * sem variável nova), truncado em 16 hex — o admin correlaciona
 * tentativas repetidas contra o mesmo endereço na tela de auditoria
 * ("e-mail tentado (hash): …") sem a tabela guardar o endereço de
 * quem nem conta tem, e sem o segredo não dá para reverter por
 * dicionário. Trocar o SESSION_SECRET muda os hashes (a correlação
 * vale dentro da mesma época do segredo). Sem segredo válido, omite
 * o detalhe em vez de gravar hash fraco ou quebrar a resposta do
 * login.
 */
export function detalhesLoginFalha(email: string): string | undefined {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return undefined;
  const hash = createHmac("sha256", secret)
    .update(`salgaapp:login-falha-email:v1:${email.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 16);
  return `e-mail tentado (hash): ${hash}`;
}

type AuthServiceDependencies = {
  nutritionists: NutritionistRepository;
  sessions: AuthSessionRepository;
  passwordResets: PasswordResetRepository;
  emailVerifications: EmailVerificationRepository;
  audit?: AuditRecorder;
  // Opcional: sem ele o cadastro não inicia o teste gratuito.
  subscriptions?: SubscriptionRepository;
  // Opcional: sem ele, cadastro com e-mail de conta deletada cai no
  // aviso genérico ao dono (produção sempre passa — ver app.ts).
  conta?: Pick<ContaRepository, "createRestauracao">;
  // Opcional: sem ele vale a presença da chave do Asaas no ambiente
  // (bloqueio sem pagar só com a cobrança configurada).
  cobrancaConfigurada?: boolean;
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

export function createAuthService({ nutritionists, sessions, passwordResets, emailVerifications, audit, subscriptions, conta, cobrancaConfigurada = cobrancaAsaasConfigurada(), accountLimits }: AuthServiceDependencies, { sendResetEmail, sendVerificationEmail, sendExistingAccountEmail, sendAccountRestoreEmail }: AuthEmailSenders) {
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
    //
    // Sem enumeração (segurança A2): e-mail que já tem conta NÃO
    // revela a existência — o retorno é o mesmo do cadastro aceito
    // (o controller responde o mesmo 201 genérico), nenhuma conta
    // duplicada é criada e quem fica sabendo da tentativa é o dono
    // do e-mail, avisado por e-mail. O hash da senha é calculado
    // antes da tentativa de criação nos dois caminhos, para o tempo
    // de resposta não entregar qual caminho foi tomado; os dois
    // também fazem um envio de e-mail best-effort (confirmação para
    // conta nova, aviso para o dono da conta existente).
    async register(input: { email: string; senha: string; nome: string }) {
      const email = input.email.toLowerCase();
      const senhaHash = await argon2.hash(input.senha, { type: argon2.argon2id });
      let nutricionist: Awaited<ReturnType<NutritionistRepository["create"]>>;
      try {
        nutricionist = await nutritionists.create({
          email,
          senhaHash,
          nome: input.nome,
        });
      } catch (error) {
        if (!isUniqueConstraintError(error)) throw error;
        // E-mail já tem conta — ativa ou DELETADA. A resposta é a
        // mesma nos dois casos (sem enumeração): quem fica sabendo é
        // o dono do e-mail. Conta ativa recebe o aviso de tentativa;
        // conta deletada recebe o link de restauração, e só depois
        // de provar a posse do e-mail a escolha de restaurar ou
        // começar do zero aparece. A senha/nome digitados neste
        // cadastro são descartados nos dois casos.
        try {
          const existente = await nutritionists.findNutritionistByEmail(email);
          // Retenção (2026-12-18): o link de restauração só vai
          // dentro do ano após a exclusão. Passado o ano, a rotina
          // diária apaga a conta e libera o e-mail — até ela rodar
          // (no máximo um dia), o cadastro responde o genérico sem
          // enviar link que já nasceria inválido. Depois do
          // apagamento o e-mail nem é encontrado aqui e o cadastro é
          // novo, normal.
          if (
            existente?.deletadoEm &&
            !prazoRestauracaoVencido(existente.deletadoEm, new Date()) &&
            conta &&
            sendAccountRestoreEmail
          ) {
            const token = randomBytes(32).toString("base64url");
            await conta.createRestauracao({
              nutricionistaId: existente.id,
              tokenHash: tokenHash(token),
              expiraEm: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS),
            });
            await audit?.record({
              nutricionistaId: existente.id,
              acao: "CONTA_RESTAURACAO_SOLICITADA",
              entidade: "nutricionista",
              entidadeId: existente.id,
            });
            await sendAccountRestoreEmail({ to: email, token });
          } else if (!existente?.deletadoEm) {
            await sendExistingAccountEmail?.({ to: email });
          }
          // Conta deletada com o ano vencido: nenhum e-mail (ver o
          // comentário da retenção acima).
        } catch (sendError) {
          console.error("Falha ao avisar o dono do e-mail sobre tentativa de cadastro duplicado:", sendError);
        }
        return {
          precisaVerificarEmail: true as const,
        };
      }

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
      // Sem enumeração por tempo (segurança A2): e-mail desconhecido
      // também paga o custo do argon2.verify (contra um hash
      // descartável), senão a resposta rápida entregaria que a conta
      // não existe. A resposta já era genérica (401 igual).
      const senhaConfere = nutricionista
        ? await argon2.verify(nutricionista.senhaHash, input.senha)
        : await verifyAgainstDummyHash(input.senha);
      if (!nutricionista || !senhaConfere) {
        loginLimit.registrarTentativa(email);
        // Falha de login é registrada mesmo sem usuário conhecido (é o
        // evento que alimenta o KPI de falhas da tela de auditoria);
        await audit?.record({
          nutricionistaId: nutricionista?.id ?? null,
          acao: "LOGIN_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
          // Sem e-mail cru na auditoria (B3): só o hash com pepper.
          detalhes: detalhesLoginFalha(input.email),
        });
        return null;
      }
      // A senha conferiu: zera o histórico de falhas da conta, mesmo
      // se o login parar nos avisos de bloqueado/não verificado.
      loginLimit.registrarSucesso(email);
      // Conta deletada: login bloqueado com a MESMA resposta genérica
      // de credenciais inválidas (sem enumeração) — nem a senha certa
      // revela que a conta existiu e foi encerrada. A volta é pelo
      // cadastro com o mesmo e-mail (link de restauração).
      if (nutricionista.deletadoEm) {
        await audit?.record({
          nutricionistaId: nutricionista.id,
          acao: "LOGIN_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
          detalhes: "Tentativa de login em conta deletada",
        });
        return null;
      }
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
      // Último login para a lista de inativas do admin. Best-effort:
      // falha aqui não pode impedir o login.
      try {
        await nutritionists.registrarUltimoLogin?.(nutricionista.id);
      } catch (error) {
        console.error("Falha ao registrar o último login:", error);
      }
      return {
        nutricionista: { id: nutricionista.id, email: nutricionista.email, nome: nutricionista.nome, prefixoNome: nutricionista.prefixoNome, role: nutricionista.papel },
        session: await createSession(sessions, nutricionista.id),
        acesso: {
          bloqueado: false,
          assinaturaCancelada: nutricionista.assinatura?.status === "cancelada",
          // Reset pelo admin: o web mostra o modal de troca obrigatória
          // e o usuário só usa o sistema depois de criar uma senha
          // própria (ver docs/decisoes.md).
          deveTrocarSenha: nutricionista.deveTrocarSenhaEm !== null,
          // Somente-leitura por assinatura (bloqueio sem pagar,
          // decisão de 2026-12-18): estado, motivo e tolerância
          // para o aviso em tela; a API recusa as mutações no guard.
          ...acessoAssinaturaParaResposta(
            avaliarAcessoAssinatura({
              papel: nutricionista.papel,
              restauradaEm: nutricionista.restauradaEm,
              assinatura: nutricionista.assinatura
                ? {
                    ...nutricionista.assinatura,
                    cobrancaVencidaEm:
                      nutricionista.assinatura.cobrancas?.[0]?.vencimento ??
                      null,
                  }
                : null,
              cobrancaConfigurada,
            }),
          ),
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
    // revela nada e não envia nada — e falha do SES (ou do banco de
    // tokens) também não revela: fica só no log do servidor e a
    // resposta continua o 200 genérico do controller (segurança A2;
    // antes a falha virava 500 só para e-mail existente não
    // verificado, o que entregava a existência da conta).
    async resendVerification(email: string) {
      // Limite por conta alvo (além do por IP): pedidos repetidos
      // para o mesmo e-mail param de enviar em silêncio, com a mesma
      // resposta genérica — sem revelar se o e-mail existe.
      const alvo = email.toLowerCase();
      if (resendLimit.verificar(alvo).bloqueado) return;
      resendLimit.registrarTentativa(alvo);
      const nutricionista = await nutritionists.findNutritionistByEmail(alvo);
      // Conta deletada não recebe link de verificação: a volta é pelo
      // cadastro com o mesmo e-mail (link de restauração).
      if (!nutricionista || nutricionista.deletadoEm || nutricionista.emailVerificadoEm !== null) return;
      try {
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
      } catch (error) {
        console.error("Falha ao reenviar o link de verificação de e-mail:", error);
      }
    },

    // Recuperação de senha sem enumeração (segurança A2): a resposta
    // é sempre o 200 genérico do controller. E-mail desconhecido não
    // faz nada; e-mail existente com falha do SES (ou do banco de
    // tokens) também responde 200 — a falha fica só no log do
    // servidor, nunca vira 500 (antes o 500/200 distinguia os dois
    // casos). Pedir um novo reset invalida os pendentes anteriores:
    // o repositório revoga os antigos na mesma transação da criação
    // (segurança item 5 — M6), então só o link mais recente vale.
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
      // Conta deletada não recebe reset de senha (a senha antiga não
      // volta; a restauração exige senha nova). Resposta genérica,
      // como e-mail inexistente.
      if (!nutricionista || nutricionista.deletadoEm) return;
      try {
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
      } catch (error) {
        console.error("Falha ao enviar o e-mail de recuperação de senha:", error);
      }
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
      const perfil = await nutritionists.findProfile(reset.nutricionistaId);
      if (perfil?.deletadoEm) return false;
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

    // Refresh com rotação, validade absoluta e detecção de reuso
    // (segurança item 5 — M1):
    // - a nova validade nunca passa do teto absoluto (30 dias desde o
    //   login, ver sessionPolicy): renovar não estende a sessão para
    //   sempre;
    // - apresentar um refresh token já rotacionado é sinal de roubo:
    //   TODAS as sessões do usuário são revogadas e o evento é
    //   auditado. Token de sessão revogada deliberadamente (logout,
    //   "encerrar outras sessões", troca de senha) apenas falha, sem
    //   revogar as demais — senão o outro aparelho, ao tentar renovar,
    //   derrubaria a sessão atual que acabou de encerrar as outras.
    async refresh(refreshToken: string) {
      const hash = tokenHash(refreshToken);
      const session = await sessions.findValidSession(hash);
      if (!session) {
        await revokeAllOnRefreshReuse(sessions, audit, hash);
        return null;
      }
      const now = new Date();
      const absoluteExpiry = sessionAbsoluteExpiry(session.criadoEm);
      if (absoluteExpiry.getTime() <= now.getTime()) return null;
      const newRefreshToken = randomBytes(32).toString("base64url");
      const rotated = await sessions.rotateSession(
        session.id,
        hash,
        tokenHash(newRefreshToken),
        new Date(
          Math.min(now.getTime() + REFRESH_TTL_MS, absoluteExpiry.getTime()),
        ),
      );
      if (rotated !== 1) {
        // Corrida: outra renovação com o mesmo token venceu e este
        // token virou "anterior" — reuso, mesmo tratamento.
        await revokeAllOnRefreshReuse(sessions, audit, hash);
        return null;
      }
      return { sessionId: session.id, refreshToken: newRefreshToken };
    },

    // "Encerrar outras sessões" (M1): revoga todas as sessões do
    // usuário menos a atual. Devolve quantas foram encerradas, ou
    // null se a sessão atual não é válida.
    async revokeOtherSessions(sessionId: string) {
      const nutricionistaId = await sessions.findSessionOwner(sessionId);
      if (!nutricionistaId) return null;
      const encerradas = await sessions.revokeSessions(
        nutricionistaId,
        sessionId,
      );
      await audit?.record({
        nutricionistaId,
        acao: "SESSOES_ENCERRADAS",
        entidade: "sessao",
        entidadeId: sessionId,
        detalhes: `${encerradas} outra(s) sessão(ões) encerrada(s)`,
      });
      return encerradas;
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

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

/**
 * Hash descartável (de uma senha aleatória que ninguém conhece) só
 * para o login de e-mail desconhecido pagar o mesmo custo de
 * argon2.verify que o de e-mail existente — sem isso o tempo de
 * resposta revelaria a existência da conta (segurança A2). Criado
 * uma vez, na primeira necessidade, com os mesmos parâmetros do
 * cadastro. O resultado da verificação é sempre descartado.
 */
let dummyHashPromise: Promise<string> | undefined;

export async function verifyAgainstDummyHash(senha: string): Promise<false> {
  dummyHashPromise ??= argon2.hash(randomBytes(32).toString("base64url"), { type: argon2.argon2id });
  try {
    await argon2.verify(await dummyHashPromise, senha);
  } catch {
    // O custo já foi pago; qualquer falha aqui não muda a resposta.
  }
  return false;
}

/**
 * Reuso de refresh token já rotacionado (M1): revoga todas as sessões
 * do usuário e audita. Sem registro de rotação para o hash, não faz
 * nada (token desconhecido ou de sessão revogada deliberadamente).
 */
async function revokeAllOnRefreshReuse(
  sessions: AuthSessionRepository,
  audit: AuditRecorder | undefined,
  refreshTokenHash: string,
): Promise<void> {
  const rotated = await sessions.findRotatedRefreshToken(refreshTokenHash);
  if (!rotated) return;
  await sessions.revokeSessions(rotated.nutricionistaId);
  await audit?.record({
    nutricionistaId: rotated.nutricionistaId,
    acao: "REFRESH_TOKEN_REUTILIZADO",
    entidade: "sessao",
    entidadeId: rotated.sessaoId,
    sucesso: false,
    detalhes: "Refresh token já rotacionado apresentado de novo; todas as sessões foram revogadas",
  });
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
