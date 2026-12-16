'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  STATUS_AGENDAMENTO_LABELS,
  hojeNoFuso,
  horaNoFuso,
  type AppointmentRecord,
} from '@salgaapp/shared';
import { getInitials } from '../../utils/name';
import { diaSemanaLongo } from '../../utils/date';

/**
 * Trilha do dia (topo da Agenda): uma linha horizontal dividida em
 * partes iguais, uma por agendamento do dia selecionado, em ordem de
 * horário. Abaixo de cada parte, centralizados: avatar com as iniciais,
 * nome do paciente e status.
 *
 * Regra de cores (ver `estadosDaTrilha`):
 * - verde: atendimento concluído (em qualquer dia) ou pendente
 *   (confirmada/aguardando confirmação) cujo horário já passou;
 * - amarelo: o atendimento atual (agora dentro do horário dele) ou,
 *   não havendo um atual, o próximo pendente do dia;
 * - cinza: os pendentes seguintes e também falta/cancelada — encerrados
 *   sem atendimento, nunca viram verde nem consomem o amarelo.
 *
 * "Hoje/agora" seguem o fuso das Configurações (hojeNoFuso/horaNoFuso,
 * o mesmo padrão do Financeiro), não o fuso do navegador.
 */

export type EstadoTrilha = 'verde' | 'amarelo' | 'cinza';

const minutos = (horario: string) => {
  const [horas, mins] = horario.split(':').map(Number);
  // horaNoFuso pode devolver "24:00" à meia-noite em alguns motores.
  return ((horas ?? 0) % 24) * 60 + (mins ?? 0);
};

const ehPendente = (appointment: AppointmentRecord) =>
  appointment.status === 'confirmada' ||
  appointment.status === 'aguardando_confirmacao';

/**
 * Estado de cada agendamento da trilha, na mesma ordem da lista
 * (que deve vir ordenada por horário).
 *
 * - Dia passado selecionado: pendentes ficam verdes (horário já
 *   passou), concluída verde, falta/cancelada cinza; nenhum amarelo.
 * - Dia futuro selecionado: a primeira pendente é o "próximo" do dia
 *   (amarelo), as seguintes cinza; concluída verde mesmo no futuro
 *   (marcada antes da hora); falta/cancelada cinza.
 * - Hoje: pendente com fim (início + duração) até agora é verde;
 *   pendente acontecendo agora (início <= agora < fim) é amarelo —
 *   se houver sobreposição, todos os atuais ficam amarelos; não
 *   havendo atual, só a primeira pendente futura é amarela e as
 *   demais cinza.
 */
export function estadosDaTrilha(
  appointments: AppointmentRecord[],
  selectedDate: string,
  hoje: string,
  horaAtual: string,
): EstadoTrilha[] {
  const agora = minutos(horaAtual);
  const temAtual =
    selectedDate === hoje &&
    appointments.some(
      (appointment) =>
        ehPendente(appointment) &&
        minutos(appointment.horario) <= agora &&
        agora < minutos(appointment.horario) + appointment.duracao,
    );
  let amareloUsado = temAtual;

  return appointments.map((appointment) => {
    if (appointment.status === 'concluida') return 'verde';
    if (!ehPendente(appointment)) return 'cinza'; // falta ou cancelada
    if (selectedDate < hoje) return 'verde';
    if (selectedDate > hoje) {
      if (!amareloUsado) {
        amareloUsado = true;
        return 'amarelo';
      }
      return 'cinza';
    }
    const inicio = minutos(appointment.horario);
    const fim = inicio + appointment.duracao;
    if (fim <= agora) return 'verde';
    if (inicio <= agora) return 'amarelo'; // acontecendo agora
    if (!amareloUsado) {
      amareloUsado = true;
      return 'amarelo'; // próximo do dia
    }
    return 'cinza';
  });
}

const CORES: Record<
  EstadoTrilha,
  { barra: string; avatar: string; nome: string; status: string; descricao: string }
> = {
  verde: {
    barra: 'bg-[var(--green)]',
    avatar: 'bg-[var(--green-soft)] text-[var(--green-text)]',
    nome: 'text-[var(--ink)]',
    status: 'text-[var(--green-text)]',
    descricao: 'feito ou horário já passado',
  },
  amarelo: {
    barra: 'bg-[var(--amber)]',
    avatar: 'bg-[var(--amber-soft)] text-[var(--amber-text)]',
    nome: 'text-[var(--ink)]',
    status: 'text-[var(--amber-text)]',
    descricao: 'atual ou próximo, pede atenção',
  },
  cinza: {
    barra: 'bg-[var(--line)]',
    avatar: 'bg-[var(--panel-soft)] text-[var(--muted)]',
    nome: 'text-[var(--muted)]',
    status: 'text-[var(--muted)]',
    descricao: 'seguinte, falta ou cancelada',
  },
};

