'use client';

import { Plus } from 'lucide-react';
import { useMemo } from 'react';
import { type AppointmentRecord, STATUS_AGENDAMENTO_LABELS, TIPOS_CONSULTA_LABELS } from '@salgaapp/shared';
import { diaSemanaCurto } from '../../utils/date';
import { statusStyles, statusToColor } from './appointment-status';
import { groupByDay } from './appointments-by-day';

export type WeekCalendarItem = Pick<
  AppointmentRecord,
  'id' | 'data' | 'horario' | 'pacienteNome' | 'tipoConsulta' | 'status'
>;

type WeekCalendarProps<T extends WeekCalendarItem> = {
  weekDates: string[]; // 7 datas YYYY-MM-DD
  selectedDate: string;
  appointments: T[];
  onSelectDate: (date: string) => void;
  onSelectAppointment: (appointment: T) => void;
  /** Se omitido, os dias não mostram o botão "Adicionar". */
  onAddAppointment?: (date: string) => void;
};

function AppointmentCard({ appointment, onClick }: { appointment: WeekCalendarItem; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`appointment-card ${statusToColor(appointment.status)}`}
    >
      <div className="mb-1 text-[10px] font-bold text-[var(--ink-soft)]">{appointment.horario}</div>
      <div className="mb-2 line-clamp-2 text-[10px] font-semibold leading-[1.45] text-[var(--ink-soft)]">
        {appointment.pacienteNome}
      </div>
      <div className="mb-2 text-[9px] leading-[1.4] text-[var(--muted)]">{TIPOS_CONSULTA_LABELS[appointment.tipoConsulta]}</div>
      <span className={`appointment-status ${statusStyles[appointment.status]}`}>
        {STATUS_AGENDAMENTO_LABELS[(appointment.status)]}
      </span>
    </button>
  );
}

export function WeekCalendar<T extends WeekCalendarItem>({
  weekDates,
  selectedDate,
  appointments,
  onSelectDate,
  onSelectAppointment,
  onAddAppointment,
}: WeekCalendarProps<T>) {
  const byDay = useMemo(() => groupByDay(appointments), [appointments]);

  return (
    <div className="agenda-week-scroll">
      <div className="agenda-week-grid grid grid-cols-7 divide-x divide-[var(--line)]">
        {weekDates.map((date) => {
          const dayAppointments = byDay.get(date) ?? [];
          const isSelected = selectedDate === date;

          return (
            <div key={date} className={`min-h-[330px] ${isSelected ? 'bg-[var(--panel-soft)]' : 'bg-[var(--panel)]'}`}>
              <button
                type="button"
                onClick={() => onSelectDate(date)}
                className={`flex w-full flex-col items-center border-b px-2 py-3 transition ${
                  isSelected ? 'border-[var(--line-strong)] bg-[var(--green-soft)]' : 'border-[var(--line)] hover:bg-[var(--panel-soft)]'
                }`}
              >
                <span className={`text-[10px] font-semibold ${isSelected ? 'text-[var(--green-text)]' : 'text-[var(--muted)]'}`}>
                  {diaSemanaCurto(date)}
                </span>
                <span
                  className={`mt-1 grid h-8 w-8 place-items-center rounded-full text-[13px] font-bold ${
                    isSelected ? 'bg-[var(--green)] text-[var(--on-green)]' : 'text-[var(--ink)]'
                  }`}
                >
                  {Number(date.slice(8, 10))}
                </span>
                <span className="mt-1 text-[9px] text-[var(--muted)]">
                  {dayAppointments.length} {dayAppointments.length === 1 ? 'consulta' : 'consultas'}
                </span>
              </button>

              <div className="space-y-2 p-2">
                {dayAppointments.map((appointment) => (
                  <AppointmentCard
                    key={appointment.id}
                    appointment={appointment}
                    onClick={() => onSelectAppointment(appointment)}
                  />
                ))}
                {/* O botão aparece sempre que onAddAppointment existe,
                    com ou sem consultas no dia: antes ele só aparecia
                    nos dias vazios e não dava para agendar num dia que
                    já tinha consulta (ver docs/decisoes.md). */}
                {onAddAppointment && (
                  <button
                    type="button"
                    onClick={() => onAddAppointment(date)}
                    className="flex min-h-[66px] w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--line-strong)] hover:bg-[var(--panel-soft)] hover:text-[var(--green-text)]"
                  >
                    <Plus size={15} />
                    <span className="text-[9px]">Adicionar</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}