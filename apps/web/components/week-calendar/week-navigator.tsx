import { ChevronLeft, ChevronRight } from 'lucide-react';

type WeekNavigatorProps = {
  rangeLabel: string;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  /** Rótulos de acessibilidade; a agenda passa os do mês na visão de mês. */
  previousLabel?: string;
  nextLabel?: string;
};

export function WeekNavigator({ rangeLabel, onPrevious, onNext, onToday, previousLabel = 'Semana anterior', nextLabel = 'Próxima semana' }: WeekNavigatorProps) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" className="agenda-secondary" onClick={onToday}>
        Hoje
      </button>
      <div className="flex items-center rounded-lg border border-[var(--line)] bg-[var(--panel)]">
        <button
          type="button"
          aria-label={previousLabel}
          className="p-2.5 text-[var(--muted)] hover:text-[var(--green-text)]"
          onClick={onPrevious}
        >
          <ChevronLeft size={16} />
        </button>
        <span
          aria-live="polite"
          className="border-x border-[var(--line)] px-3 py-2 text-[11px] font-semibold text-[var(--ink-soft)]"
        >
          {rangeLabel}
        </span>
        <button
          type="button"
          aria-label={nextLabel}
          className="p-2.5 text-[var(--muted)] hover:text-[var(--green-text)]"
          onClick={onNext}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export function WeekNavigatorMinimal({ rangeLabel, onPrevious, onNext, onToday }: WeekNavigatorProps) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="rounded-md border border0[#e9eee9] text-[var(--muted)] p-1.5 text-[10px] font-semibold"
        onClick={onToday}
      >
        Hoje
      </button>
      <button
        className="rounded-md border border-[var(--line)] p-1.5 text-[var(--muted)]"
        aria-label="Semana anterior"
        onClick={onPrevious}
        >
        <ChevronLeft size={15} />
      </button>
      <span className="px-2 text-[10px] font-semibold text-[var(--muted)]">
        {rangeLabel}
      </span>
      <button
        className="rounded-md border border-[var(--line)] p-1.5 text-[var(--muted)]"
        aria-label="Próxima semana"
        onClick={onNext}
        >
        <ChevronRight size={15} />
      </button>
    </div>
  )
}