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

export type EmailChangeRequestResult =
  | { ok: true; novoEmail: string }
  | { ok: false; motivo: "MESMO_EMAIL" | "EMAIL_JA_CADASTRADO" };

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
     * Pede a troca: grava o pedido com token de uso único e envia o link
     * de confirmação para o endereço NOVO. O e-mail da conta não muda
     * aqui — só na confirmação. Retorna null sem sessão. Bloqueado em
     * modo persona no controller (a identidade do alvo nunca muda).
     */
    async requestEmailChange(
      sessionId: string,
      novoEmailInput: string,
    ): Promise<EmailChangeRequestResult | null> {
      const nutricionistaId = await sessions.findSessionOwner(sessionId);
      if (!nutricionistaId) return null;
      const profile = await nutritionists.findProfile(nutricionistaId);
      if (!profile) return null;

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
     * e-mail da conta. Avisa o endereço antigo — best-effort: se o aviso
     * falhar, a troca já confirmada não é desfeita. Retorna null com
     * token inválido, expirado ou já usado.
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
      if ((await emailChanges.claimEmailChange(pedido.id, hash, new Date())) !== 1) return null;
      const profile = await nutritionists.findProfile(pedido.nutricionistaId);
      if (!profile) return null;
      const emailAntigo = profile.email;
      await nutritionists.updateEmail(pedido.nutricionistaId, pedido.novoEmail);
      try {
        await sendChangedNotificationEmail({ to: emailAntigo, novoEmail: pedido.novoEmail });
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
  };
}

export type EmailChangeService = ReturnType<typeof createEmailChangeService>;
