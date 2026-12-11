-- CreateTable
CREATE TABLE "notificacoes_dispensadas" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "chave" TEXT NOT NULL,
    "conteudo_hash" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "criado_em_original" TIMESTAMP(3) NOT NULL,
    "remetente_id" UUID,
    "lote_id" TEXT,
    "dispensada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacoes_dispensadas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notificacoes_dispensadas_nutricionista_id_chave_key" ON "notificacoes_dispensadas"("nutricionista_id", "chave");

-- CreateIndex
CREATE INDEX "notificacoes_dispensadas_remetente_id_lote_id_idx" ON "notificacoes_dispensadas"("remetente_id", "lote_id");

-- AddForeignKey
ALTER TABLE "notificacoes_dispensadas" ADD CONSTRAINT "notificacoes_dispensadas_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
