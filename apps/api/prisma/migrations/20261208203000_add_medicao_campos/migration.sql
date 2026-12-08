-- AlterTable
ALTER TABLE "medicoes" ADD COLUMN "dobras_cutaneas" JSONB,
ADD COLUMN "rcq" DECIMAL(5,3),
ADD COLUMN "percentual_gordura" DECIMAL(5,2),
ADD COLUMN "massa_magra_kg" DECIMAL(8,2),
ADD COLUMN "massa_gorda_kg" DECIMAL(8,2),
ADD COLUMN "observacao" TEXT,
ADD COLUMN "consulta_id" UUID,
ADD COLUMN "registrado_por_id" UUID;

-- CreateIndex
CREATE INDEX "medicoes_consulta_id_idx" ON "medicoes"("consulta_id");

-- AddForeignKey
ALTER TABLE "medicoes" ADD CONSTRAINT "medicoes_consulta_id_fkey" FOREIGN KEY ("consulta_id") REFERENCES "agendamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "medicoes" ADD CONSTRAINT "medicoes_registrado_por_id_fkey" FOREIGN KEY ("registrado_por_id") REFERENCES "nutricionistas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
