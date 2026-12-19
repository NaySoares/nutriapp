import { describe, expect, it, vi } from "vitest";

// argon2 é lento de propósito; no CI os testes passam do timeout padrão.
vi.setConfig({ testTimeout: 30_000 });
import {
  ACOES_AUDITORIA_ACESSO,
  createRetencaoService,
  limitesRetencao,
  prazoRestauracaoVencido,
} from "./retencaoService.js";

const AGORA = new Date("2026-12-18T12:00:00.000Z");

describe("limitesRetencao", () => {
  it("conta deletada: 1 ano; lápide: 5 anos; logs de acesso: 6 meses", () => {
    const limites = limitesRetencao(AGORA);
    expect(limites.contaDeletada.toISOString()).toBe(
      "2025-12-18T12:00:00.000Z",
    );
    expect(limites.lapide.toISOString()).toBe("2021-12-18T12:00:00.000Z");
    expect(limites.logsAcesso.toISOString()).toBe(
      "2026-06-18T12:00:00.000Z",
    );
  });

  it("borda do ano de restauração: um dia antes não vence, no dia vence", () => {
    expect(
      prazoRestauracaoVencido(new Date("2025-12-19T12:00:00.000Z"), AGORA),
    ).toBe(false);
    expect(
      prazoRestauracaoVencido(new Date("2025-12-18T12:00:01.000Z"), AGORA),
    ).toBe(false);
    expect(
      prazoRestauracaoVencido(new Date("2025-12-18T12:00:00.000Z"), AGORA),
    ).toBe(true);
    expect(
      prazoRestauracaoVencido(new Date("2025-12-17T12:00:00.000Z"), AGORA),
    ).toBe(true);
  });

  it("29/02 menos 1 ano cai em 28/02, não em 01/03", () => {
    const limites = limitesRetencao(new Date("2028-02-29T00:00:00.000Z"));
    expect(limites.contaDeletada.toISOString()).toBe(
      "2027-02-28T00:00:00.000Z",
    );
    // 31/08 menos 6 meses cai no último dia de fevereiro.
    const agosto = limitesRetencao(new Date("2026-08-31T00:00:00.000Z"));
    expect(agosto.logsAcesso.toISOString()).toBe("2026-02-28T00:00:00.000Z");
  });

  it("log de acesso é só entrada/saída e sessão, não a trilha inteira", () => {
    expect(ACOES_AUDITORIA_ACESSO).toContain("LOGIN_FALHA");
    expect(ACOES_AUDITORIA_ACESSO).toContain("LOGIN_SUCESSO");
    expect(ACOES_AUDITORIA_ACESSO).not.toContain("CONTA_DELETADA");
    expect(ACOES_AUDITORIA_ACESSO).not.toContain("PACIENTE_CRIADO");
  });
});

function montarRetencao(overrides: {
  contas?: { id: string }[];
  lapides?: { id: string }[];
  apagarFalhaPara?: string;
  arquivosPendentes?: { id: string; chave: string; origem: string }[];
  removerFalhaPara?: string;
  semStorage?: boolean;
} = {}) {
  const retencao = {
    listarContasParaApagar: vi.fn(async () => overrides.contas ?? []),
    listarLapidesParaRemover: vi.fn(async () => overrides.lapides ?? []),
    apagarContaDefinitivamente: vi.fn(
      async (id: string, input: unknown) => {
        void input;
        if (id === overrides.apagarFalhaPara) {
          throw new Error("banco fora do ar");
        }
        return { arquivosEnfileirados: id === "conta-1" ? 2 : 0 };
      },
    ),
    removerLapide: vi.fn(async () => true),
    apagarLogsDeAcesso: vi.fn(async () => ({ sessoes: 3, auditorias: 7 })),
    listarArquivosPendentes: vi.fn(
      async () => overrides.arquivosPendentes ?? [],
    ),
    removerArquivoPendente: vi.fn(async () => 1),
  };
  const remover = () =>
    vi.fn(async (chave: string) => {
      if (chave === overrides.removerFalhaPara) {
        throw new Error("bucket fora do ar");
      }
    });
  const storageLogo = { remove: remover() };
  const storagePaciente = { remove: remover() };
  const logger = { info: vi.fn(), error: vi.fn() };
  const service = createRetencaoService({
    retencao: retencao as never,
    ...(overrides.semStorage
      ? {}
      : { storages: { logo: storageLogo, paciente: storagePaciente } }),
    logger,
  });
  return { service, retencao, storageLogo, storagePaciente, logger };
}

