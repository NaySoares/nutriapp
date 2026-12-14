-- Recibo verificável (layout R1) + referência opcional de NFS-e.
-- codigo_verificador_recibo: código aleatório longo (SALG- + 20
-- caracteres base32), único, gerado de forma idempotente na primeira
-- emissão do recibo e nunca trocado — recibos antigos (null) ganham o
-- código ao emitir. nfse_numero/nfse_url: NFS-e emitida por fora
-- (prefeitura) e registrada à mão; o sistema não emite NFS-e.
ALTER TABLE "lancamentos_financeiros"
  ADD COLUMN "codigo_verificador_recibo" VARCHAR(30),
  ADD COLUMN "nfse_numero" VARCHAR(40),
  ADD COLUMN "nfse_url" VARCHAR(500);

CREATE UNIQUE INDEX "lancamentos_financeiros_codigo_verificador_recibo_key"
  ON "lancamentos_financeiros" ("codigo_verificador_recibo");
