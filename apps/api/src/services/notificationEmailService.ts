import {
  DEFAULT_SETTINGS,
  type NotificationKind,
  type Settings,
} from "@salgaapp/shared";
import {
  appUrl,
  isEmailConfigured,
  sendEmail,
  type SendEmailInput,
} from "../email.js";
import { escapeHtml } from "../emailTemplate.js";
import type {
  NotificacaoParaEmail,
  NotificationRepository,
} from "../repositories/notificationRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";

/**
 * Lembretes e notificações por e-mail: o agendador de 5 minutos roda o
 * motor de notificações e, em seguida, este serviço envia por e-mail os
 * avisos novos dos tipos elegíveis, respeitando a preferência de canal
 * de cada nutricionista (ver docs/decisoes.md).
 *
 * Só envia o que nasceu nas últimas 24h: se o nutricionista ligar o
 * e-mail depois, não recebe um "retorno amanhã" já vencido. A marcação
 * `emailEnviadoEm` (tabela `notificacoes`) garante um envio por aviso —
 * mesmo que o agendador rode duas vezes ou o sistema fique desligado.
 */

export type NotificationEmailServiceDependencies = {
  notificacoes: Pick<
    NotificationRepository,
    "listarPendentesDeEmail" | "marcarEmailEnviado"
  >;
  settings: Pick<SettingsRepository, "findSettings">;
  nutritionists: Pick<NutritionistRepository, "findAllWithSubscription">;
  /** Envio real (SES por padrão; injetável nos testes). */
  enviarEmail?: (input: SendEmailInput) => Promise<void>;
  /** SES configurado (remetente + região). */
  emailConfigurado?: () => boolean;
  /** URL pública do web, para os links dos e-mails. */
  urlApp?: () => string;
  log?: { error: (message: string) => void };
};

/** Tipos de notificação que vão por e-mail (os demais ficam só no sino). */
export const NOTIFICATION_EMAIL_TYPES: NotificationKind[] = [
  "retorno",
  "retorno_vencido",
  "pagamento_vencido",
  "dados_faltando",
];

/** Janela de envio: só avisos criados dentro das últimas 24h vão por e-mail. */
export const EMAIL_PENDENTE_JANELA_HORAS = 24;

export type EnviarEmailsPendentesResult = {
  enviados: number;
  ignorados: number;
  falhas: number;
};

function canalComEmail(canal: string): boolean {
  return canal === "email" || canal === "ambos";
}

/**
 * Preferência de e-mail do aviso, pelo tipo (ver docs/decisoes.md):
 * retorno (amanhã ou vencido) usa o lembrete de retorno; pagamento
 * vencido usa o lembrete de fechamento do mês (o financeiro); dados
 * faltando não tem lembrete próprio e usa a preferência geral — basta
 * um lembrete com e-mail ligado.
 */
export function emailHabilitadoPara(
  settings: Settings,
  tipo: NotificationKind
): boolean {
  const lembretes = settings.lembretes;
  switch (tipo) {
    case "retorno":
    case "retorno_vencido":
      return (
        lembretes.retorno.ativo && canalComEmail(lembretes.retorno.canal)
      );
    case "pagamento_vencido":
      return (
        lembretes.fechamentoMes.ativo &&
        canalComEmail(lembretes.fechamentoMes.canal)
      );
    case "dados_faltando":
      return [lembretes.consulta, lembretes.retorno, lembretes.fechamentoMes].some(
        (lembrete) => lembrete.ativo && canalComEmail(lembrete.canal)
      );
    default:
      return false;
  }
}

/**
 * Assunto e corpo do e-mail de um aviso (texto + HTML mínimo). A
 * moldura do template padrão (emailTemplate.ts) entra aqui na PR E2
 * da categoria layout; nesta PR só o escape foi unificado.
 */
export function montarEmailNotificacao(
  notificacao: Pick<NotificacaoParaEmail, "titulo" | "mensagem" | "link">,
  baseUrl: string
): { assunto: string; texto: string; html: string } {
  const link = notificacao.link ? `${baseUrl}${notificacao.link}` : baseUrl;
  return {
    assunto: `${notificacao.titulo} — SalgaApp`,
    texto: `${notificacao.titulo}\n\n${notificacao.mensagem}\n\nAbrir no SalgaApp: ${link}`,
    html: `<p><strong>${escapeHtml(notificacao.titulo)}</strong></p><p>${escapeHtml(notificacao.mensagem)}</p><p><a href="${escapeHtml(link)}">Abrir no SalgaApp</a></p>`,
  };
}

export function createNotificationEmailService({
  notificacoes,
  settings,
  nutritionists,
  enviarEmail = sendEmail,
  emailConfigurado = isEmailConfigured,
  urlApp = appUrl,
  log,
}: NotificationEmailServiceDependencies) {
  async function enviarPendentes(): Promise<EnviarEmailsPendentesResult> {
    const resultado: EnviarEmailsPendentesResult = {
      enviados: 0,
      ignorados: 0,
      falhas: 0,
    };
    // Sem SES configurado não há o que enviar — o agendador segue
    // normalmente e o sino continua funcionando.
    if (!emailConfigurado()) return resultado;
    let baseUrl: string;
    try {
      baseUrl = urlApp();
    } catch (error) {
      log?.error(
        `E-mail de notificações desativado: APP_URL inválida — ${
          error instanceof Error ? error.message : "erro desconhecido"
        }`
      );
      return resultado;
    }
    const todos = await nutritionists
      .findAllWithSubscription()
      .catch(() => []);
    const limite = Date.now() - EMAIL_PENDENTE_JANELA_HORAS * 60 * 60 * 1000;
    for (const nutricionista of todos) {
      try {
        const config = await settings
          .findSettings(nutricionista.id)
          .catch(() => null);
        const configuracoes = config ?? DEFAULT_SETTINGS;
        const pendentes = await notificacoes.listarPendentesDeEmail(
          nutricionista.id,
          NOTIFICATION_EMAIL_TYPES
        );
        for (const notificacao of pendentes) {
          if (notificacao.criadoEm.getTime() < limite) {
            resultado.ignorados += 1;
            continue;
          }
          if (!emailHabilitadoPara(configuracoes, notificacao.tipo)) {
            resultado.ignorados += 1;
            continue;
          }
          const { assunto, texto, html } = montarEmailNotificacao(
            notificacao,
            baseUrl
          );
          try {
            await enviarEmail({
              to: nutricionista.email,
              subject: assunto,
              text: texto,
              html,
            });
            await notificacoes.marcarEmailEnviado(
              notificacao.id,
              new Date()
            );
            resultado.enviados += 1;
          } catch (error) {
            // Falha de envio não marca: o próximo tick tenta de novo.
            resultado.falhas += 1;
            log?.error(
              `Falha ao enviar e-mail da notificação ${notificacao.id} para ${nutricionista.email}: ${
                error instanceof Error ? error.message : "erro desconhecido"
              }`
            );
          }
        }
      } catch {
        // Um nutricionista falhar não impede os demais.
      }
    }
    return resultado;
  }

  return { enviarPendentes };
}
