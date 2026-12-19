import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  type AppointmentRecord,
} from "@salgaapp/shared";
import { createConsultaPacienteService } from "./consultaPacienteService.js";

// Segunda-feira 2026-12-21, 09:00 em America/Sao_Paulo.
const AGORA = new Date("2026-12-21T12:00:00Z");
const NUTRI = "00000000-0000-4000-8000-0000000000a1";
const PACIENTE = "00000000-0000-4000-8000-0000000000a2";
const OUTRO_PACIENTE = "00000000-0000-4000-8000-0000000000b2";
const SESSAO = "00000000-0000-4000-8000-0000000000a5";

let seq = 0;
function consulta(
  parcial: Partial<AppointmentRecord> = {},
): AppointmentRecord {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    nutricionistaId: NUTRI,
    pacienteId: PACIENTE,
    pacienteNome: "Maria Silva",
    data: "2026-12-23",
    horario: "10:00",
    duracao: 45,
    atendimento: "particular",
    tipoConsulta: "consulta_de_retorno",
    local: "consultorio",
    note: null,
    status: "confirmada",
    criadoEm: AGORA,
    atualizadoEm: AGORA,
    ...parcial,
  };
}

function montar(
  consultasIniciais: AppointmentRecord[] = [],
  configExtra: Partial<typeof DEFAULT_SETTINGS> = {},
) {
  const consultas = [...consultasIniciais];
  const notificacoes = { criar: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  const service = createConsultaPacienteService({
    contasPaciente: {
      findSessaoValidaById: async (id: string) =>
        id === SESSAO
          ? ({
              id: SESSAO,
              contaPacienteId: "conta",
              criadoEm: AGORA,
              contaPaciente: {
                id: "conta",
                pacienteId: PACIENTE,
                email: "maria@example.com",
                senhaHash: "hash",
                deveTrocarSenhaEm: null,
                liberadoEm: AGORA,
                revogadoEm: null,
                ultimoLoginEm: AGORA,
                paciente: {
                  id: PACIENTE,
                  nome: "Maria Silva",
                  email: "maria@example.com",
                  contato: "91999990000",
                  arquivadoEm: null,
                  nutricionistaId: NUTRI,
                  nutricionista: {
                    id: NUTRI,
                    nome: "Ana Souza",
                    prefixoNome: "dra" as const,
                    bloqueadoEm: null,
                    deletadoEm: null,
                  },
                },
              },
            } as never)
          : null,
    },
    appointments: {
      listByPatient: async (nutricionistaId, pacienteId) =>
        consultas
          .filter(
            (item) =>
              item.nutricionistaId === nutricionistaId &&
              item.pacienteId === pacienteId,
          )
          .sort((a, b) =>
            `${a.data}T${a.horario}`.localeCompare(`${b.data}T${b.horario}`),
          ),
      listAppointments: async (nutricionistaId, filters = {}) =>
        consultas.filter(
          (item) =>
            item.nutricionistaId === nutricionistaId &&
            (!filters.from || item.data >= filters.from) &&
            (!filters.to || item.data <= filters.to),
        ),
      findAppointment: async (nutricionistaId, id) =>
        consultas.find(
          (item) => item.nutricionistaId === nutricionistaId && item.id === id,
        ) ?? null,
      createAppointment: async (nutricionistaId, pacienteId, data) => {
        const nova = consulta({
          nutricionistaId,
          pacienteId,
          pacienteNome: data.pacienteNome,
          data: data.data,
          horario: data.horario,
          duracao: data.duracao,
          atendimento: data.atendimento,
          tipoConsulta: data.tipoConsulta,
          local: data.local,
          note: data.note ?? null,
          status: "aguardando_confirmacao",
        });
        consultas.push(nova);
        return nova;
      },
      updateAppointment: async (nutricionistaId, id, data) => {
        const existente = consultas.find(
          (item) => item.nutricionistaId === nutricionistaId && item.id === id,
        );
        if (!existente) return null;
        Object.assign(existente, {
          ...(data.data ? { data: data.data } : {}),
          ...(data.horario ? { horario: data.horario } : {}),
          ...(data.status ? { status: data.status } : {}),
        });
        return existente;
      },
    },
    settings: {
      findSettings: async () => ({
        ...DEFAULT_SETTINGS,
        timezone: "America/Sao_Paulo",
        horaInicioExpediente: "08:00",
        horaFimExpediente: "18:00",
        diasAtendimento: [1, 2, 3, 4, 5],
        duracaoConsultaPadraoMin: 45,
        intervaloEntreConsultasMin: 10,
        avisoCancelamentoHoras: 24,
        ...configExtra,
      }),
    },
    audit,
    notificacoes,
    agora: () => AGORA,
  });
  return { service, consultas, notificacoes, audit };
}

describe("consultas do paciente (pacote 8)", () => {
  it("lista próximas e histórico com regras e prazo derivados", async () => {
    const proxima = consulta({ data: "2026-12-23", horario: "10:00" });
    const perto = consulta({
      data: "2026-12-22",
      horario: "08:00",
      status: "aguardando_confirmacao",
    });
    const passada = consulta({
      data: "2026-12-14",
      horario: "10:00",
      status: "concluida",
    });
    const cancelada = consulta({
      data: "2026-12-28",
      horario: "10:00",
      status: "cancelada",
    });
    const deOutro = consulta({ pacienteId: OUTRO_PACIENTE });
    const { service } = montar([proxima, perto, passada, cancelada, deOutro]);

    const resultado = await service.listar(SESSAO);
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.proximas.map((item) => item.id)).toEqual([
      perto.id,
      proxima.id,
    ]);
    // Perto (23h) está dentro do prazo de 24h: não cancela nem remarca.
    expect(resultado.data.proximas[0]).toMatchObject({
      podeCancelar: false,
      podeRemarcar: false,
    });
    expect(resultado.data.proximas[1]).toMatchObject({
      podeCancelar: true,
      podeRemarcar: true,
    });
    expect(resultado.data.historico.map((item) => item.id)).toEqual([
      cancelada.id,
      passada.id,
    ]);
    expect(resultado.data.regras).toMatchObject({
      avisoCancelamentoHoras: 24,
      antecedenciaMinimaHoras: 2,
      horizonteDias: 60,
      duracaoMin: 45,
      lembreteAntecedenciaHoras: 24,
    });
    // Já teve consulta concluída: primeira consulta sai das opções.
    expect(resultado.data.regras.tiposDisponiveis).not.toContain(
      "primeira_consulta",
    );
  });

  it("horários livres respeitam expediente, ocupação, intervalo e antecedência de hoje", async () => {
    const ocupada = consulta({
      pacienteId: OUTRO_PACIENTE,
      data: "2026-12-21",
      horario: "14:00",
    });
    const { service } = montar([ocupada]);

    const hoje = await service.horarios(SESSAO, { data: "2026-12-21" });
    expect(hoje.success).toBe(true);
    if (!hoje.success) return;
    // Agora 09:00 + 2h de antecedência: primeiro início 11:00.
    expect(hoje.data.horarios[0]).toBe("11:00");
    expect(hoje.data.horarios).not.toContain("14:00");
    expect(hoje.data.horarios).not.toContain("13:30");
    expect(hoje.data.horarios).toContain("15:00");

    const domingo = await service.horarios(SESSAO, { data: "2026-12-27" });
    expect(domingo.success && domingo.data.diaAtendimento).toBe(false);

    const passado = await service.horarios(SESSAO, { data: "2026-12-20" });
    expect(passado.success).toBe(false);
  });

  it("marca consulta nova aguardando confirmação, avisa e audita", async () => {
    const { service, consultas, notificacoes, audit } = montar();
    const resultado = await service.marcar(SESSAO, {
      data: "2026-12-23",
      horario: "10:00",
      tipoConsulta: "primeira_consulta",
      local: "online",
      observacao: "Quero começar o acompanhamento",
    });
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.consulta).toMatchObject({
      data: "2026-12-23",
      horario: "10:00",
      status: "aguardando_confirmacao",
      duracaoMin: 45,
    });
    expect(consultas).toHaveLength(1);
    expect(notificacoes.criar).toHaveBeenCalledWith(
      expect.objectContaining({
        nutricionistaId: NUTRI,
        tipo: "consulta",
        link: "/app/agenda",
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "CONSULTA_CRIADA" }),
    );
  });

  it("recusa horário ocupado, fora do expediente, sem antecedência e primeira consulta de quem já é paciente", async () => {
    const ocupada = consulta({
      pacienteId: OUTRO_PACIENTE,
      data: "2026-12-23",
      horario: "10:00",
    });
    const realizada = consulta({
      data: "2026-12-14",
      status: "concluida",
    });
    const { service } = montar([ocupada, realizada]);

    const conflito = await service.marcar(SESSAO, {
      data: "2026-12-23",
      horario: "10:00",
      tipoConsulta: "consulta_de_retorno",
      local: "consultorio",
    });
    expect(conflito).toMatchObject({
      success: false,
      reason: "SCHEDULE_CONFLICT",
    });

    const domingo = await service.marcar(SESSAO, {
      data: "2026-12-27",
      horario: "10:00",
      tipoConsulta: "consulta_de_retorno",
      local: "consultorio",
    });
    expect(domingo.success).toBe(false);
    if (!domingo.success) expect(domingo.mensagem).toContain("não atende");

    const semAntecedencia = await service.marcar(SESSAO, {
      data: "2026-12-21",
      horario: "10:00",
      tipoConsulta: "consulta_de_retorno",
      local: "consultorio",
    });
    expect(semAntecedencia.success).toBe(false);
    if (!semAntecedencia.success) {
      expect(semAntecedencia.mensagem).toContain("antecedência");
    }

    const primeira = await service.marcar(SESSAO, {
      data: "2026-12-24",
      horario: "10:00",
      tipoConsulta: "primeira_consulta",
      local: "consultorio",
    });
    expect(primeira.success).toBe(false);
  });

  it("remarca para horário livre e volta a aguardar confirmação", async () => {
    const existente = consulta({ data: "2026-12-23", horario: "10:00" });
    const { service, notificacoes } = montar([existente]);
    const resultado = await service.remarcar(SESSAO, existente.id, {
      data: "2026-12-24",
      horario: "11:00",
    });
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.consulta).toMatchObject({
      data: "2026-12-24",
      horario: "11:00",
      status: "aguardando_confirmacao",
    });
    expect(notificacoes.criar).toHaveBeenCalledWith(
      expect.objectContaining({
        titulo: expect.stringContaining("remarcou"),
      }),
    );
  });

  it("não remarca nem cancela dentro do prazo, e orienta falar com ela", async () => {
    const perto = consulta({ data: "2026-12-22", horario: "08:00" });
    const { service } = montar([perto]);
    const remarcar = await service.remarcar(SESSAO, perto.id, {
      data: "2026-12-24",
      horario: "11:00",
    });
    expect(remarcar.success).toBe(false);
    if (!remarcar.success) {
      expect(remarcar.mensagem).toContain("menos de 24 horas");
      expect(remarcar.mensagem).toContain("Fale com sua nutricionista");
    }
    const cancelar = await service.cancelar(SESSAO, perto.id);
    expect(cancelar.success).toBe(false);
    expect(perto.status).toBe("confirmada");
  });

  it("cancela consulta futura fora do prazo e avisa a nutricionista", async () => {
    const existente = consulta({ data: "2026-12-23", horario: "10:00" });
    const { service, notificacoes, audit } = montar([existente]);
    const resultado = await service.cancelar(SESSAO, existente.id);
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.consulta.status).toBe("cancelada");
    expect(notificacoes.criar).toHaveBeenCalledWith(
      expect.objectContaining({
        titulo: expect.stringContaining("cancelou"),
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ acao: "CONSULTA_ATUALIZADA" }),
    );
    // Cancelar de novo explica, sem erro cru.
    const deNovo = await service.cancelar(SESSAO, existente.id);
    expect(deNovo.success).toBe(false);
    if (!deNovo.success) expect(deNovo.mensagem).toContain("já está cancelada");
  });

  it("consulta de outro paciente não existe para este paciente", async () => {
    const deOutro = consulta({ pacienteId: OUTRO_PACIENTE });
    const { service } = montar([deOutro]);
    expect(await service.cancelar(SESSAO, deOutro.id)).toMatchObject({
      success: false,
      reason: "CONSULTA_PACIENTE_NOT_FOUND",
    });
    expect(
      await service.remarcar(SESSAO, deOutro.id, {
        data: "2026-12-24",
        horario: "11:00",
      }),
    ).toMatchObject({ success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" });
    expect(deOutro.status).toBe("confirmada");
  });

  it("sem sessão válida não lista nem marca", async () => {
    const { service } = montar();
    expect(await service.listar("outra-sessao")).toMatchObject({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });
});

describe("consultas configuráveis pela nutricionista (fechamento)", () => {
  it("antecedência de 48h e horizonte de 7 dias valem em regras, horários, marcar e remarcar", async () => {
    const existente = consulta({ data: "2026-12-28", horario: "10:00" });
    const { service } = montar([existente], {
      antecedenciaMarcacaoPacienteHoras: 48,
      horizonteMarcacaoPacienteDias: 7,
    });

    const lista = await service.listar(SESSAO);
    expect(lista.success).toBe(true);
    if (!lista.success) return;
    expect(lista.data.regras).toMatchObject({
      antecedenciaMinimaHoras: 48,
      horizonteDias: 7,
    });

    // Agora seg 21/12 09:00 + 48h = qua 23/12 09:00: terça não
    // oferece nada e quarta só a partir das 09:00.
    const terca = await service.horarios(SESSAO, { data: "2026-12-22" });
    expect(terca.success && terca.data.horarios).toEqual([]);
    const quarta = await service.horarios(SESSAO, { data: "2026-12-23" });
    expect(quarta.success && quarta.data.horarios[0]).toBe("09:00");

    const cedo = await service.marcar(SESSAO, {
      data: "2026-12-23",
      horario: "08:00",
      tipoConsulta: "consulta_de_retorno",
      local: "consultorio",
    });
    expect(cedo.success).toBe(false);
    if (!cedo.success) expect(cedo.mensagem).toContain("48 horas");

    // Horizonte de 7 dias: 28/12 é o último dia, 29/12 recusa.
    const longe = await service.marcar(SESSAO, {
      data: "2026-12-29",
      horario: "10:00",
      tipoConsulta: "consulta_de_retorno",
      local: "consultorio",
    });
    expect(longe.success).toBe(false);
    if (!longe.success) expect(longe.mensagem).toContain("até 7 dias");

    // Remarcar confere a antecedência no horário novo.
    const remarcarCedo = await service.remarcar(SESSAO, existente.id, {
      data: "2026-12-23",
      horario: "08:00",
    });
    expect(remarcarCedo.success).toBe(false);
    const remarcarOk = await service.remarcar(SESSAO, existente.id, {
      data: "2026-12-24",
      horario: "10:00",
    });
    expect(remarcarOk.success).toBe(true);
  });

  it("antecedência 0 permite o próximo horário livre e recusa o que já passou", async () => {
    const { service } = montar([], {
      antecedenciaMarcacaoPacienteHoras: 0,
      horizonteMarcacaoPacienteDias: 180,
    });
    const hoje = await service.horarios(SESSAO, { data: "2026-12-21" });
    expect(hoje.success && hoje.data.horarios[0]).toBe("09:00");

    const agora = await service.marcar(SESSAO, {
      data: "2026-12-21",
      horario: "09:00",
      tipoConsulta: "consulta_de_retorno",
      local: "online",
    });
    expect(agora.success).toBe(true);

    const passado = await service.marcar(SESSAO, {
      data: "2026-12-21",
      horario: "08:00",
      tipoConsulta: "consulta_de_retorno",
      local: "online",
    });
    expect(passado.success).toBe(false);
    if (!passado.success) expect(passado.mensagem).toContain("já passou");
  });

  it("cancelar segue o prazo de cancelamento, não a antecedência de marcação", async () => {
    // Consulta em 30h: dentro das 72h de antecedência para marcar,
    // fora das 24h do prazo de cancelar — cancela normalmente.
    const existente = consulta({ data: "2026-12-22", horario: "15:00" });
    const { service } = montar([existente], {
      antecedenciaMarcacaoPacienteHoras: 72,
      avisoCancelamentoHoras: 24,
    });
    const lista = await service.listar(SESSAO);
    expect(lista.success).toBe(true);
    if (!lista.success) return;
    expect(lista.data.proximas[0]).toMatchObject({
      podeCancelar: true,
      podeRemarcar: true,
    });
    const cancelar = await service.cancelar(SESSAO, existente.id);
    expect(cancelar.success).toBe(true);
    expect(existente.status).toBe("cancelada");
  });
});
