-- CreateEnum
CREATE TYPE "TipoNotificacao" AS ENUM ('falta', 'retorno', 'consulta', 'pagamento', 'consulta_vencida', 'dados_faltando', 'pagamento_vencido', 'retorno_vencido', 'aviso');

-- CreateTable
CREATE TABLE "notificacoes" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "tipo" "TipoNotificacao" NOT NULL,
    "titulo" TEXT NOT NULL,
    "mensagem" TEXT NOT NULL,
    "lida" BOOLEAN NOT NULL DEFAULT false,
    "link" TEXT,
    "agendamento_id" UUID,
    "paciente_id" UUID,
    "acoes" JSONB,
    "remetente_id" UUID,
    "lote_id" TEXT,
    "chave" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notificacoes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notificacoes_chave_key" ON "notificacoes"("chave");

-- CreateIndex
CREATE INDEX "notificacoes_nutricionista_id_criado_em_idx" ON "notificacoes"("nutricionista_id", "criado_em");

-- CreateIndex
CREATE INDEX "notificacoes_remetente_id_idx" ON "notificacoes"("remetente_id");

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_agendamento_id_fkey" FOREIGN KEY ("agendamento_id") REFERENCES "agendamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
