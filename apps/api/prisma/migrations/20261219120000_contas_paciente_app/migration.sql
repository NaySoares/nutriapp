-- Contas do paciente no aplicativo (fundação mobile, pacote 2 — ver
-- docs/decisoes.md): conta de acesso 1:1 com a ficha, sessões próprias
-- do paciente (refresh com hash, rotação e detecção de reuso no padrão
-- web) e consentimento LGPD do paciente. Migração escrita à mão (mesmo
-- padrão das anteriores): precisa rodar no deploy
-- (`prisma migrate deploy`) antes de a API nova subir. Sem backfill:
-- nenhum paciente tem acesso até a nutricionista liberar na ficha.
--
-- O e-mail de login é único só entre contas ATIVAS (índice parcial
-- abaixo): conta revogada não segura o e-mail para sempre, e o mesmo
-- e-mail não pode estar liberado em duas fichas ao mesmo tempo. O
-- Prisma não modela índice parcial, então ele vive só aqui — o schema
-- declara o índice comum de busca e o comentário aponta para cá.

-- CreateTable
CREATE TABLE "contas_paciente" (
    "id" UUID NOT NULL,
    "paciente_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "senha_hash" TEXT NOT NULL,
    "deve_trocar_senha_em" TIMESTAMP(3),
    "liberado_em" TIMESTAMP(3) NOT NULL,
    "liberado_por_id" UUID,
    "revogado_em" TIMESTAMP(3),
    "revogado_por_id" UUID,
    "ultimo_login_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contas_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessoes_paciente" (
    "id" UUID NOT NULL,
    "conta_paciente_id" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "revogada_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sessoes_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessoes_paciente_refresh_tokens_anteriores" (
    "id" UUID NOT NULL,
    "sessao_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "rotacionado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessoes_paciente_refresh_tokens_anteriores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consentimentos_paciente" (
    "id" UUID NOT NULL,
    "conta_paciente_id" UUID NOT NULL,
    "versao_termo" TEXT NOT NULL,
    "aceito_em" TIMESTAMP(3) NOT NULL,
    "ip" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consentimentos_paciente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contas_paciente_paciente_id_key" ON "contas_paciente"("paciente_id");

-- CreateIndex
CREATE INDEX "contas_paciente_email_idx" ON "contas_paciente"("email");

-- CreateIndex (parcial, só na migração: e-mail único entre contas ativas)
CREATE UNIQUE INDEX "contas_paciente_email_ativo_key" ON "contas_paciente"("email") WHERE "revogado_em" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "sessoes_paciente_refresh_token_hash_key" ON "sessoes_paciente"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "sessoes_paciente_conta_paciente_id_idx" ON "sessoes_paciente"("conta_paciente_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessoes_paciente_refresh_tokens_anteriores_token_hash_key" ON "sessoes_paciente_refresh_tokens_anteriores"("token_hash");

-- CreateIndex
CREATE INDEX "sessoes_paciente_refresh_tokens_anteriores_sessao_id_idx" ON "sessoes_paciente_refresh_tokens_anteriores"("sessao_id");

-- CreateIndex
CREATE INDEX "consentimentos_paciente_conta_paciente_id_versao_termo_idx" ON "consentimentos_paciente"("conta_paciente_id", "versao_termo");

-- AddForeignKey
ALTER TABLE "contas_paciente" ADD CONSTRAINT "contas_paciente_paciente_id_fkey" FOREIGN KEY ("paciente_id") REFERENCES "pacientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessoes_paciente" ADD CONSTRAINT "sessoes_paciente_conta_paciente_id_fkey" FOREIGN KEY ("conta_paciente_id") REFERENCES "contas_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessoes_paciente_refresh_tokens_anteriores" ADD CONSTRAINT "sessoes_paciente_refresh_tokens_anteriores_sessao_id_fkey" FOREIGN KEY ("sessao_id") REFERENCES "sessoes_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consentimentos_paciente" ADD CONSTRAINT "consentimentos_paciente_conta_paciente_id_fkey" FOREIGN KEY ("conta_paciente_id") REFERENCES "contas_paciente"("id") ON DELETE CASCADE ON UPDATE CASCADE;
