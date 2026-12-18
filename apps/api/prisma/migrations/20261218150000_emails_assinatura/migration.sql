-- E-mails transacionais da assinatura (cobrança gerada, pagamento
-- confirmado, cobrança vencida, cancelamento, fim de teste e fim de
-- tolerância). A tabela é o marcador de idempotência (chave única por
-- evento: webhook repetido não duplica e-mail) e a fila de reenvio:
-- o corpo montado só fica guardado enquanto o envio está pendente e
-- é apagado quando o e-mail sai (ver subscriptionEmailService.ts).

-- CreateEnum
CREATE TYPE "TipoEmailAssinatura" AS ENUM ('cobranca_gerada', 'pagamento_confirmado', 'cobranca_vencida', 'assinatura_cancelada', 'fim_teste', 'fim_tolerancia');

-- CreateTable
CREATE TABLE "emails_assinatura" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "tipo" "TipoEmailAssinatura" NOT NULL,
    "chave" TEXT NOT NULL,
    "assunto" TEXT,
    "texto" TEXT,
    "html" TEXT,
    "tentativa_em" TIMESTAMP(3),
    "enviado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "emails_assinatura_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "emails_assinatura_chave_key" ON "emails_assinatura"("chave");

-- CreateIndex
CREATE INDEX "emails_assinatura_nutricionista_id_criado_em_idx" ON "emails_assinatura"("nutricionista_id", "criado_em");

-- CreateIndex
CREATE INDEX "emails_assinatura_enviado_em_criado_em_idx" ON "emails_assinatura"("enviado_em", "criado_em");

-- AddForeignKey
ALTER TABLE "emails_assinatura" ADD CONSTRAINT "emails_assinatura_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
