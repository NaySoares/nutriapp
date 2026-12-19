-- Notificações do paciente no aplicativo (pacote 10 — ver
-- docs/decisoes.md): preferências por tipo com horário de silêncio,
-- aparelhos registrados para push (token do Expo) e o registro de
-- envios que impede o agendador de repetir lembrete. Migração
-- escrita à mão (mesmo padrão das anteriores): precisa rodar no
-- deploy (`prisma migrate deploy`) antes de a API nova subir. Sem
-- backfill: sem linha de preferências valem os padrões do shared e
-- nenhum aparelho recebe aviso até o paciente ativar no aplicativo.

-- CreateTable
CREATE TABLE "preferencias_notificacao_paciente" (
    "id" UUID NOT NULL,
    "conta_paciente_id" UUID NOT NULL,
    "consulta" BOOLEAN NOT NULL DEFAULT true,
    "refeicao" BOOLEAN NOT NULL DEFAULT true,
    "metas" BOOLEAN NOT NULL DEFAULT true,
    "mensagens" BOOLEAN NOT NULL DEFAULT true,
    "silencio_ativo" BOOLEAN NOT NULL DEFAULT true,
    "silencio_inicio" TEXT NOT NULL DEFAULT '22:00',
    "silencio_fim" TEXT NOT NULL DEFAULT '07:00',
    "horario_refeicao" TEXT NOT NULL DEFAULT '12:00',
    "horario_metas" TEXT NOT NULL DEFAULT '19:00',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "preferencias_notificacao_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispositivos_paciente" (
    "id" UUID NOT NULL,
    "conta_paciente_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "plataforma" TEXT NOT NULL,
    "ultimo_uso_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revogado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dispositivos_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envios_notificacao_paciente" (
    "id" UUID NOT NULL,
    "conta_paciente_id" UUID NOT NULL,
    "dispositivo_id" UUID,
    "tipo" TEXT NOT NULL,
    "chave_unica" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "envios_notificacao_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "preferencias_notificacao_paciente_conta_paciente_id_key" ON "preferencias_notificacao_paciente"("conta_paciente_id");

-- CreateIndex
CREATE UNIQUE INDEX "dispositivos_paciente_token_key" ON "dispositivos_paciente"("token");

-- CreateIndex
CREATE INDEX "dispositivos_paciente_conta_paciente_id_revogado_em_idx" ON "dispositivos_paciente"("conta_paciente_id", "revogado_em");

-- CreateIndex
CREATE UNIQUE INDEX "envios_notificacao_paciente_chave_unica_key" ON "envios_notificacao_paciente"("chave_unica");

-- CreateIndex
CREATE INDEX "envios_notificacao_paciente_conta_paciente_id_criado_em_idx" ON "envios_notificacao_paciente"("conta_paciente_id", "criado_em");

-- AddForeignKey
ALTER TABLE "preferencias_notificacao_paciente" ADD CONSTRAINT "preferencias_notificacao_paciente_conta_paciente_id_fkey" FOREIGN KEY ("conta_paciente_id") REFERENCES "contas_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispositivos_paciente" ADD CONSTRAINT "dispositivos_paciente_conta_paciente_id_fkey" FOREIGN KEY ("conta_paciente_id") REFERENCES "contas_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_notificacao_paciente" ADD CONSTRAINT "envios_notificacao_paciente_conta_paciente_id_fkey" FOREIGN KEY ("conta_paciente_id") REFERENCES "contas_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_notificacao_paciente" ADD CONSTRAINT "envios_notificacao_paciente_dispositivo_id_fkey" FOREIGN KEY ("dispositivo_id") REFERENCES "dispositivos_paciente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
