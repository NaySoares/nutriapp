import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";
import {
  createAccessToken,
  createPacienteAccessToken,
} from "./sessionSecret.js";
import {
  detectDocumentoType,
  DocumentoUploadError,
  type DocumentoPacienteStorage,
} from "./services/documentoPacienteStorage.js";

// Rotas de saúde e evolução (pacote 7) com stub do Prisma em memória
// e armazenamento falso injetado, no padrão dos testes de rotas
// existentes. A nutricionista está somente-leitura (assinatura
// cancelada vencida, cobrança configurada): o atendimento do
// paciente fica pausado, mas a saúde continua — é do paciente, como
// diário e metas (decisão de 2026-12-19).
vi.mock("@prisma/client", () => ({
  PrismaClient: class MockPrismaClient {},
  Prisma: {},
  FonteAlimento: { taco: "taco", usda: "usda", manual: "manual" },
}));

const NUTRI_A = "00000000-0000-4000-8000-0000000000a1";
const NUTRI_B = "00000000-0000-4000-8000-0000000000b1";
const PACIENTE_A = "00000000-0000-4000-8000-0000000000a2";
const SESSAO_A = "00000000-0000-4000-8000-0000000000a3";
const SESSAO_B = "00000000-0000-4000-8000-0000000000b3";
const CONTA_PACIENTE = "00000000-0000-4000-8000-0000000000a4";
const SESSAO_PACIENTE = "00000000-0000-4000-8000-0000000000a5";
const PDF = Buffer.from("%PDF-1.7 exame de sangue da Maria");

type Row = Record<string, unknown> & { id: string };

let nutricionistas: Row[];
let pacientes: Row[];
let contas: Row[];
let sessoesPaciente: Row[];
let registrosSaude: Row[];
let documentos: Row[];
let medicoes: Row[];
let auditoria: Row[];
let seq: number;
const objetos = new Map<string, Buffer>();

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === "pacienteId_data") {
      const c = cond as { pacienteId: string; data: Date };
      return (
        row.pacienteId === c.pacienteId &&
        row.data instanceof Date &&
        +row.data === +c.data
      );
    }
    const value = row[key];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date)
      return value instanceof Date && +value === +cond;
    if (typeof cond === "object") {
      const c = cond as Record<string, unknown>;
      if ("not" in c)
        return c.not === null
          ? value !== null && value !== undefined
          : value !== c.not;
      if ("in" in c) return (c.in as unknown[]).includes(value);
      if ("gt" in c) return value instanceof Date && value > (c.gt as Date);
      if ("gte" in c) return value instanceof Date && value >= (c.gte as Date);
      if ("lt" in c) return value instanceof Date && value < (c.lt as Date);
      if ("lte" in c) return value instanceof Date && value <= (c.lte as Date);
      return true;
    }
    return value === cond;
  });
}

function model(rows: () => Row[], decorate?: (row: Row) => Row) {
  const find = (where?: Record<string, unknown>) =>
    rows().find((row) => matches(row, where));
  const novo = (data: Record<string, unknown>): Row => {
    const row: Row = {
      id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
      criadoEm: new Date(),
      atualizadoEm: new Date(),
      ...data,
    } as Row;
    rows().push(row);
    return row;
  };
  return {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => {
      const row = find(where);
      return row ? (decorate ? decorate(row) : { ...row }) : null;
    },
    findFirst: async ({ where }: { where?: Record<string, unknown> } = {}) => {
      const row = find(where);
      return row ? (decorate ? decorate(row) : { ...row }) : null;
    },
    findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      rows()
        .filter((row) => matches(row, where))
        .map((row) => (decorate ? decorate(row) : { ...row })),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = novo(data);
      return decorate ? decorate(row) : { ...row };
    },
    update: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      const row = find(where)!;
      Object.assign(row, data, { atualizadoEm: new Date() });
      return decorate ? decorate(row) : { ...row };
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      let count = 0;
      for (const row of rows()) {
        if (matches(row, where)) {
          Object.assign(row, data, { atualizadoEm: new Date() });
          count += 1;
        }
      }
      return { count };
    },
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const row = find(where);
      if (row) {
        Object.assign(row, update, { atualizadoEm: new Date() });
        return { ...row };
      }
      return { ...novo(create) };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const antes = rows().length;
      const restantes = rows().filter((row) => !matches(row, where));
      rows().splice(0, rows().length, ...restantes);
      return { count: antes - restantes.length };
    },
    count: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      rows().filter((row) => matches(row, where)).length,
  };
}

