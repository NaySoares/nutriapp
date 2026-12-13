-- Verificação de e-mail no cadastro (ver docs/decisoes.md): token de uso
-- único com expiração curta, no mesmo padrão da tabela `reset_senha`
-- (hash SHA-256, 1h, uso único), e a data de confirmação do e-mail na
-- conta. Contas já existentes (seed/demo e nutricionistas cadastrados
-- antes desta PR) são consideradas verificadas — a migração marca todas
-- como verificadas para não travar ninguém que já usa o sistema. Só
-- cadastros novos passam pela verificação.
ALTER TABLE "nutricionistas" ADD COLUMN "email_verificado_em" TIMESTAMP(3);

CREATE TABLE "verificacao_email" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "usado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verificacao_email_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "verificacao_email_token_hash_key" ON "verificacao_email"("token_hash");

CREATE INDEX "verificacao_email_nutricionista_id_idx" ON "verificacao_email"("nutricionista_id");

ALTER TABLE "verificacao_email" ADD CONSTRAINT "verificacao_email_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

UPDATE "nutricionistas" SET "email_verificado_em" = CURRENT_TIMESTAMP WHERE "email_verificado_em" IS NULL;
