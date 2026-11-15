/*
  Warnings:

  - You are about to drop the column `fatores_atividade` on the `nutricionistas` table. All the data in the column will be lost.
  - You are about to drop the column `formula_padrao` on the `nutricionistas` table. All the data in the column will be lost.
  - You are about to drop the column `logo_path` on the `nutricionistas` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "nutricionistas" DROP COLUMN "fatores_atividade",
DROP COLUMN "formula_padrao",
DROP COLUMN "logo_path";
