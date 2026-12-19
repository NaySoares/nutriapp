import { describe, expect, it, vi } from "vitest";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  MetaPacienteRepository,
  MetaPacienteRow,
  RegistroMetaRow,
} from "../repositories/metaPacienteRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import { createMetaPacienteService } from "./metaPacienteService.js";

const NUTRI = "nutri-1";
const PACIENTE = "paciente-1";
const OUTRO_PACIENTE = "paciente-2";
const SESSAO_WEB = "sessao-web";
const SESSAO_PACIENTE = "sessao-paciente";
// Sábado, 2026-12-19, meio-dia em Belém (UTC-3).
const AGORA = new Date("2026-12-19T15:00:00.000Z");

function metaRow(overrides: Partial<MetaPacienteRow> = {}): MetaPacienteRow {
  return {
    id: "meta-agua",
    pacienteId: PACIENTE,
    codigo: "agua",
    alvoValor: 2000,
    alvoMin: null,
    alvoMax: null,
    observacao: null,
    ordem: 0,
    arquivadaEm: null,
    ...overrides,
  };
}

function metasMock(initial: MetaPacienteRow[] = []) {
  const store = [...initial];
  const registros: RegistroMetaRow[] = [];
  let seq = 0;
  const repo = {
    store,
    registros,
    listByPacienteId: async (pacienteId: string) =>
      store.filter((meta) => meta.pacienteId === pacienteId),
    findAtivaDoPaciente: async (metaId: string, pacienteId: string) =>
      store.find(
        (meta) =>
          meta.id === metaId && meta.pacienteId === pacienteId && !meta.arquivadaEm,
      ) ?? null,
    aplicarConjunto: async (
      pacienteId: string,
      input: {
        arquivarIds: string[];
        atualizar: Array<{ id: string; dados: Record<string, unknown> }>;
        criar: Array<Record<string, unknown>>;
      },
    ) => {
      for (const id of input.arquivarIds) {
        const meta = store.find((item) => item.id === id);
        if (meta) meta.arquivadaEm = new Date();
      }
      for (const item of input.atualizar) {
        const meta = store.find((linha) => linha.id === item.id)!;
        Object.assign(meta, item.dados, { arquivadaEm: null });
      }
      for (const dados of input.criar) {
        seq += 1;
        store.push({
          id: `meta-nova-${seq}`,
          pacienteId,
          arquivadaEm: null,
          ...dados,
        } as MetaPacienteRow);
      }
    },
    listRegistros: async (metaIds: string[], datas: string[]) =>
      registros.filter(
        (registro) =>
          metaIds.includes(registro.metaId) &&
          datas.includes(registro.data.toISOString().slice(0, 10)),
      ),
    upsertRegistro: async (input: {
      metaId: string;
      pacienteId: string;
      data: string;
      valor: number | null;
      feito: boolean | null;
      nota: string | null;
    }) => {
      const existente = registros.find(
        (registro) =>
          registro.metaId === input.metaId &&
          registro.data.toISOString().slice(0, 10) === input.data,
      );
      if (existente) {
        Object.assign(existente, input, {
          data: new Date(`${input.data}T00:00:00.000Z`),
          atualizadoEm: AGORA,
        });
        return existente;
      }
      const registro: RegistroMetaRow = {
        id: `registro-${registros.length + 1}`,
        metaId: input.metaId,
        pacienteId: input.pacienteId,
        data: new Date(`${input.data}T00:00:00.000Z`),
        valor: input.valor,
        feito: input.feito,
        nota: input.nota,
        atualizadoEm: AGORA,
      };
      registros.push(registro);
      return registro;
    },
    deleteRegistro: async (metaId: string, data: string) => {
      const indice = registros.findIndex(
        (registro) =>
          registro.metaId === metaId &&
          registro.data.toISOString().slice(0, 10) === data,
      );
      if (indice < 0) return 0;
      registros.splice(indice, 1);
      return 1;
    },
    planoBaseDoPaciente: async () => ({
      nome: "Plano de dezembro",
      metaKcal: 2000,
      distribuicaoMacros: { proteinaPct: 30 },
    }),
    consultasDoPaciente: async () => ({
      proximaData: "2026-12-22",
      proximaHorario: "10:00",
      ultimaData: "2026-12-08",
      ultimaStatus: "concluida" as const,
    }),
    totaisDiario: {
      registros: 0,
      energiaKcal: 0,
      proteinaG: 0,
      itensSemEnergia: 0,
      itensSemProteina: 0,
    },
    totaisDiarioDoDia: async function (this: { totaisDiario: unknown }) {
      return this.totaisDiario;
    },
    configuracaoDaNutricionista: async () => ({
      timezone: "America/Belem",
      primeiroDiaSemana: "segunda" as const,
    }),
  };
  return repo as unknown as MetaPacienteRepository & typeof repo;
}

