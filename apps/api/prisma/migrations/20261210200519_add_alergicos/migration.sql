-- CreateTable
CREATE TABLE "alergicos" (
    "id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "nome_busca" TEXT NOT NULL,
    "criado_por" UUID,
    "arquivado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alergicos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "alergicos_nome_busca_key" ON "alergicos"("nome_busca");

-- CreateIndex
CREATE INDEX "alergicos_arquivado_em_idx" ON "alergicos"("arquivado_em");

-- AddForeignKey
ALTER TABLE "alergicos" ADD CONSTRAINT "alergicos_criado_por_fkey" FOREIGN KEY ("criado_por") REFERENCES "nutricionistas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
