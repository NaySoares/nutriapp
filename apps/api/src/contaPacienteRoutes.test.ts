import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import { buildApp } from "./app.js";
import { createCsrfToken } from "./middleware/csrf.js";
import { createAccessToken } from "./sessionSecret.js";

// Mesmo padrão dos testes de rotas existentes: buildApp com stub do
// Prisma em memória (sem banco real). Aqui o stub implementa só os
// modelos que o fluxo de contas do paciente toca.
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
const SENHA_PADRAO = "padrao-do-sistema-1!";

type Row = Record<string, unknown> & { id: string };

let nutricionistas: Row[];
let pacientes: Row[];
let contas: Row[];
let sessoesPaciente: Row[];
let anteriores: Row[];
let consentimentosPaciente: Row[];
let auditoria: Row[];
let seq: number;

function matches(row: Row, where: Record<string, unknown> = {}): boolean {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date) return value instanceof Date && +value === +cond;
    if (typeof cond === "object") {
      const c = cond as Record<string, unknown>;
      if ("not" in c) {
        return c.not === null
          ? value !== null && value !== undefined
          : value !== c.not;
      }
      if ("gt" in c) return value instanceof Date && value > (c.gt as Date);
      if ("lt" in c) return value instanceof Date && value < (c.lt as Date);
      return true;
    }
    return value === cond;
  });
}

function model(rows: () => Row[], decorate?: (row: Row) => Row) {
  const find = (where?: Record<string, unknown>) =>
    rows().find((row) => matches(row, where));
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
      const row: Row = {
        id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
        ...data,
      } as Row;
      rows().push(row);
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
      telefone: paciente.telefone,
      dataNascimento: paciente.dataNascimento,
      arquivadoEm: paciente.arquivadoEm,
      nutricionistaId: paciente.nutricionistaId,
      nutricionista: {
        id: nutricionista.id,
        nome: nutricionista.nome,
        prefixoNome: nutricionista.prefixoNome,
        bloqueadoEm: nutricionista.bloqueadoEm,
        deletadoEm: nutricionista.deletadoEm,
      },
    },
  };
}

function prismaStub() {
  const stub: Record<string, unknown> = {
    nutricionista: model(() => nutricionistas, (row) => ({
      ...row,
      assinatura: null,
    })),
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
        id: "consentimento-web",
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
    sessaoPacienteRefreshTokenAnterior: model(() => anteriores, (row) => {
      const sessao = sessoesPaciente.find((s) => s.id === row.sessaoId)!;
      const conta = contas.find((c) => c.id === sessao.contaPacienteId)!;
      const paciente = pacientes.find((p) => p.id === conta.pacienteId)!;
      return {
        ...row,
        sessao: {
          contaPacienteId: conta.id,
          contaPaciente: {
            paciente: { nutricionistaId: paciente.nutricionistaId },
          },
        },
      };
    }),
    consentimentoPaciente: model(() => consentimentosPaciente),
    configuracaoSistema: model(() => [
      { id: "sistema", senhaPadrao: SENHA_PADRAO, atualizadoEm: new Date() },
    ]),
    auditoriaAcesso: model(() => auditoria),
  };
  stub.$transaction = async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(stub);
  return stub as unknown as PrismaClient;
}

function authHeaders(sessionId: string) {
  const csrf = createCsrfToken();
  return {
    cookie: `nutri_access=${createAccessToken(sessionId)}; nutri_csrf=${csrf}`,
    "x-csrf-token": csrf,
  };
}

