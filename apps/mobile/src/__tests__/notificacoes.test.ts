import { afterEach, describe, expect, it, vi } from "vitest";

import {
  apiNotificacoes,
  apiRegistrarDispositivo,
  apiSalvarPreferenciasNotificacao,
} from "../api";
import {
  decidirEstadoAparelho,
  horarioValido,
  normalizarHorario,
} from "../notificacoes-regras";
import { textosNotificacoes } from "../textos";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("estado do aparelho", () => {
  it("permissão negada manda, mesmo com projeto e token", () => {
    expect(
      decidirEstadoAparelho({
        permissao: "denied",
        projectId: "projeto",
        tokenGuardado: "ExponentPushToken[abc]",
      }),
    ).toBe("permissao_negada");
  });

  it("sem pedir permissão ainda, não ativado", () => {
    expect(
      decidirEstadoAparelho({
        permissao: "undetermined",
        projectId: "projeto",
        tokenGuardado: null,
      }),
    ).toBe("nao_ativado");
  });

  it("permissão aceita sem projeto do EAS é declarado, sem fingir envio", () => {
    expect(
      decidirEstadoAparelho({
        permissao: "granted",
        projectId: null,
        tokenGuardado: null,
      }),
    ).toBe("sem_projeto");
    expect(textosNotificacoes.aparelho.semProjeto).toContain(
      "nenhum aviso chega aqui",
    );
  });

  it("registrado só com token guardado neste aparelho", () => {
    expect(
      decidirEstadoAparelho({
        permissao: "granted",
        projectId: "projeto",
        tokenGuardado: "ExponentPushToken[abc]",
      }),
    ).toBe("registrado");
    expect(
      decidirEstadoAparelho({
        permissao: "granted",
        projectId: "projeto",
        tokenGuardado: null,
      }),
    ).toBe("nao_ativado");
  });
});

describe("horários digitados", () => {
  it("normaliza jeitos comuns de digitar", () => {
    expect(normalizarHorario("7:30")).toBe("07:30");
    expect(normalizarHorario("19h00")).toBe("19:00");
    expect(normalizarHorario("730")).toBe("07:30");
    expect(normalizarHorario("22:00")).toBe("22:00");
  });

  it("valida HH:MM de verdade", () => {
    expect(horarioValido("07:00")).toBe(true);
    expect(horarioValido("23:59")).toBe(true);
    expect(horarioValido("24:00")).toBe(false);
    expect(horarioValido("7:00")).toBe(false);
    expect(horarioValido("abc")).toBe(false);
  });
});

describe("textos dos avisos", () => {
  it("acolhe, sem cobrança nem culpa por desligar", () => {
    const todos = JSON.stringify(textosNotificacoes);
    expect(todos).not.toMatch(/falh|vergonha|pregui|culpa|obrigat/i);
    expect(textosNotificacoes.descricao).toContain("não apaga nada");
    expect(textosNotificacoes.silencio.descricao).toContain(
      "continua esperando",
    );
  });

  it("cada tipo diz quando o aviso sai", () => {
    expect(textosNotificacoes.tipos.consulta.descricao).toContain("véspera");
    expect(textosNotificacoes.tipos.refeicao.descricao).toContain("almoço");
    expect(textosNotificacoes.tipos.mensagens.descricao).toContain(
      "nutricionista",
    );
  });
});

describe("cliente da API de avisos", () => {
  const resposta = {
    preferencias: {
      consulta: true,
      refeicao: true,
      metas: true,
      mensagens: false,
      silencioAtivo: true,
      silencioInicio: "22:00",
      silencioFim: "07:00",
      horarioRefeicao: "12:00",
      horarioMetas: "19:00",
    },
    dispositivos: { total: 1, plataformas: ["android"] },
  };

  it("lê preferências validando o contrato, sem token na resposta", async () => {
    const fetchFake = vi.fn(async (_url: string) => ({
      ok: true,
      status: 200,
      json: async () => resposta,
    }));
    vi.stubGlobal("fetch", fetchFake);
    const dados = await apiNotificacoes("access");
    expect(dados.preferencias.mensagens).toBe(false);
    expect(dados.dispositivos.total).toBe(1);
    expect(String(fetchFake.mock.calls[0]?.[0])).toContain(
      "/paciente/notificacoes",
    );
  });

  it("salva preferências e registra aparelho nas rotas certas", async () => {
    const chamadas: { url: string; metodo: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: { method: string }) => {
        chamadas.push({ url, metodo: init.method });
        return { ok: true, status: 200, json: async () => resposta };
      }),
    );
    await apiSalvarPreferenciasNotificacao("access", resposta.preferencias);
    await apiRegistrarDispositivo(
      "access",
      "ExponentPushToken[abc123]",
      "android",
    );
    expect(chamadas[0]?.url).toContain("/paciente/notificacoes/preferencias");
    expect(chamadas[0]?.metodo).toBe("PUT");
    expect(chamadas[1]?.url).toContain("/paciente/notificacoes/dispositivo");
    expect(chamadas[1]?.metodo).toBe("POST");
  });
});
