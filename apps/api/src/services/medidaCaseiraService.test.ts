import { describe, expect, it, vi } from "vitest";
import type { MedidaCaseiraRecord } from "@salgaapp/shared";
import { normalizeSearchName } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { MedidaCaseiraRepository } from "../repositories/medidaCaseiraRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import {
  createMedidaCaseiraService,
  itensDasRefeicoes,
  validarUsoMedidas,
} from "./medidaCaseiraService.js";

/**
 * Governança das medidas caseiras: pessoal invisível para outra
 * nutricionista, padrão visível para todas, promoção por cópia (editar
 * a original não muda a padrão), "outra" só pessoal e renomeação na
 * promoção. O repositório falso guarda os registros em memória e segue
 * o mesmo contrato do real (a forma das consultas Prisma é coberta em
 * medidaCaseiraRepository.test.ts).
 */

const ANA = "ana-id";
const BIA = "bia-id";
const ADMIN = "admin-id";
const ALIMENTO = "alimento-id";
const SESSAO = "session-id";

function medida(
  overrides: Partial<MedidaCaseiraRecord> = {},
): MedidaCaseiraRecord {
  return {
    id: "medida-id",
    alimentoId: ALIMENTO,
    alimentoNome: "Arroz branco cozido",
    descricao: "colher de sopa cheia",
    gramas: 25,
    padrao: false,
    criadoPor: ANA,
    criadoPorNome: "Ana",
    arquivadoEm: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function repositorioEmMemoria(iniciais: MedidaCaseiraRecord[] = []) {
  const registros = new Map(iniciais.map((item) => [item.id, { ...item }]));
  let sequencia = 0;
  const repo: MedidaCaseiraRepository = {
    find: async (id) => {
      const item = registros.get(id);
      return item ? { ...item } : null;
    },
    findAlimento: async (id) =>
      id === ALIMENTO
        ? { id, nome: "Arroz branco cozido", arquivadoEm: null }
        : null,
    listVisiveis: async (alimentoId, ownerId) =>
      [...registros.values()]
        .filter(
          (item) =>
            item.alimentoId === alimentoId &&
            item.arquivadoEm === null &&
            (item.criadoPor === null || item.criadoPor === ownerId),
        )
        .map((item) => ({ ...item })),
    listTodas: async (incluirArquivadas) =>
      [...registros.values()]
        .filter((item) => incluirArquivadas || item.arquivadoEm === null)
        .map((item) => ({ ...item })),
    existeEquivalente: async (input) =>
      [...registros.values()].some(
        (item) =>
          item.alimentoId === input.alimentoId &&
          item.arquivadoEm === null &&
          item.id !== input.ignorarId &&
          (input.escopo === "padrao"
            ? item.criadoPor === null
            : item.criadoPor === null || item.criadoPor === input.ownerId) &&
          normalizeSearchName(item.descricao) ===
            normalizeSearchName(input.descricao) &&
          item.gramas === input.gramas,
      ),
    create: async (input) => {
      sequencia += 1;
      const criada = medida({
        id: `medida-${sequencia}`,
        alimentoId: input.alimentoId,
        descricao: input.descricao,
        gramas: input.gramas,
        criadoPor: input.criadoPor,
        padrao: input.criadoPor === null,
        criadoPorNome: input.criadoPor === null ? null : "Ana",
      });
      registros.set(criada.id, criada);
      return { ...criada };
    },
    update: async (id, data) => {
      const atual = registros.get(id)!;
      const atualizada = { ...atual, ...data };
      registros.set(id, atualizada);
      return { ...atualizada };
    },
    archive: async (id) => {
      const atualizada = { ...registros.get(id)!, arquivadoEm: new Date() };
      registros.set(id, atualizada);
      return { ...atualizada };
    },
    restore: async (id) => {
      const atualizada = { ...registros.get(id)!, arquivadoEm: null };
      registros.set(id, atualizada);
      return { ...atualizada };
    },
  };
  return { repo, registros };
}

function sessionsMock(ownerId: string | null): SessionRepository {
  return {
    createSession: async () => ({ id: SESSAO, nutricionistaId: ANA }),
    findValidSession: async () => null,
    findSessionOwner: async () => ownerId,
    rotateSession: async () => 1,
    revokeSession: async () => 1,
    revokeSessions: async () => 1,
  } as SessionRepository;
}

function nutritionistsMock(): NutritionistRepository {
  return {
    findProfile: async (id: string) => ({
      id,
      papel: id === ADMIN ? "ADMINISTRADOR" : "NUTRICIONISTA",
    }),
  } as unknown as NutritionistRepository;
}

function servico(ownerId: string, repo: MedidaCaseiraRepository) {
  return createMedidaCaseiraService({
    sessions: sessionsMock(ownerId),
    medidas: repo,
    nutritionists: nutritionistsMock(),
    audit: { record: vi.fn(async () => {}) },
  });
}

const padraoSeed = () =>
  medida({
    id: "padrao-1",
    descricao: "colher de servir",
    gramas: 45,
    criadoPor: null,
    padrao: true,
    criadoPorNome: null,
  });

describe("medidaCaseiraService — visibilidade", () => {
  it("padrão é visível para todas; pessoal, só para a dona", async () => {
    const { repo } = repositorioEmMemoria([
      padraoSeed(),
      medida({ id: "da-ana", criadoPor: ANA }),
      medida({ id: "da-bia", criadoPor: BIA, descricao: "concha" }),
    ]);

    const daAna = await servico(ANA, repo).list(SESSAO, ALIMENTO);
    const daBia = await servico(BIA, repo).list(SESSAO, ALIMENTO);

    expect(daAna.success && daAna.data.map((m) => m.id).sort()).toEqual([
      "da-ana",
      "padrao-1",
    ]);
    expect(daBia.success && daBia.data.map((m) => m.id).sort()).toEqual([
      "da-bia",
      "padrao-1",
    ]);
  });

  it("arquivada some da lista de uso", async () => {
    const { repo } = repositorioEmMemoria([
      medida({ id: "arquivada", arquivadoEm: new Date() }),
    ]);
    const result = await servico(ANA, repo).list(SESSAO, ALIMENTO);
    expect(result.success && result.data).toEqual([]);
  });

  it("sem sessão, UNAUTHORIZED", async () => {
    const { repo } = repositorioEmMemoria();
    const svc = createMedidaCaseiraService({
      sessions: sessionsMock(null),
      medidas: repo,
      nutritionists: nutritionistsMock(),
    });
    expect(await svc.list(SESSAO, ALIMENTO)).toEqual({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });
});

describe("medidaCaseiraService — cadastro pessoal", () => {
  it("cria pessoal com descrição montada, mesmo em alimento TACO (sem editar o alimento)", async () => {
    const { repo } = repositorioEmMemoria([padraoSeed()]);
    const result = await servico(ANA, repo).create(SESSAO, ALIMENTO, {
      utensilio: "colher de sopa",
      qualificador: "cheia",
      gramas: 25,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.descricao).toBe("colher de sopa cheia");
    expect(result.data.padrao).toBe(false);
    expect(result.data.criadoPor).toBe(ANA);
  });

  it("“outra” de texto livre nasce só pessoal", async () => {
    const { repo } = repositorioEmMemoria();
    const result = await servico(ANA, repo).create(SESSAO, ALIMENTO, {
      utensilio: "outra",
      descricaoLivre: "pegador de macarrão",
      gramas: 60,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.padrao).toBe(false);
    expect(result.data.descricao).toBe("pegador de macarrão");
    const daBia = await servico(BIA, repo).list(SESSAO, ALIMENTO);
    expect(daBia.success && daBia.data).toEqual([]);
  });

  it("recusa duplicar medida padrão ou própria equivalente", async () => {
    const { repo } = repositorioEmMemoria([padraoSeed()]);
    const result = await servico(ANA, repo).create(SESSAO, ALIMENTO, {
      utensilio: "colher de servir",
      gramas: 45,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe("INVALID_INPUT");
  });

  it("alimento inexistente responde NOT_FOUND", async () => {
    const { repo } = repositorioEmMemoria();
    const result = await servico(ANA, repo).create(SESSAO, "nao-existe", {
      utensilio: "copo",
      gramas: 200,
    });
    expect(result).toEqual({ success: false, reason: "NOT_FOUND" });
  });
});

describe("medidaCaseiraService — editar/arquivar", () => {
  it("dona edita a sua; outra nutricionista não", async () => {
    const { repo } = repositorioEmMemoria([medida({ id: "da-ana" })]);
    const edicao = { utensilio: "colher de sopa" as const, qualificador: "rasa", gramas: 15 };

    const daBia = await servico(BIA, repo).update(SESSAO, "da-ana", edicao);
    expect(daBia.success).toBe(false);
    if (!daBia.success) expect(daBia.reason).toBe("FORBIDDEN");

    const daAna = await servico(ANA, repo).update(SESSAO, "da-ana", edicao);
    expect(daAna.success).toBe(true);
    if (daAna.success) {
      expect(daAna.data.descricao).toBe("colher de sopa rasa");
      expect(daAna.data.gramas).toBe(15);
    }
  });

  it("padrão só o admin edita/arquiva", async () => {
    const { repo } = repositorioEmMemoria([padraoSeed()]);
    const edicao = { utensilio: "colher de servir" as const, gramas: 50 };

    const daAna = await servico(ANA, repo).update(SESSAO, "padrao-1", edicao);
    expect(daAna.success).toBe(false);
    const arquivarAna = await servico(ANA, repo).archive(SESSAO, "padrao-1");
    expect(arquivarAna.success).toBe(false);

    const doAdmin = await servico(ADMIN, repo).update(SESSAO, "padrao-1", edicao);
    expect(doAdmin.success).toBe(true);
    if (doAdmin.success) expect(doAdmin.data.gramas).toBe(50);
  });
});

describe("medidaCaseiraService — tornar padrão (promoção por cópia)", () => {
  it("copia: original continua pessoal e editar a original não muda a padrão", async () => {
    const { repo, registros } = repositorioEmMemoria([
      medida({ id: "da-ana", descricao: "concha média", gramas: 80 }),
    ]);

    const promovida = await servico(ADMIN, repo).promover(SESSAO, "da-ana", {});
    expect(promovida.success).toBe(true);
    if (!promovida.success) return;
    expect(promovida.data.padrao).toBe(true);
    expect(promovida.data.criadoPor).toBeNull();
    expect(promovida.data.id).not.toBe("da-ana");
    expect(registros.get("da-ana")?.criadoPor).toBe(ANA);

    // Ana edita a original: a cópia padrão não acompanha.
    await servico(ANA, repo).update(SESSAO, "da-ana", {
      utensilio: "concha",
      qualificador: "grande",
      gramas: 100,
    });
    const padrao = registros.get(promovida.data.id);
    expect(padrao?.descricao).toBe("concha média");
    expect(padrao?.gramas).toBe(80);

    // E a padrão nova é visível para a Bia, junto da pessoal dela.
    const daBia = await servico(BIA, repo).list(SESSAO, ALIMENTO);
    expect(
      daBia.success && daBia.data.map((m) => m.id),
    ).toContain(promovida.data.id);
  });

  it("admin renomeia na promoção (medida “outra” ganha nome curado)", async () => {
    const { repo } = repositorioEmMemoria([
      medida({ id: "outra-da-ana", descricao: "pegador de macarrão", gramas: 60 }),
    ]);
    const promovida = await servico(ADMIN, repo).promover(
      SESSAO,
      "outra-da-ana",
      { descricao: "pegador médio" },
    );
    expect(promovida.success).toBe(true);
    if (promovida.success) {
      expect(promovida.data.descricao).toBe("pegador médio");
      expect(promovida.data.padrao).toBe(true);
    }
  });

  it("só admin promove; padrão não promove de novo; duplicada é recusada", async () => {
    const { repo } = repositorioEmMemoria([
      padraoSeed(),
      medida({ id: "da-ana", descricao: "colher de servir", gramas: 45 }),
    ]);
    const daAna = await servico(ANA, repo).promover(SESSAO, "da-ana", {});
    expect(daAna).toEqual({ success: false, reason: "FORBIDDEN" });

    const jaPadrao = await servico(ADMIN, repo).promover(SESSAO, "padrao-1", {});
    expect(jaPadrao.success).toBe(false);

    const duplicada = await servico(ADMIN, repo).promover(SESSAO, "da-ana", {});
    expect(duplicada.success).toBe(false);
    if (!duplicada.success) expect(duplicada.reason).toBe("INVALID_INPUT");
  });

  it("curadoria lista todos os cadastros só para admin", async () => {
    const { repo } = repositorioEmMemoria([
      padraoSeed(),
      medida({ id: "da-ana" }),
      medida({ id: "da-bia", criadoPor: BIA }),
    ]);
    const daAna = await servico(ANA, repo).listTodas(SESSAO, false);
    expect(daAna).toEqual({ success: false, reason: "FORBIDDEN" });
    const doAdmin = await servico(ADMIN, repo).listTodas(SESSAO, false);
    expect(doAdmin.success && doAdmin.data).toHaveLength(3);
  });
});

describe("validarUsoMedidas — uso no plano/receita", () => {
  it("completa o snapshot da descrição quando o item não traz", async () => {
    const { repo } = repositorioEmMemoria([medida({ id: "da-ana" })]);
    const itens = [
      { alimentoId: ALIMENTO, medidaId: "da-ana", medidaDescricao: null },
    ];
    expect(await validarUsoMedidas(repo, ANA, itens)).toBeNull();
    expect(itens[0]?.medidaDescricao).toBe("colher de sopa cheia");
  });

  it("mantém o snapshot já prescrito mesmo se a medida foi renomeada", async () => {
    const { repo } = repositorioEmMemoria([
      medida({ id: "da-ana", descricao: "colher de sopa rasa" }),
    ]);
    const itens = [
      {
        alimentoId: ALIMENTO,
        medidaId: "da-ana",
        medidaDescricao: "colher de sopa cheia",
      },
    ];
    expect(await validarUsoMedidas(repo, ANA, itens)).toBeNull();
    expect(itens[0]?.medidaDescricao).toBe("colher de sopa cheia");
  });

  it("recusa medida pessoal de outra nutricionista e de outro alimento", async () => {
    const { repo } = repositorioEmMemoria([
      medida({ id: "da-bia", criadoPor: BIA }),
      medida({ id: "de-outro", alimentoId: "outro-alimento" }),
    ]);
    expect(
      await validarUsoMedidas(repo, ANA, [
        { alimentoId: ALIMENTO, medidaId: "da-bia", medidaDescricao: null },
      ]),
    ).toMatch(/não está disponível/);
    expect(
      await validarUsoMedidas(repo, ANA, [
        { alimentoId: ALIMENTO, medidaId: "de-outro", medidaDescricao: null },
      ]),
    ).toMatch(/não pertence ao alimento/);
  });

  it("substitutos e alimentos do especial entram na mesma validação", async () => {
    const { repo } = repositorioEmMemoria([
      medida({ id: "da-ana" }),
      medida({ id: "da-bia", criadoPor: BIA }),
    ]);
    const refeicoes = [
      {
        itens: [
          {
            alimentoId: ALIMENTO,
            medidaId: null,
            medidaDescricao: null,
            substitutos: [
              {
                alimentoId: ALIMENTO,
                medidaId: "da-ana",
                medidaDescricao: null,
              },
            ],
            refeicaoEspecial: {
              itens: [
                {
                  alimentoId: ALIMENTO,
                  medidaId: "da-bia",
                  medidaDescricao: null,
                },
              ],
            },
          },
        ],
      },
    ];
    // A medida pessoal da Bia dentro do especial é recusada...
    expect(
      await validarUsoMedidas(repo, ANA, itensDasRefeicoes(refeicoes)),
    ).toMatch(/não está disponível/);
    // ...e a da Ana no substituto ganha o snapshot da descrição.
    expect(refeicoes[0]?.itens[0]?.substitutos[0]?.medidaDescricao).toBe(
      "colher de sopa cheia",
    );
  });

  it("medida arquivada já prescrita continua aceita (não trava a edição)", async () => {
    const { repo } = repositorioEmMemoria([
      medida({ id: "arquivada", arquivadoEm: new Date() }),
    ]);
    expect(
      await validarUsoMedidas(repo, ANA, [
        {
          alimentoId: ALIMENTO,
          medidaId: "arquivada",
          medidaDescricao: "colher de sopa cheia",
        },
      ]),
    ).toBeNull();
  });
});
