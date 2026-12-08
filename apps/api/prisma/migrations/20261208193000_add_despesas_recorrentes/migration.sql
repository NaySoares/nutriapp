-- CreateTable
CREATE TABLE "despesas_recorrentes" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "descricao" VARCHAR(200) NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "categoria" VARCHAR(80) NOT NULL,
    "forma_pagamento" "FormaPagamento",
    "dia_vencimento" INTEGER NOT NULL,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "despesas_recorrentes_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "lancamentos_financeiros" ADD COLUMN "recorrencia_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "lancamentos_financeiros_recorrencia_id_data_key" ON "lancamentos_financeiros"("recorrencia_id", "data");
CREATE INDEX "despesas_recorrentes_nutricionista_id_idx" ON "despesas_recorrentes"("nutricionista_id");

-- AddForeignKey
ALTER TABLE "despesas_recorrentes" ADD CONSTRAINT "despesas_recorrentes_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lancamentos_financeiros" ADD CONSTRAINT "lancamentos_financeiros_recorrencia_id_fkey" FOREIGN KEY ("recorrencia_id") REFERENCES "despesas_recorrentes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
