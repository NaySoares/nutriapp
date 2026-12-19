import { describe, expect, it, vi } from "vitest";
import {
  PREFERENCIAS_NOTIFICACAO_PADRAO,
  type PreferenciasNotificacaoPaciente,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  ContaLembreteRow,
  DispositivoPacienteRow,
  NotificacaoPacienteRepository,
} from "../repositories/notificacaoPacienteRepository.js";
import { createNotificacaoPacienteService } from "./notificacaoPacienteService.js";

const CONTA = "conta-1";
const SESSAO = "sessao-paciente";
// Sábado, 2026-12-19, 19h30 em São Paulo (UTC-3): depois do lembrete
// de metas (19h) e do almoço (12h), fora do silêncio (22h–7h).
const AGORA = new Date("2026-12-19T22:30:00.000Z");

function dispositivo(
  overrides: Partial<DispositivoPacienteRow> = {},
): DispositivoPacienteRow {
  return {
    id: "aparelho-1",
    contaPacienteId: CONTA,
    token: "ExponentPushToken[abc123]",
    plataforma: "android",
    revogadoEm: null,
    ...overrides,
  };
}

function contaLembrete(
  overrides: Partial<ContaLembreteRow> = {},
): ContaLembreteRow {
  return {
    contaPacienteId: CONTA,
    pacienteId: "paciente-1",
    nutricionistaId: "nutri-1",
    nomePaciente: "Maria Silva",
    nomeNutricionista: "Ana Souza",
    preferencias: null,
    dispositivos: [dispositivo()],
    ...overrides,
  };
}

function montar(opcoes: {
  preferencias?: PreferenciasNotificacaoPaciente | null;
  contas?: ContaLembreteRow[];
  consultas?: Array<{ id: string; data: string; horario: string }>;
  temMeta?: boolean;
  registrouAlmoco?: boolean;
  tickets?: Array<{ status: string; details?: { error: string } }>;
  agora?: Date;
} = {}) {
  const envios = new Set<string>();
  const revogados: string[] = [];
  const aparelhos: DispositivoPacienteRow[] = [dispositivo()];
  let preferenciasSalvas: PreferenciasNotificacaoPaciente | null =
    opcoes.preferencias ?? null;
  const chamadasPush: Array<{ url: string; corpo: unknown }> = [];

  const notificacoes = {
    getPreferencias: async () => preferenciasSalvas,
    salvarPreferencias: async (
      _conta: string,
      prefs: PreferenciasNotificacaoPaciente,
    ) => {
      preferenciasSalvas = prefs;
      return prefs;
    },
    listDispositivosAtivos: async () =>
      aparelhos.filter((d) => !d.revogadoEm),
    registrarDispositivo: async (
      contaPacienteId: string,
      token: string,
      plataforma: "ios" | "android",
    ) => {
      const existente = aparelhos.find((d) => d.token === token);
      if (existente) {
        existente.contaPacienteId = contaPacienteId;
        existente.revogadoEm = null;
        return existente;
      }
      const novo = dispositivo({
        id: `aparelho-${aparelhos.length + 1}`,
        contaPacienteId,
        token,
        plataforma,
      });
      aparelhos.push(novo);
      return novo;
    },
    removerDispositivo: async (contaPacienteId: string, token: string) => {
      for (const d of aparelhos) {
        if (d.contaPacienteId === contaPacienteId && d.token === token) {
          d.revogadoEm = new Date();
        }
      }
    },
    revogarDispositivo: async (id: string) => {
      revogados.push(id);
    },
    registrarEnvio: async (input: { chaveUnica: string }) => {
      if (envios.has(input.chaveUnica)) return false;
      envios.add(input.chaveUnica);
      return true;
    },
    envioJaRegistrado: async (chave: string) => envios.has(chave),
    listContasParaLembretes: async () => opcoes.contas ?? [contaLembrete()],
    findContaParaEnvio: async (contaPacienteId: string) =>
      (opcoes.contas ?? [contaLembrete()]).find(
        (c) => c.contaPacienteId === contaPacienteId,
      ) ?? null,
    timezoneDaNutricionista: async () => "America/Sao_Paulo",
    consultasNasDatas: async () => opcoes.consultas ?? [],
    temMetaAtiva: async () => opcoes.temMeta ?? true,
    registrouAlmocoEm: async () => opcoes.registrouAlmoco ?? false,
  } as unknown as NotificacaoPacienteRepository;

  const contasPaciente = {
    findSessaoValidaById: async (id: string) =>
      id === SESSAO
        ? { id: SESSAO, contaPaciente: { id: CONTA } }
        : null,
  } as unknown as Pick<ContaPacienteRepository, "findSessaoValidaById">;

  const fetchPush = vi.fn(async (url: string, init: { body: string }) => {
    const corpo = JSON.parse(init.body) as unknown[];
    chamadasPush.push({ url, corpo });
    const tickets =
      opcoes.tickets ?? corpo.map(() => ({ status: "ok" as const }));
    return { ok: true, json: async () => ({ data: tickets }) };
  });

  const service = createNotificacaoPacienteService({
    notificacoes,
    contasPaciente,
    fetchPush,
    agora: () => opcoes.agora ?? AGORA,
  });
  return { service, envios, revogados, aparelhos, chamadasPush };
}

