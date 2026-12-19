import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { FOTO_REFEICAO_MAX_BYTES } from "@salgaapp/shared";

/**
 * Armazenamento da foto da refeição (fechamento do aplicativo do
 * paciente, 2026-12-19): bucket privado PRÓPRIO de arquivos de
 * paciente (`S3_BUCKET_PACIENTES`, separado do bucket de logos
 * `S3_BUCKET` — foto de paciente não mora junto de logo; exames e
 * documentos usam o mesmo bucket de paciente), chave com prefixo
 * próprio (`fotos-diario/<pacienteId>/<uuid>.<ext>`), validação pelo
 * conteúdo (magic bytes), timeout por operação e download só pela
 * API autenticada, nunca por URL pública.
 *
 * Formatos aceitos: JPEG e PNG (foto do aparelho), até 5 MB — o teto
 * do multipart da API. Sem o bucket configurado, o upload lança erro
 * interno e o controller responde mensagem amigável sem gravar
 * nada: nunca finge que enviou.
 */

/** Erro de validação cuja mensagem é segura para o paciente. */
export class FotoUploadError extends Error {}

export type FotoUpload = {
  filename: string;
  mimetype: string;
  /** Bytes já lidos dentro da iteração do multipart (ver controller). */
  body: Buffer;
};

export type FotoDownload = {
  body: Buffer;
  contentType: string;
};

export type FotoRefeicaoStorage = {
  upload: (
    input: FotoUpload & { pacienteId: string },
  ) => Promise<{ fotoChave: string; mime: string }>;
  download: (fotoChave: string) => Promise<FotoDownload | null>;
  remove: (fotoChave: string) => Promise<void>;
};

/**
 * Formato real da foto pelos magic bytes, ou null se não for JPEG ou
 * PNG. A extensão e o mimetype declarados não provam nada — quem
 * decide é o conteúdo (mesmo cuidado da logo e dos documentos).
 */
export function detectFotoType(
  body: Buffer,
): { mimetype: string; extension: string } | null {
  if (
    body.byteLength >= 3 &&
    body[0] === 0xff &&
    body[1] === 0xd8 &&
    body[2] === 0xff
  ) {
    return { mimetype: "image/jpeg", extension: "jpg" };
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (
    body.byteLength >= png.length &&
    png.every((byte, index) => body[index] === byte)
  ) {
    return { mimetype: "image/png", extension: "png" };
  }
  return null;
}

const S3_TIMEOUT_MS = 10_000;

export function createS3FotoRefeicaoStorage(
  client = new S3Client({
    region:
      process.env.AWS_REGION ??
      process.env.AWS_DEFAULT_REGION ??
      process.env.SES_REGION,
    maxAttempts: 2,
  }),
): FotoRefeicaoStorage {
  const bucket = () => {
    const value = process.env.S3_BUCKET_PACIENTES;
    if (!value) {
      throw new Error(
        "S3_BUCKET_PACIENTES não configurado para o envio da foto da refeição.",
      );
    }
    return value;
  };

  return {
    async upload(input) {
      if (input.body.byteLength === 0) {
        throw new FotoUploadError(
          "A foto parece vazia. Escolha a foto da refeição e tente de novo.",
        );
      }
      if (input.body.byteLength > FOTO_REFEICAO_MAX_BYTES) {
        throw new FotoUploadError(
          "A foto deve ter no máximo 5 MB. Tente uma foto menor.",
        );
      }
      const detected = detectFotoType(input.body);
      const declaredExtension =
        input.filename.split(".").pop()?.toLowerCase() ?? "";
      const extensionMatches =
        detected !== null &&
        (declaredExtension === detected.extension ||
          (detected.extension === "jpg" && declaredExtension === "jpeg"));
      if (
        !detected ||
        detected.mimetype !== input.mimetype ||
        !extensionMatches
      ) {
        throw new FotoUploadError(
          "Envie a foto da refeição em JPEG ou PNG.",
        );
      }
      const fotoChave = `fotos-diario/${input.pacienteId}/${randomUUID()}.${detected.extension}`;
      await client.send(
        new PutObjectCommand({
          Bucket: bucket(),
          Key: fotoChave,
          Body: input.body,
          ContentType: detected.mimetype,
        }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
      );
      return { fotoChave, mime: detected.mimetype };
    },

    async download(fotoChave) {
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: bucket(), Key: fotoChave }),
          { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
        );
        if (!response.Body) return null;
        const chunks: Buffer[] = [];
        for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
          chunks.push(Buffer.from(chunk));
        }
        const body = Buffer.concat(chunks);
        // O Content-Type sai do conteúdo validado, não da chave.
        const detected = detectFotoType(body);
        if (!detected) return null;
        return { body, contentType: detected.mimetype };
      } catch {
        return null;
      }
    },

    async remove(fotoChave) {
      // Lança em falha de propósito: quem chama decide se a linha
      // fica para tentar de novo (remover foto, excluir registro)
      // ou se é limpeza best-effort de upload que não gravou.
      // Engolir o erro aqui deixava objeto órfão sem registro.
      await client.send(
        new DeleteObjectCommand({ Bucket: bucket(), Key: fotoChave }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
      );
    },
  };
}
