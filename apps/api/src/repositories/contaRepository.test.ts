import { describe, expect, it, vi } from "vitest";
import { createContaRepository } from "./contaRepository.js";

const CONTA_ID = "00000000-0000-4000-8000-000000000001";

/**
 * Prisma falso que registra as chamadas por modelo/método (mesmo
 * padrão de retencaoRepository.test.ts).
 */
function montarDb(linhasFindMany: Record<string, unknown[]> = {}) {
  const chamadas: { modelo: string; metodo: string; args: unknown }[] = [];
  const modelo = (nome: string) =>
    new Proxy(
      {},
      {
        get: (_alvo, metodo: string) =>
          vi.fn(async (args: unknown) => {
            chamadas.push({ modelo: nome, metodo, args });
            if (nome === "nutricionista" && metodo === "findUnique") {
              return { logoPath: "logos/maria.png" };
            }
            if (metodo === "findMany") return linhasFindMany[nome] ?? [];
            if (metodo === "createMany") {
              return { count: (args as { data: unknown[] }).data.length };
            }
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
  const repo = createContaRepository(db as never);
  const de = (modeloNome: string, metodo: string) =>
    chamadas
      .filter((c) => c.modelo === modeloNome && c.metodo === metodo)
      .map((c) => c.args as Record<string, unknown>);
  return { repo, chamadas, de };
}

describe("contaRepository.reiniciarConta", () => {
  it("enfileira exames, fotos do diário e logo antes de apagar pacientes", async () => {
    const { repo, de, chamadas } = montarDb({
      documentoPaciente: [
        { arquivoChave: "documentos-paciente/p1/exame.pdf" },
      ],
      registroDiario: [{ fotoChave: "fotos-diario/p1/almoco.jpg" }],
    });
    const resultado = await repo.reiniciarConta(
      CONTA_ID,
      { nome: "Maria Nova", senhaHash: "hash" },
      null,
    );
    expect(resultado).toEqual({ arquivosEnfileirados: 3 });
    const createMany = de("arquivoPendenteExclusao", "createMany")[0]!;
    expect(createMany.skipDuplicates).toBe(true);
    expect(
      (createMany.data as { chave: string; origem: string }[])
        .map((d) => `${d.origem}:${d.chave}`)
        .sort(),
    ).toEqual([
      "logo:logos/maria.png",
      "paciente:documentos-paciente/p1/exame.pdf",
      "paciente:fotos-diario/p1/almoco.jpg",
    ]);
    const indiceFila = chamadas.findIndex(
      (c) => c.modelo === "arquivoPendenteExclusao",
    );
    const indicePaciente = chamadas.findIndex(
      (c) => c.modelo === "paciente" && c.metodo === "deleteMany",
    );
    expect(indiceFila).toBeGreaterThanOrEqual(0);
    expect(indiceFila).toBeLessThan(indicePaciente);
    // Marcadores de e-mail de assinatura NÃO saem no começar do
    // zero: a conta e o histórico de cobrança continuam, e apagar o
    // marcador reabriria e-mail duplicado de evento já avisado.
    expect(de("emailAssinatura", "deleteMany")).toEqual([]);
  });
});
