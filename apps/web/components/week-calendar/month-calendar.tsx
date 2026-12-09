'use client';

import { useMemo } from 'react';
import { type WeekCalendarItem } from './week-calendar';
import { groupByDay } from './appointments-by-day';

type MonthCalendarProps<T extends WeekCalendarItem> = {
  /** Semanas × 7 datas YYYY-MM-DD, da grade do mês exibido. */
  monthWeeks: string[][];
  /** Mês exibido (AAAA-MM); dias fora dele entram na grade, esmaecidos. */
  displayedMonth: string | null;
  today: string | null;
  selectedDate: string;
  /** 7 rótulos curtos dos dias da semana, na ordem do primeiro dia configurado. */
  weekdayHeaders: string[];
  /** Consultas já filtradas (busca, modalidade e status) — sem filtro de data. */
  appointments: T[];
  /** Clicar num dia leva à visão de dia daquele dia. */
  onSelectDate: (date: string) => void;
};

export function MonthCalendar<T extends WeekCalendarItem>({
  monthWeeks,
  displayedMonth,
  today,
  selectedDate,
  weekdayHeaders,
  appointments,
  onSelectDate,
}: MonthCalendarProps<T>) {
  const byDay = useMemo(() => groupByDay(appointments), [appointments]);

  // Antes da montagem a grade ainda está vazia (o "hoje" só existe no cliente).
  if (monthWeeks.length === 0) return null;

  return (
    <div className="agenda-week-scroll p-4 sm:p-5">
      <div className="grid min-w-[560px] grid-cols-7 gap-1">
        {weekdayHeaders.map((label) => (
          <div
            key={label}
            className="py-2 text-center text-[10px] font-semibold text-[var(--muted)]"
          >
            {label}
          </div>
        ))}
        {monthWeeks.flatMap((week) =>
          week.map((date) => {
            const dayAppointments = byDay.get(date) ?? [];
            const isToday = today !== null && today === date;
            const isSelected = selectedDate === date;
            const inMonth = displayedMonth !== null && date.startsWith(displayedMonth);
            const dayLabel = new Date(`${date}T12:00:00`).toLocaleDateString(
              'pt-BR',
              { day: 'numeric', month: 'long', year: 'numeric' },
            );

            return (
              <button
                key={date}
                type="button"
                onClick={() => onSelectDate(date)}
                aria-current={isToday ? 'date' : undefined}
                aria-label={`${dayLabel}, ${dayAppointments.length} ${dayAppointments.length === 1 ? 'consulta' : 'consultas'}`}
                className={`flex min-h-[84px] flex-col items-start rounded-lg border p-2 text-left transition ${
                  isSelected
                    ? 'border-[var(--line-strong)] bg-[var(--green-soft)]'
                    : 'border-[var(--line)] bg-[var(--panel)] hover:border-[var(--line-strong)] hover:bg-[var(--panel-soft)]'
                } ${inMonth ? '' : 'bg-[var(--panel-soft)]'}`}
              >
                <span
                  className={`grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold ${
                    isToday
                      ? 'bg-[var(--green)] text-[var(--on-green)]'
                      : inMonth
                        ? 'text-[var(--ink)]'
                        : 'text-[var(--muted)]'
                  }`}
                >
                  {Number(date.slice(8, 10))}
                </span>
                {dayAppointments.length > 0 && (
                  <span className="mt-auto flex items-center gap-1 text-[9px] font-semibold text-[var(--green-text)]">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--green)]" />
                    {dayAppointments.length}{' '}
                    {dayAppointments.length === 1 ? 'consulta' : 'consultas'}
                  </span>
                )}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}
