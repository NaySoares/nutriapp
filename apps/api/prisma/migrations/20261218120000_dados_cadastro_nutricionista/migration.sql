-- Dados de cadastro do nutricionista (Configurações > Conta, bloco
-- "Dados de cadastro"; ver docs/decisoes.md): CPF, ano de nascimento,
-- telefone e endereço. Todos opcionais (null nas contas existentes,
-- sem backfill) — só o CPF é exigido, e só na hora de assinar, porque
-- o Asaas exige `cpfCnpj` para criar o cliente da cobrança. CPF, CEP
-- e telefone são guardados só com dígitos; a máscara é só exibição.
-- Nascimento é só o ano: o Asaas não exige data de nascimento do
-- cliente, então não se coleta a data completa.
ALTER TABLE "nutricionistas" ADD COLUMN "cpf" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "ano_nascimento" INTEGER;
ALTER TABLE "nutricionistas" ADD COLUMN "telefone" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_cep" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_rua" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_numero" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_complemento" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_bairro" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_cidade" TEXT;
ALTER TABLE "nutricionistas" ADD COLUMN "endereco_uf" TEXT;