describe("rotas de contas do paciente no aplicativo", () => {
  const previousSecret = process.env.SESSION_SECRET;
  let app: FastifyInstance;

  beforeAll(async () => {
    process.env.SESSION_SECRET =
      "segredo-de-teste-com-mais-de-32-caracteres!!";
    seq = 0;
    nutricionistas = [
      {
        id: NUTRI_A,
        nome: "Ana Souza",
        prefixoNome: "dra",
        email: "ana@example.com",
        crn: null,
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        bloqueioMotivo: null,
        deveTrocarSenhaEm: null,
        deletadoEm: null,
        apagadoDefinitivamenteEm: null,
        ultimoLoginEm: null,
        restauradaEm: null,
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
      {
        id: NUTRI_B,
        nome: "Beatriz Lima",
        prefixoNome: null,
        email: "bia@example.com",
        crn: null,
        papel: "NUTRICIONISTA",
        bloqueadoEm: null,
        bloqueioMotivo: null,
        deveTrocarSenhaEm: null,
        deletadoEm: null,
        apagadoDefinitivamenteEm: null,
        ultimoLoginEm: null,
        restauradaEm: null,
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
        arquivadoEm: null,
        cpf: null,
        dataNascimento: "01/01/1990",
        sexo: "F",
        contato: "",
        telefone: "(91) 99999-0000",
        profissao: null,
        objetivo: null,
        metaPesoKg: null,
        metaPesoData: null,
        status: "ativo",
        criadoEm: new Date(),
        atualizadoEm: new Date(),
      },
    ];
    contas = [];
    sessoesPaciente = [];
    anteriores = [];
    consentimentosPaciente = [];
    auditoria = [];
    app = await buildApp(prismaStub(), {
      sendResetEmail: async () => undefined,
      sendVerificationEmail: async () => undefined,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("fluxo completo: liberar, login, pendências, troca, consentimento, refresh e revogar", async () => {
    // Nutricionista B não libera paciente da A.
    const cruzado = await app.inject({
      method: "POST",
      url: `/patients/${PACIENTE_A}/acesso-app/liberar`,
      headers: authHeaders(SESSAO_B),
      payload: {},
    });
    expect(cruzado.statusCode).toBe(404);

    const liberar = await app.inject({
      method: "POST",
      url: `/patients/${PACIENTE_A}/acesso-app/liberar`,
      headers: authHeaders(SESSAO_A),
      payload: {},
    });
    expect(liberar.statusCode).toBe(200);
    expect(liberar.json().acesso).toMatchObject({
      status: "liberado",
      emailLogin: "maria@example.com",
      deveTrocarSenha: true,
      consentimentoPendente: true,
    });
    expect(liberar.body).not.toContain(SENHA_PADRAO);

    // Login genérico: desconhecido e senha errada, mesma resposta.
    const desconhecido = await app.inject({
      method: "POST",
      url: "/paciente/auth/login",
      payload: { email: "ninguem@example.com", senha: SENHA_PADRAO },
    });
    const senhaErrada = await app.inject({
      method: "POST",
      url: "/paciente/auth/login",
      payload: { email: "maria@example.com", senha: "errada-123!" },
    });
    expect(desconhecido.statusCode).toBe(401);
    expect(senhaErrada.statusCode).toBe(401);
    expect(desconhecido.json()).toEqual(senhaErrada.json());

    const login = await app.inject({
      method: "POST",
      url: "/paciente/auth/login",
      payload: { email: "maria@example.com", senha: SENHA_PADRAO },
    });
    expect(login.statusCode).toBe(200);
    const { accessToken, refreshToken, pendencias } = login.json();
    expect(pendencias).toMatchObject({
      deveTrocarSenha: true,
      consentimentoPendente: true,
    });
    const bearer = { authorization: `Bearer ${accessToken}` };

    // Perfil mínimo liberado mesmo com pendências; token web não vale.
    const perfil = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers: bearer,
    });
    expect(perfil.statusCode).toBe(200);
    expect(perfil.json().paciente.nome).toBe("Maria Silva");
    expect(perfil.json().nutricionista.nome).toBe("Ana Souza");

    const tokenWeb = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers: { authorization: `Bearer ${createAccessToken(SESSAO_A)}` },
    });
    expect(tokenWeb.statusCode).toBe(401);

    // Conta e direitos espera o primeiro acesso terminar (guard).
    const contaComPendencia = await app.inject({
      method: "GET",
      url: "/paciente/conta",
      headers: bearer,
    });
    expect(contaComPendencia.statusCode).toBe(403);

    // Troca de senha (política + diferente da padrão) e consentimento.
    const trocaFraca = await app.inject({
      method: "POST",
      url: "/paciente/senha",
      headers: bearer,
      payload: { senhaAtual: SENHA_PADRAO, senhaNova: "senha123!" },
    });
    expect(trocaFraca.statusCode).toBe(400);

    const troca = await app.inject({
      method: "POST",
      url: "/paciente/senha",
      headers: bearer,
      payload: { senhaAtual: SENHA_PADRAO, senhaNova: "minha-senha-42!" },
    });
    expect(troca.statusCode).toBe(200);
    expect(troca.json().pendencias.deveTrocarSenha).toBe(false);

    const consentimento = await app.inject({
      method: "POST",
      url: "/paciente/consentimento",
      headers: bearer,
      payload: { versaoTermo: TERMO_VERSAO_ATUAL, aceito: true },
    });
    expect(consentimento.statusCode).toBe(200);
    expect(consentimentosPaciente).toHaveLength(1);

    // Conta e direitos (pacote 11): dados da ficha + termo aceito.
    const conta = await app.inject({
      method: "GET",
      url: "/paciente/conta",
      headers: bearer,
    });
    expect(conta.statusCode).toBe(200);
    expect(conta.json().paciente).toMatchObject({
      nome: "Maria Silva",
      email: "maria@example.com",
      telefone: "(91) 99999-0000",
      dataNascimento: "01/01/1990",
    });
    expect(conta.json().termos).toMatchObject({
      versaoAtual: TERMO_VERSAO_ATUAL,
      consentimentoPendente: false,
      aceite: { versaoTermo: TERMO_VERSAO_ATUAL },
    });
    expect(conta.json().atendimento.suporteEmail).toBeTruthy();
    expect(conta.body).not.toContain(SENHA_PADRAO);

    // Refresh rotaciona; reuso do antigo derruba tudo.
    const refresh = await app.inject({
      method: "POST",
      url: "/paciente/auth/refresh",
      payload: { refreshToken },
    });
    expect(refresh.statusCode).toBe(200);
    const novoRefresh = refresh.json().refreshToken;
    expect(novoRefresh).not.toBe(refreshToken);
    expect(refresh.json().pendencias).toMatchObject({
      deveTrocarSenha: false,
      consentimentoPendente: false,
    });

    const reuso = await app.inject({
      method: "POST",
      url: "/paciente/auth/refresh",
      payload: { refreshToken },
    });
    expect(reuso.statusCode).toBe(401);
    const depoisDoReuso = await app.inject({
      method: "POST",
      url: "/paciente/auth/refresh",
      payload: { refreshToken: novoRefresh },
    });
    expect(depoisDoReuso.statusCode).toBe(401);

    // Novo login com a senha definida; revogar derruba a sessão.
    const login2 = await app.inject({
      method: "POST",
      url: "/paciente/auth/login",
      payload: { email: "maria@example.com", senha: "minha-senha-42!" },
    });
    expect(login2.statusCode).toBe(200);
    const bearer2 = {
      authorization: `Bearer ${login2.json().accessToken}`,
    };

    const revogar = await app.inject({
      method: "POST",
      url: `/patients/${PACIENTE_A}/acesso-app/revogar`,
      headers: authHeaders(SESSAO_A),
      payload: {},
    });
    expect(revogar.statusCode).toBe(200);
    expect(revogar.json().acesso.status).toBe("revogado");

    const perfilRevogado = await app.inject({
      method: "GET",
      url: "/paciente/me",
      headers: bearer2,
    });
    expect(perfilRevogado.statusCode).toBe(401);

    const loginRevogado = await app.inject({
      method: "POST",
      url: "/paciente/auth/login",
      payload: { email: "maria@example.com", senha: "minha-senha-42!" },
    });
    expect(loginRevogado.statusCode).toBe(401);
    expect(loginRevogado.json()).toEqual(desconhecido.json());

    // Auditoria sem senha em nenhum registro.
    expect(JSON.stringify(auditoria)).not.toContain(SENHA_PADRAO);
    expect(JSON.stringify(auditoria)).not.toContain("minha-senha-42!");
  });
});
