'use client';

import { useState } from 'react';
import type {
  AppointmentRecord,
  ConclusaoFinanceira,
  Settings,
} from '@salgaapp/shared';
import { FORMAS_PAGAMENTO_LABELS } from '@salgaapp/shared';

type CompleteAppointmentFormProps = {
  appointment: AppointmentRecord;
  settings: Settings | null;
  submitting: boolean;
  onConfirm: (financeiro: ConclusaoFinanceira) => void;
  onCancel: () => void;
};

const money = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Formulário de conclusão da consulta: cobra o valor (pré-preenchido com o
 * valor base da consulta ou do retorno, conforme o tipo), a forma de
 * pagamento (limitada às aceitas nas Configurações) e o status do
 * lançamento (pago ou pendente). Ao confirmar, a consulta é concluída e o
 * lançamento de receita é criado no Financeiro.
 */
export function CompleteAppointmentForm({
  appointment,
  settings,
  submitting,
  onConfirm,
  onCancel,
}: CompleteAppointmentFormProps) {
  const valorBase =
    appointment.tipoConsulta === 'consulta_de_retorno'
      ? settings?.valorRetornoBase
      : settings?.valorConsultaBase;
  const formasAceitas = settings?.formasPagamento ?? [
    'pix',
    'dinheiro',
    'cartao_credito',
    'cartao_debito',
  ];

  const [valor, setValor] = useState(
    valorBase != null ? String(valorBase) : '',
  );
  const [formaPagamento, setFormaPagamento] = useState<
    Settings['formasPagamento'][number]
  >(formasAceitas[0] ?? 'pix');
  const [status, setStatus] = useState<'pago' | 'pendente'>('pago');
  const [erro, setErro] = useState('');

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valorNumerico = Number(valor);
    if (!valor || Number.isNaN(valorNumerico) || valorNumerico <= 0) {
      setErro('Informe um valor maior que zero.');
      return;
    }
    setErro('');
    onConfirm({ valor: valorNumerico, formaPagamento, status });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <div className="mb-1 text-[10px] font-bold uppercase tracking-[1px] text-[var(--muted)]">
          CONCLUIR CONSULTA
        </div>
        <h2 className="text-[20px] font-bold tracking-[-.5px] text-[var(--ink)]">
          Concluir atendimento
        </h2>
        <p className="mt-1 text-[11px] text-[var(--muted)]">
          {appointment.pacienteNome} · {appointment.data} às{' '}
          {appointment.horario}
        </p>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
          Valor cobrado (R$) <span className="text-[var(--red-text)]">*</span>
        </span>
        <input
          autoFocus
          type="number"
          min="0"
          step="0.01"
          value={valor}
          onChange={(event) => setValor(event.target.value)}
          placeholder="Ex.: 220"
          className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
        />
        {valorBase != null ? (
          <span className="mt-1 block text-[10px] text-[var(--muted)]">
            Valor base configurado: {money(valorBase)}
          </span>
        ) : (
          <span className="mt-1 block text-[10px] text-[var(--muted)]">
            Valor base não configurado em Configurações — informe o valor
            cobrado.
          </span>
        )}
      </label>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Forma de pagamento
          </span>
          <select
            value={formaPagamento}
            onChange={(event) =>
              setFormaPagamento(
                event.target.value as Settings['formasPagamento'][number],
              )
            }
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
          >
            {formasAceitas.map((forma) => (
              <option key={forma} value={forma}>
                {FORMAS_PAGAMENTO_LABELS[forma] ?? forma}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Status do lançamento
          </span>
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as 'pago' | 'pendente')
            }
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-[12px] outline-none focus:border-[var(--line-strong)]"
          >
            <option value="pago">Pago</option>
            <option value="pendente">Pendente</option>
          </select>
        </label>
      </div>

      {erro && (
        <p role="alert" className="text-[11px] font-semibold text-[var(--red-text)]">
          {erro}
        </p>
      )}

      <p className="rounded-lg bg-[var(--panel-soft)] p-3 text-[10px] leading-4 text-[var(--muted)]">
        Ao confirmar, a consulta é marcada como concluída e um lançamento de
        receita é criado no Financeiro, vinculado a esta consulta e ao
        paciente.
      </p>

      <div className="flex justify-end gap-2 border-t border-[var(--line)] pt-4">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Voltar
        </button>
        <button type="submit" className="btn-primary" disabled={submitting}>
          Concluir e lançar no Financeiro
        </button>
      </div>
    </form>
  );
}
