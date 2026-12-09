-- Medições (extras): bioimpedância, fórmula de gordura corporal e meta de peso.
-- Bioimpedância são valores do aparelho, digitados, não calculados.
-- A fórmula de gordura é um snapshot por medição; as medições antigas
-- ficam com o padrão (Jackson & Pollock, 4 dobras). A meta de peso vive
-- no paciente, não na medição.
ALTER TABLE "medicoes" ADD COLUMN "formula_gordura" TEXT NOT NULL DEFAULT 'jackson_pollock_4';
ALTER TABLE "medicoes" ADD COLUMN "agua_corporal_pct" DECIMAL(5, 2);
ALTER TABLE "medicoes" ADD COLUMN "gordura_visceral" DECIMAL(5, 2);
ALTER TABLE "medicoes" ADD COLUMN "massa_muscular_kg" DECIMAL(8, 2);

ALTER TABLE "pacientes" ADD COLUMN "meta_peso_kg" DECIMAL(8, 2);
ALTER TABLE "pacientes" ADD COLUMN "meta_peso_data" TEXT;
