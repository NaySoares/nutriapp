-- CreateTable
CREATE TABLE "troca_email" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "novo_email" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "usado_em" TIMESTAMP(3),
    "email_antigo" TEXT,
    "cancel_token_hash" TEXT,
    "cancel_expira_em" TIMESTAMP(3),
    "cancelado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "troca_email_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "troca_email_token_hash_key" ON "troca_email"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "troca_email_cancel_token_hash_key" ON "troca_email"("cancel_token_hash");

-- CreateIndex
CREATE INDEX "troca_email_nutricionista_id_idx" ON "troca_email"("nutricionista_id");

-- AddForeignKey
ALTER TABLE "troca_email" ADD CONSTRAINT "troca_email_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