const rotuloData = (date: string) =>
  new Date(`${date}T12:00:00`)
    .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
    .replace(' de ', ' ')
    .replace('.', '');

type TrilhaDiaProps = {
  /** Agendamentos do dia selecionado (já com os filtros da página). */
  appointments: AppointmentRecord[];
  selectedDate: string;
  /** Fuso das Configurações; sem ele, o padrão do sistema. */
  timezone?: string;
  /** Filtros ativos mudam o texto do estado vazio. */
  hasFilters?: boolean;
  onSelectAppointment: (appointment: AppointmentRecord) => void;
  /** Só para testes: fixa o "agora" em vez de usar o relógio. */
  agora?: Date;
};

export function TrilhaDia({
  appointments,
  selectedDate,
  timezone = DEFAULT_SETTINGS.timezone,
  hasFilters = false,
  onSelectAppointment,
  agora: agoraFixo,
}: TrilhaDiaProps) {
  const [agora, setAgora] = useState(() => agoraFixo ?? new Date());

  // A trilha acompanha o relógio com a página aberta: o amarelo anda
  // sozinho quando um atendimento termina e o próximo se aproxima.
  useEffect(() => {
    if (agoraFixo) return;
    const timer = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [agoraFixo]);

  const ordenados = useMemo(
    () =>
      [...appointments].sort((a, b) => a.horario.localeCompare(b.horario)),
    [appointments],
  );
  const estados = estadosDaTrilha(
    ordenados,
    selectedDate,
    hojeNoFuso(timezone, agora),
    horaNoFuso(timezone, agora),
  );

  return (
    <section
      aria-label="Trilha do dia"
      className="panel mb-5 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title text-[var(--ink)]">Trilha do dia</h2>
          <p className="section-subtitle">
            {diaSemanaLongo(selectedDate)}, {rotuloData(selectedDate)} ·{' '}
            {ordenados.length}{' '}
            {ordenados.length === 1 ? 'agendamento' : 'agendamentos'}
            {hasFilters ? ' com os filtros atuais' : ''}
          </p>
        </div>
        <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--muted)] md:flex">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-[var(--green)]" />
            Feito ou passado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-[var(--amber)]" />
            Atual ou próximo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-4 rounded-full bg-[var(--line)]" />
            Seguinte, falta ou cancelada
          </span>
        </div>
      </div>

      {ordenados.length === 0 ? (
        <div className="mt-4">
          <div className="h-1.5 w-full rounded-full bg-[var(--line)]" />
          <p className="mt-3 text-center text-[12px] text-[var(--muted)]">
            Nenhum agendamento neste dia
            {hasFilters ? ' com os filtros atuais' : ''}.
          </p>
        </div>
      ) : (
        // Partes iguais ocupando a largura toda; com muitos
        // agendamentos (ou tela estreita) cada parte mantém uma
        // largura mínima legível e a trilha rola na horizontal, em
        // vez de espremer nome/status ou quebrar o layout.
        <div className="mt-4 flex gap-1 overflow-x-auto pb-1">
          {ordenados.map((appointment, index) => {
            const estado = estados[index]!;
            const cor = CORES[estado];
            const status = STATUS_AGENDAMENTO_LABELS[appointment.status];
            return (
              <button
                key={appointment.id}
                type="button"
                data-estado={estado}
                aria-label={`${appointment.pacienteNome}, ${appointment.horario}, ${status} — ${cor.descricao}`}
                title={`${appointment.pacienteNome} · ${appointment.horario} · ${status}`}
                onClick={() => onSelectAppointment(appointment)}
                className="min-w-[96px] flex-1 basis-0 rounded-lg px-1 pb-2 pt-1 text-center transition hover:bg-[var(--panel-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--line-strong)]"
              >
                <span className={`block h-1.5 w-full rounded-full ${cor.barra}`} />
                <span
                  aria-hidden="true"
                  className={`mx-auto mt-3 grid h-9 w-9 place-items-center rounded-xl text-[11px] font-bold ${cor.avatar}`}
                >
                  {getInitials(appointment.pacienteNome)}
                </span>
                <span
                  className={`mt-2 block truncate text-[12px] font-semibold ${cor.nome}`}
                >
                  {appointment.pacienteNome}
                </span>
                <span className={`mt-0.5 block truncate text-[11px] ${cor.status}`}>
                  {status}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
