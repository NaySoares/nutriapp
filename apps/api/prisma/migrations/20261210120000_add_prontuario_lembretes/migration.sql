-- AlterTable
ALTER TABLE "pacientes" ADD COLUMN "profissao" TEXT,
ADD COLUMN "objetivo" TEXT;

-- CreateTable
CREATE TABLE "prontuarios" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "nivel_atividade" TEXT,
    "esporte" TEXT,
    "frequencia_semanal" TEXT,
    "duracao_media_min" INTEGER,
    "tempo_sentado" TEXT,
    "sono_horas" DECIMAL(4, 1),
    "agua_litros" DECIMAL(4, 2),
    "alergias" JSONB NOT NULL DEFAULT '[]',
    "medicamentos" TEXT,
    "precaucoes" TEXT,
    "anamnese" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prontuarios_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prontuarios_paciente_id_key" ON "prontuarios"("paciente_id");

-- CreateTable
CREATE TABLE "lembretes" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "descricao" VARCHAR(500),
    "data" DATE,
    "concluido" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lembretes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lembretes_paciente_id_concluido_data_idx" ON "lembretes"("paciente_id", "concluido", "data");

-- AddForeignKey
ALTER TABLE "prontuarios" ADD CONSTRAINT "prontuarios_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lembretes" ADD CONSTRAINT "lembretes_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lembretes" ADD CONSTRAINT "lembretes_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
