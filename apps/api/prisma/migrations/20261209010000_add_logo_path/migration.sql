-- Logo do consultório: chave do arquivo no S3 (ver `POST /me/logo`).
-- Sem logo, o valor é NULL e o comportamento atual se mantém (nome + CRN).
ALTER TABLE "nutricionistas" ADD COLUMN "logo_path" TEXT;
