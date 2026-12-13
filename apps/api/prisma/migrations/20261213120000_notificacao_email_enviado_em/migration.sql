-- Lembretes por e-mail: marca quando o e-mail de uma notificação foi
-- enviado, para o agendador não reenviar no próximo tick (ver
-- docs/decisoes.md). Só adiciona a coluna; nenhum dado é alterado.
ALTER TABLE "notificacoes" ADD COLUMN "email_enviado_em" TIMESTAMPTZ;
