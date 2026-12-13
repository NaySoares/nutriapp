-- Broadcast de e-mail do admin (PR 4): registro de cada envio para os
-- nutricionistas ativos (quem enviou, assunto, texto, quantos
-- receberam, data e status) e o detalhe por destinatário. Só adiciona
-- tabelas; nenhum dado existente é alterado.
CREATE TYPE "StatusBroadcastEmail" AS ENUM ('enviado', 'parcial', 'falha');

CREATE TABLE "broadcasts_email" (
  "id" UUID NOT NULL,
  "remetente_id" UUID NOT NULL,
  "assunto" TEXT NOT NULL,
  "texto" TEXT NOT NULL,
  "total_destinatarios" INTEGER NOT NULL,
  "enviados" INTEGER NOT NULL,
  "falhas" INTEGER NOT NULL,
  "status" "StatusBroadcastEmail" NOT NULL,
  "criado_em" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "broadcasts_email_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "broadcasts_email_destinatarios" (
  "id" UUID NOT NULL,
  "broadcast_id" UUID NOT NULL,
  "nutricionista_id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "enviado" BOOLEAN NOT NULL DEFAULT false,
  "erro" TEXT,
  "enviado_em" TIMESTAMPTZ,

  CONSTRAINT "broadcasts_email_destinatarios_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "broadcasts_email_destinatarios_broadcast_id_nutricionista_id_key" ON "broadcasts_email_destinatarios"("broadcast_id", "nutricionista_id");
CREATE INDEX "broadcasts_email_remetente_id_criado_em_idx" ON "broadcasts_email"("remetente_id", "criado_em");
CREATE INDEX "broadcasts_email_destinatarios_broadcast_id_idx" ON "broadcasts_email_destinatarios"("broadcast_id");

ALTER TABLE "broadcasts_email" ADD CONSTRAINT "broadcasts_email_remetente_id_fkey" FOREIGN KEY ("remetente_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broadcasts_email_destinatarios" ADD CONSTRAINT "broadcasts_email_destinatarios_broadcast_id_fkey" FOREIGN KEY ("broadcast_id") REFERENCES "broadcasts_email"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broadcasts_email_destinatarios" ADD CONSTRAINT "broadcasts_email_destinatarios_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
