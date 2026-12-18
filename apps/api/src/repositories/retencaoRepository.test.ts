import { describe, expect, it, vi } from "vitest";
import { createRetencaoRepository } from "./retencaoRepository.js";

const CONTA_ID = "00000000-0000-4000-8000-000000000001";
const AGORA = new Date("2026-12-18T12:00:00.000Z");
const PLACEHOLDER = "conta-apagada+00000000-0000-4000-8000-000000000099@apagado.invalid";

/**
 * Prisma falso que registra as chamadas por modelo/método. O
 * $transaction executa o callback com o próprio falso (a transação
 * real é do Prisma; aqui interessa o que seria gravado).
 */
function montarDb(contaAtual: Record<string, unknown> | null) {
  const chamadas: { modelo: string; metodo: string; args: unknown }[] = [];
  const modelo = (nome: string) =>
    new Proxy(
      {},
      {
        get: (_alvo, metodo: string) =>
          vi.fn(async (args: unknown) => {
            chamadas.push({ modelo: nome, metodo, args });
            if (nome === "nutricionista" && metodo === "findUnique") {
              return contaAtual;
            }
            if (metodo === "findMany") return [];
            return { count: 1 };
          }),
      },
    );
  const db = new Proxy(
    {
      $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
        callback(db),
    } as Record<string, unknown>,
    {
      get: (alvo, prop: string) =>
        prop in alvo ? alvo[prop] : modelo(prop),
    },
  );
  const repo = createRetencaoRepository(db as never);
  const de = (modeloNome: string, metodo: string) =>
    chamadas
      .filter((c) => c.modelo === modeloNome && c.metodo === metodo)
      .map((c) => c.args as Record<string, unknown>);
  return { repo, chamadas, de };
}

const contaDeletada = {
  logoPath: "logos/maria.png",
  deletadoEm: new Date("2025-01-01T00:00:00.000Z"),
  apagadoDefinitivamenteEm: null,
};

describe("retencaoRepository.apagarContaDefinitivamente", () => {
  it("anonimiza a conta: e-mail liberado, nome genérico, cadastro nulo", async () => {
    const { repo, de } = montarDb(contaDeletada);
    const resultado = await repo.apagarContaDefinitivamente(CONTA_ID, {
      agora: AGORA,
      emailPlaceholder: PLACEHOLDER,
      senhaHashInutilizavel: "$argon2id$inutilizavel",
    });
    expect(resultado).toEqual({ logoPathAnterior: "logos/maria.png" });

    const update = de("nutricionista", "update")[0]!;
    expect(update.where).toEqual({ id: CONTA_ID });
    const data = update.data as Record<string, unknown>;
    expect(data.email).toBe(PLACEHOLDER);
    expect(data.nome).toBe("Conta apagada");
    expect(data.senhaHash).toBe("$argon2id$inutilizavel");
    for (const campo of [
      "prefixoNome",
      "crn",
      "cpf",
      "anoNascimento",
      "telefone",
      "enderecoCep",
      "enderecoRua",
      "enderecoNumero",
      "enderecoComplemento",
      "enderecoBairro",
      "enderecoCidade",
      "enderecoUf",
      "logoPath",
      "emailVerificadoEm",
      "bloqueadoEm",
      "bloqueioMotivo",
      "deveTrocarSenhaEm",
      "ultimoLoginEm",
    ]) {
      expect(data[campo], campo).toBeNull();
    }
    expect(data.apagadoDefinitivamenteEm).toEqual(AGORA);
    // deletadoEm fica: a lápide continua sendo uma conta encerrada.
    expect(data).not.toHaveProperty("deletadoEm");
  });

  it("apaga dados pessoais/clínicos e sessões/tokens", async () => {
    const { repo, de } = montarDb(contaDeletada);
    await repo.apagarContaDefinitivamente(CONTA_ID, {
      agora: AGORA,
      emailPlaceholder: PLACEHOLDER,
      senhaHashInutilizavel: "x",
    });
    for (const modeloNome of [
      "paciente",
      "agendamento",
      "lancamentoFinanceiro",
      "despesaRecorrente",
      "lembrete",
      "notificacao",
      "notificacaoDispensada",
      "configuracaoNutricionista",
      "sessao",
      "resetSenha",
      "verificacaoEmail",
      "trocaEmail",
      "restauracaoConta",
      "medidaCaseira",
    ]) {
      const deletes = de(modeloNome, "deleteMany");
      expect(deletes.length, modeloNome).toBe(1);
      expect(JSON.stringify(deletes[0])).toContain(CONTA_ID);
    }
  });

  it("catálogo compartilhado fica sem dono; medida pessoal sai", async () => {
    const { repo, de } = montarDb(contaDeletada);
    await repo.apagarContaDefinitivamente(CONTA_ID, {
      agora: AGORA,
      emailPlaceholder: PLACEHOLDER,
      senhaHashInutilizavel: "x",
    });
    for (const modeloNome of ["alimento", "alergico", "refeicao", "plano"]) {
      expect(de(modeloNome, "updateMany")).toEqual([
        { where: { criadoPor: CONTA_ID }, data: { criadoPor: null } },
      ]);
      expect(de(modeloNome, "deleteMany")).toEqual([]);
    }
    // Sem dono, medida pessoal viraria "padrão do sistema": apaga.
    expect(de("medidaCaseira", "deleteMany")).toEqual([
      { where: { criadoPor: CONTA_ID } },
    ]);
  });

  it("financeiro fica sem ids do Asaas; auditoria e consentimento anonimizados", async () => {
    const { repo, de } = montarDb(contaDeletada);
    await repo.apagarContaDefinitivamente(CONTA_ID, {
      agora: AGORA,
      emailPlaceholder: PLACEHOLDER,
      senhaHashInutilizavel: "x",
    });
    expect(de("cobrancaAssinatura", "updateMany")).toEqual([
      {
        where: { assinatura: { nutricionistaId: CONTA_ID } },
        data: { asaasPaymentId: null },
      },
    ]);
    expect(de("assinatura", "updateMany")).toEqual([
      {
        where: { nutricionistaId: CONTA_ID },
        data: {
          asaasCustomerId: null,
          asaasSubscriptionId: null,
          cancelamentoMotivo: null,
        },
      },
    ]);
    // Auditoria da conta E registros de outros sobre ela.
    expect(de("auditoriaAcesso", "updateMany")).toEqual([
      {
        where: { nutricionistaId: CONTA_ID },
        data: { detalhes: null, entidadeId: null },
      },
      {
        where: { entidadeId: CONTA_ID },
        data: { detalhes: null, entidadeId: null },
      },
    ]);
    expect(de("consentimento", "updateMany")).toEqual([
      { where: { nutricionistaId: CONTA_ID }, data: { ip: "anonimizado" } },
    ]);
    expect(de("broadcastEmailDestinatario", "updateMany")).toEqual([
      {
        where: { nutricionistaId: CONTA_ID },
        data: { email: PLACEHOLDER, erro: null },
      },
    ]);
    // Assinatura/cobranças/auditoria/consentimentos NÃO são apagados
    // agora: ficam anonimizados pelos 5 anos.
    expect(de("assinatura", "deleteMany")).toEqual([]);
    expect(de("cobrancaAssinatura", "deleteMany")).toEqual([]);
    expect(de("auditoriaAcesso", "deleteMany")).toEqual([]);
    expect(de("consentimento", "deleteMany")).toEqual([]);
  });

  it("conta ativa, restaurada ou já lápide é intocada (idempotência)", async () => {
    for (const atual of [
      { logoPath: null, deletadoEm: null, apagadoDefinitivamenteEm: null },
      {
        logoPath: null,
        deletadoEm: new Date("2025-01-01T00:00:00.000Z"),
        apagadoDefinitivamenteEm: AGORA,
      },
      null,
    ]) {
      const { repo, chamadas } = montarDb(atual);
      const resultado = await repo.apagarContaDefinitivamente(CONTA_ID, {
        agora: AGORA,
        emailPlaceholder: PLACEHOLDER,
        senhaHashInutilizavel: "x",
      });
      expect(resultado).toBeNull();
      // Só a leitura de conferência; nenhuma escrita.
      expect(chamadas).toHaveLength(1);
      expect(chamadas[0]?.metodo).toBe("findUnique");
    }
  });
});

