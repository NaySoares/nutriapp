-- Prefixo de tratamento do nome (Dr./Dra.) escolhido em
-- Configurações > Conta, guardado separado do nome (ver
-- docs/decisoes.md): a pessoa não precisa escrever o prefixo no nome.
-- Null = nenhum prefixo, que é o padrão das contas existentes — a
-- migração não altera nenhum nome já gravado. Quem já escreveu
-- "Dr."/"Dra." no nome não ganha o prefixo duplicado na exibição
-- (helper `nomeComPrefixo` no shared).
CREATE TYPE "PrefixoNome" AS ENUM ('dr', 'dra');

ALTER TABLE "nutricionistas" ADD COLUMN "prefixo_nome" "PrefixoNome";
