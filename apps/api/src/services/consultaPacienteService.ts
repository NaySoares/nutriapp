import {
  DEFAULT_SETTINGS,
  LOCAIS_CONSULTA_PACIENTE,
  LOCAIS_LABELS,
  TIPOS_CONSULTA_LABELS,
  TIPOS_CONSULTA_PACIENTE,
  UPCOMING_STATUSES,
  hojeNoFuso,
  horaNoFuso,
  horariosLivresDoDia,
  type AppointmentRecord,
  type ConsultaPaciente,
  type ConsultaPacienteResponse,
  type ConsultasPacienteResponse,
  type HorariosConsultaPacienteQuery,
  type HorariosConsultaPacienteResponse,
  type MarcarConsultaPacienteInput,
  type RegrasConsultaPaciente,
  type RemarcarConsultaPacienteInput,
  type Settings,
  type TipoConsultaPaciente,
} from "@salgaapp/shared";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type {
  ContaPacienteComVinculo,
  ContaPacienteRepository,
} from "../repositories/contaPacienteRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import { formatarDataBR } from "./auditDetails.js";
import type { AuditRecorder } from "./auditService.js";
import type { NotificationCreator } from "./notificationService.js";

/**
 * Consultas do paciente no aplicativo (pacote 8 — ver
 * docs/decisoes.md e os contratos em
 * packages/shared/src/domain/consultas-paciente).
 *
 * Reaproveita a agenda existente: mesmo `agendamentos`, mesmo
 * expediente/intervalo/duração/prazo das Configurações da
 * nutricionista vinculada e mesmo critério de horário livre das
 * sugestões da agenda. A consulta marcada aqui nasce
 * `aguardando_confirmacao` (status inicial da agenda) e ela confirma
 * na tela dela; remarcar volta para aguardando confirmação.
 *
 * Permissões: o paciente só enxerga e mexe nas próprias consultas
 * (sessão Bearer dele, atrás do guard do paciente). Marcar nova e
 * remarcar passam ainda pelo guard de permissão
 * (`marcarConsulta`): atendimento pausado pausa as duas, mantém as
 * já marcadas e o histórico, e cancelar continua permitido — por
 * isso listar e cancelar não ligam esse guard.
 *
 * Cada marcação/remarcação/cancelamento avisa a nutricionista no
 * sino (best-effort, como os outros eventos) e registra auditoria.
 *
 * Antecedência e horizonte de marcação são das Configurações dela
 * (fechamento do aplicativo, 2026-12-19; padrões 2h e 60 dias) e
 * valem para marcar e para o horário novo ao remarcar. Cancelar
 * continua só com o prazo de cancelamento dela
 * (`avisoCancelamentoHoras`): são regras distintas — ela pode pedir
 * 72h para marcar e ainda aceitar cancelar até 24h antes.
 */

export type ConsultaPacienteResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "CONSULTA_PACIENTE_NOT_FOUND"
        | "SCHEDULE_CONFLICT"
        | "INVALID_INPUT";
      mensagem?: string;
    };

type Dependencies = {
  contasPaciente: Pick<ContaPacienteRepository, "findSessaoValidaById">;
  appointments: Pick<
    AppointmentRepository,
    | "listByPatient"
    | "listAppointments"
    | "findAppointment"
    | "createAppointment"
    | "updateAppointment"
  >;
  settings: Pick<SettingsRepository, "findSettings">;
  audit?: AuditRecorder;
  notificacoes?: NotificationCreator;
  agora?: () => Date;
};

const LIMITE_HISTORICO = 50;

function paraMinutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function formatarHorario(minutos: number): string {
  const hora = Math.floor(minutos / 60);
  const minuto = minutos % 60;
  return `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
}

/** Minutos entre dois instantes locais ingênuos (data + HH:mm). */
function minutosEntre(
  de: { data: string; horario: string },
  ate: { data: string; horario: string },
): number {
  const instante = ({ data, horario }: { data: string; horario: string }) => {
    const [ano, mes, dia] = data.split("-").map(Number);
    return Date.UTC(ano!, mes! - 1, dia!) / 60_000 + paraMinutos(horario);
  };
  return instante(ate) - instante(de);
}

function somarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  return new Date(Date.UTC(ano!, mes! - 1, dia! + dias))
    .toISOString()
    .slice(0, 10);
}

export function createConsultaPacienteService({
  contasPaciente,
  appointments,
  settings,
  audit,
  notificacoes,
  agora = () => new Date(),
}: Dependencies) {
  async function vinculo(sessionId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessionId);
    if (!sessao) return null;
    const conta = sessao.contaPaciente;
    const config =
      (await settings
        .findSettings(conta.paciente.nutricionistaId)
        .catch(() => null)) ?? DEFAULT_SETTINGS;
    const instante = agora();
    return {
      conta,
      config,
      hoje: hojeNoFuso(config.timezone, instante),
      horaAtual: horaNoFuso(config.timezone, instante),
    };
  }

  type Vinculo = NonNullable<Awaited<ReturnType<typeof vinculo>>>;

  function dentroDoPrazo(
    vinculoAtual: Vinculo,
    consulta: Pick<AppointmentRecord, "data" | "horario" | "status">,
  ): boolean {
    if (!(UPCOMING_STATUSES as readonly string[]).includes(consulta.status)) {
      return false;
    }
    const minutosAte = minutosEntre(
      { data: vinculoAtual.hoje, horario: vinculoAtual.horaAtual },
      consulta,
    );
    if (minutosAte <= 0) return false;
    const prazo = vinculoAtual.config.avisoCancelamentoHoras;
    return prazo <= 0 || minutosAte >= prazo * 60;
  }

  function paraPaciente(
    vinculoAtual: Vinculo,
    consulta: AppointmentRecord,
  ): ConsultaPaciente {
    const pode = dentroDoPrazo(vinculoAtual, consulta);
    return {
      id: consulta.id,
      data: consulta.data,
      horario: consulta.horario,
      duracaoMin: consulta.duracao,
      tipoConsulta: consulta.tipoConsulta,
      local: consulta.local,
      status: consulta.status,
      podeCancelar: pode,
      podeRemarcar: pode,
    };
  }

  function tiposDisponiveis(
    consultas: AppointmentRecord[],
  ): TipoConsultaPaciente[] {
    const jaTeveConsulta = consultas.some(
      (consulta) =>
        consulta.status === "concluida" || consulta.status === "falta",
    );
    return TIPOS_CONSULTA_PACIENTE.filter(
      (tipo) => !jaTeveConsulta || tipo !== "primeira_consulta",
    );
  }

  function regras(
    config: Settings,
    consultas: AppointmentRecord[],
  ): RegrasConsultaPaciente {
    return {
      avisoCancelamentoHoras: config.avisoCancelamentoHoras,
      antecedenciaMinimaHoras: config.antecedenciaMarcacaoPacienteHoras,
      horizonteDias: config.horizonteMarcacaoPacienteDias,
      duracaoMin: config.duracaoConsultaPadraoMin,
      diasAtendimento: config.diasAtendimento,
      horaInicioExpediente: config.horaInicioExpediente,
      horaFimExpediente: config.horaFimExpediente,
      lembreteAntecedenciaHoras: config.lembretes.consulta.ativo
        ? config.lembretes.consulta.antecedenciaHoras
        : null,
      tiposDisponiveis: tiposDisponiveis(consultas),
      locaisDisponiveis: [...LOCAIS_CONSULTA_PACIENTE],
    };
  }

  /**
   * Horários livres de um dia, já com a antecedência mínima dela.
   * Com antecedência maior que o resto do dia (até 72h), o corte cai
   * num dia seguinte: dias antes do corte voltam sem horário nenhum
   * e o dia do corte só oferece inícios a partir dele — a lista nunca
   * oferece um horário que a marcação recusaria. `excluirId` tira a
   * própria consulta da ocupação ao remarcar. Data fora do horizonte
   * devolve o motivo.
   */
  async function horariosDoDia(
    vinculoAtual: Vinculo,
    data: string,
    excluirId?: string,
  ): Promise<
    | { success: true; diaAtendimento: boolean; horarios: string[] }
    | { success: false; mensagem: string }
  > {
    if (data < vinculoAtual.hoje) {
      return {
        success: false,
        mensagem: "Esse dia já passou. Escolha um dia a partir de hoje.",
      };
    }
    const horizonte = vinculoAtual.config.horizonteMarcacaoPacienteDias;
    if (data > somarDias(vinculoAtual.hoje, horizonte)) {
      return {
        success: false,
        mensagem: `Você pode marcar com até ${horizonte} dias de antecedência. Escolha um dia mais perto.`,
      };
    }
    const doDia = await appointments.listAppointments(
      vinculoAtual.conta.paciente.nutricionistaId,
      { from: data, to: data },
    );
    const minutosDoCorte =
      paraMinutos(vinculoAtual.horaAtual) +
      vinculoAtual.config.antecedenciaMarcacaoPacienteHoras * 60;
    const dataDoCorte = somarDias(
      vinculoAtual.hoje,
      Math.floor(minutosDoCorte / 1440),
    );
    if (data < dataDoCorte) {
      const resultado = horariosLivresDoDia({
        data,
        duracaoMin: vinculoAtual.config.duracaoConsultaPadraoMin,
        expediente: vinculoAtual.config,
        agendamentos: [],
        // Corte depois do fim do expediente: nenhum início passa.
        aPartirDeHorario: "23:59",
      });
      return { success: true, diaAtendimento: resultado.diaAtendimento, horarios: [] };
    }
    const aPartirDeHorario =
      data === dataDoCorte
        ? formatarHorario(minutosDoCorte % 1440)
        : undefined;
    const resultado = horariosLivresDoDia({
      data,
      duracaoMin: vinculoAtual.config.duracaoConsultaPadraoMin,
      expediente: vinculoAtual.config,
      agendamentos: doDia.filter((consulta) => consulta.id !== excluirId),
      aPartirDeHorario,
    });
    return { success: true, ...resultado };
  }

  /** O horário pedido está livre e dentro das regras? */
  async function validarHorario(
    vinculoAtual: Vinculo,
    data: string,
    horario: string,
    excluirId?: string,
  ): Promise<
    | { success: true }
    | { success: false; reason: "SCHEDULE_CONFLICT" | "INVALID_INPUT"; mensagem: string }
  > {
    const minutosAte = minutosEntre(
      { data: vinculoAtual.hoje, horario: vinculoAtual.horaAtual },
      { data, horario },
    );
    const antecedencia =
      vinculoAtual.config.antecedenciaMarcacaoPacienteHoras;
    if (minutosAte < 0) {
      return {
        success: false,
        reason: "INVALID_INPUT",
        mensagem:
          "Esse horário já passou. Escolha um horário a partir de agora.",
      };
    }
    if (minutosAte < antecedencia * 60) {
      return {
        success: false,
        reason: "INVALID_INPUT",
        mensagem: `Marque com pelo menos ${antecedencia} ${antecedencia === 1 ? "hora" : "horas"} de antecedência, para sua nutricionista conseguir se preparar. Escolha um horário mais tarde.`,
      };
    }
    const livres = await horariosDoDia(vinculoAtual, data, excluirId);
    if (!livres.success) {
      return { success: false, reason: "INVALID_INPUT", mensagem: livres.mensagem };
    }
    if (!livres.diaAtendimento) {
      return {
        success: false,
        reason: "INVALID_INPUT",
        mensagem:
          "Sua nutricionista não atende nesse dia da semana. Escolha outro dia.",
      };
    }
    if (!livres.horarios.includes(horario)) {
      return {
        success: false,
        reason: "SCHEDULE_CONFLICT",
        mensagem:
          "Esse horário não está mais livre. Escolha outro horário da lista.",
      };
    }
    return { success: true };
  }

  async function consultaDoPaciente(
    vinculoAtual: Vinculo,
    consultaId: string,
  ): Promise<AppointmentRecord | null> {
    const consulta = await appointments.findAppointment(
      vinculoAtual.conta.paciente.nutricionistaId,
      consultaId,
    );
    // Consulta de outro paciente (ou sem paciente) não existe para
    // este paciente: mesmo 404 de uma consulta inexistente.
    if (!consulta || consulta.pacienteId !== vinculoAtual.conta.paciente.id) {
      return null;
    }
    return consulta;
  }

  function mensagemPrazo(config: Settings, acao: "cancelar" | "remarcar") {
    const prazo = config.avisoCancelamentoHoras;
    return `Faltam menos de ${prazo} ${prazo === 1 ? "hora" : "horas"} para a consulta, então não dá mais para ${acao} pelo aplicativo. Fale com sua nutricionista pelo canal que vocês já usam — ela te ajuda.`;
  }

  async function avisarNutricionista(
    conta: ContaPacienteComVinculo,
    consulta: AppointmentRecord,
    evento: "marcada" | "remarcada" | "cancelada",
  ) {
    const titulos = {
      marcada: `Nova consulta de ${consulta.pacienteNome} pelo aplicativo`,
      remarcada: `${consulta.pacienteNome} remarcou a consulta pelo aplicativo`,
      cancelada: `${consulta.pacienteNome} cancelou a consulta pelo aplicativo`,
    } as const;
    await notificacoes?.criar({
      nutricionistaId: conta.paciente.nutricionistaId,
      tipo: "consulta",
      titulo: titulos[evento],
      mensagem: `${TIPOS_CONSULTA_LABELS[consulta.tipoConsulta]} em ${formatarDataBR(consulta.data)} às ${consulta.horario} (${LOCAIS_LABELS[consulta.local]}).`,
      link: "/app/agenda",
      agendamentoId: consulta.id,
      pacienteId: consulta.pacienteId,
      chave: `consulta-app:${consulta.id}:${evento}:${consulta.data}:${consulta.horario}`,
    });
  }

  async function registrarAuditoria(
    conta: ContaPacienteComVinculo,
    consulta: AppointmentRecord,
    acao: string,
    detalhe: string,
  ) {
    await audit?.record({
      nutricionistaId: conta.paciente.nutricionistaId,
      acao,
      entidade: "consulta",
      entidadeId: consulta.id,
      detalhes: `${consulta.pacienteNome} — ${formatarDataBR(consulta.data)} às ${consulta.horario} (${TIPOS_CONSULTA_LABELS[consulta.tipoConsulta]}) — ${detalhe} pelo paciente no aplicativo`,
    });
  }

  return {
    async listar(
      sessionId: string,
    ): Promise<ConsultaPacienteResult<ConsultasPacienteResponse>> {
      const vinculoAtual = await vinculo(sessionId);
      if (!vinculoAtual) return { success: false, reason: "UNAUTHORIZED" };
      const consultas = await appointments.listByPatient(
        vinculoAtual.conta.paciente.nutricionistaId,
        vinculoAtual.conta.paciente.id,
      );
      const proximas: ConsultaPaciente[] = [];
      const historico: ConsultaPaciente[] = [];
      for (const consulta of consultas) {
        const futura =
          (UPCOMING_STATUSES as readonly string[]).includes(consulta.status) &&
          minutosEntre(
            { data: vinculoAtual.hoje, horario: vinculoAtual.horaAtual },
            consulta,
          ) > 0;
        (futura ? proximas : historico).push(
          paraPaciente(vinculoAtual, consulta),
        );
      }
      historico.reverse();
      return {
        success: true,
        data: {
          proximas,
          historico: historico.slice(0, LIMITE_HISTORICO),
          regras: regras(vinculoAtual.config, consultas),
        },
      };
    },

    async horarios(
      sessionId: string,
      query: HorariosConsultaPacienteQuery,
    ): Promise<ConsultaPacienteResult<HorariosConsultaPacienteResponse>> {
      const vinculoAtual = await vinculo(sessionId);
      if (!vinculoAtual) return { success: false, reason: "UNAUTHORIZED" };
      if (query.remarcandoId) {
        const consulta = await consultaDoPaciente(
          vinculoAtual,
          query.remarcandoId,
        );
        if (!consulta) {
          return { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" };
        }
      }
      const resultado = await horariosDoDia(
        vinculoAtual,
        query.data,
        query.remarcandoId,
      );
      if (!resultado.success) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: resultado.mensagem,
        };
      }
      return {
        success: true,
        data: {
          data: query.data,
          diaAtendimento: resultado.diaAtendimento,
          duracaoMin: vinculoAtual.config.duracaoConsultaPadraoMin,
          horarios: resultado.horarios,
        },
      };
    },

    async marcar(
      sessionId: string,
      input: MarcarConsultaPacienteInput,
    ): Promise<ConsultaPacienteResult<ConsultaPacienteResponse>> {
      const vinculoAtual = await vinculo(sessionId);
      if (!vinculoAtual) return { success: false, reason: "UNAUTHORIZED" };
      const { conta, config } = vinculoAtual;

      const existentes = await appointments.listByPatient(
        conta.paciente.nutricionistaId,
        conta.paciente.id,
      );
      if (!tiposDisponiveis(existentes).includes(input.tipoConsulta)) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você já é paciente dela: escolha retorno, avaliação, acompanhamento ou revisão do plano.",
        };
      }
      const horario = await validarHorario(
        vinculoAtual,
        input.data,
        input.horario,
      );
      if (!horario.success) return horario;

      const consulta = await appointments.createAppointment(
        conta.paciente.nutricionistaId,
        conta.paciente.id,
        {
          pacienteId: conta.paciente.id,
          pacienteNome: conta.paciente.nome,
          contato: conta.paciente.contato ?? conta.paciente.email ?? "",
          data: input.data,
          horario: input.horario,
          duracao: config.duracaoConsultaPadraoMin,
          atendimento: "particular",
          tipoConsulta: input.tipoConsulta,
          local: input.local,
          note: input.observacao?.trim() ? input.observacao.trim() : null,
        },
      );
      await avisarNutricionista(conta, consulta, "marcada");
      await registrarAuditoria(conta, consulta, "CONSULTA_CRIADA", "marcada");
      return {
        success: true,
        data: { consulta: paraPaciente(vinculoAtual, consulta) },
      };
    },

    async remarcar(
      sessionId: string,
      consultaId: string,
      input: RemarcarConsultaPacienteInput,
    ): Promise<ConsultaPacienteResult<ConsultaPacienteResponse>> {
      const vinculoAtual = await vinculo(sessionId);
      if (!vinculoAtual) return { success: false, reason: "UNAUTHORIZED" };
      const { conta, config } = vinculoAtual;
      const existente = await consultaDoPaciente(vinculoAtual, consultaId);
      if (!existente) {
        return { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" };
      }
      if (!dentroDoPrazo(vinculoAtual, existente)) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            existente.status === "cancelada"
              ? "Esta consulta já está cancelada. Marque uma nova quando quiser."
              : mensagemPrazo(config, "remarcar"),
        };
      }
      if (input.data === existente.data && input.horario === existente.horario) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este já é o horário da sua consulta. Escolha outro horário para remarcar.",
        };
      }
      const horario = await validarHorario(
        vinculoAtual,
        input.data,
        input.horario,
        existente.id,
      );
      if (!horario.success) return horario;

      const consulta = await appointments.updateAppointment(
        conta.paciente.nutricionistaId,
        existente.id,
        {
          data: input.data,
          horario: input.horario,
          // Mudou o horário: ela confirma de novo na agenda.
          status: "aguardando_confirmacao",
        },
      );
      if (!consulta) return { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" };
      await avisarNutricionista(conta, consulta, "remarcada");
      await registrarAuditoria(
        conta,
        consulta,
        "CONSULTA_ATUALIZADA",
        `remarcada de ${formatarDataBR(existente.data)} às ${existente.horario} para`,
      );
      return {
        success: true,
        data: { consulta: paraPaciente(vinculoAtual, consulta) },
      };
    },

    async cancelar(
      sessionId: string,
      consultaId: string,
    ): Promise<ConsultaPacienteResult<ConsultaPacienteResponse>> {
      const vinculoAtual = await vinculo(sessionId);
      if (!vinculoAtual) return { success: false, reason: "UNAUTHORIZED" };
      const { conta, config } = vinculoAtual;
      const existente = await consultaDoPaciente(vinculoAtual, consultaId);
      if (!existente) {
        return { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" };
      }
      if (!dentroDoPrazo(vinculoAtual, existente)) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            existente.status === "cancelada"
              ? "Esta consulta já está cancelada."
              : mensagemPrazo(config, "cancelar"),
        };
      }
      const consulta = await appointments.updateAppointment(
        conta.paciente.nutricionistaId,
        existente.id,
        { status: "cancelada" },
      );
      if (!consulta) return { success: false, reason: "CONSULTA_PACIENTE_NOT_FOUND" };
      await avisarNutricionista(conta, consulta, "cancelada");
      await registrarAuditoria(
        conta,
        consulta,
        "CONSULTA_ATUALIZADA",
        "cancelada",
      );
      return {
        success: true,
        data: { consulta: paraPaciente(vinculoAtual, consulta) },
      };
    },
  };
}

export type ConsultaPacienteService = ReturnType<
  typeof createConsultaPacienteService
>;
