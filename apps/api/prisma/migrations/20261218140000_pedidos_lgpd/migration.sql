-- Pedidos de direitos LGPD (Configurações > Termos e direitos; ver
-- docs/decisoes.md): exclusão da conta ou resgate/exportação das
-- informações, avaliados pelo admin. O consentimento NÃO precisa de
-- migração: a tabela `consentimentos` (versão do termo, data/hora e
-- IP) já existe desde a fundação e passa a ser usada pelo modal de
-- primeiro login. Sem backfill: pedidos nascem na aba.
CREATE TYPE "TipoPedidoLgpd" AS ENUM ('exclusao', 'exportacao');
CREATE TYPE "StatusPedidoLgpd" AS ENUM ('pendente', 'confirmado', 'recusado');

CREATE TABLE "pedidos_lgpd" (
    "id" UUID NOT NULL,
    "nutricionista_id" UUID NOT NULL,
    "tipo" "TipoPedidoLgpd" NOT NULL,
    "status" "StatusPedidoLgpd" NOT NULL DEFAULT 'pendente',
    "avaliado_em" TIMESTAMP(3),
    "avaliado_por_id" UUID,
    "observacao_avaliacao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pedidos_lgpd_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pedidos_lgpd_nutricionista_id_criado_em_idx" ON "pedidos_lgpd"("nutricionista_id", "criado_em");
CREATE INDEX "pedidos_lgpd_status_criado_em_idx" ON "pedidos_lgpd"("status", "criado_em");

ALTER TABLE "pedidos_lgpd" ADD CONSTRAINT "pedidos_lgpd_nutricionista_id_fkey" FOREIGN KEY ("nutricionista_id") REFERENCES "nutricionistas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