describe("preferências e aparelho", () => {
  it("sem linha salva, devolve o padrão e os aparelhos sem expor token", async () => {
    const { service } = montar();
    const resultado = await service.getPreferencias(SESSAO);
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.preferencias).toEqual(
        PREFERENCIAS_NOTIFICACAO_PADRAO,
      );
      expect(resultado.data.dispositivos).toEqual({
        total: 1,
        plataformas: ["android"],
      });
      expect(JSON.stringify(resultado.data)).not.toContain("ExponentPushToken");
    }
  });

  it("sessão inválida não lê nem salva", async () => {
    const { service } = montar();
    expect((await service.getPreferencias("outra")).success).toBe(false);
    expect(
      (
        await service.salvarPreferencias(
          "outra",
          PREFERENCIAS_NOTIFICACAO_PADRAO,
        )
      ).success,
    ).toBe(false);
  });

  it("lembrete diário dentro do silêncio é recusado com motivo", async () => {
    const { service } = montar();
    const resultado = await service.salvarPreferencias(SESSAO, {
      ...PREFERENCIAS_NOTIFICACAO_PADRAO,
      horarioMetas: "23:00",
    });
    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.mensagem).toContain("silêncio");
    }
    // Tipo desligado: o horário guardado não impede salvar o resto.
    const desligado = await service.salvarPreferencias(SESSAO, {
      ...PREFERENCIAS_NOTIFICACAO_PADRAO,
      metas: false,
      horarioMetas: "23:00",
    });
    expect(desligado.success).toBe(true);
  });

  it("registrar o mesmo aparelho reativa sem duplicar; remover desliga", async () => {
    const { service, aparelhos } = montar();
    await service.registrarDispositivo(SESSAO, {
      token: "ExponentPushToken[abc123]",
      plataforma: "android",
    });
    expect(aparelhos).toHaveLength(1);
    const removido = await service.removerDispositivo(
      SESSAO,
      "ExponentPushToken[abc123]",
    );
    expect(removido.success && removido.data.dispositivos.total).toBe(0);
    const reativado = await service.registrarDispositivo(SESSAO, {
      token: "ExponentPushToken[abc123]",
      plataforma: "android",
    });
    expect(reativado.success && reativado.data.dispositivos.total).toBe(1);
  });
});

