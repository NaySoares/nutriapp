-- Mensagens paciente–nutricionista no aplicativo (pacote 9 — ver
-- docs/decisoes.md): caixa de correios, sem assunto, sem anexo e sem
-- edição/exclusão. Migração escrita à mão (mesmo padrão das
-- anteriores): precisa rodar no deploy (`prisma migrate deploy`)
-- antes de a API nova subir. Sem backfill: nenhuma caixa tem
-- mensagens até alguém escrever.
--
-- Também entra o tipo de notificação `mensagem_paciente` (sino da
-- web avisa a nutricionista da mensagem nova, com link para a aba
-- Mensagens da ficha).

-- AlterEnum
ALTER TYPE "TipoNotificacao" ADD VALUE 'mensagem_paciente';

-- CreateEnum
CREATE TYPE "AutorMensagemPaciente" AS ENUM ('paciente', 'nutricionista');

-- CreateTable
CREATE TABLE "mensagens_paciente" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "autor" "AutorMensagemPaciente" NOT NULL,
    "autor_id" UUID,
    "texto" TEXT NOT NULL,
    "lida_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mensagens_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mensagens_paciente_paciente_id_criado_em_idx" ON "mensagens_paciente"("paciente_id", "criado_em");

-- AddForeignKey
ALTER TABLE "mensagens_paciente" ADD CONSTRAINT "mensagens_paciente_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
