-- Consultas configuráveis pelo paciente no aplicativo (fechamento do
-- aplicativo, 2026-12-19 — ver docs/decisoes.md): a nutricionista
-- ajusta nas Configurações a antecedência mínima para o paciente
-- marcar ou remarcar (0 a 72 horas, padrão 2; 0 permite o próximo
-- horário livre) e o horizonte de marcação (7 a 180 dias, padrão
-- 60). Os padrões são os valores que valiam fixos no código, então
-- as linhas existentes nascem com o comportamento de hoje, sem
-- backfill. Os limites são validados no shared (settingsSchema);
-- o banco só guarda o número. Migração escrita à mão (mesmo padrão
-- das anteriores): precisa rodar no deploy (`prisma migrate
-- deploy`) antes de a API nova subir.
ALTER TABLE "configuracoes_nutricionistas" ADD COLUMN "antecedencia_marcacao_paciente_horas" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "configuracoes_nutricionistas" ADD COLUMN "horizonte_marcacao_paciente_dias" INTEGER NOT NULL DEFAULT 60;
