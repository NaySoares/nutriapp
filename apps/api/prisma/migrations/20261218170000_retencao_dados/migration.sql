-- Retenção de dados (decisão de 2026-12-18, ver docs/decisoes.md):
-- marca quando a conta deletada há mais de 1 ano foi apagada de
-- verdade e a linha virou lápide anonimizada (segura financeiro e
-- auditoria anonimizados por 5 anos). Só adiciona a coluna; nenhuma
-- linha muda e não há backfill.
ALTER TABLE "nutricionistas" ADD COLUMN "apagado_definitivamente_em" TIMESTAMP(3);
