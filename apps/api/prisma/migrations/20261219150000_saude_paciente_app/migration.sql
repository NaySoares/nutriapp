-- Saúde e evolução do paciente no aplicativo (pacote 7 — ver
-- docs/decisoes.md): anotação diária de peso/medidas/bem-estar do
-- paciente e exames/documentos enviados por ele. Migração escrita à
-- mão (mesmo padrão das anteriores): precisa rodar no deploy
-- (`prisma migrate deploy`) antes de a API nova subir. Sem backfill:
-- nenhum paciente tem anotação ou documento até usar o aplicativo.
--
-- O arquivo do documento vive no armazenamento privado existente
-- (bucket S3 da logo, prefixo documentos-paciente/); aqui fica só a
-- chave do objeto e os metadados. Apagar o paciente apaga as linhas
-- em cascata (o objeto no bucket é removido na exclusão do documento
-- pela API; a cascata do banco não alcança o bucket).

-- CreateEnum
CREATE TYPE "TipoDocumentoPaciente" AS ENUM ('exame', 'documento', 'outro');

-- CreateTable
CREATE TABLE "registros_saude_paciente" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "data" DATE NOT NULL,
    "peso_kg" DECIMAL(8,2),
    "cintura_cm" DECIMAL(6,2),
    "quadril_cm" DECIMAL(6,2),
    "braco_cm" DECIMAL(6,2),
    "coxa_cm" DECIMAL(6,2),
    "sono_horas" DECIMAL(4,2),
    "qualidade_sono" INTEGER,
    "disposicao" INTEGER,
    "sintomas" TEXT,
    "observacao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registros_saude_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos_paciente" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "titulo" TEXT NOT NULL,
    "tipo" "TipoDocumentoPaciente" NOT NULL DEFAULT 'exame',
    "data_documento" DATE,
    "observacao" TEXT,
    "arquivo_chave" TEXT NOT NULL,
    "nome_arquivo" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documentos_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "registros_saude_paciente_paciente_id_data_key" ON "registros_saude_paciente"("paciente_id", "data");

-- CreateIndex
CREATE INDEX "registros_saude_paciente_paciente_id_data_idx" ON "registros_saude_paciente"("paciente_id", "data");

-- CreateIndex
CREATE INDEX "documentos_paciente_paciente_id_criado_em_idx" ON "documentos_paciente"("paciente_id", "criado_em");

-- AddForeignKey
ALTER TABLE "registros_saude_paciente" ADD CONSTRAINT "registros_saude_paciente_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos_paciente" ADD CONSTRAINT "documentos_paciente_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
