import { describe, expect, it, vi } from "vitest";
import type { NotificationCreateInput } from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  MensagemPacienteRepository,
  MensagemPacienteRow,
} from "../repositories/mensagemPacienteRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import { createMensagemPacienteService } from "./mensagemPacienteService.js";

const NUTRI = "nutri-1";
const PACIENTE = "paciente-1";
const CONTA = "conta-1";
const SESSAO_WEB = "sessao-web";
const SESSAO_PACIENTE = "sessao-paciente";
const AGORA = new Date("2026-12-19T15:00:00.000Z");

function mensagemRow(
  overrides: Partial<MensagemPacienteRow> = {},
): MensagemPacienteRow {
  return {
    id: "msg-1",
    pacienteId: PACIENTE,
    autor: "paciente",
    autorId: CONTA,
    texto: "Posso trocar o jantar de sexta?",
    lidaEm: null,
    criadoEm: new Date("2026-12-19T14:00:00.000Z"),
    ...overrides,
  };
}

function mensagensMock(initial: MensagemPacienteRow[] = []) {
  const store = [...initial];
  let seq = 0;
  const repo = {
    store,
    listByPacienteId: async (pacienteId: string, limite: number) =>
      store
        .filter((mensagem) => mensagem.pacienteId === pacienteId)
        .sort((a, b) => +b.criadoEm - +a.criadoEm)
        .slice(0, limite)
        .reverse(),
    contarNaoLidas: async (
      pacienteId: string,
      autor: MensagemPacienteRow["autor"],
    ) =>
      store.filter(
        (mensagem) =>
          mensagem.pacienteId === pacienteId &&
          mensagem.autor === autor &&
          !mensagem.lidaEm,
      ).length,
    contarTodas: async (pacienteId: string) =>
      store.filter((mensagem) => mensagem.pacienteId === pacienteId).length,
    ultimaByPacienteId: async (pacienteId: string) =>
      store
        .filter((mensagem) => mensagem.pacienteId === pacienteId)
        .sort((a, b) => +b.criadoEm - +a.criadoEm)[0] ?? null,
    marcarLidas: async (
      pacienteId: string,
      autor: MensagemPacienteRow["autor"],
      quando: Date,
    ) => {
      for (const mensagem of store) {
        if (
          mensagem.pacienteId === pacienteId &&
          mensagem.autor === autor &&
          !mensagem.lidaEm
        ) {
          mensagem.lidaEm = quando;
        }
      }
    },
    criar: async (input: {
      pacienteId: string;
      autor: MensagemPacienteRow["autor"];
      autorId: string | null;
      texto: string;
    }) => {
      seq += 1;
      const row: MensagemPacienteRow = {
        id: `msg-nova-${seq}`,
        lidaEm: null,
        criadoEm: AGORA,
        ...input,
      };
      store.push(row);
      return row;
    },
  };
  return repo as unknown as MensagemPacienteRepository & typeof repo;
}

function serviceCom(
  mensagens: ReturnType<typeof mensagensMock>,
  opcoes: {
    dono?: boolean;
    audit?: { record: ReturnType<typeof vi.fn> };
    notificacoes?: {
      criar: (input: NotificationCreateInput) => Promise<void>;
    };
    avisarPaciente?: (input: {
      contaPacienteId: string;
      tipo: "mensagens";
      titulo: string;
      corpo: string;
      chave: string;
    }) => Promise<unknown>;
  } = {},
) {
  return createMensagemPacienteService({
    sessions: {
      findSessionOwner: async (id: string) => (id === SESSAO_WEB ? NUTRI : null),
    } as unknown as SessionRepository,
    patients: {
      findPatientOwner: async (_owner: string, pacienteId: string) =>
        opcoes.dono === false || pacienteId !== PACIENTE
          ? null
          : { id: PACIENTE, nome: "Maria Silva" },
    } as unknown as PatientRepository,
    mensagens,
    contasPaciente: {
      findByPacienteId: async (pacienteId: string) =>
        pacienteId === PACIENTE ? { id: CONTA, revogadoEm: null } : null,
      findSessaoValidaById: async (id: string) =>
        id === SESSAO_PACIENTE
          ? {
              id,
              contaPaciente: {
                id: CONTA,
                paciente: {
                  id: PACIENTE,
                  nome: "Maria Silva",
                  nutricionistaId: NUTRI,
                },
              },
            }
          : null,
    } as unknown as ContaPacienteRepository,
    audit: opcoes.audit,
    notificacoes: opcoes.notificacoes,
    avisarPaciente: opcoes.avisarPaciente,
    agora: () => AGORA,
  });
}