describe("executarRetencao", () => {
  it("passa os limites certos e apaga conta, lápide e logs", async () => {
    const { service, retencao, storageLogo, storagePaciente } =
      montarRetencao({
        contas: [{ id: "conta-1" }, { id: "conta-2" }],
        lapides: [{ id: "lapide-1" }],
        arquivosPendentes: [
          {
            id: "pendente-1",
            chave: "documentos-paciente/p1/exame.pdf",
            origem: "paciente",
          },
          { id: "pendente-2", chave: "logos/a.png", origem: "logo" },
        ],
      });
    const resumo = await service.executarRetencao(AGORA);

    expect(retencao.listarContasParaApagar).toHaveBeenCalledWith(
      new Date("2025-12-18T12:00:00.000Z"),
    );
    expect(retencao.listarLapidesParaRemover).toHaveBeenCalledWith(
      new Date("2021-12-18T12:00:00.000Z"),
    );
    expect(retencao.apagarLogsDeAcesso).toHaveBeenCalledWith(
      new Date("2026-06-18T12:00:00.000Z"),
      ACOES_AUDITORIA_ACESSO,
    );
    expect(resumo).toEqual({
      contasApagadas: 2,
      contasComFalha: 0,
      lapidesRemovidas: 1,
      lapidesComFalha: 0,
      sessoesRemovidas: 3,
      auditoriasAcessoRemovidas: 7,
      arquivosRemovidos: 2,
      arquivosComFalha: 0,
    });
    // A fila drena na mesma passada, cada chave no bucket da sua
    // origem: objeto sai do bucket e só então a linha sai da fila.
    expect(retencao.listarArquivosPendentes).toHaveBeenCalledWith(500);
    expect(storagePaciente.remove).toHaveBeenCalledWith(
      "documentos-paciente/p1/exame.pdf",
    );
    expect(storagePaciente.remove).not.toHaveBeenCalledWith("logos/a.png");
    expect(storageLogo.remove).toHaveBeenCalledWith("logos/a.png");
    expect(storageLogo.remove).not.toHaveBeenCalledWith(
      "documentos-paciente/p1/exame.pdf",
    );
    expect(retencao.removerArquivoPendente).toHaveBeenCalledWith(
      "pendente-1",
    );
    expect(retencao.removerArquivoPendente).toHaveBeenCalledWith(
      "pendente-2",
    );
  });

  it("placeholder de e-mail é único, não-reversível e libera o original", async () => {
    const { service, retencao } = montarRetencao({
      contas: [{ id: "conta-1" }, { id: "conta-2" }],
    });
    await service.executarRetencao(AGORA);
    const placeholders = retencao.apagarContaDefinitivamente.mock.calls.map(
      (call) =>
        (call[1] as { emailPlaceholder: string }).emailPlaceholder,
    );
    for (const placeholder of placeholders) {
      expect(placeholder).toMatch(
        /^conta-apagada\+[0-9a-f-]{36}@apagado\.invalid$/,
      );
      expect(placeholder).not.toContain("conta-1");
      expect(placeholder).not.toContain("conta-2");
    }
    expect(new Set(placeholders).size).toBe(2);
    // Senha inutilizável: hash argon2 válido de segredo aleatório.
    const hashes = retencao.apagarContaDefinitivamente.mock.calls.map(
      (call) =>
        (call[1] as { senhaHashInutilizavel: string })
          .senhaHashInutilizavel,
    );
    for (const hash of hashes) expect(hash).toMatch(/^\$argon2id\$/);
    expect(new Set(hashes).size).toBe(2);
  });

  it("falha numa conta não derruba as outras nem a passada", async () => {
    const { service, logger } = montarRetencao({
      contas: [{ id: "conta-1" }, { id: "conta-2" }],
      apagarFalhaPara: "conta-1",
    });
    const resumo = await service.executarRetencao(AGORA);
    expect(resumo.contasApagadas).toBe(1);
    expect(resumo.contasComFalha).toBe(1);
    // Log só com id interno e contagens, sem dado pessoal.
    const logErro = JSON.stringify(logger.error.mock.calls);
    expect(logErro).toContain("conta-1");
    expect(logErro).not.toContain("@");
  });

  it("falha ao remover arquivo mantém a linha na fila para a próxima passada", async () => {
    const { service, retencao, logger } = montarRetencao({
      arquivosPendentes: [
        {
          id: "pendente-1",
          chave: "documentos-paciente/p1/exame.pdf",
          origem: "paciente",
        },
        {
          id: "pendente-2",
          chave: "fotos-diario/p1/almoco.jpg",
          origem: "paciente",
        },
      ],
      removerFalhaPara: "documentos-paciente/p1/exame.pdf",
    });
    const resumo = await service.executarRetencao(AGORA);
    expect(resumo.arquivosRemovidos).toBe(1);
    expect(resumo.arquivosComFalha).toBe(1);
    // Só o que saiu do bucket sai da fila; o que falhou fica.
    expect(retencao.removerArquivoPendente).toHaveBeenCalledTimes(1);
    expect(retencao.removerArquivoPendente).toHaveBeenCalledWith(
      "pendente-2",
    );
    // Log sem a chave (carrega o id do paciente no caminho).
    const logErro = JSON.stringify(logger.error.mock.calls);
    expect(logErro).toContain("pendente-1");
    expect(logErro).not.toContain("documentos-paciente");
  });

  it("sem storage a fila não drena e nada é dado como removido", async () => {
    const { service, retencao } = montarRetencao({
      arquivosPendentes: [
        { id: "pendente-1", chave: "logos/a.png", origem: "logo" },
      ],
      semStorage: true,
    });
    const resumo = await service.executarRetencao(AGORA);
    expect(resumo.arquivosRemovidos).toBe(0);
    expect(resumo.arquivosComFalha).toBe(1);
    expect(retencao.removerArquivoPendente).not.toHaveBeenCalled();
  });

  it("idempotente: segunda passada sem elegíveis não muda nada", async () => {
    const { service, retencao } = montarRetencao();
    const resumo = await service.executarRetencao(AGORA);
    expect(resumo.contasApagadas).toBe(0);
    expect(resumo.lapidesRemovidas).toBe(0);
    expect(retencao.apagarContaDefinitivamente).not.toHaveBeenCalled();
    expect(retencao.removerLapide).not.toHaveBeenCalled();
  });

  it("conta que deixou de ser elegível entre listar e apagar é pulada", async () => {
    const { service, retencao } = montarRetencao({
      contas: [{ id: "conta-1" }],
    });
    retencao.apagarContaDefinitivamente.mockResolvedValueOnce(null as never);
    const resumo = await service.executarRetencao(AGORA);
    expect(resumo.contasApagadas).toBe(0);
    expect(resumo.contasComFalha).toBe(0);
  });
});
