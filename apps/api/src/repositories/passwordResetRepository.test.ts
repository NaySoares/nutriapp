import { describe, expect, it, vi } from "vitest";
import { createPasswordResetRepository } from "./passwordResetRepository.js";

// Mesmo padrão dos outros testes de repositório: o client só é gerado
// no prebuild, então o módulo é mockado (aqui só tipos são usados).
vi.mock("@prisma/client", () => ({ Prisma: {} }));

type ResetRow = {
  id: string;
  nutricionistaId: string;
  tokenHash: string;
  expiraEm: Date;
  usadoEm: Date | null;
};

/** Prisma falso em memória, só com o que o repositório usa. */
function repositoryWith(rows: ResetRow[]) {
  const resetSenha = {
    create: async ({
      data,
    }: {
      data: Omit<ResetRow, "id" | "usadoEm">;
    }) => {
      const row: ResetRow = {
        id: `reset-${rows.length + 1}`,
        usadoEm: null,
        ...data,
      };
      rows.push(row);
      return row;
    },
    findFirst: async ({
      where,
    }: {
      where: {
        tokenHash: string;
        usadoEm: null;
        expiraEm: { gt: Date };
      };
    }) =>
      rows.find(
        (row) =>
          row.tokenHash === where.tokenHash &&
          row.usadoEm === null &&
          row.expiraEm.getTime() > where.expiraEm.gt.getTime(),
      ) ?? null,
    updateMany: async ({
      where,
      data,
    }: {
      where: {
        id?: string;
        tokenHash?: string;
        nutricionistaId?: string;
        usadoEm: null;
        expiraEm?: { gt: Date };
      };
      data: { usadoEm: Date };
    }) => {
      let count = 0;
      for (const row of rows) {
        if (where.id !== undefined && row.id !== where.id) continue;
        if (where.tokenHash !== undefined && row.tokenHash !== where.tokenHash)
          continue;
        if (
          where.nutricionistaId !== undefined &&
          row.nutricionistaId !== where.nutricionistaId
        )
          continue;
        if (row.usadoEm !== null) continue;
        if (
          where.expiraEm &&
          row.expiraEm.getTime() <= where.expiraEm.gt.getTime()
        )
          continue;
        row.usadoEm = data.usadoEm;
        count += 1;
      }
      return { count };
    },
  };
  type FakeDb = {
    resetSenha: typeof resetSenha;
    $transaction: <T>(fn: (tx: FakeDb) => Promise<T>) => Promise<T>;
  };
  const db: FakeDb = {
    resetSenha,
    $transaction: async (fn) => fn(db),
  };
  return createPasswordResetRepository(
    db as unknown as Parameters<typeof createPasswordResetRepository>[0],
  );
}

const emHoras = (horas: number) =>
  new Date(Date.now() + horas * 60 * 60 * 1000);

describe("passwordResetRepository (M6)", () => {
  it("pedir um novo reset invalida os pendentes anteriores", async () => {
    const rows: ResetRow[] = [
      {
        id: "reset-1",
        nutricionistaId: "dono",
        tokenHash: "hash-antigo",
        expiraEm: emHoras(1),
        usadoEm: null,
      },
      {
        id: "reset-2",
        nutricionistaId: "outro",
        tokenHash: "hash-outro",
        expiraEm: emHoras(1),
        usadoEm: null,
      },
    ];
    const repository = repositoryWith(rows);

    await repository.createPasswordReset({
      nutricionistaId: "dono",
      tokenHash: "hash-novo",
      expiraEm: emHoras(1),
    });

    await expect(
      repository.findValidPasswordReset("hash-antigo"),
    ).resolves.toBeNull();
    await expect(
      repository.findValidPasswordReset("hash-novo"),
    ).resolves.toMatchObject({ nutricionistaId: "dono" });
    // O reset pendente de outra conta não é tocado.
    await expect(
      repository.findValidPasswordReset("hash-outro"),
    ).resolves.toMatchObject({ nutricionistaId: "outro" });
  });

  it("claim revalida a expiração no momento do uso", async () => {
    const rows: ResetRow[] = [
      {
        id: "reset-1",
        nutricionistaId: "dono",
        tokenHash: "hash",
        expiraEm: emHoras(-1),
        usadoEm: null,
      },
    ];
    const repository = repositoryWith(rows);

    await expect(
      repository.claimPasswordReset("reset-1", "hash", new Date()),
    ).resolves.toBe(0);
    expect(rows[0]?.usadoEm).toBeNull();
  });

  it("claim dentro do prazo consome o token uma única vez", async () => {
    const rows: ResetRow[] = [
      {
        id: "reset-1",
        nutricionistaId: "dono",
        tokenHash: "hash",
        expiraEm: emHoras(1),
        usadoEm: null,
      },
    ];
    const repository = repositoryWith(rows);

    await expect(
      repository.claimPasswordReset("reset-1", "hash", new Date()),
    ).resolves.toBe(1);
    await expect(
      repository.claimPasswordReset("reset-1", "hash", new Date()),
    ).resolves.toBe(0);
  });
});
