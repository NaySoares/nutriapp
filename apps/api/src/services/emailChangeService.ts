import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import type {
  EmailChangeConfirmationEmail,
  EmailChangedNotificationEmail,
} from "../email.js";
import { tokenHash } from "./authService.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { EmailChangeRepository } from "../repositories/emailChangeRepository.js";
import type { AuditRecorder } from "./auditService.js";

/** Expiração do link de confirmação — igual à do reset de senha (1 hora). */
const EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000;

/**
 * Modelo 2 — troca imediata, mas reversível por 24h (ver
 * docs/decisoes.md): o endereço antigo recebe um link "Não fui eu"
 * que desfaz a troca. Depois desse prazo, só o suporte resolve.
 */
const EMAIL_CHANGE_CANCEL_TTL_MS = 24 * 60 * 60 * 1000;

export type EmailChangeRequestResult =
  | { ok: true; novoEmail: string }
  | { ok: false; motivo: "MESMO_EMAIL" | "EMAIL_JA_CADASTRADO" | "SENHA_INCORRETA" };

type EmailChangeServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  emailChanges: EmailChangeRepository;
  audit?: AuditRecorder;
};

export function createEmailChangeService(
  { sessions, nutritionists, emailChanges, audit }: EmailChangeServiceDependencies,
  sendConfirmationEmail: (email: EmailChangeConfirmationEmail) => Promise<void>,
  sendChangedNotificationEmail: (email: EmailChangedNotificationEmail) => Promise<void>,
) {
  return {
    /**
     * Pede a troca: exige a senha atual, validada com Argon2 como no
     * POST /me/password. Sem a senha certa, a troca nem é pedida: uma
     * sessão aberta num computador desbloqueado não prova identidade
     * (ver docs/decisoes.md — cenário do consultório). Grava o pedido
     * com token de uso único e envia o link de confirmação para o
     * endereço NOVO. O e-mail da conta não muda aqui — só na
     * confirmação. Retorna null sem sessão. Bloqueado em modo persona
     * no controller (a identidade do alvo nunca muda).
     */
    async requestEmailChange(
      sessionId: string,
      novoEmailInput: string,
      senhaAtual: string,
    ): Promise<EmailChangeRequestResult | null> {
      const nutricionistaId = await sessions.findSessionOwner(sessionId);
      if (!nutricionistaId) return null;
      const profile = await nutritionists.findProfile(nutricionistaId);
      if (!profile) return null;

      const credentials = await nutritionists.findSenhaHash(nutricionistaId);
      if (!credentials) return null;
      if (!(await argon2.verify(credentials.senhaHash, senhaAtual))) {
        return { ok: false, motivo: "SENHA_INCORRETA" };
      }

      const novoEmail = novoEmailInput.toLowerCase();
      if (novoEmail === profile.email.toLowerCase()) {
        return { ok: false, motivo: "MESMO_EMAIL" };
      }
      const existente = await nutritionists.findNutritionistByEmail(novoEmail);
      if (existente && existente.id !== nutricionistaId) {
        return { ok: false, motivo: "EMAIL_JA_CADASTRADO" };
      }

      // Um pedido pendente por vez: o novo invalida o anterior, para o
      // link antigo não confirmar uma troca já abandonada.
      await emailChanges.revokePendingEmailChanges(nutricionistaId);
      const token = randomBytes(32).toString("base64url");
      await emailChanges.createEmailChange({
        nutricionistaId,
        novoEmail,
        tokenHash: tokenHash(token),
        expiraEm: new Date(Date.now() + EMAIL_CHANGE_TTL_MS),
      });
      await audit?.record({
        nutricionistaId,
        acao: "EMAIL_TROCA_SOLICITADA",
        entidade: "nutricionista",
        entidadeId: nutricionistaId,
        detalhes: novoEmail,
      });
      await sendConfirmationEmail({ to: novoEmail, token });
      return { ok: true, novoEmail };
    },

    /**
     * Confirma a troca pelo token do link enviado ao endereço novo:
     * marca o token como usado (uso único, atômico) e só então troca o
     * e-mail da conta. Depois da troca, TODAS as sessões são revogadas
     * — quem estava logado precisa entrar de novo com o novo e-mail +
     * senha — e o endereço antigo recebe o aviso com o link "Não fui
     * eu" (modelo 2, válido por 24h). O aviso é best-effort: se ele
     * falhar, a troca já confirmada não é desfeita. O e-mail novo fica
     * marcado como verificado: ele foi provado pelo próprio link.
     * Retorna null com token inválido, expirado ou já usado.
     */
    async confirmEmailChange(token: string): Promise<{ email: string } | null> {
      const hash = tokenHash(token);
      const pedido = await emailChanges.findValidEmailChange(hash);
      if (!pedido) {
        await audit?.record({
          nutricionistaId: null,
          acao: "EMAIL_TROCA_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
        });
        return null;
      }
      const profile = await nutritionists.findProfile(pedido.nutricionistaId);
      // Conta deletada não troca de e-mail (os pedidos pendentes são
      // apagados na exclusão; isto é defesa em profundidade).
      if (!profile || profile.deletadoEm) return null;
      const emailAntigo = profile.email;
      const cancelToken = randomBytes(32).toString("base64url");
      if (
        (await emailChanges.claimEmailChange(pedido.id, hash, new Date(), {
          emailAntigo,
          cancelTokenHash: tokenHash(cancelToken),
          cancelExpiraEm: new Date(Date.now() + EMAIL_CHANGE_CANCEL_TTL_MS),
        })) !== 1
      ) {
        return null;
      }
      await nutritionists.updateEmail(pedido.nutricionistaId, pedido.novoEmail);
      await nutritionists.markEmailVerified(pedido.nutricionistaId);
      await sessions.revokeSessions(pedido.nutricionistaId);
      try {
        await sendChangedNotificationEmail({
          to: emailAntigo,
          novoEmail: pedido.novoEmail,
          cancelToken,
        });
      } catch {
        // O aviso ao endereço antigo não pode desfazer a troca.
      }
      await audit?.record({
        nutricionistaId: pedido.nutricionistaId,
        acao: "EMAIL_TROCADO",
        entidade: "nutricionista",
        entidadeId: pedido.nutricionistaId,
        detalhes: `${emailAntigo} -> ${pedido.novoEmail}`,
      });
      return { email: pedido.novoEmail };
    },

    /**
     * Cancela a troca pelo token do link "Não fui eu" enviado ao
     * endereço ANTIGO (modelo 2, ver docs/decisoes.md): volta o e-mail
     * antigo, revoga TODAS as sessões e audita. Uso único e válido por
     * 24h a partir da confirmação. Retorna null com token inválido,
     * expirado, já usado — ou se outra troca aconteceu depois (o
     * e-mail atual já não é o desta troca, então não há o que desfazer).
     */
    async cancelEmailChange(token: string): Promise<{ email: string } | null> {
      const hash = tokenHash(token);
      const pedido = await emailChanges.findValidCancelEmailChange(hash);
      if (!pedido) {
        await audit?.record({
          nutricionistaId: null,
          acao: "EMAIL_TROCA_CANCELAMENTO_FALHA",
          entidade: "autenticacao",
          entidadeId: null,
          sucesso: false,
        });
        return null;
      }
      // Só desfaz se o e-mail atual ainda for o desta troca — se outra
      // troca aconteceu depois, o cancelamento não tem o que reverter e
      // o token não é consumido.
      const profile = await nutritionists.findProfile(pedido.nutricionistaId);
      if (!profile || profile.deletadoEm || profile.email.toLowerCase() !== pedido.novoEmail.toLowerCase()) return null;
      if ((await emailChanges.claimCancelEmailChange(pedido.id, hash, new Date())) !== 1) return null;
      await nutritionists.updateEmail(pedido.nutricionistaId, pedido.emailAntigo);
      await sessions.revokeSessions(pedido.nutricionistaId);
      await audit?.record({
        nutricionistaId: pedido.nutricionistaId,
        acao: "EMAIL_TROCA_CANCELADA",
        entidade: "nutricionista",
        entidadeId: pedido.nutricionistaId,
        detalhes: `${pedido.novoEmail} -> ${pedido.emailAntigo}`,
      });
      return { email: pedido.emailAntigo };
    },
  };
}

export type EmailChangeService = ReturnType<typeof createEmailChangeService>;