describe("lembretes derivados (agendador)", () => {
  it("refeição e metas saem na hora escolhida e não repetem na passada seguinte", async () => {
    const { service, chamadasPush } = montar();
    const primeira = await service.rodarLembretesPaciente();
    expect(primeira.enviados).toBe(2);
    expect(chamadasPush).toHaveLength(2);
    expect(chamadasPush[0]?.url).toBe("https://exp.host/--/api/v2/push/send");
    const segunda = await service.rodarLembretesPaciente();
    expect(segunda.enviados).toBe(0);
    expect(chamadasPush).toHaveLength(2);
  });

  it("quem já registrou o almoço não recebe lembrete de refeição", async () => {
    const { service } = montar({ registrouAlmoco: true });
    const resultado = await service.rodarLembretesPaciente();
    expect(resultado.enviados).toBe(1); // só metas
  });

  it("sem meta ativa, sem lembrete de metas", async () => {
    const { service } = montar({ temMeta: false });
    const resultado = await service.rodarLembretesPaciente();
    expect(resultado.enviados).toBe(1); // só refeição
  });

  it("consulta de amanhã lembra na véspera depois das 18h", async () => {
    const { service, envios } = montar({
      consultas: [{ id: "consulta-1", data: "2026-12-20", horario: "09:00" }],
    });
    await service.rodarLembretesPaciente();
    expect([...envios].some((c) => c.includes("consulta:consulta-1:vespera"))).toBe(true);
  });

  it("consulta de hoje lembra 2h antes, não depois de começar", async () => {
    // 19h30 local; consulta às 21h00 → faltam 90 min.
    const { service, envios } = montar({
      consultas: [{ id: "consulta-2", data: "2026-12-19", horario: "21:00" }],
    });
    await service.rodarLembretesPaciente();
    expect([...envios].some((c) => c.includes("consulta:consulta-2:2h"))).toBe(true);

    const passada = montar({
      consultas: [{ id: "consulta-3", data: "2026-12-19", horario: "19:00" }],
    });
    await passada.service.rodarLembretesPaciente();
    expect([...passada.envios].some((c) => c.includes("consulta-3"))).toBe(false);
  });

  it("silêncio segura tudo e não grava envio (tenta quando acabar)", async () => {
    // 23h30 local: dentro do silêncio 22h–7h.
    const { service, envios, chamadasPush } = montar({
      agora: new Date("2026-12-20T02:30:00.000Z"),
    });
    const resultado = await service.rodarLembretesPaciente();
    expect(resultado.enviados).toBe(0);
    expect(envios.size).toBe(0);
    expect(chamadasPush).toHaveLength(0);
  });

  it("tipo desligado não recebe aquele lembrete", async () => {
    const { service } = montar({
      contas: [
        contaLembrete({
          preferencias: { ...PREFERENCIAS_NOTIFICACAO_PADRAO, metas: false },
        }),
      ],
    });
    const resultado = await service.rodarLembretesPaciente();
    expect(resultado.enviados).toBe(1); // só refeição
  });

  it("DeviceNotRegistered revoga o aparelho e não grava envio", async () => {
    const { service, revogados, envios } = montar({
      tickets: [
        { status: "error", details: { error: "DeviceNotRegistered" } },
      ],
      temMeta: false,
    });
    const resultado = await service.rodarLembretesPaciente();
    expect(resultado.enviados).toBe(0);
    expect(revogados).toEqual(["aparelho-1"]);
    expect(envios.size).toBe(0);
  });
});

describe("gancho declarado (mensagem nova, pacote 9)", () => {
  it("avisa sem carregar o texto da mensagem e respeita o tipo desligado", async () => {
    const { service, chamadasPush } = montar();
    const resultado = await service.notificarPaciente({
      contaPacienteId: CONTA,
      tipo: "mensagens",
      titulo: "Mensagem nova",
      corpo: "Sua nutricionista te enviou uma mensagem no SalgaApp.",
      chave: "mensagens:msg-1",
    });
    expect(resultado.enviados).toBe(1);
    expect(JSON.stringify(chamadasPush[0]?.corpo)).not.toContain("msg-1");

    const desligado = montar({
      contas: [
        contaLembrete({
          preferencias: {
            ...PREFERENCIAS_NOTIFICACAO_PADRAO,
            mensagens: false,
          },
        }),
      ],
    });
    const segurado = await desligado.service.notificarPaciente({
      contaPacienteId: CONTA,
      tipo: "mensagens",
      titulo: "Mensagem nova",
      corpo: "Sua nutricionista te enviou uma mensagem no SalgaApp.",
      chave: "mensagens:msg-2",
    });
    expect(segurado).toEqual({
      enviados: 0,
      revogados: 0,
      segurado: "tipo_desligado",
    });
    expect(desligado.chamadasPush).toHaveLength(0);
  });

  it("conta desconhecida/encerrada não recebe e não lança", async () => {
    const { service } = montar({ contas: [] });
    const resultado = await service.notificarPaciente({
      contaPacienteId: "sumiu",
      tipo: "mensagens",
      titulo: "Mensagem nova",
      corpo: "Sua nutricionista te enviou uma mensagem no SalgaApp.",
      chave: "mensagens:msg-3",
    });
    expect(resultado.segurado).toBe("sem_aparelho");
  });
});
