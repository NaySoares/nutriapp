-- Assinatura do plano no Stripe (1:1 com nutricionistas).
-- Sem linha aqui, o nutricionista está sem plano; o status do Stripe é
-- sincronizado na leitura e via webhook (ver POST /webhooks/stripe).
CREATE TYPE "StatusAssinatura" AS ENUM ('ativa', 'inadimplente', 'cancelada', 'teste');

CREATE TABLE "assinaturas" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "stripe_customer_id" TEXT,
    "stripe_subscription_id" TEXT,
    "plano_id" TEXT NOT NULL,
    "status" "StatusAssinatura" NOT NULL,
    "current_period_end" TIMESTAMP(3),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assinaturas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "assinaturas_nutricionista_id_key" ON "assinaturas"("nutricionista_id");

ALTER TABLE "assinaturas" ADD CONSTRAINT "assinaturas_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
