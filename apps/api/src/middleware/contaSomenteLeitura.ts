import type { FastifyReply, FastifyRequest } from "fastify";
import { personaAlvoId } from "../utils/personaHeader.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import { somenteLeituraRestaurada } from "../services/contaEstadoAssinatura.js";

/**
 * Somente-leitura da conta restaurada sem assinatura vigente
 * (decisão de 2026-12-15): a conta que voltou de uma exclusão sem
 * período pago/teste/VIP vigente não ganha novo teste gratuito e só
 * confere os dados até assinar — a API recusa mutações e libera as
 * leituras. É uma antecipação do item 6 (imposição de assinatura)
 * restrita a este estado: conta comum com assinatura expirada NÃO é
 * bloqueada aqui.
 *
 * Allowlist de mutações que continuam liberadas: assinar/pagar
 * (checkout, portal e forma de pagamento), cadastrar o CPF/endereço
 * para conseguir assinar (/me/cadastro — sem CPF o Asaas recusa a
 * cobrança), trocar a senha, encerrar outras sessões, pedir troca de
 * e-mail e deletar a conta de novo — nada disso cria/edita dado do
 * consultório.
 */
const MUTACOES_LIBERADAS = [
  "/me/subscription/checkout",
  "/me/subscription/portal",
  "/me/subscription/metodo-pagamento",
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

export function createContaSomenteLeituraGuard({
  sessions,
  nutritionists,
}: {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
}) {
  return async function contaSomenteLeituraGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    // Leitura sempre liberada (conferência dos dados).
    if (request.method === "GET" || request.method === "HEAD") return;
    const path = (request.url.split("?")[0] ?? "").replace(/^\/api(?=\/)/, "");
    if (MUTACOES_LIBERADAS.includes(path)) return;
    if (!request.authSession) return;

    // Em persona, o estado que vale é o do alvo (o admin também não
    // edita em nome de uma conta somente-leitura). Persona inválida
    // continua sendo recusada pelos serviços, como antes.
    const personaAlvo = personaAlvoId(request);
    const donoId = personaAlvo
      ? personaAlvo
      : await sessions.findSessionOwner(request.authSession);
    if (!donoId) return;

    const row = await nutritionists.findWithSubscription(donoId);
    if (!row || row.deletadoEm) return;
    if (!somenteLeituraRestaurada(row.restauradaEm, row.assinatura)) return;

    return reply.status(403).send({
      codigo: "CONTA_SOMENTE_LEITURA",
      mensagem:
        "Sua conta restaurada está somente para conferência até você assinar um plano. Assine em Configurações > Plano para voltar a criar e editar.",
    });
  };
}
