-- Fila de exclusão de arquivos do bucket privado (fechamento do
-- aplicativo do paciente, PR de retenção — ver docs/decisoes.md):
-- apagar os pacientes de uma conta (retenção após 1 ano ou começar
-- do zero) apaga as linhas em cascata, mas não alcança o bucket;
-- as chaves dos exames/documentos, das fotos do diário e da logo
-- entram nesta fila na mesma transação e a rotina diária de
-- retenção remove os objetos, com nova tentativa se o bucket
-- falhar. A coluna origem diz de qual bucket cada chave sai
-- (logo x arquivos de paciente, buckets separados). Migração escrita à mão (mesmo padrão das anteriores):
-- precisa rodar no deploy (`prisma migrate deploy`) antes de a API
-- nova subir. Sem backfill: a fila nasce vazia e só recebe chaves
-- dos apagamentos futuros.

-- CreateTable
CREATE TABLE "arquivos_pendentes_exclusao" (
    "id" UUID NOT NULL,
    "chave" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "arquivos_pendentes_exclusao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "arquivos_pendentes_exclusao_origem_chave_key" ON "arquivos_pendentes_exclusao"("origem", "chave");

-- CreateIndex
CREATE INDEX "arquivos_pendentes_exclusao_criado_em_idx" ON "arquivos_pendentes_exclusao"("criado_em");
