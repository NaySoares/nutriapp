-- Distribuição de macros do plano (item 4, tela do paciente): percentuais
-- de carboidrato, proteína e gordura sobre as calorias-alvo, para o
-- construtor mostrar o planejado contra o alvo por macro. JSON, null
-- quando o plano não define a sua — o alvo usa o padrão 50/30/20 só
-- para exibição, nunca gravado.
ALTER TABLE "planos" ADD COLUMN "distribuicao_macros" JSONB;
