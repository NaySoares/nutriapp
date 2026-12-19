import type { AtendimentoPacienteApp } from "@salgaapp/shared";
import {
  avaliarAcessoAssinatura,
  type AssinaturaAcessoRow,
} from "./acessoAssinatura.js";

/**
 * Vínculo e permissões do paciente no aplicativo (fundação mobile,
 * pacote 3 — decisão do usuário em 2026-12-19; ver docs/decisoes.md).
 *
 * Como a somente-leitura da assinatura da nutricionista reflete no
 * paciente, reutilizando a regra já existente dela
 * (`avaliarAcessoAssinatura`, pacote do bloqueio sem pagar) em vez de
 * duplicar estados e prazos:
 *
 * - Carência de 7 dias do atraso: para o paciente nada muda
 *   (`ativo`) — a tolerância dela já não é somente-leitura.
 * - Nutricionista somente-leitura (teste vencido, cancelada, sem
 *   plano, atraso além da carência, restaurada sem assinatura):
 *   atendimento `pausado`. O paciente continua com diário, plano e
 *   histórico e com as consultas já marcadas; pausa só marcar
 *   consulta nova e enviar mensagem nova. O aviso é acolhedor e não
 *   expõe motivo financeiro ("atendimento pausado no aplicativo").
 * - Voltou a pagar (ou o estado dela volta a liberar): `ativo` de
 *   novo, sem perda — nada é gravado aqui, é derivado na leitura.
 * - Conta da nutricionista deletada: atendimento `encerrado`. O
 *   acesso ao atendimento termina; resta o resgate dos dados (LGPD)
 *   pelo suporte. A sessão do paciente vira limitada ao perfil
 *   mínimo (para o aplicativo mostrar o aviso e o caminho) e ao
 *   logout — ver middleware/pacienteAuth.ts.
 *
 * Consultas e mensagens do aplicativo ainda não existem: esta função
 * e o guard de permissão (middleware/pacientePermissao.ts) são o que
 * os pacotes futuros ligam nas rotas de marcar consulta e de enviar
 * mensagem, e o campo `atendimento` do perfil é o que o aplicativo
 * consome para mostrar o aviso e esconder/desabilitar essas ações.
 */

export type PermissaoPacienteApp = "marcarConsulta" | "enviarMensagem";

/** Mensagem acolhedora da pausa — sem motivo financeiro. */
export const MENSAGEM_ATENDIMENTO_PAUSADO =
  "O atendimento está pausado no aplicativo no momento. Você continua vendo seu plano, seu diário e seu histórico, e suas consultas já marcadas estão mantidas.";

/** Mensagem do encerramento, com o caminho de resgate (LGPD). */
export const MENSAGEM_ATENDIMENTO_ENCERRADO =
  "Este atendimento foi encerrado no aplicativo. Se você quiser resgatar suas informações, fale com o suporte pelo e-mail indicado no aplicativo.";

export function avaliarAtendimentoPaciente(input: {
  nutricionista: {
    deletadoEm: Date | null;
    papel?: "NUTRICIONISTA" | "ADMINISTRADOR" | null;
    restauradaEm?: Date | null;
    assinatura?: AssinaturaAcessoRow;
  };
  cobrancaConfigurada: boolean;
  suporteEmail: string;
  agora?: Date;
}): AtendimentoPacienteApp {
  const { nutricionista, suporteEmail } = input;

  if (nutricionista.deletadoEm) {
    return {
      estado: "encerrado",
      podeUsarDiarioPlanoHistorico: false,
      podeMarcarConsulta: false,
      podeEnviarMensagem: false,
      suporteEmail,
    };
  }

  const acesso = avaliarAcessoAssinatura({
    papel: nutricionista.papel,
    restauradaEm: nutricionista.restauradaEm,
    assinatura: nutricionista.assinatura ?? null,
    cobrancaConfigurada: input.cobrancaConfigurada,
    agora: input.agora,
  });

  if (acesso.somenteLeitura) {
    return {
      estado: "pausado",
      podeUsarDiarioPlanoHistorico: true,
      podeMarcarConsulta: false,
      podeEnviarMensagem: false,
      suporteEmail,
    };
  }

  // Liberado, em carência do atraso ou com cancelamento agendado e
  // período pago vigente: para o paciente, atendimento normal.
  return {
    estado: "ativo",
    podeUsarDiarioPlanoHistorico: true,
    podeMarcarConsulta: true,
    podeEnviarMensagem: true,
    suporteEmail,
  };
}

/**
 * Atendimento a partir da conta do paciente com o vínculo carregado
 * (repositório de contas do paciente): converte a assinatura dela —
 * incluindo a cobrança vencida mais antiga — para a regra acima.
 */
export function atendimentoDaContaPaciente(
  conta: {
    paciente: {
      nutricionista: {
        deletadoEm: Date | null;
        papel?: "NUTRICIONISTA" | "ADMINISTRADOR";
        restauradaEm?: Date | null;
        assinatura?: {
          status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
          currentPeriodEnd: Date | null;
          trialFimEm: Date | null;
          cancelAtPeriodEnd: boolean;
          atualizadoEm: Date;
          cobrancas: Array<{ vencimento: Date }>;
        } | null;
      };
    };
  },
  opcoes: { cobrancaConfigurada: boolean; suporteEmail: string; agora?: Date },
): AtendimentoPacienteApp {
  const nutricionista = conta.paciente.nutricionista;
  const assinatura = nutricionista.assinatura;
  return avaliarAtendimentoPaciente({
    nutricionista: {
      deletadoEm: nutricionista.deletadoEm,
      papel: nutricionista.papel,
      restauradaEm: nutricionista.restauradaEm,
      assinatura: assinatura
        ? {
            status: assinatura.status,
            currentPeriodEnd: assinatura.currentPeriodEnd,
            trialFimEm: assinatura.trialFimEm,
            cancelAtPeriodEnd: assinatura.cancelAtPeriodEnd,
            atualizadoEm: assinatura.atualizadoEm,
            cobrancaVencidaEm: assinatura.cobrancas[0]?.vencimento ?? null,
          }
        : null,
    },
    cobrancaConfigurada: opcoes.cobrancaConfigurada,
    suporteEmail: opcoes.suporteEmail,
    agora: opcoes.agora,
  });
}

/** A permissão pedida está liberada neste estado do atendimento? */
export function pacientePode(
  atendimento: AtendimentoPacienteApp,
  permissao: PermissaoPacienteApp,
): boolean {
  return permissao === "marcarConsulta"
    ? atendimento.podeMarcarConsulta
    : atendimento.podeEnviarMensagem;
}
