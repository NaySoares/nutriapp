-- Assinaturas: 3 estados (assinatura, teste, VIP), forma de pagamento da
-- próxima cobrança e histórico de cobranças (ver docs/decisoes.md).
-- Só adiciona colunas/tabelas; nenhum dado existente é alterado.
-- Não há assinaturas reais para migrar (o gateway nunca foi configurado
-- e nenhuma assinatura existe no banco).
ALTER TYPE "StatusAssinatura" ADD VALUE 'vip';

CREATE TYPE "FormaPagamentoAssinatura" AS ENUM ('pix', 'cartao');
CREATE TYPE "StatusCobrancaAssinatura" AS ENUM ('pendente', 'paga', 'vencida', 'cancelada');

ALTER TABLE "assinaturas" ADD COLUMN "trial_inicio_em" TIMESTAMPTZ;
ALTER TABLE "assinaturas" ADD COLUMN "trial_fim_em" TIMESTAMPTZ;
ALTER TABLE "assinaturas" ADD COLUMN "proxima_forma_pagamento" "FormaPagamentoAssinatura";

CREATE TABLE "cobrancas_assinatura" (
  "id" UUID NOT NULL,
  "assinatura_id" UUID NOT NULL,
  "asaas_payment_id" TEXT,
  "valor" DECIMAL(10,2) NOT NULL,
  "vencimento" DATE NOT NULL,
  "forma_pagamento" "FormaPagamentoAssinatura",
  "status" "StatusCobrancaAssinatura" NOT NULL,
  "pago_em" TIMESTAMPTZ,
  "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "atualizado_em" TIMESTAMPTZ NOT NULL,

  CONSTRAINT "cobrancas_assinatura_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "cobrancas_assinatura_asaas_payment_id_key" ON "cobrancas_assinatura"("asaas_payment_id");
CREATE INDEX "cobrancas_assinatura_assinatura_id_vencimento_idx" ON "cobrancas_assinatura"("assinatura_id", "vencimento");

ALTER TABLE "cobrancas_assinatura" ADD CONSTRAINT "cobrancas_assinatura_assinatura_id_fkey" FOREIGN KEY ("assinatura_id") REFERENCES "assinaturas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
