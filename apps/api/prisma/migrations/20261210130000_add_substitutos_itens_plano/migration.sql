-- AlterTable
ALTER TABLE "itens_refeicoes_planos" ADD COLUMN "substitutos" JSONB NOT NULL DEFAULT '[]';
