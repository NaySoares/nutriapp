'use client';

import { Archive } from 'lucide-react';
import type { AppointmentRecord } from '@salgaapp/shared';
import { STATUS_AGENDAMENTO_LABELS } from '@salgaapp/shared';
import { Button } from '../ui/button';
import { toExtensiveDate } from '../../utils/date';

type ArchivePatientDialogProps = {
  patientNome: string;
  /** null enquanto as consultas futuras ainda estão carregando. */
  appointments: AppointmentRecord[] | null;
  confirming: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

/**
 * Confirmação de arquivamento de paciente, no padrão do diálogo de
 * exclusão da agenda (overlay fixo, ícone vermelho, "Voltar" secundário e
 * ação destrutiva em vermelho). Lista as consultas futuras que serão
 * canceladas junto com o arquivamento, quando houver.
 */
export function ArchivePatientDialog({
  patientNome,
  appointments,
  confirming,
  onClose,
  onConfirm,
}: ArchivePatientDialogProps) {
  const futureCount = appointments?.length ?? 0;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#17251d]/35 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-patient-title"
        className="my-auto w-full max-w-[460px] rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl sm:p-6"
      >
        <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--red-soft)] text-[var(--red-text)]">
          <Archive size={19} />
        </div>
        <h2
          id="archive-patient-title"
          className="text-[16px] font-bold text-[var(--ink)]"
        >
          Arquivar {patientNome}?
        </h2>
        <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
          O paciente some da lista de pacientes ativos. O histórico
          (medições, planos e consultas passadas) é preservado e o paciente
          continua visível com o filtro de arquivados. Se o acesso ao
          aplicativo estiver liberado, ele é revogado e as sessões do
          paciente são encerradas.
        </p>
        {appointments === null ? (
          <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
            Verificando as consultas futuras…
          </p>
        ) : futureCount > 0 ? (
          <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
            <p className="text-[12px] font-semibold text-[var(--ink)]">
              {futureCount === 1
                ? '1 consulta futura será cancelada:'
                : `${futureCount} consultas futuras serão canceladas:`}
            </p>
            <ul className="mt-2 space-y-1">
              {appointments.map((appointment) => (
                <li
                  key={appointment.id}
                  className="text-[11px] leading-5 text-[var(--ink-soft)]"
                >
                  {toExtensiveDate(appointment.data)} às {appointment.horario}
                  {' · '}
                  {STATUS_AGENDAMENTO_LABELS[appointment.status]}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
            Nenhuma consulta futura para cancelar.
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={confirming}>
            Voltar
          </Button>
          <button
            className="rounded-lg bg-[var(--red)] px-4 py-2 text-[12px] font-semibold text-[var(--on-red)] disabled:opacity-50"
            onClick={onConfirm}
            disabled={confirming || appointments === null}
          >
            {confirming ? 'Arquivando…' : 'Arquivar paciente'}
          </button>
        </div>
      </div>
    </div>
  );
}