describe("mensagens na ficha (nutricionista)", () => {
  it("outra nutricionista não lê nem responde na caixa do paciente", async () => {
    const service = serviceCom(mensagensMock([mensagemRow()]), {
      dono: false,
    });
    expect(await service.listarNaFicha(SESSAO_WEB, PACIENTE)).toMatchObject({
      success: false,
      reason: "PATIENT_NOT_FOUND",
    });
    expect(
      await service.responderNaFicha(SESSAO_WEB, PACIENTE, {
        texto: "Olá!",
      }),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("abrir a caixa conta as não lidas do paciente e marca como lidas", async () => {
    const mensagens = mensagensMock([
      mensagemRow(),
      mensagemRow({
        id: "msg-2",
        texto: "E no sábado?",
        criadoEm: new Date("2026-12-19T14:05:00.000Z"),
      }),
      mensagemRow({
        id: "msg-3",
        autor: "nutricionista",
        autorId: NUTRI,
        texto: "Te respondo já já.",
        criadoEm: new Date("2026-12-19T14:10:00.000Z"),
      }),
    ]);
    const service = serviceCom(mensagens);
    const result = await service.listarNaFicha(SESSAO_WEB, PACIENTE);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.naoLidas).toBe(2);
    expect(result.data.mensagens.map((mensagem) => mensagem.id)).toEqual([
      "msg-1",
      "msg-2",
      "msg-3",
    ]);
    // As do paciente foram marcadas; a dela continua sem leitura do
    // paciente.
    expect(mensagens.store[0]?.lidaEm).toEqual(AGORA);
    expect(mensagens.store[2]?.lidaEm).toBeNull();
  });

  it("resumo rápido conta sem marcar como lida e sem trazer o texto", async () => {
    const mensagens = mensagensMock([
      mensagemRow(),
      mensagemRow({
        id: "msg-2",
        autor: "nutricionista",
        autorId: NUTRI,
        texto: "Te respondo já já.",
        criadoEm: new Date("2026-12-19T14:10:00.000Z"),
      }),
    ]);
    const service = serviceCom(mensagens);
    const result = await service.resumoNaFicha(SESSAO_WEB, PACIENTE);
    expect(result).toEqual({
      success: true,
      data: {
        naoLidas: 1,
        total: 2,
        ultimaEm: "2026-12-19T14:10:00.000Z",
        ultimoAutor: "nutricionista",
      },
    });
    // Nada foi marcado: só abrir a caixa marca.
    expect(mensagens.store[0]?.lidaEm).toBeNull();
    expect(JSON.stringify(result)).not.toContain("jantar");
  });

  it("responder grava como nutricionista e audita sem o texto", async () => {
    const audit = {
      record: vi.fn<
        (input: { acao: string; detalhes?: string }) => Promise<void>
      >(async () => undefined),
    };
    const mensagens = mensagensMock();
    const service = serviceCom(mensagens, { audit });
    const result = await service.responderNaFicha(SESSAO_WEB, PACIENTE, {
      texto: "Pode trocar sim, Maria.",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.mensagens).toHaveLength(1);
    expect(result.data.mensagens[0]).toMatchObject({
      autor: "nutricionista",
      texto: "Pode trocar sim, Maria.",
      lidaEm: null,
    });
    expect(audit.record).toHaveBeenCalledTimes(1);
    const registro = audit.record.mock.calls[0]?.[0];
    expect(registro?.acao).toBe("MENSAGEM_PACIENTE_ENVIADA");
    expect(registro?.detalhes).not.toContain("Pode trocar sim");
  });

  it("resposta da nutricionista avisa o paciente no aplicativo, sem o texto (pacote 10)", async () => {
    const avisarPaciente = vi.fn<
      (input: {
        contaPacienteId: string;
        tipo: "mensagens";
        titulo: string;
        corpo: string;
        chave: string;
      }) => Promise<{ enviados: number }>
    >(async () => ({ enviados: 1 }));
    const service = serviceCom(mensagensMock(), { avisarPaciente });
    const result = await service.responderNaFicha(SESSAO_WEB, PACIENTE, {
      texto: "Pode trocar sim, Maria.",
    });
    expect(result.success).toBe(true);
    expect(avisarPaciente).toHaveBeenCalledTimes(1);
    const aviso = avisarPaciente.mock.calls[0]?.[0];
    expect(aviso).toMatchObject({
      contaPacienteId: CONTA,
      tipo: "mensagens",
      titulo: "Mensagem nova",
    });
    expect(aviso?.chave).toMatch(/^mensagens:msg-nova-/);
    expect(JSON.stringify(aviso)).not.toContain("Pode trocar sim");
  });

  it("falha do aviso ao paciente não quebra a resposta gravada", async () => {
    const service = serviceCom(mensagensMock(), {
      avisarPaciente: async () => {
        throw new Error("push fora do ar");
      },
    });
    const result = await service.responderNaFicha(SESSAO_WEB, PACIENTE, {
      texto: "Pode trocar sim, Maria.",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.mensagens).toHaveLength(1);
  });
});

describe("mensagens no aplicativo (paciente)", () => {
  it("histórico da própria caixa marca as da nutricionista como lidas", async () => {
    const mensagens = mensagensMock([
      mensagemRow({
        autor: "nutricionista",
        autorId: NUTRI,
        texto: "Como foi a semana?",
      }),
    ]);
    const service = serviceCom(mensagens);
    const result = await service.listarDoPaciente(SESSAO_PACIENTE);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.naoLidas).toBe(1);
    expect(mensagens.store[0]?.lidaEm).toEqual(AGORA);
  });

  it("enviar grava como paciente e avisa o sino sem o texto", async () => {
    const criar = vi.fn<(input: NotificationCreateInput) => Promise<void>>(
      async () => undefined,
    );
    const mensagens = mensagensMock();
    const service = serviceCom(mensagens, { notificacoes: { criar } });
    const result = await service.enviarDoPaciente(SESSAO_PACIENTE, {
      texto: "Senti azia depois do almoço.",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.mensagens[0]).toMatchObject({
      autor: "paciente",
      texto: "Senti azia depois do almoço.",
    });
    expect(criar).toHaveBeenCalledTimes(1);
    const aviso = criar.mock.calls[0]?.[0];
    expect(aviso).toMatchObject({
      nutricionistaId: NUTRI,
      tipo: "mensagem_paciente",
      pacienteId: PACIENTE,
      link: `/app/paciente?id=${PACIENTE}&aba=Mensagens`,
    });
    expect(aviso?.mensagem).toContain("Maria Silva");
    expect(aviso?.mensagem).not.toContain("azia");
  });

  it("sessão desconhecida não lê nem envia", async () => {
    const service = serviceCom(mensagensMock());
    expect(await service.listarDoPaciente("outra")).toMatchObject({
      success: false,
      reason: "UNAUTHORIZED",
    });
    expect(
      await service.enviarDoPaciente("outra", { texto: "Olá" }),
    ).toMatchObject({ success: false, reason: "UNAUTHORIZED" });
  });
});