describe("retencaoRepository.removerLapide", () => {
  it("remove financeiro, auditoria, consentimentos, broadcasts e a lápide", async () => {
    const { repo, de, chamadas } = montarDb({
      apagadoDefinitivamenteEm: new Date("2021-01-01T00:00:00.000Z"),
    });
    expect(await repo.removerLapide(CONTA_ID)).toBe(true);
    for (const modeloNome of [
      "cobrancaAssinatura",
      "assinatura",
      "consentimento",
      "auditoriaAcesso",
      "broadcastEmailDestinatario",
      "broadcastEmail",
    ]) {
      expect(de(modeloNome, "deleteMany").length, modeloNome).toBe(1);
    }
    expect(de("nutricionista", "delete")).toEqual([
      { where: { id: CONTA_ID } },
    ]);
    // A conta sai por último (FKs).
    expect(chamadas[chamadas.length - 1]).toMatchObject({
      modelo: "nutricionista",
      metodo: "delete",
    });
  });

  it("conta que não é lápide não é removida", async () => {
    const { repo, chamadas } = montarDb({ apagadoDefinitivamenteEm: null });
    expect(await repo.removerLapide(CONTA_ID)).toBe(false);
    expect(chamadas).toHaveLength(1);
  });
});

describe("retencaoRepository listagens e logs", () => {
  it("lista só deletadas até o limite e ainda não apagadas", async () => {
    const { repo, de } = montarDb(null);
    const limite = new Date("2025-12-18T00:00:00.000Z");
    await repo.listarContasParaApagar(limite);
    expect(de("nutricionista", "findMany")[0]?.where).toEqual({
      deletadoEm: { not: null, lte: limite },
      apagadoDefinitivamenteEm: null,
    });
    await repo.listarLapidesParaRemover(limite);
    expect(de("nutricionista", "findMany")[1]?.where).toEqual({
      apagadoDefinitivamenteEm: { not: null, lte: limite },
    });
  });

  it("logs: sessões revogadas/expiradas e auditoria de acesso até o limite", async () => {
    const { repo, de } = montarDb(null);
    const limite = new Date("2026-06-18T00:00:00.000Z");
    const resultado = await repo.apagarLogsDeAcesso(limite, [
      "LOGIN_FALHA",
      "LOGIN_SUCESSO",
    ]);
    expect(resultado).toEqual({ sessoes: 1, auditorias: 1 });
    expect(de("sessao", "deleteMany")).toEqual([
      {
        where: {
          OR: [
            { revogadaEm: { lte: limite } },
            { expiraEm: { lte: limite } },
          ],
        },
      },
    ]);
    expect(de("auditoriaAcesso", "deleteMany")).toEqual([
      {
        where: {
          acao: { in: ["LOGIN_FALHA", "LOGIN_SUCESSO"] },
          ocorridoEm: { lte: limite },
        },
      },
    ]);
  });
});
