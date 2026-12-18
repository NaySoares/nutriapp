import {
  PLANOS_ASSINATURA,
  mapAsaasBillingType,
  mapAsaasPaymentStatus,
  mapAsaasStatus,
  statusAssinaturaEfetivo,
  tipoPlanoDeStatus,
  type Assinatura,
  type CobrancaAssinatura,
  type FormaPagamentoAssinatura,
  type PlanoAssinatura,
  type PlanoAssinaturaId,
} from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  ChargeRepository,
  ChargeRow,
} from "../repositories/chargeRepository.js";
import type {
  SubscriptionRepository,
  SubscriptionRow,
} from "../repositories/subscriptionRepository.js";
import {
  billingTypeDeMetodo,
  type AsaasGateway,
  type AsaasSubscriptionData,
} from "./asaasGateway.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import { resolvePersonaOwner } from "./personaService.js";
import type { SubscriptionEmailService } from "./subscriptionEmailService.js";

export type SubscriptionResult<T> =
  | { success: true; data: T }
  | { success: false; reason: string; mensagem?: string };

type SubscriptionServiceDependencies = {
  sessions: SessionRepository;
  subscriptions: SubscriptionRepository;
  gateway: AsaasGateway;
  // Opcional: sem ele não dá para validar a persona — um header de
  // persona é rejeitado com PERSONA_INVALIDA (ver personaService.ts).
  nutritionists?: NutritionistRepository;
  // Opcional: sem ele o histórico de cobranças vem vazio.
  cobrancas?: ChargeRepository;
  // Opcional: e-mails transacionais da assinatura (cobrança gerada,
  // pagamento confirmado, vencida, cancelamento). Sem ele, nenhum
  // e-mail é disparado pelo webhook. O serviço nunca lança: falha de
  // e-mail não derruba o webhook.
  emailsAssinatura?: Pick<
    SubscriptionEmailService,
    | "notificarCobrancaGerada"
    | "notificarPagamentoConfirmado"
    | "notificarCobrancaVencida"
    | "notificarAssinaturaCancelada"
  >;
};

function planosPublicos(): PlanoAssinatura[] {
  return PLANOS_ASSINATURA.map(
    ({ id, nome, descricao, recursos, preco }) => ({
      id,
      nome,
      descricao,
      recursos,
      preco,
    }),
  );
}

type PlanoCatalogo = (typeof PLANOS_ASSINATURA)[number];

function planoPorId(planoId: string | null): PlanoCatalogo | undefined {
  return PLANOS_ASSINATURA.find((plano) => plano.id === planoId);
}

function toCobranca(row: ChargeRow): CobrancaAssinatura {
  return {
    id: row.id,
    valor: row.valor,
    vencimento: row.vencimento.toISOString(),
    formaPagamento: row.formaPagamento,
    status: row.status,
    pagoEm: row.pagoEm ? row.pagoEm.toISOString() : null,
  };
}

function toAssinatura(
  row: SubscriptionRow | null,
  cobrancas: ChargeRow[],
  cobrancaConfigurada: boolean,
  agora = new Date(),
): Assinatura {
  const semPlano: Assinatura = {
    planoId: null,
    planoNome: null,
    status: "sem_plano",
    tipoPlano: null,
    inicioEm: null,
    renovacaoEm: null,
    cancelamentoAgendado: false,
    cobrancaConfigurada,
    trialInicioEm: null,
    trialFimEm: null,
    testeExpirado: false,
    proximaFormaPagamento: null,
    proximaCobranca: null,
    cobrancas: [],
  };
  if (!row) return semPlano;
  const plano = planoPorId(row.planoId);
  const status = statusAssinaturaEfetivo(row.status, row.trialFimEm, agora);
  const testeExpirado =
    row.status === "teste" && status === "sem_plano";
  // Próxima cobrança: só em assinatura paga com período vigente. O
  // valor é o do catálogo; a data é o fim do período sincronizado.
  const proximaCobranca =
    (status === "ativa" || status === "inadimplente") &&
    row.currentPeriodEnd
      ? {
          data: row.currentPeriodEnd.toISOString(),
          valor: plano ? plano.valorMensal : 0,
        }
      : null;
  return {
    planoId: plano ? plano.id : null,
    planoNome: plano ? plano.nome : null,
    status,
    tipoPlano: tipoPlanoDeStatus(status),
    inicioEm: row.criadoEm.toISOString(),
    renovacaoEm: row.currentPeriodEnd
      ? row.currentPeriodEnd.toISOString()
      : null,
    cancelamentoAgendado: row.cancelAtPeriodEnd,
    cobrancaConfigurada,
    trialInicioEm: row.trialInicioEm
      ? row.trialInicioEm.toISOString()
      : null,
    trialFimEm: row.trialFimEm ? row.trialFimEm.toISOString() : null,
    testeExpirado,
    proximaFormaPagamento:
      status === "ativa" || status === "inadimplente"
        ? row.proximaFormaPagamento
        : null,
    proximaCobranca,
    cobrancas: cobrancas.map(toCobranca),
  };
}

