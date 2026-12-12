import { z } from "zod";
import {
  planoAssinaturaSchema,
  subscriptionResponseSchema,
  tipoPlanoDeStatus,
  type Assinatura,
  type PlanoAssinatura,
} from "@salgaapp/shared";

/**
 * Resposta de GET /me/subscription da API anterior à #85.
 *
 * A #85 trocou o contrato (renomeou `asaasConfigurado` para
 * `cobrancaConfigurada` e acrescentou tipo do plano, teste, forma de
 * pagamento da próxima cobrança, próxima cobrança e histórico). A aba
 * Plano validava a resposta só com o schema novo: contra uma API que
 * ainda serve o contrato antigo, o `parse` falhava e a aba caía no
 * erro "Não foi possível carregar o plano" — o mesmo box da aba
 * antiga, o que fazia a aba refeita parecer não existir, mesmo com o
 * web no commit certo (ver docs/decisoes.md).
 *
 * O web aceita os dois contratos: tenta o novo e, se não casar, tenta
 * o antigo e adapta. A API nova nunca devolve o formato antigo; o
 * formato antigo só existe enquanto a API rodada não foi rebuildada
 * após o merge da #85.
 */
const legacyAssinaturaSchema = z.object({
  planoId: z.enum(["unico"]).nullable(),
  planoNome: z.string().nullable(),
  status: z.enum(["sem_plano", "ativa", "inadimplente", "cancelada", "teste"]),
  renovacaoEm: z.string().nullable(),
  cancelamentoAgendado: z.boolean(),
  asaasConfigurado: z.boolean(),
});

const legacySubscriptionResponseSchema = z.object({
  assinatura: legacyAssinaturaSchema,
  planos: z.array(planoAssinaturaSchema),
});

type AssinaturaLegada = z.infer<typeof legacyAssinaturaSchema>;

/**
 * Adapta a assinatura antiga para o modelo atual. O contrato antigo
 * não tinha teste/VIP, forma de pagamento, próxima cobrança nem
 * histórico: esses campos chegam vazios (null / false / []), e o tipo
 * do plano é derivado do status, como a API nova faz.
 */
function adaptarAssinaturaLegada(legada: AssinaturaLegada): Assinatura {
  return {
    planoId: legada.planoId,
    planoNome: legada.planoNome,
    status: legada.status,
    tipoPlano: tipoPlanoDeStatus(legada.status),
    inicioEm: null,
    renovacaoEm: legada.renovacaoEm,
    cancelamentoAgendado: legada.cancelamentoAgendado,
    cobrancaConfigurada: legada.asaasConfigurado,
    trialInicioEm: null,
    trialFimEm: null,
    testeExpirado: false,
    proximaFormaPagamento: null,
    proximaCobranca: null,
    cobrancas: [],
  };
}

export type RespostaAssinatura = {
  assinatura: Assinatura;
  planos: PlanoAssinatura[];
};

/**
 * Valida a resposta de GET /me/subscription: aceita o contrato atual
 * (#85) e o anterior, adaptando este. Devolve null quando a resposta
 * não casa com nenhum dos dois (o chamador mostra o erro).
 */
export function parsearRespostaAssinatura(
  data: unknown,
): RespostaAssinatura | null {
  const atual = subscriptionResponseSchema.safeParse(data);
  if (atual.success) return atual.data;
  const legada = legacySubscriptionResponseSchema.safeParse(data);
  if (!legada.success) return null;
  return {
    assinatura: adaptarAssinaturaLegada(legada.data.assinatura),
    planos: legada.data.planos,
  };
}
