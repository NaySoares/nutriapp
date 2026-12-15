-- Deletar conta (soft-delete) + último login + restauração de conta.
-- deletado_em: conta encerrada pelo próprio usuário; nenhum dado é
-- apagado, o login é bloqueado e as sessões são revogadas. O cadastro
-- com o mesmo e-mail oferece restaurar ou começar do zero depois da
-- prova de posse do e-mail (tabela restauracoes_conta, token de uso
-- único com hash, como verificacao_email).
-- restaurada_em: marca a conta restaurada/reiniciada após a
-- exclusão; sem assinatura vigente ela fica somente-leitura e sem
-- novo teste gratuito (decisão de 2026-12-15, só para este estado).
-- ultimo_login_em: atualizado a cada login com sucesso; contas
-- existentes nascem NULL e a lista de inativas do admin conta a
-- partir de criado_em até o primeiro login registrado.
ALTER TABLE "nutricionistas"
  ADD COLUMN "deletado_em" TIMESTAMP(3),
  ADD COLUMN "ultimo_login_em" TIMESTAMP(3),
  ADD COLUMN "restaurada_em" TIMESTAMP(3);

CREATE TABLE "restauracoes_conta" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "usado_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "restauracoes_conta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "restauracoes_conta_token_hash_key" ON "restauracoes_conta"("token_hash");

CREATE INDEX "restauracoes_conta_nutricionista_id_idx" ON "restauracoes_conta"("nutricionista_id");

ALTER TABLE "restauracoes_conta" ADD CONSTRAINT "restauracoes_conta_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