/**
 * Status do gateway que pode ser gravado em `assinaturas`. Status
 * desconhecido devolve null: sem ele, a sincronização mantém o status
 * gravado em vez de inventar um.
 */
function toStoredStatus(
  status: string,
): "ativa" | "inadimplente" | "cancelada" | "teste" | null {
  // O gateway só devolve status de assinatura paga; "vip" e "teste"
  // são locais e nunca vêm daqui.
  switch (mapAsaasStatus(status)) {
    case "ativa":
      return "ativa";
    case "inadimplente":
      return "inadimplente";
    case "cancelada":
      return "cancelada";
    default:
      return null;
  }
}

/**
 * Sincroniza a linha local com a assinatura do gateway (fonte da
 * verdade do status das assinaturas pagas). Devolve a linha atualizada,
 * ou a linha existente quando o gateway não responde ou o valor não é
 * um dos nossos — nunca quebra a leitura por falha de sincronização.
 * Um VIP nunca é sobrescrito pela sincronização: ele é local, dado
 * pelo admin, e o gateway não sabe dele. O gateway não tem
 * cancelamento agendado para o fim do período: `cancelAtPeriodEnd`
 * não é tocado.
 */
async function syncFromAsaas(
  deps: SubscriptionServiceDependencies,
  row: SubscriptionRow,
  remote: AsaasSubscriptionData | null,
): Promise<SubscriptionRow> {
  if (!remote) return row;
  if (row.status === "vip") return row;
  const planoId = deps.gateway.planIdForValue(remote.value) ?? row.planoId;
  const status = toStoredStatus(remote.status) ?? row.status;
  const mudou =
    planoId !== row.planoId ||
    status !== row.status ||
    remote.nextDueDate?.getTime() !== row.currentPeriodEnd?.getTime();
  if (!mudou) return row;
  return deps.subscriptions.upsertByNutritionistId(row.nutricionistaId, {
    asaasCustomerId: remote.customerId,
    asaasSubscriptionId: remote.id,
    planoId: planoId as PlanoAssinaturaId,
    status,
    currentPeriodEnd: remote.nextDueDate,
  });
}

/**
 * Sincroniza a assinatura pelo ID do gateway, buscando o estado atual
 * na API. Sem resposta da API, usa o `fallbackStatus` quando informado
 * (o evento do webhook já diz o que aconteceu); sem fallback, devolve
 * false e o chamador ignora o evento. VIP nunca é sincronizado.
 */
async function syncSubscriptionById(
  deps: SubscriptionServiceDependencies,
  subscriptionId: string,
  fallbackStatus?:
    | "ativa"
    | "inadimplente"
    | "cancelada"
    | "teste",
): Promise<boolean> {
  const row =
    await deps.subscriptions.findByAsaasSubscriptionId(subscriptionId);
  if (!row) return false;
  if (row.status === "vip") return true;
  let remote: AsaasSubscriptionData | null = null;
  try {
    remote = await deps.gateway.getSubscription(subscriptionId);
  } catch {
    remote = null;
  }
  if (remote) {
    await syncFromAsaas(deps, row, remote);
    return true;
  }
  if (!fallbackStatus) return false;
  await deps.subscriptions.upsertByNutritionistId(row.nutricionistaId, {
    planoId: row.planoId as PlanoAssinaturaId,
    status: fallbackStatus,
  });
  return true;
}

