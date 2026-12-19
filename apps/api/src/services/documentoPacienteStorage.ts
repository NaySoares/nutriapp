import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { DOCUMENTO_PACIENTE_MAX_BYTES } from "@salgaapp/shared";

/**
 * Armazenamento dos exames/documentos do paciente (pacote 7): mesmo
 * padrão da logo (profileService), mas em bucket privado PRÓPRIO de
 * arquivos de paciente (`S3_BUCKET_PACIENTES`, separado do bucket
 * de logos `S3_BUCKET` — exame de paciente não mora junto de logo;
 * fotos de refeição do diário usam o mesmo bucket), chave com
 * prefixo próprio (`documentos-paciente/<pacienteId>/<uuid>.<ext>`),
 * validação pelo conteúdo (magic bytes), timeout por operação e
 * download só pela API autenticada, nunca por URL pública.
 *
 * Formatos aceitos: PDF, JPEG e PNG (foto do exame ou PDF do
 * laboratório), até 5 MB — o teto do multipart da API. Sem o bucket
 * configurado, o upload lança erro interno e o controller responde
 * mensagem amigável sem gravar nada: nunca finge que enviou.
 */

/** Erro de validação cuja mensagem é segura para o paciente. */
export class DocumentoUploadError extends Error {}

export type DocumentoUpload = {
  filename: string;
  mimetype: string;
  /** Bytes já lidos dentro da iteração do multipart (ver controller). */
  body: Buffer;
};

export type DocumentoDownload = {
  body: Buffer;
  contentType: string;
};

export type DocumentoPacienteStorage = {
  upload: (
    input: DocumentoUpload & { pacienteId: string },
  ) => Promise<{ arquivoChave: string; mime: string }>;
  download: (arquivoChave: string) => Promise<DocumentoDownload | null>;
  remove: (arquivoChave: string) => Promise<void>;
};

/**
 * Formato real do arquivo pelos magic bytes, ou null se não for PDF,
 * JPEG ou PNG. A extensão e o mimetype declarados não provam nada —
 * quem decide é o conteúdo (mesmo cuidado da logo, M7).
 */
export function detectDocumentoType(
  body: Buffer,
): { mimetype: string; extension: string } | null {
  if (body.byteLength >= 5 && body.toString("ascii", 0, 5) === "%PDF-") {
    return { mimetype: "application/pdf", extension: "pdf" };
  }
  if (body.byteLength >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) {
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

export function createS3DocumentoPacienteStorage(
  client = new S3Client({
    region:
      process.env.AWS_REGION ??
      process.env.AWS_DEFAULT_REGION ??
      process.env.SES_REGION,
    maxAttempts: 2,
  }),
): DocumentoPacienteStorage {
  const bucket = () => {
    const value = process.env.S3_BUCKET_PACIENTES;
    if (!value) {
      throw new Error(
        "S3_BUCKET_PACIENTES não configurado para o envio de documentos do paciente.",
      );
    }
    return value;
  };

  return {
    async upload(input) {
      if (input.body.byteLength === 0) {
        throw new DocumentoUploadError(
          "O arquivo parece vazio. Escolha o exame ou documento e tente de novo.",
        );
      }
      if (input.body.byteLength > DOCUMENTO_PACIENTE_MAX_BYTES) {
        throw new DocumentoUploadError(
          "O documento deve ter no máximo 5 MB. Tente uma foto ou PDF menor.",
        );
      }
      const detected = detectDocumentoType(input.body);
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
        throw new DocumentoUploadError(
          "Envie o exame em PDF ou uma foto em JPEG ou PNG.",
        );
      }
      const arquivoChave = `documentos-paciente/${input.pacienteId}/${randomUUID()}.${detected.extension}`;
      await client.send(
        new PutObjectCommand({
          Bucket: bucket(),
          Key: arquivoChave,
          Body: input.body,
          ContentType: detected.mimetype,
        }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
      );
      return { arquivoChave, mime: detected.mimetype };
    },

    async download(arquivoChave) {
      try {
        const response = await client.send(
          new GetObjectCommand({ Bucket: bucket(), Key: arquivoChave }),
          { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
        );
        if (!response.Body) return null;
        const chunks: Buffer[] = [];
        for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
          chunks.push(Buffer.from(chunk));
        }
        const body = Buffer.concat(chunks);
        // O Content-Type sai do conteúdo validado, não da chave.
        const detected = detectDocumentoType(body);
        if (!detected) return null;
        return { body, contentType: detected.mimetype };
      } catch {
        return null;
      }
    },

    async remove(arquivoChave) {
      // Lança em falha de propósito: quem chama decide se é
      // best-effort (limpeza após upload que não gravou) ou se a
      // linha precisa ficar para tentar de novo (excluir documento,
      // fila de exclusão da retenção). Engolir o erro aqui deixava
      // objeto órfão sem nenhum registro.
      await client.send(
        new DeleteObjectCommand({ Bucket: bucket(), Key: arquivoChave }),
        { abortSignal: AbortSignal.timeout(S3_TIMEOUT_MS) },
      );
    },
  };
}
