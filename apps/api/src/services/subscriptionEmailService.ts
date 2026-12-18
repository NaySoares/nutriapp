import type { FormaPagamentoAssinatura } from "@salgaapp/shared";
import {
  appUrl,
  emailSuporte,
  isEmailConfigured,
  sendEmail,
  type EmailTransacionalMontado,
  type SendEmailInput,
} from "../email.js";
import type { ChargeRepository } from "../repositories/chargeRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SubscriptionRepository } from "../repositories/subscriptionRepository.js";
import type {
  EmailAssinaturaRow,
  SubscriptionEmailRepository,
  TipoEmailAssinatura,
} from "../repositories/subscriptionEmailRepository.js";
import {
  CAMINHO_ABA_PLANO,
  DIAS_TOLERANCIA_ASSINATURA,
  montarEmailAssinaturaCancelada,
  montarEmailCobrancaGerada,
  montarEmailCobrancaVencida,
  montarEmailFimTeste,
  montarEmailFimTolerancia,
  montarEmailPagamentoConfirmado,
} from "../subscriptionEmails.js";

/**
 * E-mails transacionais da assinatura: cobrança gerada, pagamento
 * confirmado, cobrança vencida, cancelamento, fim de teste e fim de
 * tolerância.
 *
 * Onde cada evento nasce (fonte real, nada inventado):
 * - cobrança gerada / pagamento confirmado / cobrança vencida /
 *   cancelamento pelo gateway: webhook do Asaas (handleWebhook em
 *   subscriptionService.ts), que só passa a receber eventos quando o
 *   webhook for configurado no deploy — até lá estes e-mails
 *   simplesmente não disparam, sem depender de URL pública agora;
 * - cancelamento pelo administrador e revogação de VIP: ações do
 *   admin (adminService.ts). Não há cancelamento pelo próprio
 *   nutricionista hoje; deletar a conta já manda o e-mail de
 *   encerramento (que fala da assinatura), então não duplica aqui;
 * - fim de teste e fim de tolerância: não há evento — o teste expira
 *   por derivação na leitura e a tolerância é vencimento + 7 dias.
 *   Quem percebe é a varredura `varrerPrazos`, no mesmo laço de 5
 *   minutos do agendador de notificações.
 *
 * Idempotência: cada evento tem uma chave única persistida
 * (emails_assinatura). Webhook repetido encontra a linha já enviada
 * e não manda de novo; PAYMENT_CONFIRMED e PAYMENT_RECEIVED da mesma
 * cobrança caem na mesma chave de pagamento confirmado. Falha do SES
 * não derruba o fluxo principal (webhook responde ok, ação do admin
 * conclui): o e-mail fica pendente com o corpo guardado e a
 * varredura reenvia os pendentes recentes. Sem SES configurado,
 * nada é registrado nem enviado (mesma regra dos lembretes).
 *
 * Janela da varredura: só eventos dos últimos 7 dias geram e-mail.
 * Sem isso, o primeiro deploy mandaria "seu teste terminou" para
 * testes vencidos há meses.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

/** Janela (dias) em que a varredura ainda avisa um prazo vencido. */
export const JANELA_VARREDURA_DIAS = 7;

/** Reivindicação de envio mais velha que isto pode ser retomada. */
const REIVINDICACAO_EXPIRA_MS = 10 * 60 * 1000;

export type SubscriptionEmailServiceDependencies = {
  emails: SubscriptionEmailRepository;
  nutritionists: Pick<NutritionistRepository, "findProfile">;
  subscriptions: Pick<SubscriptionRepository, "findAll">;
  cobrancas: Pick<ChargeRepository, "findAll">;
  /** Envio real (SES por padrão; injetável nos testes). */
  enviarEmail?: (input: SendEmailInput) => Promise<void>;
  /** SES configurado (remetente + região). */
  emailConfigurado?: () => boolean;
  /** URL pública do web, para o botão dos e-mails. */
  urlApp?: () => string;
  log?: { error: (message: string) => void };
};

export type DadosCobrancaEvento = {
  nutricionistaId: string;
  asaasPaymentId: string;
  valor: number;
  vencimento: Date;
  formaPagamento: FormaPagamentoAssinatura | null;
};

export type SubscriptionEmailService = ReturnType<
  typeof createSubscriptionEmailService
>;

