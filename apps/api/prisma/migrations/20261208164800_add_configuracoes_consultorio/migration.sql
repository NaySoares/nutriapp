-- AlterTable
ALTER TABLE "configuracoes_nutricionistas" ADD COLUMN "valor_consulta_base" DECIMAL(10,2),
ADD COLUMN "valor_retorno_base" DECIMAL(10,2),
ADD COLUMN "hora_inicio_expediente" TEXT NOT NULL DEFAULT '08:00',
ADD COLUMN "hora_fim_expediente" TEXT NOT NULL DEFAULT '18:00',
ADD COLUMN "dias_atendimento" JSONB NOT NULL DEFAULT '[1, 2, 3, 4, 5]',
ADD COLUMN "duracao_consulta_padrao_min" INTEGER NOT NULL DEFAULT 45,
ADD COLUMN "intervalo_entre_consultas_min" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN "formas_pagamento" JSONB NOT NULL DEFAULT '["pix", "dinheiro", "cartao_credito", "cartao_debito"]',
ADD COLUMN "primeiro_dia_semana" TEXT NOT NULL DEFAULT 'segunda',
ADD COLUMN "lembretes" JSONB NOT NULL DEFAULT '{"consulta": {"ativo": true, "canal": "sistema", "antecedenciaHoras": 24}, "retorno": {"ativo": true, "canal": "sistema", "antecedenciaHoras": 24}, "fechamentoMes": {"ativo": true, "canal": "sistema"}}',
ADD COLUMN "intervalo_retorno_padrao_dias" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN "aviso_cancelamento_horas" INTEGER NOT NULL DEFAULT 24;
