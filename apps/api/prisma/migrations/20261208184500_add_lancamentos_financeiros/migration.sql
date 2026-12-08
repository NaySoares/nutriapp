-- CreateEnum
CREATE TYPE "TipoLancamento" AS ENUM ('receita', 'despesa');
CREATE TYPE "StatusLancamento" AS ENUM ('pago', 'pendente', 'vencido');
CREATE TYPE "FormaPagamento" AS ENUM ('pix', 'dinheiro', 'cartao_credito', 'cartao_debito', 'boleto', 'transferencia');

-- CreateTable
CREATE TABLE "lancamentos_financeiros" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "tipo" "TipoLancamento" NOT NULL,
    "descricao" VARCHAR(200) NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,
    "data" DATE NOT NULL,
    "data_vencimento" DATE NOT NULL,
    "categoria" VARCHAR(80) NOT NULL,
    "forma_pagamento" "FormaPagamento",
    "status" "StatusLancamento" NOT NULL DEFAULT 'pendente',
    "paciente_nome" VARCHAR(120),
    "paciente_id" UUID,
    "agendamento_id" UUID,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lancamentos_financeiros_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lancamentos_financeiros_agendamento_id_key" ON "lancamentos_financeiros"("agendamento_id");
CREATE INDEX "lancamentos_financeiros_nutricionista_id_data_idx" ON "lancamentos_financeiros"("nutricionista_id", "data");
CREATE INDEX "lancamentos_financeiros_paciente_id_idx" ON "lancamentos_financeiros"("paciente_id");

-- AddForeignKey
ALTER TABLE "lancamentos_financeiros" ADD CONSTRAINT "lancamentos_financeiros_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "lancamentos_financeiros" ADD CONSTRAINT "lancamentos_financeiros_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "lancamentos_financeiros" ADD CONSTRAINT "lancamentos_financeiros_agendamento_id_fkey" FOREIGN KEY ("agendamento_id") REFERENCES "agendamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
