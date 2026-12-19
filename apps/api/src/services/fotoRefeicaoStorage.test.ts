import { afterEach, describe, expect, it } from "vitest";
import {
  createS3FotoRefeicaoStorage,
  detectFotoType,
  FotoUploadError,
} from "./fotoRefeicaoStorage.js";

// Foto da refeição: bucket privado de arquivos de paciente
// (S3_BUCKET_PACIENTES, separado do bucket de logos), validação pelo
// conteúdo e remoção que lança em falha para quem chama decidir.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PDF = Buffer.from("%PDF-1.7 exame");

type Comando = { constructor: { name: string }; input: Record<string, unknown> };

function clienteFalso() {
  const comandos: Comando[] = [];
  const objetos = new Map<string, Buffer>();
  const client = {
    send: async (comando: Comando) => {
      comandos.push(comando);
      const { Bucket, Key, Body } = comando.input as {
        Bucket: string;
        Key: string;
        Body?: Buffer;
      };
      if (comando.constructor.name === "PutObjectCommand") {
        objetos.set(`${Bucket}/${Key}`, Body!);
        return {};
      }
      if (comando.constructor.name === "GetObjectCommand") {
        const body = objetos.get(`${Bucket}/${Key}`);
        if (!body) throw new Error("NoSuchKey");
        return {
          Body: (async function* () {
            yield body;
          })(),
        };
      }
      objetos.delete(`${Bucket}/${Key}`);
      return {};
    },
  };
  return { client: client as never, comandos, objetos };
}

describe("foto da refeição — armazenamento", () => {
  const bucketAnterior = process.env.S3_BUCKET_PACIENTES;

  afterEach(() => {
    if (bucketAnterior === undefined) delete process.env.S3_BUCKET_PACIENTES;
    else process.env.S3_BUCKET_PACIENTES = bucketAnterior;
  });

  it("detecta JPEG/PNG pelo conteúdo e recusa PDF", () => {
    expect(detectFotoType(JPEG)?.mimetype).toBe("image/jpeg");
    expect(detectFotoType(PNG)?.mimetype).toBe("image/png");
    expect(detectFotoType(PDF)).toBeNull();
  });

  it("sobe para o bucket de pacientes com prefixo próprio", async () => {
    process.env.S3_BUCKET_PACIENTES = "bucket-pacientes";
    const { client, comandos, objetos } = clienteFalso();
    const storage = createS3FotoRefeicaoStorage(client);
    const enviado = await storage.upload({
      pacienteId: "paciente-1",
      filename: "almoco.jpeg",
      mimetype: "image/jpeg",
      body: JPEG,
    });
    expect(enviado.fotoChave).toMatch(
      /^fotos-diario\/paciente-1\/[0-9a-f-]+\.jpg$/,
    );
    expect(comandos[0]?.input.Bucket).toBe("bucket-pacientes");
    expect(objetos.size).toBe(1);

    const download = await storage.download(enviado.fotoChave);
    expect(download?.contentType).toBe("image/jpeg");
    expect(download?.body).toEqual(JPEG);

    await storage.remove(enviado.fotoChave);
    expect(objetos.size).toBe(0);
    expect(await storage.download(enviado.fotoChave)).toBeNull();
  });

  it("recusa tipo/extensão que não batem com o conteúdo e arquivo grande", async () => {
    process.env.S3_BUCKET_PACIENTES = "bucket-pacientes";
    const { client } = clienteFalso();
    const storage = createS3FotoRefeicaoStorage(client);
    await expect(
      storage.upload({
        pacienteId: "paciente-1",
        filename: "exame.pdf",
        mimetype: "application/pdf",
        body: PDF,
      }),
    ).rejects.toBeInstanceOf(FotoUploadError);
    await expect(
      storage.upload({
        pacienteId: "paciente-1",
        filename: "foto.png",
        mimetype: "image/png",
        body: JPEG,
      }),
    ).rejects.toBeInstanceOf(FotoUploadError);
    const grande = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]);
    await expect(
      storage.upload({
        pacienteId: "paciente-1",
        filename: "foto.jpg",
        mimetype: "image/jpeg",
        body: grande,
      }),
    ).rejects.toThrow(/5 MB/);
  });

  it("sem S3_BUCKET_PACIENTES, upload lança erro de configuração", async () => {
    delete process.env.S3_BUCKET_PACIENTES;
    const { client } = clienteFalso();
    const storage = createS3FotoRefeicaoStorage(client);
    await expect(
      storage.upload({
        pacienteId: "paciente-1",
        filename: "foto.jpg",
        mimetype: "image/jpeg",
        body: JPEG,
      }),
    ).rejects.toThrow(/S3_BUCKET_PACIENTES/);
  });
});