function serviceCom(
  metas: ReturnType<typeof metasMock>,
  opcoes: { dono?: boolean; audit?: { record: ReturnType<typeof vi.fn> } } = {},
) {
  return createMetaPacienteService({
    sessions: {
      findSessionOwner: async (id: string) => (id === SESSAO_WEB ? NUTRI : null),
    } as unknown as SessionRepository,
    patients: {
      findPatientOwner: async (_owner: string, pacienteId: string) =>
        opcoes.dono === false || pacienteId !== PACIENTE
          ? null
          : { id: PACIENTE, nome: "Maria Silva" },
    } as unknown as PatientRepository,
    metas,
    contasPaciente: {
      findSessaoValidaById: async (id: string) =>
        id === SESSAO_PACIENTE
          ? {
              id,
              contaPaciente: {
                paciente: { id: PACIENTE, nutricionistaId: NUTRI },
              },
            }
          : null,
    } as unknown as ContaPacienteRepository,
    audit: opcoes.audit,
    agora: () => AGORA,
  });
}

describe("metas na ficha (nutricionista)", () => {
  it("catálogo vem com sugestão calculada do plano atual", async () => {
    const service = serviceCom(metasMock());
    const result = await service.getFicha(SESSAO_WEB, PACIENTE);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.catalogo).toHaveLength(12);
    expect(result.data.limite).toBe(6);
    expect(result.data.planoBase).toEqual({
      nome: "Plano de dezembro",
      metaKcal: 2000,
    });
    const calorias = result.data.catalogo.find(
      (item) => item.codigo === "calorias_faixa",
    );
    expect(calorias?.sugestao).toEqual({
      alvoValor: null,
      alvoMin: 1800,
      alvoMax: 2200,
    });
    const proteina = result.data.catalogo.find(
      (item) => item.codigo === "proteina_minima",
    );
    expect(proteina?.sugestao?.alvoValor).toBe(150);
  });

  it("outra nutricionista não vê nem monta metas do paciente", async () => {
    const service = serviceCom(metasMock([metaRow()]), { dono: false });
    expect(await service.getFicha(SESSAO_WEB, PACIENTE)).toMatchObject({
      success: false,
      reason: "PATIENT_NOT_FOUND",
    });
    expect(
      await service.salvarConjunto(SESSAO_WEB, PACIENTE, { metas: [] }),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
  });

  it("salvar arquiva o que saiu, reativa o que voltou e audita", async () => {
    const audit = { record: vi.fn(async () => undefined) };
    const metas = metasMock([
      metaRow(),
      metaRow({
        id: "meta-frutas",
        codigo: "frutas",
        alvoValor: 2,
        ordem: 1,
        arquivadaEm: new Date("2026-12-01T00:00:00.000Z"),
      }),
    ]);
    const service = serviceCom(metas, { audit });
    const result = await service.salvarConjunto(SESSAO_WEB, PACIENTE, {
      metas: [
        { codigo: "frutas", alvoValor: 3, observacao: "No café da manhã" },
        { codigo: "sem_refrigerante" },
      ],
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.metas.map((meta) => meta.codigo)).toEqual([
      "frutas",
      "sem_refrigerante",
    ]);
    expect(result.data.metas[0]).toMatchObject({
      id: "meta-frutas",
      alvoValor: 3,
      observacao: "No café da manhã",
    });
    expect(metas.store.find((meta) => meta.id === "meta-agua")?.arquivadaEm).not.toBeNull();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "METAS_CONJUNTO_ATUALIZADO" }),
    );
  });

  it("alvo inválido recusa com mensagem para a nutricionista", async () => {
    const service = serviceCom(metasMock());
    expect(
      await service.salvarConjunto(SESSAO_WEB, PACIENTE, {
        metas: [{ codigo: "calorias_faixa", alvoMin: 2200, alvoMax: 1800 }],
      }),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });
  });
});

