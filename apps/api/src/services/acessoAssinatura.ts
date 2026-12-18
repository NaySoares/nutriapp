/**
 * Acesso conforme o estado da assinatura (bloqueio sem pagar,
 * decisão do usuário em 2026-12-18; ver docs/decisoes.md).
 *
 * Regras:
 * - Teste vencido, assinatura cancelada ou sem plano: somente
 *   leitura (conferir os dados) até assinar — o web leva para
 *   Configurações > Plano e a API recusa mutações.
 * - Pagamento em atraso (`inadimplente`, ou `ativa` com o período
 *   já vencido sem o webhook ter marcado o atraso): 7 dias de
 *   tolerância usando normalmente, contados do vencimento; depois
 *   disso, somente leitura até regularizar.
 * - Cancelou com o período pago vigente (renovação cancelada,
 *   `cancelAtPeriodEnd`): usa normalmente até o fim do período, sem
 *   reembolso. Cancelamento pelo admin (inclusive revogar VIP) não
 *   agenda para o fim do período: somente leitura na hora.
 * - O bloqueio geral só vale com a cobrança (Asaas) configurada:
 *   sem gateway não há como assinar, então ninguém é bloqueado por
 *   assinatura. Exceção mantida da decisão de 2026-12-15: a conta
 *   restaurada/reiniciada sem assinatura vigente continua somente
 *   leitura mesmo sem gateway (não ganha uso gratuito de volta).
 * - Administrador não tem assinatura e nunca é bloqueado por ela
 *   na própria conta. Em modo persona vale o estado do alvo (o
 *   guard avalia a linha do alvo), como já era na conta restaurada.
 *
 * Função pura, separada dos serviços para os testes cobrirem cada
 * estado sem banco nem gateway. Sem migração: usa status, fim do
 * período, fim do teste e o vencimento da cobrança vencida mais
 * antiga (quando registrada pelo webhook).
 */

export const TOLERANCIA_ATRASO_DIAS = 7;
const DIA_MS = 24 * 60 * 60 * 1000;

export type EstadoAcessoAssinatura =
  | "liberado"
  | "tolerancia"
  | "somente_leitura"
  | "cancelamento_agendado";

export type MotivoSomenteLeitura =
  | "sem_plano"
  | "teste_expirado"
  | "cancelada"
  | "atraso"
  | "restaurada_sem_assinatura";

export type AssinaturaAcessoRow = {
  status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
  currentPeriodEnd: Date | null;
  trialFimEm: Date | null;
  cancelAtPeriodEnd: boolean;
  /** Vencimento da cobrança vencida mais antiga, quando registrada. */
  cobrancaVencidaEm?: Date | null;
  /** Última atualização da linha (reserva para datar o atraso). */
  atualizadoEm?: Date | null;
} | null;

export type AcessoAssinatura = {
  somenteLeitura: boolean;
  estado: EstadoAcessoAssinatura;
  motivo: MotivoSomenteLeitura | null;
  /** Fim da tolerância do atraso (ISO no transporte), null fora dela. */
  toleranciaAteEm: Date | null;
  /** Dias de tolerância restantes (parcial conta como dia), null fora dela. */
  diasRestantesTolerancia: number | null;
  /** Até quando o acesso normal vale no cancelamento agendado. */
  acessoAteEm: Date | null;
};

/** Cobrança configurada = chave do Asaas presente no ambiente. */
export function cobrancaAsaasConfigurada(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return Boolean(env.ASAAS_API_KEY?.trim());
}

function liberado(): AcessoAssinatura {
  return {
    somenteLeitura: false,
    estado: "liberado",
    motivo: null,
    toleranciaAteEm: null,
    diasRestantesTolerancia: null,
    acessoAteEm: null,
  };
}

function somenteLeitura(
  motivo: MotivoSomenteLeitura,
  toleranciaAteEm: Date | null = null,
): AcessoAssinatura {
  return {
    somenteLeitura: true,
    estado: "somente_leitura",
    motivo,
    toleranciaAteEm,
    diasRestantesTolerancia: null,
    acessoAteEm: null,
  };
}

function cancelamentoAgendado(acessoAteEm: Date): AcessoAssinatura {
  return {
    somenteLeitura: false,
    estado: "cancelamento_agendado",
    motivo: null,
    toleranciaAteEm: null,
    diasRestantesTolerancia: null,
    acessoAteEm,
  };
}

/** Atraso: tolerância de 7 dias do vencimento, depois somente leitura. */
function acessoPorAtraso(
  vencimento: Date | null,
  agora: Date,
): AcessoAssinatura {
  // Sem data do vencimento não há como provar a tolerância: o
  // status de atraso já diz que o pagamento venceu.
  if (!vencimento) return somenteLeitura("atraso");
  const toleranciaAteEm = new Date(
    vencimento.getTime() + TOLERANCIA_ATRASO_DIAS * DIA_MS,
  );
  if (agora >= toleranciaAteEm) {
    return somenteLeitura("atraso", toleranciaAteEm);
  }
  return {
    somenteLeitura: false,
    estado: "tolerancia",
    motivo: null,
    toleranciaAteEm,
    diasRestantesTolerancia: Math.max(
      1,
      Math.ceil((toleranciaAteEm.getTime() - agora.getTime()) / DIA_MS),
    ),
    acessoAteEm: null,
  };
}

/**
 * Acesso normal sem depender do gateway (VIP, teste vigente,
 * período pago vigente — inclusive com renovação cancelada). É o
 * critério da conta restaurada quando a cobrança não está
 * configurada; com cobrança, cada estado tem a regra própria acima.
 */
