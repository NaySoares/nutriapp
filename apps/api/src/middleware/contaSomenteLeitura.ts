import type { FastifyReply, FastifyRequest } from "fastify";
import { personaAlvoId } from "../utils/personaHeader.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import {
  avaliarAcessoAssinatura,
  cobrancaAsaasConfigurada,
  mensagemSomenteLeitura,
} from "../services/acessoAssinatura.js";

/**
 * Somente-leitura por assinatura (bloqueio sem pagar, decisão de
 * 2026-12-18; unifica a conta restaurada expirada de 2026-12-15):
 * teste vencido, cancelada ou sem plano só conferem os dados até
 * assinar; atraso tem 7 dias de tolerância; cancelou com período
 * pago vigente usa até o fim; cancelamento do admin/VIP é imediato.
 * O bloqueio geral só vale com o Asaas configurado (a restaurada
 * sem assinatura vigente continua somente leitura mesmo sem ele).
 * A regra por estado fica em services/acessoAssinatura.ts.
 *
 * A API recusa mutações de verdade (403 `CONTA_SOMENTE_LEITURA`,
 * mensagem em pt-BR) e libera as leituras. Allowlist de mutações
 * que continuam liberadas: assinar/pagar/cancelar (checkout, portal,
 * forma de pagamento e cancelar a renovação — quem está somente
 * leitura por atraso ainda pode encerrar a assinatura), cadastrar o
 * CPF/endereço para conseguir assinar
 * (/me/cadastro — sem CPF o Asaas recusa a cobrança), trocar a
 * senha, encerrar outras sessões, pedir troca de e-mail e deletar
 * a conta — nada disso cria/edita dado do consultório.
 *
 * Administrador não é bloqueado na própria conta (não tem
 * assinatura) e as rotas /admin nem passam por este guard. Em modo
 * persona vale o estado do alvo: o admin também não edita em nome
 * de uma conta somente-leitura.
 */
const MUTACOES_LIBERADAS = [
  "/me/subscription/checkout",
  "/me/subscription/portal",
  "/me/subscription/metodo-pagamento",
  "/me/subscription/cancelar",
  "/me/cadastro",
  "/me/password",
  "/me/sessions/revoke-others",
  "/me/email/change-request",
  "/me/deletar-conta",
  // Consentir com os termos e pedir exclusão/exportação (LGPD) são
  // direitos da conta, não edição do consultório.
  "/me/consentimento",
  "/me/pedidos-lgpd",
  // Marcar o tour de boas-vindas como visto é preferência da conta,
  // não edição do consultório: quem está somente-leitura precisa
  // conseguir fechar o passeio sem ficar preso nele.
  "/me/tour/visto",
];

/**
 * Revogar o acesso do paciente ao aplicativo e resetar a senha dele
 * para a padrão são ações de segurança, não edição do consultório:
 * continuam liberadas mesmo com a conta somente-leitura (quem está
 * sem pagar ainda precisa conseguir derrubar um acesso). Liberar um
 * acesso novo segue a somente-leitura, como o resto da ficha.
 */
const MUTACOES_LIBERADAS_PADRAO =
  /^\/patients\/[^/]+\/acesso-app\/(revogar|resetar-senha)$/;

export function createContaSomenteLeituraGuard({
  sessions,
  nutritionists,
  cobrancaConfigurada = cobrancaAsaasConfigurada(),
}: {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  /** False sem ASAAS_API_KEY: sem cobrança, sem bloqueio geral. */
  cobrancaConfigurada?: boolean;
}) {
  return async function contaSomenteLeituraGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    // Leitura sempre liberada (conferência dos dados).
    if (request.method === "GET" || request.method === "HEAD") return;
    const path = (request.url.split("?")[0] ?? "").replace(/^\/api(?=\/)/, "");
    if (MUTACOES_LIBERADAS.includes(path)) return;
    if (MUTACOES_LIBERADAS_PADRAO.test(path)) return;
    if (!request.authSession) return;

    // Em persona, o estado que vale é o do alvo. Persona inválida
    // continua sendo recusada pelos serviços, como antes.
    const personaAlvo = personaAlvoId(request);
    const donoId = personaAlvo
      ? personaAlvo
      : await sessions.findSessionOwner(request.authSession);
    if (!donoId) return;

    const row = await nutritionists.findWithSubscription(donoId);
    if (!row || row.deletadoEm) return;
    const acesso = avaliarAcessoAssinatura({
      papel: row.papel,
      restauradaEm: row.restauradaEm,
      assinatura: row.assinatura,
      cobrancaConfigurada,
    });
    if (!acesso.somenteLeitura) return;

    return reply.status(403).send({
      codigo: "CONTA_SOMENTE_LEITURA",
      mensagem: mensagemSomenteLeitura(acesso.motivo),
      motivo: acesso.motivo,
      toleranciaAteEm: acesso.toleranciaAteEm?.toISOString() ?? null,
    });
  };
}
