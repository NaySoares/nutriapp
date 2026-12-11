-- Substitui o Stripe pelo Asaas como gateway de assinatura (ver docs/decisoes.md).
-- Só renomeia as colunas do gateway; nenhum dado é apagado. Não há
-- assinaturas reais para migrar: o Stripe nunca foi configurado e nenhuma
-- assinatura existe no banco.
ALTER TABLE "assinaturas" RENAME COLUMN "stripe_customer_id" TO "asaas_customer_id";
ALTER TABLE "assinaturas" RENAME COLUMN "stripe_subscription_id" TO "asaas_subscription_id";
