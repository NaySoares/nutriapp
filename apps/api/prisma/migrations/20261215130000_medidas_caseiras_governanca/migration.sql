-- Medidas caseiras com governança (decisão do usuário, 2026-12-15):
-- criado_por nulo = medida PADRÃO do sistema, visível para todas e
-- gerenciada só pelo admin — as medidas existentes (seed) já nascem
-- assim e viram padrão sem backfill. criado_por preenchido = medida
-- PESSOAL daquela nutricionista, visível só para ela (e para o admin
-- na curadoria). "Tornar padrão" copia a pessoal; editar/arquivar uma
-- não altera a outra. arquivado_em (soft delete) tira a medida das
-- listas de uso sem quebrar planos/receitas, que guardam snapshot.
ALTER TABLE "medidas_caseiras"
  ADD COLUMN "criado_por" UUID,
  ADD COLUMN "arquivado_em" TIMESTAMP(3);

CREATE INDEX "medidas_caseiras_criado_por_idx"
  ON "medidas_caseiras"("criado_por");
CREATE INDEX "medidas_caseiras_arquivado_em_idx"
  ON "medidas_caseiras"("arquivado_em");

ALTER TABLE "medidas_caseiras"
  ADD CONSTRAINT "medidas_caseiras_criado_por_fkey"
  FOREIGN KEY ("criado_por") REFERENCES "nutricionistas"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Item de receita ganha o snapshot da descrição da medida, como o item
-- de plano já tinha: editar/arquivar a medida depois não muda a
-- receita montada, e o snapshot para o plano leva a descrição junto.
-- Itens antigos ficam null (a descrição é recuperada da medida ao
-- montar o snapshot, quando o vínculo ainda existe).
ALTER TABLE "itens_refeicao" ADD COLUMN "medida_descricao" TEXT;