describe("metas no aplicativo (paciente)", () => {
  it("anota o dia, vê progresso e desfaz sem punição", async () => {
    const service = serviceCom(metasMock([metaRow()]));
    const anotado = await service.registrar(SESSAO_PACIENTE, "meta-agua", {
      valor: 500,
    });
    expect(anotado.success).toBe(true);
    if (!anotado.success) return;
    expect(anotado.data.dataReferencia).toBe("2026-12-19");
    expect(anotado.data.metas[0]?.progresso).toMatchObject({
      estado: "em_andamento",
      valorAtual: 500,
      percentual: 25,
    });

    const desfeito = await service.desfazerRegistro(SESSAO_PACIENTE, "meta-agua");
    expect(desfeito.success).toBe(true);
    if (!desfeito.success) return;
    expect(desfeito.data.metas[0]?.progresso.estado).toBe("ainda_nao_anotado");
  });

  it("meta semanal registra no primeiro dia da semana configurado", async () => {
    const metas = metasMock([
      metaRow({ id: "meta-peso", codigo: "pesar_semanal", alvoValor: null }),
    ]);
    const service = serviceCom(metas);
    const result = await service.registrar(SESSAO_PACIENTE, "meta-peso", {
      valor: 72.5,
    });
    expect(result.success).toBe(true);
    // Sábado 2026-12-19, semana começando na segunda: 2026-12-14.
    expect(metas.registros[0]?.data.toISOString().slice(0, 10)).toBe("2026-12-14");
    if (!result.success) return;
    expect(result.data.metas[0]?.progresso).toMatchObject({
      estado: "alcancada",
      valorAtual: 72.5,
    });
  });

  it("não anota meta de outro paciente nem a automática da consulta", async () => {
    const service = serviceCom(
      metasMock([
        metaRow({ id: "meta-alheia", pacienteId: OUTRO_PACIENTE }),
        metaRow({
          id: "meta-consulta",
          codigo: "nao_faltar_consulta",
          alvoValor: null,
          ordem: 1,
        }),
      ]),
    );
    expect(
      await service.registrar(SESSAO_PACIENTE, "meta-alheia", { valor: 1 }),
    ).toMatchObject({ success: false, reason: "META_NOT_FOUND" });
    expect(
      await service.registrar(SESSAO_PACIENTE, "meta-consulta", { feito: true }),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });

    const lista = await service.listarDoPaciente(SESSAO_PACIENTE);
    expect(lista.success).toBe(true);
    if (!lista.success) return;
    expect(lista.data.metas).toHaveLength(1);
    expect(lista.data.metas[0]?.progresso).toMatchObject({
      estado: "consulta_mantida",
      consulta: { proximaData: "2026-12-22", proximaHorario: "10:00" },
    });
  });

  it("calorias e proteína vêm automáticas do diário, sem anotação manual", async () => {
    const metas = metasMock([
      metaRow({
        id: "meta-calorias",
        codigo: "calorias_faixa",
        alvoValor: null,
        alvoMin: 1800,
        alvoMax: 2200,
      }),
      metaRow({
        id: "meta-proteina",
        codigo: "proteina_minima",
        alvoValor: 80,
        ordem: 1,
      }),
    ]);
    metas.totaisDiario = {
      registros: 3,
      energiaKcal: 1950.5,
      proteinaG: 72.25,
      itensSemEnergia: 1,
      itensSemProteina: 1,
    };
    // Anotação manual antiga não manda mais no progresso.
    metas.registros.push({
      id: "registro-manual",
      metaId: "meta-calorias",
      pacienteId: PACIENTE,
      data: new Date("2026-12-19T00:00:00.000Z"),
      valor: 500,
      feito: null,
      nota: null,
      atualizadoEm: AGORA,
    });
    const service = serviceCom(metas);
    const lista = await service.listarDoPaciente(SESSAO_PACIENTE);
    expect(lista.success).toBe(true);
    if (!lista.success) return;
    expect(lista.data.metas[0]).toMatchObject({
      fonte: "diario",
      pedeValor: false,
      progresso: {
        estado: "alcancada",
        valorAtual: 1950.5,
        registro: null,
        diario: { registros: 3, itensSemDados: 1 },
      },
    });
    expect(lista.data.metas[1]?.progresso).toMatchObject({
      estado: "em_andamento",
      valorAtual: 72.25,
      diario: { registros: 3, itensSemDados: 1 },
    });
    expect(
      await service.registrar(SESSAO_PACIENTE, "meta-calorias", {
        valor: 2000,
      }),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });
    expect(
      await service.desfazerRegistro(SESSAO_PACIENTE, "meta-proteina"),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });
  });

  it("sem registro no diário, meta automática fica ainda não anotada", async () => {
    const service = serviceCom(
      metasMock([
        metaRow({
          id: "meta-calorias",
          codigo: "calorias_faixa",
          alvoValor: null,
          alvoMin: 1800,
          alvoMax: 2200,
        }),
      ]),
    );
    const lista = await service.listarDoPaciente(SESSAO_PACIENTE);
    expect(lista.success).toBe(true);
    if (!lista.success) return;
    expect(lista.data.metas[0]?.progresso).toMatchObject({
      estado: "ainda_nao_anotado",
      valorAtual: null,
      diario: { registros: 0, itensSemDados: 0 },
    });
  });

  it("sessão inválida não lista metas", async () => {
    const service = serviceCom(metasMock([metaRow()]));
    expect(await service.listarDoPaciente("sessao-invalida")).toMatchObject({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });
});
