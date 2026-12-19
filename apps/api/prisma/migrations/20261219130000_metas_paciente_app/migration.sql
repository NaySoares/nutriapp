-- Metas do paciente no aplicativo (pacote 6 — ver docs/decisoes.md):
-- conjunto individual pequeno montado pela nutricionista a partir do
-- catálogo fixo do shared e anotações do paciente por período (dia ou
-- semana). Migração escrita à mão (mesmo padrão das anteriores):
-- precisa rodar no deploy (`prisma migrate deploy`) antes de a API
-- nova subir. Sem backfill: nenhum paciente tem metas até a
-- nutricionista montar o conjunto na ficha.
--
-- O código do catálogo é único só entre metas ATIVAS do paciente
-- (índice parcial abaixo): meta arquivada não segura o código, e o
-- mesmo código não entra duas vezes no conjunto. O Prisma não modela
-- índice parcial, então ele vive só aqui.

-- CreateTable
CREATE TABLE "metas_paciente" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "codigo" TEXT NOT NULL,
    "alvo_valor" DECIMAL(10,2),
    "alvo_min" DECIMAL(10,2),
    "alvo_max" DECIMAL(10,2),
    "observacao" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "atualizado_por_id" UUID,
    "arquivada_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "metas_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registros_metas_paciente" (
    "id" UUID NOT NULL,
    "meta_id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "data" DATE NOT NULL,
    "valor" DECIMAL(10,2),
    "feito" BOOLEAN,
    "nota" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registros_metas_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "metas_paciente_paciente_id_arquivada_em_ordem_idx" ON "metas_paciente"("paciente_id", "arquivada_em", "ordem");

-- CreateIndex (parcial, só na migração: código único entre metas ativas)
CREATE UNIQUE INDEX "metas_paciente_paciente_codigo_ativo_key" ON "metas_paciente"("paciente_id", "codigo") WHERE "arquivada_em" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "registros_metas_paciente_meta_id_data_key" ON "registros_metas_paciente"("meta_id", "data");

-- CreateIndex
CREATE INDEX "registros_metas_paciente_paciente_id_data_idx" ON "registros_metas_paciente"("paciente_id", "data");

-- AddForeignKey
ALTER TABLE "metas_paciente" ADD CONSTRAINT "metas_paciente_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_metas_paciente" ADD CONSTRAINT "registros_metas_paciente_meta_id_fkey" FOREIGN KEY ("meta_id") REFERENCES "metas_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;
