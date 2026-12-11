-- AlterTable
ALTER TABLE "nutricionistas" ADD COLUMN "deve_trocar_senha_em" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "configuracoes_sistema" (
    "id" TEXT NOT NULL,
    "senha_padrao" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "atualizado_por_id" UUID,

    CONSTRAINT "configuracoes_sistema_pkey" PRIMARY KEY ("id")
);

-- A linha única do sistema, sem senha padrão: o reset fica bloqueado
-- até um administrador definir uma (não há senha padrão fixa em código).
INSERT INTO "configuracoes_sistema" ("id", "senha_padrao", "atualizado_em")
VALUES ('sistema', NULL, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
