import { randomUUID } from "node:crypto";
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
import type { AuditRecorder } from "./auditService.js";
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
  // Opcional: auditoria do cancelamento pelo próprio nutricionista.
  audit?: AuditRecorder;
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
    !row.cancelAtPeriodEnd &&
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
      (status === "ativa" || status === "inadimplente") &&
      !row.cancelAtPeriodEnd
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
  audit,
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

  // Nutricionistas com checkout em andamento (trava anti-duplicidade
  // em memória; ver createCheckout).
  const checkoutEmAndamento = new Set<string>();

  /** Data em pt-BR (UTC: os vencimentos são gravados à meia-noite UTC). */
  function formatarData(data: Date): string {
    return data.toLocaleDateString("pt-BR", { timeZone: "UTC" });
  }

  /**
   * Falha do gateway vira mensagem clara em pt-BR para o
   * nutricionista; o detalhe cru fica só no log do servidor.
   */
  function erroGateway<T>(
    contexto: string,
    error: unknown,
    mensagem: string,
  ): SubscriptionResult<T> {
    console.error(`Falha no gateway de pagamento (${contexto}):`, error);
    return { success: false, reason: "GATEWAY_ERRO", mensagem };
  }

  /**
   * Estado da assinatura guardada lá no gateway, para o checkout não
   * duplicar cobrança:
   * - `sem_vinculo`: não há assinatura no gateway (ou ele não está
   *   configurado) — vale só o registro local;
   * - `ativa`/`inadimplente`: continua cobrando lá;
   * - `encerrada`: removida/inativa/expirada lá — assinar de novo é
   *   reassinatura, sem duplicidade;
   * - `desconhecido`: o gateway não respondeu — não dá para afirmar
   *   que não há cobrança ativa, então o checkout não prossegue.
   */
  async function estadoRemoto(
    row: SubscriptionRow | null,
  ): Promise<
    | { tipo: "sem_vinculo" | "encerrada" | "desconhecido" }
    | {
        tipo: "ativa" | "inadimplente";
        remote: AsaasSubscriptionData;
      }
  > {
    if (!row?.asaasSubscriptionId || !gateway.configured) {
      return { tipo: "sem_vinculo" };
    }
    let remote: AsaasSubscriptionData | null;
    try {
      remote = await gateway.getSubscription(row.asaasSubscriptionId);
    } catch {
      return { tipo: "desconhecido" };
    }
    if (!remote) return { tipo: "encerrada" };
    const status = toStoredStatus(remote.status);
    if (status === "ativa" || status === "inadimplente") {
      return { tipo: status, remote };
    }
    if (status === "cancelada") return { tipo: "encerrada" };
    return { tipo: "desconhecido" };
  }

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
   *
   * Quem já assina não assina de novo: assinatura ativa ou com
   * cobrança em atraso recusa o checkout (uma segunda assinatura
   * cobraria em dobro e não quitaria o atraso — o caminho é pagar
   * a cobrança aberta em Gerenciar cobrança). O estado é conferido
   * no gateway antes: assinatura encerrada lá (removida/inativa)
   * libera a reassinatura, que reusa o mesmo cliente e não ganha
   * novo teste. Se sobrou uma assinatura ativa no gateway de um
   * cancelamento só local (registro cancelado/teste com vínculo
   * vivo lá), ela é cancelada antes de criar a nova — o
   * cancelamento no gateway também exclui a cobrança aberta dela.
   */
  async function executarCheckout(
    nutritionistId: string,
    planoId: PlanoAssinaturaId,
    confirmarInicioImediato = false,
    metodo: FormaPagamentoAssinatura = "pix",
  ): Promise<SubscriptionResult<{ url: string }>> {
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
    // Já assinante não assina de novo (ver o comentário da função).
    // A conferência no gateway distingue reassinatura legítima
    // (assinatura encerrada lá) de duplicidade.
    const remoto = await estadoRemoto(row);
    if (
      (row?.status === "ativa" || row?.status === "inadimplente") &&
      row.cancelAtPeriodEnd &&
      row.currentPeriodEnd !== null &&
      row.currentPeriodEnd > new Date()
    ) {
      // Período já pago com a renovação cancelada (pelo próprio
      // nutricionista ou ao deletar a conta): assinar de novo agora
      // cobraria duas vezes pelo mesmo período.
      return {
        success: false,
        reason: "INVALID_INPUT",
        mensagem: `Sua assinatura já está paga até ${formatarData(row.currentPeriodEnd)} e a renovação foi cancelada. Para não pagar duas vezes pelo mesmo período, assine novamente depois dessa data.`,
      };
    }
    if (row?.status === "ativa" || row?.status === "inadimplente") {
      if (remoto.tipo === "desconhecido") {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            "Não foi possível confirmar o estado da sua assinatura atual agora. Tente novamente em alguns minutos — assim você não corre o risco de gerar uma cobrança duplicada.",
        };
      }
      const periodoVigente =
        row.currentPeriodEnd === null || row.currentPeriodEnd > new Date();
      const cobrando =
        remoto.tipo === "ativa" ||
        remoto.tipo === "inadimplente" ||
        (remoto.tipo === "sem_vinculo" && periodoVigente);
      if (cobrando) {
        // Mantém o registro local alinhado com o gateway (ex.: o
        // atraso ainda não tinha sido sincronizado).
        if (
          (remoto.tipo === "ativa" || remoto.tipo === "inadimplente") &&
          remoto.tipo !== row.status
        ) {
          await syncFromAsaas(
            { sessions, subscriptions, gateway },
            row,
            remoto.remote,
          ).catch(() => undefined);
        }
        if (row.status === "inadimplente" || remoto.tipo === "inadimplente") {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Você já tem uma assinatura com cobrança em atraso. Assinar de novo criaria uma segunda assinatura e não quitaria o atraso: pague a cobrança aberta em Gerenciar cobrança, nesta mesma aba, para regularizar.",
          };
        }
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Você já tem uma assinatura ativa${row.currentPeriodEnd ? `, com renovação em ${formatarData(row.currentPeriodEnd)}` : ""}. Para trocar a forma de pagamento ou ver a fatura, use os blocos desta aba — assinar de novo criaria uma segunda cobrança.`,
        };
      }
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
    // Sobrou assinatura viva no gateway de um registro que aqui já
    // não é assinatura paga (cancelamento só local, por exemplo)?
    // Cancela antes de criar a nova: sem isso as duas cobrariam, e
    // a cobrança aberta da antiga continuaria pagável. Se não der
    // para confirmar/cancelar, não cria nada.
    if (
      row &&
      row.status !== "ativa" &&
      row.status !== "inadimplente" &&
      row.asaasSubscriptionId
    ) {
      if (remoto.tipo === "desconhecido") {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            "Não foi possível confirmar o estado da sua assinatura anterior agora. Tente novamente em alguns minutos — assim você não corre o risco de gerar uma cobrança duplicada.",
        };
      }
      if (remoto.tipo === "ativa" || remoto.tipo === "inadimplente") {
        try {
          await gateway.cancelSubscription({
            subscriptionId: row.asaasSubscriptionId,
          });
        } catch (error) {
          return erroGateway(
            "cancelar assinatura anterior no checkout",
            error,
            "Não foi possível encerrar a sua assinatura anterior para criar a nova. Tente novamente em alguns minutos; nenhuma cobrança nova foi criada.",
          );
        }
      }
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
      try {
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
      } catch (error) {
        // A assinatura existe no gateway mas não foi registrada
        // aqui: desfaz a criação para ela não cobrar órfã e a nova
        // tentativa não duplicar.
        const desfeita = await gateway
          .cancelSubscription({ subscriptionId: subscription.id })
          .then(() => true)
          .catch(() => false);
        return erroGateway(
          "registrar assinatura criada no checkout",
          error,
          desfeita
            ? "A assinatura não foi concluída e nenhuma cobrança nova ficou ativa. Tente novamente em alguns minutos."
            : "A assinatura não foi concluída no sistema. Fale com o suporte antes de tentar de novo, para não gerar cobrança duplicada.",
        );
      }
      return { success: true, data: { url } };
    } catch (error) {
      return erroGateway(
        "criar checkout",
        error,
        "Não foi possível criar a cobrança agora. Confira seus dados de cadastro (CPF) em Configurações > Conta e tente novamente em alguns minutos.",
      );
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
     * Checkout com trava contra duplicidade: dois cliques (ou duas
     * abas) ao mesmo tempo não criam duas assinaturas no gateway.
     * A trava é em memória, por nutricionista — vale para esta
     * instância da API; a guarda de "já assinante" em
     * `executarCheckout` é a segunda linha de defesa.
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
      if (checkoutEmAndamento.has(nutritionistId)) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Já existe uma tentativa de assinatura em andamento para a sua conta. Aguarde alguns segundos e confira a aba Plano antes de tentar de novo, para não gerar cobrança duplicada.",
        };
      }
      checkoutEmAndamento.add(nutritionistId);
      try {
        return await executarCheckout(
          nutritionistId,
          planoId,
          confirmarInicioImediato,
          metodo,
        );
      } finally {
        checkoutEmAndamento.delete(nutritionistId);
      }
    },

    /**
     * Troca a forma de pagamento da próxima cobrança (cartão, Pix
     * ou boleto).
     * Só em assinatura paga: VIP não tem cobrança e teste ainda não
     * tem. Com o gateway configurado e assinatura nele, a troca é
     * aplicada lá também — inclusive na cobrança já gerada e ainda
     * pendente (ver asaasGateway.ts); sem ele, só fica salva no
     * sistema e vale para a próxima cobrança assim que a cobrança
     * existir — a resposta diz se sincronizou
     * (`gatewaySincronizado`).
     * Com cobrança vencida (inadimplente, inclusive na tolerância
     * de atraso e no somente-leitura), a troca vale para as
     * próximas cobranças, mas a vencida continua na forma original
     * e precisa ser paga na fatura — a resposta traz esse aviso em
     * `mensagem`. Com a renovação cancelada não há próxima
     * cobrança: a troca é recusada com a data em que o período
     * pago termina.
     */
    async updatePaymentMethod(
      sessionId: string,
      metodo: FormaPagamentoAssinatura,
    ): Promise<
      SubscriptionResult<{
        metodo: FormaPagamentoAssinatura;
        gatewaySincronizado: boolean;
        mensagem?: string;
      }>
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
      if (row.cancelAtPeriodEnd) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `A renovação da sua assinatura foi cancelada${row.currentPeriodEnd ? ` e o período já pago vale até ${formatarData(row.currentPeriodEnd)}` : ""}: não há próxima cobrança para trocar a forma de pagamento. Ao assinar novamente, você escolhe a forma na hora.`,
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
          return erroGateway(
            "trocar forma de pagamento",
            error,
            "Não foi possível trocar a forma de pagamento agora. A forma atual continua valendo; tente novamente em alguns minutos.",
          );
        }
      }
      await subscriptions.upsertByNutritionistId(nutritionistId, {
        planoId: row.planoId as PlanoAssinaturaId,
        status: row.status,
        proximaFormaPagamento: metodo,
      });
      return {
        success: true,
        data: {
          metodo,
          gatewaySincronizado,
          ...(status === "inadimplente"
            ? {
                mensagem:
                  "Forma de pagamento atualizada para as próximas cobranças. A cobrança vencida continua na forma original: pague-a em Gerenciar cobrança, nesta mesma aba, para regularizar o atraso.",
              }
            : {}),
        },
      };
    },

    /**
     * Devolve a URL da cobrança que precisa ser paga (a aberta mais
     * antiga; sem cobrança aberta, a fatura mais recente) — é o
     * caminho para regularizar um atraso, na tolerância e no
     * somente-leitura. O gateway não tem um portal do cliente:
     * trocar de cartão é trocar a forma de pagamento e cancelar é
     * o botão da aba Plano (ver `cancelarAssinatura`). VIP, teste,
     * assinatura cancelada e renovação já cancelada não têm
     * cobrança para abrir: a recusa explica o caminho de cada um
     * em vez de abrir a fatura de uma assinatura encerrada.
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
      if (row.status === "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você tem acesso VIP sem cobrança: não há fatura para abrir.",
        };
      }
      if (row.status === "cancelada") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Sua assinatura está cancelada e não há cobrança aberta para pagar. Para voltar a usar o plano pago, assine novamente nesta aba.",
        };
      }
      if (row.status === "teste") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você está no período de teste gratuito: ainda não há cobrança para abrir. Ao assinar, a primeira fatura aparece aqui.",
        };
      }
      if (row.cancelAtPeriodEnd) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `A renovação da sua assinatura foi cancelada${row.currentPeriodEnd ? ` e o período já pago vale até ${formatarData(row.currentPeriodEnd)}` : ""}: não há cobrança aberta para pagar.`,
        };
      }
      try {
        const { url } = await gateway.createPortalSession({
          subscriptionId: row.asaasSubscriptionId,
        });
        return { success: true, data: { url } };
      } catch (error) {
        return erroGateway(
          "abrir cobrança",
          error,
          "Não foi possível abrir a cobrança agora. Tente novamente em alguns minutos.",
        );
      }
    },

    /**
     * Cancelamento da renovação pelo próprio nutricionista (aba
     * Plano em Configurações — a página de preços promete esse
     * caminho). Só assinatura paga ativa ou com cobrança em atraso
     * cancela: VIP não tem cobrança (a saída é o admin revogar) e o
     * teste gratuito termina sozinho, sem cobrança nenhuma.
     *
     * Cancela ANTES no gateway, como o cancelamento pelo admin
     * (#172): a remoção encerra a recorrência e exclui a cobrança
     * aberta/vencida. Se o gateway falhar — ou houver assinatura lá
     * e ele não estiver acessível aqui — nada muda no registro
     * local e a resposta diz isso, para ninguém achar que parou uma
     * cobrança que continua. Sem assinatura no gateway, o
     * cancelamento é só o registro local.
     *
     * O registro local mantém o status e marca a renovação
     * cancelada (`cancelAtPeriodEnd`): o período já pago vale até o
     * fim, sem reembolso, e depois a conta fica somente leitura com
     * os dados preservados (ver acessoAssinatura.ts). Com cobrança
     * em atraso o período pago já venceu: o acesso de edição
     * encerra e reassinar nesta aba é o caminho de volta. O webhook
     * de assinatura encerrada pode depois marcar o status como
     * cancelada, preservando o agendamento.
     */
    async cancelarAssinatura(
      sessionId: string,
    ): Promise<
      SubscriptionResult<{
        assinatura: Assinatura;
        planos: PlanoAssinatura[];
        mensagem: string;
      }>
    > {
      const nutritionistId = await sessions.findSessionOwner(sessionId);
      if (!nutritionistId) {
        return { success: false, reason: "UNAUTHORIZED" };
      }
      const row = await subscriptions.findByNutritionistId(nutritionistId);
      if (!row) {
        return {
          success: false,
          reason: "SEM_ASSINATURA",
          mensagem:
            "Você não tem uma assinatura paga para cancelar. Para usar o plano pago, assine nesta aba.",
        };
      }
      const agora = new Date();
      const periodoVigente =
        row.currentPeriodEnd !== null && row.currentPeriodEnd > agora;
      if (row.status === "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você tem acesso VIP sem cobrança: não há assinatura paga para cancelar. Para encerrar o VIP, peça a um administrador.",
        };
      }
      if (row.status === "teste") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            row.trialFimEm !== null && row.trialFimEm > agora
              ? `Você está no teste gratuito, sem cobrança: não há o que cancelar. O teste termina sozinho em ${formatarData(row.trialFimEm)} e, se você não assinar, nenhuma cobrança é feita.`
              : "Seu teste gratuito já terminou e não há assinatura paga para cancelar. Para voltar a usar tudo, assine nesta aba.",
        };
      }
      if (row.status === "cancelada" || row.cancelAtPeriodEnd) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            row.cancelAtPeriodEnd && periodoVigente
              ? `A renovação da sua assinatura já foi cancelada. Você continua usando normalmente até ${formatarData(row.currentPeriodEnd as Date)}; depois a conta fica somente para conferência, com seus dados preservados.`
              : "Sua assinatura já está cancelada. Para voltar a usar tudo no sistema, assine novamente nesta aba.",
        };
      }
      // Daqui em diante: ativa ou inadimplente, sem cancelamento.
      if (row.asaasSubscriptionId && !gateway.configured) {
        // Há cobrança viva no gateway, mas ele não está acessível
        // aqui: cancelar só o registro local diria "cancelado"
        // enquanto a cobrança continua. Recusa sem alterar nada.
        console.error(
          "Cancelamento pelo nutricionista com assinatura no Asaas, mas sem gateway configurado: nada foi alterado.",
        );
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            "Não foi possível cancelar a renovação agora. Nada foi alterado e sua assinatura continua como está; tente novamente mais tarde ou fale com o suporte.",
        };
      }
      if (row.asaasSubscriptionId) {
        try {
          await gateway.cancelSubscription({
            subscriptionId: row.asaasSubscriptionId,
          });
        } catch (error) {
          return erroGateway(
            "cancelar renovação pelo nutricionista",
            error,
            "Não foi possível cancelar a renovação agora. Nada foi alterado e sua assinatura continua ativa; tente novamente em alguns minutos.",
          );
        }
      }
      const updated = await subscriptions.cancelarRenovacao(
        nutritionistId,
        "Renovação cancelada pelo próprio nutricionista, sem reembolso",
      );
      if (!updated) {
        return { success: false, reason: "SEM_ASSINATURA" };
      }
      await audit?.record({
        nutricionistaId: nutritionistId,
        acao: "ASSINATURA_CANCELADA",
        entidade: "nutricionista",
        entidadeId: nutritionistId,
        detalhes: `Renovação cancelada pelo próprio nutricionista, sem reembolso${updated.currentPeriodEnd ? `; período pago até ${formatarData(updated.currentPeriodEnd)}` : ""}.`,
      });
      // Mesmo e-mail de assinatura cancelada da #176 (moldura e
      // idempotência dela): o período pago vai no texto quando ainda
      // vigente. Falha de e-mail não desfaz o cancelamento.
      if (emailsAssinatura) {
        await avisarPorEmail(() =>
          emailsAssinatura.notificarAssinaturaCancelada({
            nutricionistaId: nutritionistId,
            chave: `assinatura-cancelada:proprio:${randomUUID()}`,
            periodoPagoAte: updated.currentPeriodEnd,
            vip: false,
          }),
        );
      }
      const historico = await carregarCobrancas(updated);
      return {
        success: true,
        data: {
          assinatura: toAssinatura(updated, historico, gateway.configured),
          planos: planosPublicos(),
          mensagem:
            periodoVigente && updated.currentPeriodEnd
              ? `Renovação cancelada. Você continua usando normalmente até ${formatarData(updated.currentPeriodEnd)}; depois a conta fica somente para conferência, com seus dados preservados. Para voltar, assine novamente nesta aba depois dessa data.`
              : "Assinatura cancelada. A conta fica somente para conferência, com seus dados preservados. Para voltar a usar tudo no sistema, assine novamente nesta aba.",
        },
      };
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
        // Renovação já cancelada (pelo próprio nutricionista ou ao
        // deletar a conta) também já foi avisada naquela ação: o
        // evento do gateway é só a confirmação do encerramento.
        const jaCancelada =
          row.status === "cancelada" || row.cancelAtPeriodEnd;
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
