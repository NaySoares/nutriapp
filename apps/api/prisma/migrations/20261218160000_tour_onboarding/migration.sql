-- Tour de boas-vindas (onboarding): quando o nutricionista viu o
-- passeio guiado do primeiro login (pular/concluir/ESC gravam).
-- Null = ainda não viu. Sem backfill: contas existentes veem o tour
-- uma vez no próximo login, depois de consentir os termos.
ALTER TABLE "nutricionistas" ADD COLUMN "tour_visto_em" TIMESTAMP(3);
