-- Lista de compras marcável do paciente no aplicativo (pacote 4 —
-- início e plano alimentar; ver docs/decisoes.md). A lista é derivada
-- na leitura do plano atual; esta tabela guarda só as marcações do
-- paciente (presença da linha = item marcado), por paciente + plano.
-- Migração escrita à mão (mesmo padrão das anteriores): precisa rodar
-- no deploy (`prisma migrate deploy`) antes de a API nova subir.
-- Sem backfill: ninguém tem marcação até marcar no aplicativo.

-- CreateTable
CREATE TABLE "marcacoes_lista_compras_paciente" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "plano_id" UUID NOT NULL,
    "chave" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marcacoes_lista_compras_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "marcacoes_lista_compras_paciente_paciente_id_plano_id_chave_key" ON "marcacoes_lista_compras_paciente"("paciente_id", "plano_id", "chave");

-- CreateIndex
CREATE INDEX "marcacoes_lista_compras_paciente_paciente_id_plano_id_idx" ON "marcacoes_lista_compras_paciente"("paciente_id", "plano_id");

-- AddForeignKey
ALTER TABLE "marcacoes_lista_compras_paciente" ADD CONSTRAINT "marcacoes_lista_compras_paciente_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "marcacoes_lista_compras_paciente" ADD CONSTRAINT "marcacoes_lista_compras_paciente_plano_id_fkey" FOREIGN KEY ("plano_id") REFERENCES "planos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
