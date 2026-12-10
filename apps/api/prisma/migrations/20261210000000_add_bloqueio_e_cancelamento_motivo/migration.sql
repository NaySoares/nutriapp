-- Bloqueio de usuário pelo admin (PR D): quando o bloqueio é aplicado, o
-- usuário não consegue mais usar o sistema (ver docs/decisoes.md).
ALTER TABLE "nutricionistas" ADD COLUMN "bloqueado_em" TIMESTAMP(3);
ALTER TABLE "nutricionistas" ADD COLUMN "bloqueio_motivo" TEXT;

-- Motivo do cancelamento de assinatura feito por um administrador.
ALTER TABLE "assinaturas" ADD COLUMN "cancelamento_motivo" TEXT;