function acessoVigente(row: AssinaturaAcessoRow, agora: Date): boolean {
  if (!row) return false;
  switch (row.status) {
    case "vip":
      return true;
    case "teste":
      return row.trialFimEm !== null && row.trialFimEm > agora;
    case "ativa":
      // Com a renovação cancelada, só o período pago ainda vigente
      // conta — sem data de fim não há período a cumprir.
      if (row.cancelAtPeriodEnd) {
        return row.currentPeriodEnd !== null && row.currentPeriodEnd > agora;
      }
      return row.currentPeriodEnd === null || row.currentPeriodEnd > agora;
    case "cancelada":
      return (
        row.cancelAtPeriodEnd &&
        row.currentPeriodEnd !== null &&
        row.currentPeriodEnd > agora
      );
    default:
      return false;
  }
}

export function avaliarAcessoAssinatura(input: {
  papel?: "NUTRICIONISTA" | "ADMINISTRADOR" | null;
  restauradaEm?: Date | null;
  assinatura: AssinaturaAcessoRow;
  cobrancaConfigurada: boolean;
  agora?: Date;
}): AcessoAssinatura {
  const agora = input.agora ?? new Date();
  const row = input.assinatura;

  // Administrador não tem assinatura: nunca bloqueia a própria conta.
  if (input.papel === "ADMINISTRADOR") return liberado();

  if (!input.cobrancaConfigurada) {
    // Sem gateway ninguém bloqueia por assinatura — exceto a conta
    // restaurada sem assinatura vigente (decisão de 2026-12-15).
    if (input.restauradaEm && !acessoVigente(row, agora)) {
      return somenteLeitura("restaurada_sem_assinatura");
    }
    return liberado();
  }

  if (!row) {
    return somenteLeitura(
      input.restauradaEm ? "restaurada_sem_assinatura" : "sem_plano",
    );
  }

  switch (row.status) {
    case "vip":
      return liberado();
    case "teste":
      return row.trialFimEm !== null && row.trialFimEm > agora
        ? liberado()
        : somenteLeitura("teste_expirado");
    case "ativa": {
      if (row.cancelAtPeriodEnd && row.currentPeriodEnd === null) {
        // Renovação cancelada sem data de fim de período registrada:
        // não há período pago a cumprir.
        return somenteLeitura("cancelada");
      }
      if (row.currentPeriodEnd === null || row.currentPeriodEnd > agora) {
        return row.cancelAtPeriodEnd && row.currentPeriodEnd !== null
          ? cancelamentoAgendado(row.currentPeriodEnd)
          : liberado();
      }
      // Período vencido: renovação cancelada encerra no fim do
      // período; sem cancelamento é atraso (webhook pode atrasar).
      return row.cancelAtPeriodEnd
        ? somenteLeitura("cancelada")
        : acessoPorAtraso(row.cobrancaVencidaEm ?? row.currentPeriodEnd, agora);
    }
    case "inadimplente": {
      // Renovação cancelada pelo próprio nutricionista com cobrança
      // em atraso: a cobrança aberta foi excluída no gateway junto
      // com a assinatura, então não é mais atraso — vale o período
      // já pago (se ainda vigente) e depois somente leitura.
      if (row.cancelAtPeriodEnd) {
        return row.currentPeriodEnd !== null &&
          row.currentPeriodEnd > agora
          ? cancelamentoAgendado(row.currentPeriodEnd)
          : somenteLeitura("cancelada");
      }
      // Vencimento do atraso: a cobrança vencida mais antiga; sem
      // ela, o fim do período já vencido; sem os dois, a última
      // atualização da linha (quando o atraso foi registrado).
      const vencimento =
        row.cobrancaVencidaEm ??
        (row.currentPeriodEnd !== null && row.currentPeriodEnd <= agora
          ? row.currentPeriodEnd
          : (row.atualizadoEm ?? null));
      return acessoPorAtraso(vencimento, agora);
    }
    case "cancelada":
      // Renovação cancelada com período pago vigente usa até o fim;
      // cancelamento do admin/VIP (sem agendamento) é imediato.
      return row.cancelAtPeriodEnd &&
        row.currentPeriodEnd !== null &&
        row.currentPeriodEnd > agora
        ? cancelamentoAgendado(row.currentPeriodEnd)
        : somenteLeitura("cancelada");
  }
}

/** Mensagem pt-BR da recusa de mutação, por motivo. */
export function mensagemSomenteLeitura(motivo: MotivoSomenteLeitura | null): string {
  switch (motivo) {
    case "teste_expirado":
      return "Seu período de teste terminou e a conta está somente para conferência. Assine um plano em Configurações > Plano para voltar a criar e editar.";
    case "cancelada":
      return "Sua assinatura foi cancelada e a conta está somente para conferência. Assine um plano em Configurações > Plano para voltar a criar e editar.";
    case "atraso":
      return "O pagamento da assinatura está em atraso além do prazo de tolerância e a conta está somente para conferência. Regularize em Configurações > Plano para voltar a criar e editar.";
    case "restaurada_sem_assinatura":
      return "Sua conta restaurada está somente para conferência até você assinar um plano. Assine em Configurações > Plano para voltar a criar e editar.";
    default:
      return "Sua conta está somente para conferência porque não há um plano ativo. Assine um plano em Configurações > Plano para voltar a criar e editar.";
  }
}

/** Campos do acesso como viajam no login e no GET /me (datas em ISO). */
export function acessoAssinaturaParaResposta(acesso: AcessoAssinatura) {
  return {
    somenteLeitura: acesso.somenteLeitura,
    acessoAssinatura: acesso.estado,
    motivoSomenteLeitura: acesso.motivo,
    toleranciaAteEm: acesso.toleranciaAteEm?.toISOString() ?? null,
    diasRestantesTolerancia: acesso.diasRestantesTolerancia,
    acessoAteEm: acesso.acessoAteEm?.toISOString() ?? null,
  };
}
