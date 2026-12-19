-- Diário alimentar do paciente (aplicativo do paciente, pacote 5 —
-- ver docs/decisoes.md): registro por refeição feito pelo paciente no
-- aplicativo (busca livre, atalhos do plano, medidas caseiras,
-- observação e sintomas) e lido pela nutricionista na ficha.
-- Migração escrita à mão (mesmo padrão das anteriores): precisa rodar
-- no deploy (`prisma migrate deploy`) antes de a API nova subir. Sem
-- backfill: o diário começa vazio.
--
-- `foto_chave` é o GANCHO DECLARADO da foto da refeição: nasce sempre
-- nula e nenhuma rota escreve nela ainda — o upload entra com a
-- infraestrutura de armazenamento privado, em pacote próprio.

-- CreateEnum
CREATE TYPE "OrigemItemDiario" AS ENUM ('plano', 'busca', 'livre');

-- CreateTable
CREATE TABLE "registros_diario" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "data" DATE NOT NULL,
    "categoria" "CategoriaRefeicao" NOT NULL,
    "horario" TEXT,
    "observacao" TEXT,
    "sintomas" TEXT,
    "foto_chave" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "registros_diario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_registro_diario" (
    "id" UUID NOT NULL,
    "registro_id" UUID NOT NULL,
    "alimento_id" UUID,
    "alimento_nome" TEXT NOT NULL,
    "origem" "OrigemItemDiario" NOT NULL,
    "gramas" DECIMAL(8,2),
    "medida_id" UUID,
    "medida_descricao" TEXT,
    "quantidade_medida" DECIMAL(8,2),
    "ordem" INTEGER NOT NULL,
    "energia_kcal" DECIMAL(10,2),
    "proteina_g" DECIMAL(10,2),
    "lipidio_g" DECIMAL(10,2),
    "carboidrato_g" DECIMAL(10,2),
    "fibra_g" DECIMAL(10,2),
    "sodio_mg" DECIMAL(10,2),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "itens_registro_diario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "registros_diario_paciente_id_data_idx" ON "registros_diario"("paciente_id", "data");

-- CreateIndex
CREATE INDEX "itens_registro_diario_registro_id_ordem_idx" ON "itens_registro_diario"("registro_id", "ordem");

-- CreateIndex
CREATE INDEX "itens_registro_diario_alimento_id_idx" ON "itens_registro_diario"("alimento_id");

-- CreateIndex
CREATE INDEX "itens_registro_diario_medida_id_idx" ON "itens_registro_diario"("medida_id");

-- AddForeignKey
ALTER TABLE "registros_diario" ADD CONSTRAINT "registros_diario_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_registro_diario" ADD CONSTRAINT "itens_registro_diario_registro_id_fkey" FOREIGN KEY ("registro_id") REFERENCES "registros_diario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_registro_diario" ADD CONSTRAINT "itens_registro_diario_alimento_id_fkey" FOREIGN KEY ("alimento_id") REFERENCES "alimentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_registro_diario" ADD CONSTRAINT "itens_registro_diario_medida_id_fkey" FOREIGN KEY ("medida_id") REFERENCES "medidas_caseiras"("id") ON DELETE SET NULL ON UPDATE CASCADE;
