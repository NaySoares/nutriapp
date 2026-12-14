import { describe, expect, it, vi } from "vitest";
import { createSessionRepository } from "./sessionRepository.js";
import { SESSION_ABSOLUTE_TTL_MS } from "../sessionPolicy.js";

// Mesmo padrão dos outros testes de repositório: o client só é gerado
// no prebuild, então o módulo é mockado (aqui só tipos são usados).
vi.mock("@prisma/client", () => ({ Prisma: {} }));

type SessaoRow = {
  id: string;
  nutricionistaId: string;
  refreshTokenHash: string;
  expiraEm: Date;
  revogadaEm: Date | null;
  criadoEm: Date;
};

type AnteriorRow = { sessaoId: string; tokenHash: string };

/**
 * Prisma falso em memória, só com o que o repositório usa, aplicando
 * os filtros do `where` que importam (hash, revogação, expiração e o
 * corte de validade absoluta em `criadoEm`).
 */
function fakeDb(sessoes: SessaoRow[]) {
  const anteriores: AnteriorRow[] = [];
  const matches = (row: SessaoRow, where: Record<string, unknown>) => {
    if (where.id !== undefined) {
      if (typeof where.id === "object") {
        const not = (where.id as { not?: string }).not;
        if (not !== undefined && row.id === not) return false;
      } else if (row.id !== where.id) return false;
    }
    if (
      where.nutricionistaId !== undefined &&
      row.nutricionistaId !== where.nutricionistaId
    )
      return false;
    if (
      where.refreshTokenHash !== undefined &&
      row.refreshTokenHash !== where.refreshTokenHash
    )
      return false;
    if (where.revogadaEm === null && row.revogadaEm !== null) return false;
    const expira = where.expiraEm as { gt?: Date } | undefined;
    if (expira?.gt && row.expiraEm.getTime() <= expira.gt.getTime())
      return false;
    const criado = where.criadoEm as { gt?: Date } | undefined;
    if (criado?.gt && row.criadoEm.getTime() <= criado.gt.getTime())
      return false;
    return true;
  };
  const sessao = {
    create: async ({ data }: { data: Omit<SessaoRow, "id" | "revogadaEm" | "criadoEm"> }) => {
      const row: SessaoRow = {
        id: `sessao-${sessoes.length + 1}`,
        revogadaEm: null,
        criadoEm: new Date(),
        ...data,
      };
      sessoes.push(row);
      return row;
    },
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      sessoes.find((row) => matches(row, where)) ?? null,
    findUnique: async ({ where }: { where: Record<string, unknown> }) =>
      sessoes.find((row) => matches(row, where)) ?? null,
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Partial<SessaoRow>;
    }) => {
      let count = 0;
      for (const row of sessoes) {
        if (matches(row, where)) {
          Object.assign(row, data);
          count += 1;
        }
      }
      return { count };
    },
  };
  const sessaoRefreshTokenAnterior = {
    create: async ({ data }: { data: AnteriorRow }) => {
      anteriores.push(data);
      return data;
    },
    findUnique: async ({ where }: { where: { tokenHash: string } }) => {
      const anterior = anteriores.find((a) => a.tokenHash === where.tokenHash);
      if (!anterior) return null;
      const sessaoRow = sessoes.find((row) => row.id === anterior.sessaoId);
      return {
        sessaoId: anterior.sessaoId,
        sessao: { nutricionistaId: sessaoRow?.nutricionistaId ?? "" },
      };
    },
  };
  type FakeDb = {
    sessao: typeof sessao;
    sessaoRefreshTokenAnterior: typeof sessaoRefreshTokenAnterior;
    $transaction: <T>(fn: (tx: FakeDb) => Promise<T>) => Promise<T>;
  };
  const db: FakeDb = {
    sessao,
    sessaoRefreshTokenAnterior,
    $transaction: async (fn) => fn(db),
  };
  return { db, anteriores };
}

function repositoryWith(sessoes: SessaoRow[]) {
  const { db, anteriores } = fakeDb(sessoes);
  const repository = createSessionRepository(
    db as unknown as Parameters<typeof createSessionRepository>[0],
  );
  return { repository, anteriores };
}

const agora = () => new Date();
const emDias = (dias: number) =>
  new Date(Date.now() + dias * 24 * 60 * 60 * 1000);

