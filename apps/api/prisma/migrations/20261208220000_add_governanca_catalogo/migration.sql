-- Alimentos e receitas: arquivamento (soft delete) em vez de exclusão física.
-- O item arquivado some da busca/criação, mas continua nas receitas e
-- planos que já o usam.
ALTER TABLE "alimentos" ADD COLUMN "arquivado_em" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "alimentos_arquivado_em_idx" ON "alimentos"("arquivado_em");

-- AlterTable
ALTER TABLE "refeicoes" ADD COLUMN "arquivado_em" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "refeicoes_arquivado_em_idx" ON "refeicoes"("arquivado_em");

-- Planos modelo (compartilhados): o mesmo modelo Plano passa a aceitar
-- planos sem paciente (modelo=true, paciente_id NULL) com criador,
-- objetivo, categoria, status de publicação e restrições.
ALTER TABLE "planos" ADD COLUMN "modelo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "criado_por" UUID,
ADD COLUMN "descricao" TEXT,
ADD COLUMN "objetivo" VARCHAR(120),
ADD COLUMN "categoria" VARCHAR(120),
ADD COLUMN "publicado" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "restricoes" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "planos" ALTER COLUMN "paciente_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "planos_modelo_idx" ON "planos"("modelo");
CREATE INDEX "planos_criado_por_idx" ON "planos"("criado_por");

-- AddForeignKey
ALTER TABLE "planos" ADD CONSTRAINT "planos_criado_por_fkey" FOREIGN KEY ("criado_por") REFERENCES "nutricionistas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A FK planos_versao_de_fkey já é ON DELETE SET NULL desde a 0001_init:
-- excluir um modelo não apaga os planos de paciente copiados dele.