export function createSubscriptionService({
  sessions,
  subscriptions,
  gateway,
  nutritionists,
  cobrancas,
  emailsAssinatura,
}: SubscriptionServiceDependencies) {
  /**
   * Dispara um e-mail de assinatura sem nunca derrubar o webhook: o
   * serviço de e-mail já trata as próprias falhas, e esta proteção
   * cobre qualquer falha inesperada — o gateway não deve reenviar o
   * evento por causa de e-mail.
   */
  async function avisarPorEmail(
    aviso: (() => Promise<void>) | undefined,
  ): Promise<void> {
    try {
      await aviso?.();
    } catch {
      // Best-effort: pendências são reenviadas pela varredura.
    }
  }

  async function carregarCobrancas(
    row: SubscriptionRow | null,
  ): Promise<ChargeRow[]> {
    if (!row || !cobrancas) return [];
    try {
      return await cobrancas.listByAssinaturaId(row.id);
    } catch {
      // Histórico indisponível não quebra a aba.
      return [];
    }
  }

  return {
    /**
     * Plano ativo do nutricionista da sessão. Quando o gateway está
     * configurado e há uma assinatura paga, o status é atualizado a
     * partir do gateway (best-effort: falha de rede mantém o dado
     * gravado). Em modo persona, a assinatura do alvo (só leitura —
     * checkout, portal e troca de forma de pagamento são bloqueados no
     * controller, ver personaHeader.ts).
     */
    async getSubscription(
      sessionId: string,
      personaAlvoId?: string | null,
    ): Promise<
      SubscriptionResult<{ assinatura: Assinatura; planos: PlanoAssinatura[] }>
    > {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const nutritionistId = dono.ownerId;
      let row = await subscriptions.findByNutritionistId(nutritionistId);
      if (row?.asaasSubscriptionId && gateway.configured) {
        try {
          const remote = await gateway.getSubscription(
            row.asaasSubscriptionId,
          );
          row = await syncFromAsaas(
            { sessions, subscriptions, gateway },
            row,
            remote,
          );
        } catch {
          // Gateway fora do ar: devolve o dado gravado, sem falhar a tela.
        }
      }
      const historico = await carregarCobrancas(row);
      return {
        success: true,
        data: {
          assinatura: toAssinatura(row, historico, gateway.configured),
          planos: planosPublicos(),
        },
      };
    },

    /**
     * Cria a assinatura no gateway na forma de pagamento escolhida
     * ao assinar (cartão recorrente automático; Pix/boleto mês a
     * mês; sem escolha, Pix) e devolve a
     * URL da primeira cobrança para o nutricionista pagar. O cliente
     * do gateway é criado quando ainda não existe (nome/e-mail do
     * perfil + CPF/telefone/endereço dos dados de cadastro) e
     * atualizado com o cadastro atual quando já existe. Sem CPF
     * cadastrado recusa antes de chamar o gateway (o Asaas exige
     * `cpfCnpj`), com mensagem apontando para Configurações > Conta.
     * Sem Pix Automático: o Pix é o QR comum de cada ciclo — decisão do usuário, ver docs/decisoes.md.
     * Um teste ativo vira assinatura paga (as datas do teste são
     * limpas), mas só com `confirmarInicioImediato`: assinar
     * substitui o teste — a assinatura paga começa já e os dias
     * restantes de teste não são somados ao período pago —, então
     * sem a confirmação explícita o checkout é recusado para
     * ninguém perder os dias restantes sem querer. Um VIP não
     * assina — o acesso já é gratuito e a saída do VIP é pela
     * revogação no admin. Teste já expirado, conta sem plano e
     * assinatura cancelada assinam sem confirmação (não há dias
     * de teste a perder; restaurada expirada não ganha novo teste).
     */
    async createCheckout(
      sessionId: string,
      planoId: PlanoAssinaturaId,
      confirmarInicioImediato = false,
      metodo: FormaPagamentoAssinatura = "pix",
    ): Promise<SubscriptionResult<{ url: string }>> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      const plano = planoPorId(planoId);
      if (!gateway.configured || !plano) {
        return { success: false, reason: "ASAAS_NAO_CONFIGURADO" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      if (row?.status === "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você já tem acesso VIP sem cobrança. Para assinar o plano pago, peça a um administrador para revogar o VIP.",
        };
      }
      const testeVigente =
        row?.status === "teste" &&
        row.trialFimEm !== null &&
        row.trialFimEm > new Date();
      if (testeVigente && !confirmarInicioImediato) {
        const diasRestantes = Math.max(
          1,
          Math.ceil(
            (row!.trialFimEm!.getTime() - Date.now()) / (24 * 60 * 60 * 1000),
          ),
        );
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Você ainda tem ${diasRestantes} dia${diasRestantes === 1 ? "" : "s"} de teste gratuito. Assinar agora substitui o teste: a assinatura paga começa já e os dias restantes não são somados. Confirme para iniciar a assinatura agora.`,
        };
      }
      // CPF é pré-requisito para assinar: o Asaas exige `cpfCnpj` na
      // criação do cliente e recusa a cobrança sem ele. Sem CPF no
      // cadastro, recusa aqui com o caminho para cadastrar — nunca o
      // erro cru do gateway. Vale mesmo com cliente já criado no
      // Asaas: o cadastro é a fonte dos dados da cobrança.
      const profile = nutritionists
        ? await nutritionists.findProfile(nutritionistId)
        : null;
      const cadastro = nutritionists
        ? await nutritionists.findCadastro(nutritionistId)
        : null;
      if (!profile) {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            "Não foi possível identificar o nutricionista para criar a cobrança.",
        };
      }
      if (!cadastro?.cpf) {
        return {
          success: false,
          reason: "CPF_NAO_CADASTRADO",
          mensagem:
            "Para assinar, cadastre seu CPF em Configurações > Conta, no bloco Dados de cadastro. Depois volte aqui e assine de novo.",
        };
      }
      try {
        const { url, subscription } = await gateway.createCheckoutSession({
          customerId: row?.asaasCustomerId ?? null,
          customer: {
            nome: profile.nome,
            email: profile.email,
            cpf: cadastro.cpf,
            telefone: cadastro.telefone,
            enderecoCep: cadastro.enderecoCep,
            enderecoRua: cadastro.enderecoRua,
            enderecoNumero: cadastro.enderecoNumero,
            enderecoComplemento: cadastro.enderecoComplemento,
            enderecoBairro: cadastro.enderecoBairro,
            enderecoCidade: cadastro.enderecoCidade,
            enderecoUf: cadastro.enderecoUf,
          },
          value: plano.valorMensal,
          nutricionistaId: nutritionistId,
          metodo,
        });
        const status = toStoredStatus(subscription.status);
        await subscriptions.upsertByNutritionistId(nutritionistId, {
          asaasCustomerId: subscription.customerId,
          asaasSubscriptionId: subscription.id,
          planoId,
          status: status ?? "ativa",
          currentPeriodEnd: subscription.nextDueDate,
          cancelAtPeriodEnd: false,
          trialInicioEm: null,
          trialFimEm: null,
          // A forma escolhida ao assinar vale para a próxima
          // cobrança em diante, até uma troca posterior.
          proximaFormaPagamento: metodo,
        });
        return { success: true, data: { url } };
      } catch (error) {
        // Falha do gateway vira mensagem amigável, nunca JSON cru.
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            error instanceof Error
              ? error.message
              : "Não foi possível criar a cobrança. Tente novamente mais tarde.",
        };
      }
    },

    /**
     * Troca a forma de pagamento da próxima cobrança (cartão, Pix
     * ou boleto).
     * Só em assinatura paga: VIP não tem cobrança e teste ainda não
     * tem. Com o gateway configurado e assinatura nele, a troca é
     * aplicada lá também; sem ele, só fica salva no sistema e vale
     * para a próxima cobrança assim que a cobrança existir — a
     * resposta diz se sincronizou (`gatewaySincronizado`).
     */
    async updatePaymentMethod(
      sessionId: string,
      metodo: FormaPagamentoAssinatura,
    ): Promise<
      SubscriptionResult<{ metodo: FormaPagamentoAssinatura; gatewaySincronizado: boolean }>
    > {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      if (!row) {
        return { success: false, reason: "SEM_ASSINATURA" };
      }
      const status = statusAssinaturaEfetivo(row.status, row.trialFimEm);
      if (status !== "ativa" && status !== "inadimplente") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "A forma de pagamento só pode ser trocada numa assinatura paga ativa.",
        };
      }
      let gatewaySincronizado = false;
      if (gateway.configured && row.asaasSubscriptionId) {
        try {
          await gateway.updateBillingType({
            subscriptionId: row.asaasSubscriptionId,
            billingType: billingTypeDeMetodo(metodo),
          });
          gatewaySincronizado = true;
        } catch (error) {
          return {
            success: false,
            reason: "GATEWAY_ERRO",
            mensagem:
              error instanceof Error
                ? error.message
                : "Não foi possível trocar a forma de pagamento. Tente novamente mais tarde.",
          };
        }
      }
      await subscriptions.upsertByNutritionistId(nutritionistId, {
        planoId: row.planoId as PlanoAssinaturaId,
        status: row.status,
        proximaFormaPagamento: metodo,
      });
      return {
        success: true,
        data: { metodo, gatewaySincronizado },
      };
    },

    /**
     * Devolve a URL da cobrança mais recente da assinatura (página do
     * gateway para ver e pagar a fatura). O gateway não tem um portal
     * do cliente: troca de cartão e cancelamento pelo nutricionista
     * ficam para depois — o cancelamento hoje é feito pelo admin.
     */
    async createPortal(
      sessionId: string,
    ): Promise<SubscriptionResult<{ url: string }>> {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      if (!gateway.configured) {
        return { success: false, reason: "ASAAS_NAO_CONFIGURADO" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      if (!row?.asaasSubscriptionId) {
        return { success: false, reason: "SEM_ASSINATURA" };
      }
      try {
        const { url } = await gateway.createPortalSession({
          subscriptionId: row.asaasSubscriptionId,
        });
        return { success: true, data: { url } };
      } catch (error) {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            error instanceof Error
              ? error.message
              : "Não foi possível abrir a cobrança. Tente novamente mais tarde.",
        };
      }
    },

    /**
     * Recebe um evento de webhook do gateway (já com o token
     * verificado). Eventos desconhecidos são ignorados com 200 — o
     * gateway não deve reenviar o que não nos diz respeito. O webhook
     * é a fonte da verdade do status — nunca a página de retorno do
     * navegador. Eventos de pagamento também registram a cobrança no
     * histórico da aba.
     */
    async handleWebhook(
      event: unknown,
      token: string | undefined,
    ): Promise<SubscriptionResult<{ handled: boolean }>> {
      if (!gateway.verifyWebhookToken(token)) {
        return { success: false, reason: "INVALID_WEBHOOK_SIGNATURE" };
      }
      if (!event || typeof event !== "object") {
        return { success: true, data: { handled: false } };
      }
      const payload = event as {
        event?: unknown;
        subscription?: Record<string, unknown>;
        payment?: Record<string, unknown>;
      };
      const type = typeof payload.event === "string" ? payload.event : null;
      if (!type) return { success: true, data: { handled: false } };

      if (
        type === "SUBSCRIPTION_CREATED" ||
        type === "SUBSCRIPTION_UPDATED"
      ) {
        const subscriptionId =
          typeof payload.subscription?.id === "string"
            ? payload.subscription.id
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const handled = await syncSubscriptionById(
          { sessions, subscriptions, gateway },
          subscriptionId,
        );
        return { success: true, data: { handled } };
      }

      if (
        type === "SUBSCRIPTION_DELETED" ||
        type === "SUBSCRIPTION_INACTIVATED" ||
        type === "SUBSCRIPTION_EXPIRED"
      ) {
        // Assinatura encerrada no gateway: marca cancelada sem buscar na
        // API (a assinatura pode já não existir lá). VIP não é tocado.
        const subscriptionId =
          typeof payload.subscription?.id === "string"
            ? payload.subscription.id
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        const row =
          await subscriptions.findByAsaasSubscriptionId(subscriptionId);
        if (!row) return { success: true, data: { handled: false } };
        if (row.status === "vip") {
          return { success: true, data: { handled: true } };
        }
        const jaCancelada = row.status === "cancelada";
        await subscriptions.upsertByNutritionistId(row.nutricionistaId, {
          planoId: row.planoId as PlanoAssinaturaId,
          status: "cancelada",
        });
        // E-mail de cancelamento só na transição: se já estava
        // cancelada (ex.: pelo admin, que já avisou), o evento do
        // gateway não gera um segundo aviso. A chave pelo id da
        // assinatura também barra a repetição do mesmo evento.
        if (!jaCancelada && emailsAssinatura) {
          await avisarPorEmail(() =>
            emailsAssinatura.notificarAssinaturaCancelada({
              nutricionistaId: row.nutricionistaId,
              chave: `assinatura-cancelada:gateway:${subscriptionId}`,
              periodoPagoAte: row.currentPeriodEnd,
              vip: false,
            }),
          );
        }
        return { success: true, data: { handled: true } };
      }

      if (
        type === "PAYMENT_CREATED" ||
        type === "PAYMENT_RECEIVED" ||
        type === "PAYMENT_CONFIRMED" ||
        type === "PAYMENT_OVERDUE"
      ) {
        const payment = payload.payment ?? null;
        const subscriptionId =
          typeof payment?.subscription === "string"
            ? payment.subscription
            : null;
        if (!subscriptionId) {
          return { success: true, data: { handled: false } };
        }
        // PAYMENT_CREATED não diz o status da assinatura (cobrança
        // nova não é pagamento nem atraso): sincroniza se a API
        // responder, mas sem fallback — e o registro da cobrança e o
        // e-mail acontecem mesmo sem resposta da API, a partir da
        // linha local. Os demais eventos têm fallback do próprio
        // evento, como antes.
        let handled: boolean;
        if (type === "PAYMENT_CREATED") {
          const row =
            await subscriptions.findByAsaasSubscriptionId(subscriptionId);
          if (!row) return { success: true, data: { handled: false } };
          await syncSubscriptionById(
            { sessions, subscriptions, gateway },
            subscriptionId,
          );
          handled = true;
        } else {
          handled = await syncSubscriptionById(
            { sessions, subscriptions, gateway },
            subscriptionId,
            type === "PAYMENT_OVERDUE" ? "inadimplente" : "ativa",
          );
        }
        // Registra a cobrança no histórico (idempotente pelo id do
        // pagamento; o webhook pode reenviar o mesmo evento) e
        // dispara o e-mail do evento (idempotente pela chave do
        // pagamento — ver subscriptionEmailService.ts). VIP não
        // recebe e-mail de cobrança: não há cobrança no VIP.
        if (handled && payment) {
          const row =
            await subscriptions.findByAsaasSubscriptionId(subscriptionId);
          const paymentId =
            typeof payment.id === "string" ? payment.id : null;
          const valor =
            typeof payment.value === "number" ? payment.value : null;
          const vencimento =
            typeof payment.dueDate === "string"
              ? new Date(`${payment.dueDate}T00:00:00.000Z`)
              : null;
          const statusPagamento =
            typeof payment.status === "string" ? payment.status : "";
          if (row && paymentId && valor !== null && vencimento) {
            const pagoEmRaw =
              typeof payment.confirmedDate === "string"
                ? payment.confirmedDate
                : typeof payment.paymentDate === "string"
                  ? payment.paymentDate
                  : null;
            const formaPagamento = mapAsaasBillingType(
              typeof payment.billingType === "string"
                ? payment.billingType
                : null,
            );
            const pagoEm = pagoEmRaw ? new Date(pagoEmRaw) : null;
            const novoStatus = mapAsaasPaymentStatus(statusPagamento);
            // Evento fora de ordem (retry do PAYMENT_CREATED depois
            // do pagamento, por exemplo) não rebaixa uma cobrança já
            // paga nem gera aviso atrasado de cobrança gerada/vencida.
            let existente: ChargeRow | null = null;
            if (cobrancas) {
              try {
                existente =
                  await cobrancas.findByGatewayPaymentId(paymentId);
                const rebaixaPaga =
                  existente?.status === "paga" && novoStatus !== "paga";
                if (!rebaixaPaga) {
                  await cobrancas.upsertByGatewayPaymentId(
                    row.id,
                    paymentId,
                    {
                      valor,
                      vencimento,
                      formaPagamento,
                      status: novoStatus,
                      pagoEm,
                    },
                  );
                }
              } catch {
                // O histórico não pode derrubar o webhook: o status já
                // foi sincronizado acima.
              }
            }
            const avisoAtrasado =
              (type === "PAYMENT_CREATED" &&
                existente !== null &&
                existente.status !== "pendente") ||
              (type === "PAYMENT_OVERDUE" &&
                existente?.status === "paga");
            if (emailsAssinatura && row.status !== "vip" && !avisoAtrasado) {
              const dados = {
                nutricionistaId: row.nutricionistaId,
                asaasPaymentId: paymentId,
                valor,
                vencimento,
                formaPagamento,
              };
              if (type === "PAYMENT_CREATED") {
                await avisarPorEmail(() =>
                  emailsAssinatura.notificarCobrancaGerada(dados),
                );
              } else if (type === "PAYMENT_OVERDUE") {
                await avisarPorEmail(() =>
                  emailsAssinatura.notificarCobrancaVencida(dados),
                );
              } else {
                await avisarPorEmail(() =>
                  emailsAssinatura.notificarPagamentoConfirmado({
                    ...dados,
                    pagoEm,
                  }),
                );
              }
            }
          }
        }
        return { success: true, data: { handled } };
      }

      return { success: true, data: { handled: false } };
    },
  };
}

export type SubscriptionService = ReturnType<typeof createSubscriptionService>;
