import {
  calcularTaxa,
  calcularTaxaOcupacao,
  diasDeAtendimentoNoPeriodo,
  diasEntre,
  hojeNoFuso,
  mesesNoPeriodo,
  minutosExpedientePorDia,
} from "@salgaapp/shared";
import type {
  FormaPagamento,
  PacienteEmRisco,
  RelatorioOverviewResult,
  VisaoGeralRelatorio,
} from "@salgaapp/shared";
import { DEFAULT_SETTINGS } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type { ReportRepository } from "../repositories/reportRepository.js";

type ReportServiceDependencies = {
  sessions: SessionRepository;
  appointments: AppointmentRepository;
  lancamentos: FinanceRepository;
  settings: SettingsRepository;
  reports: ReportRepository;
};

const arredondar = (valor: number) => Math.round(valor * 100) / 100;

export function createReportService({
  sessions,
  appointments,
  lancamentos,
  settings,
  reports,
}: ReportServiceDependencies) {
  return {
    async overview(
      sessionId: string,
      inicio: string,
      fim: string,
    ): Promise<RelatorioOverviewResult> {
      const ownerId = await sessions.findSessionOwner(sessionId);
      if (!ownerId) return UNAUTHORIZED;

      const config = await settings
        .findSettings(ownerId)
        .catch(() => null);
      const timezone = config?.timezone ?? DEFAULT_SETTINGS.timezone;
      const hoje = hojeNoFuso(timezone);
      const intervaloRetornoDias =
        config?.intervaloRetornoPadraoDias ??
        DEFAULT_SETTINGS.intervaloRetornoPadraoDias;

      const [
        agendamentos,
        concluidosAntes,
        entradas,
        pacientesAtivos,
        atividade,
      ] = await Promise.all([
        appointments.listAppointments(ownerId, { from: inicio, to: fim }),
        reports.findCompletedPatientIdsBefore(ownerId, inicio),
        lancamentos.listLancamentos(ownerId, { inicio, fim }, hoje),
        reports.listActivePatients(ownerId),
        reports.findPatientActivity(ownerId, hoje),
      ]);

      // ---------- Consultório ----------

      const concluidas = agendamentos.filter(
        (item) => item.status === "concluida",
      );
      const consultasRealizadas = concluidas.length;
      const faltas = agendamentos.filter(
        (item) => item.status === "falta",
      ).length;
      const cancelamentos = agendamentos.filter(
        (item) => item.status === "cancelada",
      ).length;
      const agendadas = agendamentos.filter(
        (item) => item.status !== "cancelada",
      ).length;
      const retornos = concluidas.filter(
        (item) => item.tipoConsulta === "consulta_de_retorno",
      ).length;

      const pacientesNovos = new Set(
        concluidas
          .map((item) => item.pacienteId)
          .filter((id): id is string => id !== null)
          .filter((id) => !concluidosAntes.has(id)),
      );

      const minutosOcupados = agendamentos
        .filter((item) => item.status !== "cancelada")
        .reduce((total, item) => total + item.duracao, 0);
      const minutosCapacidade =
        diasDeAtendimentoNoPeriodo(
          inicio,
          fim,
          config?.diasAtendimento ?? DEFAULT_SETTINGS.diasAtendimento,
        ) *
        minutosExpedientePorDia(
          config?.horaInicioExpediente ??
            DEFAULT_SETTINGS.horaInicioExpediente,
          config?.horaFimExpediente ?? DEFAULT_SETTINGS.horaFimExpediente,
        );

      // ---------- Financeiro (reaproveita os lançamentos) ----------

      const receitasPagas = entradas.filter(
        (row) => row.tipo === "receita" && row.status === "pago",
      );
      const receitaPaga = arredondar(
        receitasPagas.reduce((total, row) => total + row.valor, 0),
      );

      const receitaPorMes = mesesNoPeriodo(inicio, fim).map((mes) => ({
        mes,
        receita: arredondar(
          receitasPagas
            .filter((row) => row.data.slice(0, 7) === mes)
            .reduce((total, row) => total + row.valor, 0),
        ),
      }));

      const porForma = new Map<FormaPagamento | null, number>();
      for (const row of receitasPagas) {
        porForma.set(
          row.formaPagamento,
          arredondar((porForma.get(row.formaPagamento) ?? 0) + row.valor),
        );
      }
      const receitaPorFormaPagamento = [...porForma.entries()]
        .map(([formaPagamento, total]) => ({ formaPagamento, total }))
        .sort((a, b) => b.total - a.total);

      const receitaConsultasPagas = arredondar(
        receitasPagas
          .filter((row) => row.agendamentoId !== null)
          .reduce((total, row) => total + row.valor, 0),
      );
      const ticketMedioConsulta =
        consultasRealizadas > 0
          ? arredondar(receitaConsultasPagas / consultasRealizadas)
          : null;

      const aReceberRows = entradas.filter(
        (row) =>
          row.tipo === "receita" &&
          (row.status === "pendente" || row.status === "vencido"),
      );
      const vencidoRows = entradas.filter(
        (row) => row.tipo === "receita" && row.status === "vencido",
      );

      // ---------- Pacientes em risco ----------
      //
      // Em risco: paciente ativo sem retorno agendado E (nunca atendido OU
      // última consulta concluída há mais dias que o intervalo padrão de
      // retorno das Configurações). O limite usa a configuração do próprio
      // consultório, não um número fixo.

      const emRisco: PacienteEmRisco[] = [];
      for (const paciente of pacientesAtivos) {
        const info = atividade.get(paciente.id);
        const ultimaConsulta = info?.ultimaConcluida ?? null;
        const diasSemConsulta =
          ultimaConsulta === null ? null : diasEntre(ultimaConsulta, hoje);
        const semRetornoAgendado = !info?.proximoAgendamento;
        const retornoAtrasado =
          ultimaConsulta === null ||
          (diasSemConsulta ?? 0) > intervaloRetornoDias;
        if (!semRetornoAgendado || !retornoAtrasado) continue;
        emRisco.push({
          id: paciente.id,
          nome: paciente.nome,
          contato: paciente.contato,
          ultimaConsulta,
          diasSemConsulta,
          motivo:
            ultimaConsulta === null ? "nunca_atendido" : "sem_retorno",
        });
      }
      emRisco.sort((a, b) => {
        if (a.diasSemConsulta === null && b.diasSemConsulta === null) return 0;
        if (a.diasSemConsulta === null) return -1;
        if (b.diasSemConsulta === null) return 1;
        return b.diasSemConsulta - a.diasSemConsulta;
      });

      const data: VisaoGeralRelatorio = {
        inicio,
        fim,
        consultorio: {
          consultasRealizadas,
          novosPacientes: pacientesNovos.size,
          retornos,
          taxaRetorno: calcularTaxa(retornos, consultasRealizadas),
          taxaOcupacao: calcularTaxaOcupacao(
            minutosOcupados,
            minutosCapacidade,
          ),
          taxaComparecimento: calcularTaxa(consultasRealizadas, agendadas),
          faltas,
          cancelamentos,
        },
        receitaPorMes,
        financeiro: {
          receitaPaga,
          receitaPorFormaPagamento,
          ticketMedioConsulta,
          aReceber: arredondar(
            aReceberRows.reduce((total, row) => total + row.valor, 0),
          ),
          aReceberQuantidade: aReceberRows.length,
          vencido: arredondar(
            vencidoRows.reduce((total, row) => total + row.valor, 0),
          ),
          vencidoQuantidade: vencidoRows.length,
        },
        pacientesEmRisco: emRisco,
      };

      return { success: true, data };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;

const UNAUTHORIZED = { success: false, reason: "UNAUTHORIZED" } as const;
