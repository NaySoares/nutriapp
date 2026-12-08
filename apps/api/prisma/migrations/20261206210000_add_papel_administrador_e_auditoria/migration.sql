-- CreateEnum
CREATE TYPE "PapelNutricionista" AS ENUM ('NUTRICIONISTA', 'ADMINISTRADOR');

-- AlterTable
ALTER TABLE "nutricionistas" ADD COLUMN "papel" "PapelNutricionista" NOT NULL DEFAULT 'NUTRICIONISTA';

-- AlterTable
ALTER TABLE "auditoria_acessos" ALTER COLUMN "nutricionista_id" DROP NOT NULL,
ALTER COLUMN "entidade_id" DROP NOT NULL,
ADD COLUMN "sucesso" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "detalhes" TEXT;

-- CreateIndex
CREATE INDEX "auditoria_acessos_acao_idx" ON "auditoria_acessos"("acao");