function contaComVinculo(conta: Row): Row {
  const paciente = pacientes.find((p) => p.id === conta.pacienteId)!;
  const nutricionista = nutricionistas.find(
    (n) => n.id === paciente.nutricionistaId,
  )!;
  return {
    ...conta,
    paciente: {
      id: paciente.id,
      nome: paciente.nome,
      email: paciente.email,
      arquivadoEm: paciente.arquivadoEm,
      nutricionistaId: paciente.nutricionistaId,
      nutricionista: {
        id: nutricionista.id,
        nome: nutricionista.nome,
        prefixoNome: nutricionista.prefixoNome,
        bloqueadoEm: nutricionista.bloqueadoEm,
        deletadoEm: nutricionista.deletadoEm,
        papel: nutricionista.papel,
        restauradaEm: nutricionista.restauradaEm,
        assinatura: nutricionista.assinatura,
      },
    },
  };
}

function prismaStub() {
  const stub: Record<string, unknown> = {
    nutricionista: model(() => nutricionistas),
    sessao: model(() => [
      {
        id: SESSAO_A,
        nutricionistaId: NUTRI_A,
        revogadaEm: null,
        expiraEm: new Date(Date.now() + 86_400_000),
        criadoEm: new Date(),
      },
      {
        id: SESSAO_B,
        nutricionistaId: NUTRI_B,
        revogadaEm: null,
        expiraEm: new Date(Date.now() + 86_400_000),
        criadoEm: new Date(),
      },
    ]),
    consentimento: model(() => [
      {
        id: "consentimento-web-a",
        nutricionistaId: NUTRI_A,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
      {
        id: "consentimento-web-b",
        nutricionistaId: NUTRI_B,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
    ]),
    paciente: model(() => pacientes),
    contaPaciente: model(() => contas, contaComVinculo),
    sessaoPaciente: model(() => sessoesPaciente, (row) => ({
      ...row,
      contaPaciente: contaComVinculo(
        contas.find((c) => c.id === row.contaPacienteId)!,
      ),
    })),
    consentimentoPaciente: model(() => [
      {
        id: "consentimento-paciente",
        contaPacienteId: CONTA_PACIENTE,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip: "127.0.0.1",
      },
    ]),
    configuracaoSistema: model(() => [
      { id: "sistema", senhaPadrao: null, atualizadoEm: new Date() },
    ]),
    registroSaudePaciente: model(() => registrosSaude),
    documentoPaciente: model(() => documentos),
    medicao: model(() => medicoes),
    auditoriaAcesso: model(() => auditoria),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

const storageFalso: DocumentoPacienteStorage = {
  upload: async (input) => {
    const detectado = detectDocumentoType(input.body);
    if (!detectado || detectado.mimetype !== input.mimetype) {
      throw new DocumentoUploadError(
        "Envie o exame em PDF ou uma foto em JPEG ou PNG.",
      );
    }
    const arquivoChave = `documentos-paciente/${input.pacienteId}/objeto-${objetos.size + 1}.${detectado.extension}`;
    objetos.set(arquivoChave, input.body);
    return { arquivoChave, mime: detectado.mimetype };
  },
  download: async (arquivoChave) => {
    const body = objetos.get(arquivoChave);
    if (!body) return null;
    return { body, contentType: detectDocumentoType(body)!.mimetype };
  },
  remove: async (arquivoChave) => {
    objetos.delete(arquivoChave);
  },
};

function authHeaders(sessionId: string) {
  const csrf = createCsrfToken();
  return {
    cookie: `nutri_access=${createAccessToken(sessionId)}; nutri_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
}

function pacienteHeaders() {
  return {
    authorization: `Bearer ${createPacienteAccessToken(SESSAO_PACIENTE)}`,
  };
}

/** Corpo multipart com campos de texto e um arquivo, como o app envia. */
function multipartDocumento(arquivo: {
  nome: string;
  mime: string;
  corpo: Buffer;
}) {
  const fronteira = "----salgaapp-teste-saude";
  const partes: Buffer[] = [];
  const campo = (nome: string, valor: string) =>
    Buffer.from(
      `--${fronteira}\r\nContent-Disposition: form-data; name="${nome}"\r\n\r\n${valor}\r\n`,
    );
  partes.push(campo("titulo", "Exame de sangue"));
  partes.push(campo("tipo", "exame"));
  partes.push(
    Buffer.from(
      `--${fronteira}\r\nContent-Disposition: form-data; name="arquivo"; filename="${arquivo.nome}"\r\nContent-Type: ${arquivo.mime}\r\n\r\n`,
    ),
  );
  partes.push(arquivo.corpo);
  partes.push(Buffer.from(`\r\n--${fronteira}--\r\n`));
  return {
    payload: Buffer.concat(partes),
    headers: {
      ...pacienteHeaders(),
      "content-type": `multipart/form-data; boundary=${fronteira}`,
    },
  };
}

describe("rotas de saúde e evolução do paciente", () => {
  const previousSecret = process.env.SESSION_SECRET;
  const previousAsaas = process.env.ASAAS_API_KEY;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "segredo-de-teste-com-mais-de-32-caracteres!!";
    process.env.ASAAS_API_KEY = "chave-de-teste";
    seq = 200;
    nutricionistas = [
      {
        id: NUTRI_A,
        nome: "Ana Souza",
        prefixoNome: "dra",
        email: "ana@example.com",
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        deletadoEm: null,
        restauradaEm: null,
        // Somente-leitura: cancelada com período já vencido.
        assinatura: {
          status: "cancelada",
          currentPeriodEnd: new Date(Date.now() - 86_400_000),
          trialFimEm: null,
          cancelAtPeriodEnd: true,
          atualizadoEm: new Date(),
          cobrancas: [],
        },
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
      {
        id: NUTRI_B,
        nome: "Beatriz Lima",
        prefixoNome: null,
        email: "bia@example.com",
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        deletadoEm: null,
        restauradaEm: null,
        assinatura: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    pacientes = [
      {
        id: PACIENTE_A,
        nutricionistaId: NUTRI_A,
        nome: "Maria Silva",
        email: "maria@example.com",
        metaPesoKg: 70,
        arquivadoEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    contas = [
      {
        id: CONTA_PACIENTE,
        pacienteId: PACIENTE_A,
        email: "maria@example.com",
        senhaHash: "hash",
        deveTrocarSenhaEm: null,
        liberadoEm: new Date(),
        revogadoEm: null,
        ultimoLoginEm: new Date(),
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    sessoesPaciente = [
      {
        id: SESSAO_PACIENTE,
        contaPacienteId: CONTA_PACIENTE,
        refreshTokenHash: "hash-refresh",
        revogadaEm: null,
        expiraEm: new Date(Date.now() + 86_400_000),
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    registrosSaude = [];
    documentos = [];
    medicoes = [
      {
        id: "medicao-1",
        pacienteId: PACIENTE_A,
        data: new Date("2026-11-20T00:00:00.000Z"),
        pesoKg: 76.25,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    auditoria = [];
    objetos.clear();
    app = await buildApp(
      prismaStub(),
      {
        sendResetEmail: async () => undefined,
        sendVerificationEmail: async () => undefined,
      },
      { documentoPacienteStorage: storageFalso },
    );
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
    if (previousAsaas === undefined) delete process.env.ASAAS_API_KEY;
    else process.env.ASAAS_API_KEY = previousAsaas;
  });

  it("aplicativo: atendimento pausado não bloqueia anotar saúde e enviar exame", async () => {
    const perfil = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers: pacienteHeaders(),
    });
    expect(perfil.statusCode).toBe(200);
    expect(perfil.json().atendimento.estado).toBe("pausado");

    const anotar = await app.inject({
      method: "PUT",
      url: "/paciente/saude/registro",
      headers: pacienteHeaders(),
      payload: {
        data: "2026-12-19",
        pesoKg: 73.9,
        sonoHoras: 7.5,
        qualidadeSono: 4,
        disposicao: 3,
        sintomas: "azia leve",
      },
    });
    expect(anotar.statusCode).toBe(200);
    expect(anotar.json().registro.pesoKg).toBe(73.9);

    const vazio = await app.inject({
      method: "PUT",
      url: "/paciente/saude/registro",
      headers: pacienteHeaders(),
      payload: { data: "2026-12-19" },
    });
    expect(vazio.statusCode).toBe(400);
    expect(vazio.json().mensagem).toContain("Anote pelo menos uma coisa");

    const envio = multipartDocumento({
      nome: "exame.pdf",
      mime: "application/pdf",
      corpo: PDF,
    });
    const enviado = await app.inject({
      method: "POST",
      url: "/paciente/saude/documentos",
      headers: envio.headers,
      payload: envio.payload,
    });
    expect(enviado.statusCode).toBe(201);
    expect(enviado.json().documento.titulo).toBe("Exame de sangue");
    expect(JSON.stringify(enviado.json())).not.toContain("arquivoChave");

    const saude = await app.inject({
      method: "GET",
      url: "/paciente/saude",
      headers: pacienteHeaders(),
    });
    expect(saude.statusCode).toBe(200);
    expect(saude.json().evolucaoPeso).toEqual([
      { data: "2026-11-20", pesoKg: 76.25, origem: "consulta" },
      { data: "2026-12-19", pesoKg: 73.9, origem: "paciente" },
    ]);
    expect(saude.json().resumo.variacaoKg).toBe(-2.35);
    expect(saude.json().documentos).toHaveLength(1);
    expect(saude.json().metaPesoKg).toBe(70);
  });

  it("aplicativo: arquivo que não é exame é recusado com mensagem amigável", async () => {
    const envio = multipartDocumento({
      nome: "exame.pdf",
      mime: "application/pdf",
      corpo: Buffer.from("<html>nao e exame</html>"),
    });
    const recusado = await app.inject({
      method: "POST",
      url: "/paciente/saude/documentos",
      headers: envio.headers,
      payload: envio.payload,
    });
    expect(recusado.statusCode).toBe(400);
    expect(recusado.json().mensagem).toContain("PDF ou uma foto");
    expect(documentos).toHaveLength(1);
  });

  it("ficha: outra nutricionista recebe 404; a dona lê e baixa o exame", async () => {
    const cruzado = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/saude`,
      headers: authHeaders(SESSAO_B),
    });
    expect(cruzado.statusCode).toBe(404);

    const ficha = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/saude`,
      headers: authHeaders(SESSAO_A),
    });
    expect(ficha.statusCode).toBe(200);
    expect(ficha.json().registros).toHaveLength(1);
    const documentoId = ficha.json().documentos[0].id as string;

    const downloadCruzado = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/saude/documentos/${documentoId}`,
      headers: authHeaders(SESSAO_B),
    });
    expect(downloadCruzado.statusCode).toBe(404);

    const download = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/saude/documentos/${documentoId}`,
      headers: authHeaders(SESSAO_A),
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers["content-type"]).toContain("application/pdf");
    expect(download.headers["content-disposition"]).toContain("attachment");
    expect(download.rawPayload.equals(PDF)).toBe(true);
    expect(
      auditoria.some((item) => item.acao === "DOCUMENTO_PACIENTE_BAIXADO"),
    ).toBe(true);
    // Sintomas nunca vão para a auditoria.
    expect(JSON.stringify(auditoria)).not.toContain("azia");
  });

  it("aplicativo: sem token é 401 e documento inexistente é 404", async () => {
    const semToken = await app.inject({ method: "GET", url: "/paciente/saude" });
    expect(semToken.statusCode).toBe(401);

    const inexistente = await app.inject({
      method: "GET",
      url: "/paciente/saude/documentos/00000000-0000-4000-8000-0000000000ff",
      headers: pacienteHeaders(),
    });
    expect(inexistente.statusCode).toBe(404);
    expect(inexistente.json().codigo).toBe("DOCUMENTO_NAO_ENCONTRADO");
  });
});
