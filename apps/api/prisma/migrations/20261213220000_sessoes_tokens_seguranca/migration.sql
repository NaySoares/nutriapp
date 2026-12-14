-- Segurança item 5 (M1): hashes de refresh tokens já rotacionados,
-- para detectar reuso e revogar todas as sessões do usuário.
-- Migração escrita à mão (mesmo padrão das anteriores): precisa rodar
-- no deploy (`prisma migrate deploy`) antes de a API nova subir.
-- CreateTable
CREATE TABLE "sessoes_refresh_tokens_anteriores" (
    "id" UUID NOT NULL,
    "sessao_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "rotacionado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessoes_refresh_tokens_anteriores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sessoes_refresh_tokens_anteriores_token_hash_key" ON "sessoes_refresh_tokens_anteriores"("token_hash");

-- CreateIndex
CREATE INDEX "sessoes_refresh_tokens_anteriores_sessao_id_idx" ON "sessoes_refresh_tokens_anteriores"("sessao_id");

-- AddForeignKey
ALTER TABLE "sessoes_refresh_tokens_anteriores" ADD CONSTRAINT "sessoes_refresh_tokens_anteriores_sessao_id_fkey" FOREIGN KEY ("sessao_id") REFERENCES "sessoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
