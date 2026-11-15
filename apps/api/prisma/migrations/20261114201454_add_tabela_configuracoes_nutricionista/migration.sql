-- CreateTable
CREATE TABLE "configuracoes_nutricionistas" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "formula_padrao" "FormulaPadrao" NOT NULL DEFAULT 'mifflin',
    "fatores_atividade" JSONB NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracoes_nutricionistas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "configuracoes_nutricionistas_nutricionista_id_key" ON "configuracoes_nutricionistas"("nutricionista_id");

-- AddForeignKey
ALTER TABLE "configuracoes_nutricionistas" ADD CONSTRAINT "configuracoes_nutricionistas_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