describe("sessionRepository — rotação e reuso (M1)", () => {
  it("rotacionar guarda o hash antigo para detectar reuso", async () => {
    const sessoes: SessaoRow[] = [
      {
        id: "s1",
        nutricionistaId: "dono",
        refreshTokenHash: "hash-antigo",
        expiraEm: emDias(10),
        revogadaEm: null,
        criadoEm: agora(),
      },
    ];
    const { repository } = repositoryWith(sessoes);

    await expect(
      repository.rotateSession("s1", "hash-antigo", "hash-novo", emDias(20)),
    ).resolves.toBe(1);
    expect(sessoes[0]?.refreshTokenHash).toBe("hash-novo");
    await expect(
      repository.findRotatedRefreshToken("hash-antigo"),
    ).resolves.toEqual({ sessaoId: "s1", nutricionistaId: "dono" });
    await expect(
      repository.findRotatedRefreshToken("hash-novo"),
    ).resolves.toBeNull();
  });

  it("rotação com hash que não é o atual não atualiza nem registra", async () => {
    const sessoes: SessaoRow[] = [
      {
        id: "s1",
        nutricionistaId: "dono",
        refreshTokenHash: "hash-atual",
        expiraEm: emDias(10),
        revogadaEm: null,
        criadoEm: agora(),
      },
    ];
    const { repository, anteriores } = repositoryWith(sessoes);

    await expect(
      repository.rotateSession("s1", "hash-errado", "hash-novo", emDias(20)),
    ).resolves.toBe(0);
    expect(sessoes[0]?.refreshTokenHash).toBe("hash-atual");
    expect(anteriores).toHaveLength(0);
  });
});

describe("sessionRepository — validade absoluta (M1)", () => {
  it("sessão criada há mais que o teto não é válida, mesmo com expiraEm futuro", async () => {
    const sessoes: SessaoRow[] = [
      {
        id: "s1",
        nutricionistaId: "dono",
        refreshTokenHash: "hash",
        // Renovada antes do teto existir: expiraEm estendido.
        expiraEm: emDias(10),
        revogadaEm: null,
        criadoEm: new Date(Date.now() - SESSION_ABSOLUTE_TTL_MS - 1000),
      },
    ];
    const { repository } = repositoryWith(sessoes);

    await expect(repository.findValidSession("hash")).resolves.toBeNull();
    await expect(repository.findSessionOwner("s1")).resolves.toBeNull();
    await expect(
      repository.rotateSession("s1", "hash", "hash-novo", emDias(20)),
    ).resolves.toBe(0);
  });

  it("sessão dentro do teto continua válida", async () => {
    const sessoes: SessaoRow[] = [
      {
        id: "s1",
        nutricionistaId: "dono",
        refreshTokenHash: "hash",
        expiraEm: emDias(10),
        revogadaEm: null,
        criadoEm: emDias(-29),
      },
    ];
    const { repository } = repositoryWith(sessoes);

    await expect(repository.findValidSession("hash")).resolves.toMatchObject({
      id: "s1",
      nutricionistaId: "dono",
    });
    await expect(repository.findSessionOwner("s1")).resolves.toBe("dono");
  });
});

describe("sessionRepository — encerrar outras sessões (M1)", () => {
  it("revokeSessions com exceção mantém a sessão atual", async () => {
    const sessoes: SessaoRow[] = ["s1", "s2", "s3"].map((id) => ({
      id,
      nutricionistaId: "dono",
      refreshTokenHash: `hash-${id}`,
      expiraEm: emDias(10),
      revogadaEm: null,
      criadoEm: agora(),
    }));
    sessoes.push({
      id: "s4",
      nutricionistaId: "outro",
      refreshTokenHash: "hash-s4",
      expiraEm: emDias(10),
      revogadaEm: null,
      criadoEm: agora(),
    });
    const { repository } = repositoryWith(sessoes);

    await expect(repository.revokeSessions("dono", "s1")).resolves.toBe(2);
    expect(sessoes.find((row) => row.id === "s1")?.revogadaEm).toBeNull();
    expect(sessoes.find((row) => row.id === "s2")?.revogadaEm).not.toBeNull();
    expect(sessoes.find((row) => row.id === "s3")?.revogadaEm).not.toBeNull();
    expect(sessoes.find((row) => row.id === "s4")?.revogadaEm).toBeNull();
  });
});
