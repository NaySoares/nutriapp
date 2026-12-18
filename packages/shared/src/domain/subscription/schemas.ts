import { z } from "zod";

export const planoAssinaturaIdSchema = z.enum(["unico"]);

/**
 * Status da assinatura como a API devolve. `sem_plano` é a ausência de
 * assinatura (nenhuma linha em `assinaturas`); os demais vêm do gateway
 * ou são gerenciados no sistema (`teste` e `vip`).
 *
 * Um teste com `trialFimEm` no passado é devolvido como `sem_plano`
 * (ver `statusAssinaturaEfetivo` em helpers.ts) — o fim do teste fica
 * registrado em `trialFimEm` e a aba mostra a data em que ele terminou.
 */
export const statusAssinaturaSchema = z.enum([
  "sem_plano",
  "ativa",
  "inadimplente",
  "cancelada",
  "teste",
  "vip",
]);

/**
 * Tipo do plano, como a aba mostra: a assinatura paga, o teste gratuito
 * ou o VIP dado pelo admin. Derivado do status (ver `tipoPlanoDeStatus`
 * em helpers.ts); null sem assinatura.
 */
export const tipoPlanoAssinaturaSchema = z.enum([
  "assinatura",
  "teste",
  "vip",
]);

/** Forma de pagamento da assinatura: cartão (recorrente automático), Pix ou boleto (pagos mês a mês). */
export const formaPagamentoAssinaturaSchema = z.enum([
  "pix",
  "cartao",
  "boleto",
]);

/** Status de uma cobrança da assinatura. */
export const statusCobrancaAssinaturaSchema = z.enum([
  "pendente",
  "paga",
  "vencida",
  "cancelada",
]);

export const planoAssinaturaSchema = z.object({
  id: planoAssinaturaIdSchema,
  nome: z.string(),
  descricao: z.string(),
  recursos: z.array(z.string()),
  /** Preço mensal exibido na tela (o gateway cobra o `valorMensal`). */
  preco: z.string(),
});

/** Uma cobrança da assinatura, persistida a partir do webhook. */
export const cobrancaAssinaturaSchema = z.object({
  id: z.string().uuid(),
  /** Valor em reais. */
  valor: z.number(),
  /** Vencimento (ISO). */
  vencimento: z.string(),
  /** Forma de pagamento da cobrança, null quando desconhecida. */
  formaPagamento: formaPagamentoAssinaturaSchema.nullable(),
  status: statusCobrancaAssinaturaSchema,
  /** Data do pagamento (ISO), null enquanto não paga. */
  pagoEm: z.string().nullable(),
});

export const assinaturaSchema = z.object({
  planoId: planoAssinaturaIdSchema.nullable(),
  planoNome: z.string().nullable(),
  status: statusAssinaturaSchema,
  /** Tipo do plano (assinatura, teste ou VIP); null sem assinatura. */
  tipoPlano: tipoPlanoAssinaturaSchema.nullable(),
  /** Início do plano atual (ISO), null sem assinatura. */
  inicioEm: z.string().nullable(),
  /** Fim do período atual (ISO), null sem assinatura ou sem período. */
  renovacaoEm: z.string().nullable(),
  /** True quando o cancelamento já está agendado para o fim do período. */
  cancelamentoAgendado: z.boolean(),
  /** False quando a cobrança não está configurada (sem chave do gateway). */
  cobrancaConfigurada: z.boolean(),
  /** Início do teste gratuito (ISO), null fora do teste. */
  trialInicioEm: z.string().nullable(),
  /** Fim do teste gratuito (ISO), null fora do teste. Também guardado
   * depois que o teste termina, para a aba mostrar quando ele acabou. */
  trialFimEm: z.string().nullable(),
  /** True quando o teste terminou sem assinatura paga. */
  testeExpirado: z.boolean(),
  /** Forma de pagamento da próxima cobrança; null sem assinatura paga. */
  proximaFormaPagamento: formaPagamentoAssinaturaSchema.nullable(),
  /** Próxima cobrança (data e valor), null sem cobrança futura. */
  proximaCobranca: z
    .object({
      data: z.string(),
      valor: z.number(),
    })
    .nullable(),
  /** Cobranças registradas (mais recentes primeiro). */
  cobrancas: z.array(cobrancaAssinaturaSchema),
});

/** Resposta de GET /me/subscription. */
export const subscriptionResponseSchema = z.object({
  assinatura: assinaturaSchema,
  planos: z.array(planoAssinaturaSchema),
});
export type SubscriptionResponse = z.infer<typeof subscriptionResponseSchema>;

/** Corpo de POST /me/subscription/checkout. */
export const checkoutInputSchema = z.object({
  planoId: planoAssinaturaIdSchema,
  /**
   * Forma de pagamento escolhida ao assinar. A assinatura nasce no
   * gateway já com essa forma (cartão recorrente automático; Pix e
   * boleto pagos mês a mês) e ela fica gravada como forma da próxima
   * cobrança. Opcional por compatibilidade: sem ela, vale Pix, o
   * comportamento anterior a esta escolha existir.
   */
  metodo: formaPagamentoAssinaturaSchema.optional(),
  /**
   * Confirmação explícita de iniciar a assinatura paga agora mesmo
   * tendo dias de teste gratuito ainda válidos. Obrigatória (true)
   * quando o teste está vigente: sem ela a API recusa o checkout,
   * para ninguém perder os dias restantes sem querer. Assinar
   * substitui o teste — a assinatura paga começa já e os dias
   * restantes de teste não são somados ao período pago. Fora do
   * teste vigente o campo é ignorado.
   */
  confirmarInicioImediato: z.boolean().optional(),
});

/** Resposta de POST /me/subscription/checkout e POST /me/subscription/portal. */
export const checkoutResponseSchema = z.object({
  url: z.string().url(),
});
export type CheckoutResponse = z.infer<typeof checkoutResponseSchema>;

/** Resposta de POST /me/subscription/cancelar: o estado novo da
 * assinatura (renovação cancelada, período pago até o fim) no mesmo
 * formato da leitura, para a aba Plano atualizar sem recarregar. */
export const cancelarMinhaAssinaturaResponseSchema = subscriptionResponseSchema.extend({
  /** Confirmação em pt-BR para mostrar ao nutricionista. */
  mensagem: z.string(),
});
export type CancelarMinhaAssinaturaResponse = z.infer<
  typeof cancelarMinhaAssinaturaResponseSchema
>;

/** Corpo de POST /me/subscription/metodo-pagamento. */
export const metodoPagamentoInputSchema = z.object({
  metodo: formaPagamentoAssinaturaSchema,
});
export type MetodoPagamentoInput = z.infer<typeof metodoPagamentoInputSchema>;

/** Resposta de POST /me/subscription/metodo-pagamento. */
export const metodoPagamentoResponseSchema = z.object({
  metodo: formaPagamentoAssinaturaSchema,
  /** True quando a troca também foi aplicada no gateway; false quando
   * só ficou salva no sistema (gateway sem configuração ou sem
   * assinatura nele — a troca vale para a próxima cobrança assim que a
   * cobrança existir). */
  gatewaySincronizado: z.boolean(),
  /** Aviso para mostrar ao nutricionista quando a troca tem um porém
   * (ex.: cobrança vencida continua na forma original e precisa ser
   * paga na fatura). Ausente quando é só a troca comum. */
  mensagem: z.string().optional(),
});
export type MetodoPagamentoResponse = z.infer<
  typeof metodoPagamentoResponseSchema
>;
