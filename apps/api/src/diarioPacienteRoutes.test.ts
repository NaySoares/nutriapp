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
  detectFotoType,
  FotoUploadError,
  type FotoRefeicaoStorage,
} from "./services/fotoRefeicaoStorage.js";

// Rotas do diário do paciente com stub do Prisma em memória e
// armazenamento da foto falso injetado, no padrão dos testes de
// rotas existentes. A nutricionista está somente-leitura
// (atendimento pausado), mas o diário e a foto continuam — são do
// paciente (decisão de 2026-12-19).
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
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const REGISTRO = "00000000-0000-4000-8000-0000000000c1";

type Row = Record<string, unknown> & { id: string };

let nutricionistas: Row[];
let pacientes: Row[];
let contas: Row[];
let sessoesPaciente: Row[];
let registrosDiario: Row[];
let itensDiario: Row[];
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
    delete: async ({ where }: { where: Record<string, unknown> }) => {
      const row = find(where)!;
      const restantes = rows().filter((item) => item !== row);
      rows().splice(0, rows().length, ...restantes);
      return { ...row };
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

const decimal = (valor: number | null) =>
  valor === null ? null : { toNumber: () => valor };

function registroComItens(registro: Row): Row {
  return {
    ...registro,
    itens: itensDiario
      .filter((item) => item.registroId === registro.id)
      .map((item) => ({
        ...item,
        gramas: decimal(item.gramas as number | null),
        quantidadeMedida: decimal(item.quantidadeMedida as number | null),
        energiaKcal: decimal(item.energiaKcal as number | null),
        proteinaG: decimal(item.proteinaG as number | null),
        lipidiosG: decimal(item.lipidiosG as number | null),
        carboidratoG: decimal(item.carboidratoG as number | null),
        fibraG: decimal(item.fibraG as number | null),
        sodioMg: decimal(item.sodioMg as number | null),
      })),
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
    registroDiario: model(() => registrosDiario, registroComItens),
    itemRegistroDiario: model(() => itensDiario),
    auditoriaAcesso: model(() => auditoria),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

const storageFalso: FotoRefeicaoStorage = {
  upload: async (input) => {
    const detectado = detectFotoType(input.body);
    if (!detectado || detectado.mimetype !== input.mimetype) {
      throw new FotoUploadError("Envie a foto da refeição em JPEG ou PNG.");
    }
    const fotoChave = `fotos-diario/${input.pacienteId}/objeto-${objetos.size + 1}.${detectado.extension}`;
    objetos.set(fotoChave, input.body);
    return { fotoChave, mime: detectado.mimetype };
  },
  download: async (fotoChave) => {
    const body = objetos.get(fotoChave);
    if (!body) return null;
    return { body, contentType: detectFotoType(body)!.mimetype };
  },
  remove: async (fotoChave) => {
    objetos.delete(fotoChave);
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
function multipartFoto(arquivo: {
  nome: string;
  mime: string;
  corpo: Buffer;
}) {
  const fronteira = "----salgaapp-teste-diario";
  const partes: Buffer[] = [];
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

describe("rotas do diário do paciente — foto da refeição", () => {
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
    registrosDiario = [
      {
        id: REGISTRO,
        pacienteId: PACIENTE_A,
        data: new Date("2026-12-19T00:00:00.000Z"),
        categoria: "almoco",
        horario: "12:30",
        observacao: null,
        sintomas: null,
        fotoChave: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    itensDiario = [
      {
        id: "00000000-0000-4000-8000-0000000000c2",
        registroId: REGISTRO,
        alimentoId: null,
        alimentoNome: "Arroz branco cozido",
        origem: "busca",
        gramas: 120,
        medidaId: null,
        medidaDescricao: null,
        quantidadeMedida: null,
        ordem: 0,
        energiaKcal: 156,
        proteinaG: 3,
        lipidiosG: 0.36,
        carboidratoG: 33.6,
        fibraG: 0.48,
        sodioMg: 1.2,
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
      { fotoRefeicaoStorage: storageFalso },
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

  it("aplicativo: atendimento pausado não bloqueia enviar e ver a foto", async () => {
    const perfil = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers: pacienteHeaders(),
    });
    expect(perfil.statusCode).toBe(200);
    expect(perfil.json().atendimento.estado).toBe("pausado");

    const envio = multipartFoto({
      nome: "almoco.jpg",
      mime: "image/jpeg",
      corpo: JPEG,
    });
    const enviado = await app.inject({
      method: "POST",
      url: `/paciente/diario/${REGISTRO}/foto`,
      headers: envio.headers,
      payload: envio.payload,
    });
    expect(enviado.statusCode).toBe(200);
    expect(enviado.json().registro.fotoUrl).toBe(
      `/paciente/diario/${REGISTRO}/foto`,
    );
    expect(JSON.stringify(enviado.json())).not.toContain("fotos-diario/");
    expect(objetos.size).toBe(1);

    const dia = await app.inject({
      method: "GET",
      url: "/paciente/diario?data=2026-12-19",
      headers: pacienteHeaders(),
    });
    expect(dia.statusCode).toBe(200);
    expect(dia.json().registros[0].fotoUrl).toBe(
      `/paciente/diario/${REGISTRO}/foto`,
    );

    const download = await app.inject({
      method: "GET",
      url: `/paciente/diario/${REGISTRO}/foto`,
      headers: pacienteHeaders(),
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers["content-type"]).toContain("image/jpeg");
    expect(download.headers["cache-control"]).toContain("no-store");
    expect(download.rawPayload.equals(JPEG)).toBe(true);
  });

  it("aplicativo: arquivo que não é foto é recusado com mensagem amigável", async () => {
    const envio = multipartFoto({
      nome: "foto.jpg",
      mime: "image/jpeg",
      corpo: Buffer.from("<html>nao e foto</html>"),
    });
    const recusado = await app.inject({
      method: "POST",
      url: `/paciente/diario/${REGISTRO}/foto`,
      headers: envio.headers,
      payload: envio.payload,
    });
    expect(recusado.statusCode).toBe(400);
    expect(recusado.json().mensagem).toContain("JPEG ou PNG");
    expect(objetos.size).toBe(1);
  });

  it("ficha: outra nutricionista recebe 404; a dona vê e baixa a foto", async () => {
    const cruzado = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/diario?data=2026-12-19`,
      headers: authHeaders(SESSAO_B),
    });
    expect(cruzado.statusCode).toBe(404);

    const ficha = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/diario?data=2026-12-19`,
      headers: authHeaders(SESSAO_A),
    });
    expect(ficha.statusCode).toBe(200);
    expect(ficha.json().registros[0].fotoUrl).toBe(
      `/patients/${PACIENTE_A}/diario/${REGISTRO}/foto`,
    );

    const downloadCruzado = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/diario/${REGISTRO}/foto`,
      headers: authHeaders(SESSAO_B),
    });
    expect(downloadCruzado.statusCode).toBe(404);

    const download = await app.inject({
      method: "GET",
      url: `/patients/${PACIENTE_A}/diario/${REGISTRO}/foto`,
      headers: authHeaders(SESSAO_A),
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers["content-type"]).toContain("image/jpeg");
    expect(download.rawPayload.equals(JPEG)).toBe(true);
  });

  it("aplicativo: remover a foto apaga o objeto; excluir o registro também", async () => {
    const removida = await app.inject({
      method: "DELETE",
      url: `/paciente/diario/${REGISTRO}/foto`,
      headers: pacienteHeaders(),
    });
    expect(removida.statusCode).toBe(200);
    expect(removida.json().registro.fotoUrl).toBeNull();
    expect(objetos.size).toBe(0);

    const envio = multipartFoto({
      nome: "almoco.jpg",
      mime: "image/jpeg",
      corpo: JPEG,
    });
    await app.inject({
      method: "POST",
      url: `/paciente/diario/${REGISTRO}/foto`,
      headers: envio.headers,
      payload: envio.payload,
    });
    expect(objetos.size).toBe(1);

    const excluido = await app.inject({
      method: "DELETE",
      url: `/paciente/diario/${REGISTRO}`,
      headers: pacienteHeaders(),
    });
    expect(excluido.statusCode).toBe(200);
    expect(objetos.size).toBe(0);
    expect(registrosDiario).toHaveLength(0);
  });

  it("aplicativo: sem token é 401 e registro inexistente é 404", async () => {
    const semToken = await app.inject({
      method: "GET",
      url: "/paciente/diario?data=2026-12-19",
    });
    expect(semToken.statusCode).toBe(401);

    const inexistente = await app.inject({
      method: "GET",
      url: "/paciente/diario/00000000-0000-4000-8000-0000000000ff/foto",
      headers: pacienteHeaders(),
    });
    expect(inexistente.statusCode).toBe(404);
  });
});