export function createSubscriptionEmailService({
  emails,
  nutritionists,
  subscriptions,
  cobrancas,
  enviarEmail = sendEmail,
  emailConfigurado = isEmailConfigured,
  urlApp = appUrl,
  log,
}: SubscriptionEmailServiceDependencies) {
  /**
   * Registra (se novo) e tenta enviar. Nunca lança: qualquer falha
   * vira log sem dado pessoal (só tipo do e-mail e nome do erro) e,
   * quando o registro já existe, pendência para a varredura reenviar.
   */
  async function registrarEEnviar(
    tipo: TipoEmailAssinatura,
    chave: string,
    nutricionistaId: string,
    montar: (nome: string, planoLink: string) => EmailTransacionalMontado,
    agora = new Date(),
  ): Promise<void> {
    try {
      if (!emailConfigurado()) return;
      const perfil = await nutritionists.findProfile(nutricionistaId);
      // Conta deletada já recebeu o e-mail de encerramento; conta
      // inexistente não tem para quem mandar.
      if (!perfil || perfil.deletadoEm) return;
      const planoLink = `${urlApp()}${CAMINHO_ABA_PLANO}`;
      const montado = montar(perfil.nome, planoLink);
      const registro = await emails.registrarSeNovo({
        nutricionistaId,
        tipo,
        chave,
        assunto: montado.subject,
        texto: montado.text,
        html: montado.html,
      });
      await tentarEnviar(registro, perfil.email, agora);
    } catch (error) {
      log?.error(
        `Falha ao preparar e-mail de assinatura (${tipo}): ${
          error instanceof Error ? error.name : "erro desconhecido"
        }`,
      );
    }
  }

  /** Envia um registro pendente, se conseguir reivindicar o envio. */
  async function tentarEnviar(
    registro: EmailAssinaturaRow,
    destinatario: string,
    agora: Date,
  ): Promise<boolean> {
    if (registro.enviadoEm) return false;
    if (!registro.assunto || !registro.texto || !registro.html) {
      return false;
    }
    const reivindicou = await emails.reivindicarEnvio(
      registro.id,
      agora,
      new Date(agora.getTime() - REIVINDICACAO_EXPIRA_MS),
    );
    if (!reivindicou) return false;
    try {
      await enviarEmail({
        to: destinatario,
        subject: registro.assunto,
        text: registro.texto,
        html: registro.html,
      });
    } catch (error) {
      // Fica pendente: a varredura tenta de novo. Log sem o
      // destinatário nem o corpo — só tipo e nome do erro.
      log?.error(
        `Falha ao enviar e-mail de assinatura (${registro.tipo}): ${
          error instanceof Error ? error.name : "erro desconhecido"
        }`,
      );
      return false;
    }
    await emails.marcarEnviado(registro.id, new Date());
    return true;
  }

  return {
    /** Cobrança do ciclo gerada no gateway (PAYMENT_CREATED). */
    async notificarCobrancaGerada(
      dados: DadosCobrancaEvento,
    ): Promise<void> {
      await registrarEEnviar(
        "cobranca_gerada",
        `cobranca-gerada:${dados.asaasPaymentId}`,
        dados.nutricionistaId,
        (nome, planoLink) =>
          montarEmailCobrancaGerada({ nome, ...dados }, planoLink, emailSuporte()),
      );
    },

    /**
     * Pagamento confirmado. CONFIRMED e RECEIVED da mesma cobrança
     * usam a mesma chave: só o primeiro gera e-mail.
     */
    async notificarPagamentoConfirmado(
      dados: DadosCobrancaEvento & { pagoEm: Date | null },
    ): Promise<void> {
      await registrarEEnviar(
        "pagamento_confirmado",
        `pagamento-confirmado:${dados.asaasPaymentId}`,
        dados.nutricionistaId,
        (nome, planoLink) =>
          montarEmailPagamentoConfirmado(
            { nome, ...dados },
            planoLink,
            emailSuporte(),
          ),
      );
    },

    /** Cobrança vencida sem pagamento (PAYMENT_OVERDUE). */
    async notificarCobrancaVencida(
      dados: DadosCobrancaEvento,
    ): Promise<void> {
      await registrarEEnviar(
        "cobranca_vencida",
        `cobranca-vencida:${dados.asaasPaymentId}`,
        dados.nutricionistaId,
        (nome, planoLink) =>
          montarEmailCobrancaVencida({ nome, ...dados }, planoLink, emailSuporte()),
      );
    },

    /**
     * Assinatura cancelada. A chave vem de quem chama porque a fonte
     * muda: webhook usa o id da assinatura no gateway (repetição do
     * mesmo cancelamento não duplica; reassinar cria outra
     * assinatura no gateway, com outra chave); admin usa um
     * identificador da ação (o cancelamento já é recusado se a
     * assinatura já está cancelada, então cada ação bem-sucedida é
     * um evento novo). `periodoPagoAte` só quando ainda vigente.
     */
    async notificarAssinaturaCancelada(dados: {
      nutricionistaId: string;
      chave: string;
      periodoPagoAte: Date | null;
      vip: boolean;
    }): Promise<void> {
      const agora = new Date();
      const periodoPagoAte =
        dados.periodoPagoAte && dados.periodoPagoAte > agora
          ? dados.periodoPagoAte
          : null;
      await registrarEEnviar(
        "assinatura_cancelada",
        dados.chave,
        dados.nutricionistaId,
        (nome, planoLink) =>
          montarEmailAssinaturaCancelada(
            { nome, periodoPagoAte, vip: dados.vip },
            planoLink,
            emailSuporte(),
          ),
        agora,
      );
    },

    /**
     * Varredura do agendador (laço de 5 minutos): reenvia pendentes
     * recentes e avisa fim de teste e fim de tolerância dentro da
     * janela de 7 dias. Nunca lança — um item falhar não impede os
     * demais nem o restante do agendador.
     */
    async varrerPrazos(
      agora = new Date(),
    ): Promise<{ reenviados: number; avisos: number }> {
      const resultado = { reenviados: 0, avisos: 0 };
      try {
        if (!emailConfigurado()) return resultado;
        const janelaInicio = new Date(
          agora.getTime() - JANELA_VARREDURA_DIAS * DIA_MS,
        );

        // Reenvio dos pendentes (falha anterior do SES). O
        // destinatário é buscado na hora: se o e-mail da conta
        // mudou, o aviso vai para o endereço atual.
        const pendentes = await emails.listarPendentes(janelaInicio);
        for (const pendente of pendentes) {
          try {
            const perfil = await nutritionists.findProfile(
              pendente.nutricionistaId,
            );
            if (!perfil || perfil.deletadoEm) continue;
            if (await tentarEnviar(pendente, perfil.email, agora)) {
              resultado.reenviados += 1;
            }
          } catch {
            // Um pendente falhar não impede os demais.
          }
        }

        const assinaturas = await subscriptions.findAll();

        // Fim de teste: status continua "teste" com trialFimEm no
        // passado (expira por derivação). A chave carrega o fim do
        // teste: um teste novo no futuro geraria outro aviso.
        for (const assinatura of assinaturas) {
          if (
            assinatura.status !== "teste" ||
            !assinatura.trialFimEm ||
            assinatura.trialFimEm > agora ||
            assinatura.trialFimEm < janelaInicio
          ) {
            continue;
          }
          const trialFimEm = assinatura.trialFimEm;
          await registrarEEnviar(
            "fim_teste",
            `fim-teste:${assinatura.nutricionistaId}:${trialFimEm.toISOString()}`,
            assinatura.nutricionistaId,
            (nome, planoLink) =>
              montarEmailFimTeste({ nome, trialFimEm }, planoLink, emailSuporte()),
            agora,
          );
          resultado.avisos += 1;
        }

        // Fim de tolerância: cobrança ainda vencida, vencimento + 7
        // dias já passou (dentro da janela) e assinatura
        // inadimplente. Se pagou, a cobrança vira "paga" no webhook
        // e sai daqui; se cancelou, o status sai de inadimplente.
        const porId = new Map(assinaturas.map((a) => [a.id, a]));
        const todasCobrancas = await cobrancas.findAll();
        for (const cobranca of todasCobrancas) {
          if (cobranca.status !== "vencida") continue;
          const fimTolerancia = new Date(
            cobranca.vencimento.getTime() +
              DIAS_TOLERANCIA_ASSINATURA * DIA_MS,
          );
          if (fimTolerancia > agora || fimTolerancia < janelaInicio) {
            continue;
          }
          const assinatura = porId.get(cobranca.assinaturaId);
          if (!assinatura || assinatura.status !== "inadimplente") {
            continue;
          }
          await registrarEEnviar(
            "fim_tolerancia",
            `fim-tolerancia:${cobranca.asaasPaymentId ?? cobranca.id}`,
            assinatura.nutricionistaId,
            (nome, planoLink) =>
              montarEmailFimTolerancia(
                {
                  nome,
                  valor: cobranca.valor,
                  vencimento: cobranca.vencimento,
                  formaPagamento: cobranca.formaPagamento,
                },
                planoLink,
                emailSuporte(),
              ),
            agora,
          );
          resultado.avisos += 1;
        }
      } catch (error) {
        log?.error(
          `Varredura de e-mails de assinatura falhou: ${
            error instanceof Error ? error.name : "erro desconhecido"
          }`,
        );
      }
      return resultado;
    },
  };
}
