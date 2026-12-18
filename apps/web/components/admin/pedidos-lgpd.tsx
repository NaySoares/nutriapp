'use client';

import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  STATUS_PEDIDO_LGPD_LABELS,
  TIPO_PEDIDO_LGPD_LABELS,
  adminPedidosLgpdResponseSchema,
  avaliarPedidoLgpdResponseSchema,
  type AdminPedidoLgpd,
} from '@salgaapp/shared';
import { ApiError, apiRequest } from '../../lib/api';

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const STATUS_CLASSES: Record<string, string> = {
  pendente: 'bg-[var(--amber-soft)] text-[var(--amber-text)]',
  confirmado: 'bg-[var(--green-soft)] text-[var(--green-text)]',
  recusado: 'bg-[var(--red-soft)] text-[var(--red-text)]',
};

/**
 * Aba "Pedidos LGPD" da administração (ver docs/decisoes.md): fila
 * de pedidos de exclusão/exportação abertos em Configurações >
 * Termos e direitos, para avaliar e confirmar/recusar. Confirmar
 * exclusão executa o encerramento da conta (soft-delete, sem
 * exclusão permanente automática); confirmar exportação gera os
 * dados e envia ao e-mail cadastrado. Recusar exige o motivo, que
 * vai no e-mail de resposta.
 *
 * Padrão visual do site (globals.css): `.panel`, `.section-title`
 * 15px, `.section-subtitle` 11px, escala 11/12/13px e `mb-5`.
 */
export function PedidosLgpdAdmin() {
  const [pedidos, setPedidos] = useState<AdminPedidoLgpd[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [avaliando, setAvaliando] = useState<{
    pedido: AdminPedidoLgpd;
    acao: 'confirmar' | 'recusar';
  } | null>(null);
  const [observacao, setObservacao] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function carregar() {
    setCarregando(true);
    setErro('');
    try {
      const resposta = await apiRequest('/admin/pedidos-lgpd', {
        schema: adminPedidosLgpdResponseSchema,
      });
      setPedidos(resposta.pedidos);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar os pedidos.',
      );
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
    // Só ao abrir a aba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Todo modal fecha com ESC (regra do usuário), sem avaliar.
  useEffect(() => {
    if (!avaliando) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !enviando) setAvaliando(null);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [avaliando, enviando]);

  async function avaliar() {
    if (!avaliando || enviando) return;
    if (avaliando.acao === 'recusar' && !observacao.trim()) {
      toast.error('Informe o motivo da recusa.');
      return;
    }
    setEnviando(true);
    try {
      await apiRequest(`/admin/pedidos-lgpd/${avaliando.pedido.id}/avaliar`, {
        method: 'POST',
        data: {
          acao: avaliando.acao,
          observacao: observacao.trim() || undefined,
        },
        schema: avaliarPedidoLgpdResponseSchema,
      });
      toast.success(
        avaliando.acao === 'confirmar'
          ? avaliando.pedido.tipo === 'exclusao'
            ? 'Conta encerrada e resposta enviada ao e-mail cadastrado.'
            : 'Dados gerados e enviados ao e-mail cadastrado.'
          : 'Pedido recusado e resposta enviada ao e-mail cadastrado.',
      );
      setAvaliando(null);
      setObservacao('');
      await carregar();
    } catch (reason) {
      toast.error(
        reason instanceof ApiError
          ? reason.message
          : 'Não foi possível avaliar o pedido.',
      );
    } finally {
      setEnviando(false);
    }
  }

  const pendentes = pedidos.filter((pedido) => pedido.status === 'pendente');
  const avaliados = pedidos.filter((pedido) => pedido.status !== 'pendente');

  function linhaPedido(pedido: AdminPedidoLgpd) {
    return (
      <li
        key={pedido.id}
        className="flex flex-wrap items-center justify-between gap-3 py-4"
      >
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-[var(--ink)]">
            {TIPO_PEDIDO_LGPD_LABELS[pedido.tipo]} —{' '}
            {pedido.nutricionista.nome}
          </div>
          <div className="mt-1 text-[11px] leading-4 text-[var(--muted)]">
            {pedido.nutricionista.email}
            {pedido.nutricionista.contaDeletada
              ? ' · conta já encerrada'
              : ''}{' '}
            · pedido em {formatarDataHora(pedido.criadoEm)}
            {pedido.avaliadoEm
              ? ` · avaliado em ${formatarDataHora(pedido.avaliadoEm)}`
              : ''}
            {pedido.observacaoAvaliacao
              ? ` · motivo: ${pedido.observacaoAvaliacao}`
              : ''}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-2 py-1 text-[11px] font-semibold ${STATUS_CLASSES[pedido.status]}`}
          >
            {STATUS_PEDIDO_LGPD_LABELS[pedido.status]}
          </span>
          {pedido.status === 'pendente' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setObservacao('');
                  setAvaliando({ pedido, acao: 'recusar' });
                }}
                className="btn-secondary"
              >
                <XCircle size={14} />
                Recusar
              </button>
              <button
                type="button"
                onClick={() => {
                  setObservacao('');
                  setAvaliando({ pedido, acao: 'confirmar' });
                }}
                className="btn-primary"
              >
                <CheckCircle2 size={14} />
                Confirmar
              </button>
            </>
          )}
        </div>
      </li>
    );
  }

  return (
    <div>
      <div className="panel mb-5 p-5">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
            <ShieldCheck size={19} />
          </div>
          <div>
            <h2 className="section-title">Pedidos LGPD</h2>
            <p className="section-subtitle">
              Exclusão de conta e resgate de informações pedidos em
              Configurações &gt; Termos e direitos. A resposta vai para o
              e-mail cadastrado do usuário.
            </p>
          </div>
        </div>
      </div>

      {carregando ? (
        <div className="panel mb-5 p-5 text-[12px] text-[var(--muted)]">
          Carregando pedidos...
        </div>
      ) : erro ? (
        <div className="panel mb-5 p-5">
          <p role="alert" className="text-[12px] leading-5 text-[var(--red-text)]">
            {erro}
          </p>
          <button
            type="button"
            onClick={() => void carregar()}
            className="btn-secondary mt-3"
          >
            Tentar de novo
          </button>
        </div>
      ) : (
        <>
          <div className="panel mb-5 p-5">
            <h3 className="text-[13px] font-bold text-[var(--ink)]">
              Aguardando avaliação ({pendentes.length})
            </h3>
            {pendentes.length === 0 ? (
              <p className="mt-2 text-[12px] text-[var(--muted)]">
                Nenhum pedido pendente.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {pendentes.map(linhaPedido)}
              </ul>
            )}
          </div>
          {avaliados.length > 0 && (
            <div className="panel mb-5 p-5">
              <h3 className="text-[13px] font-bold text-[var(--ink)]">
                Já avaliados
              </h3>
              <ul className="divide-y divide-[var(--line)]">
                {avaliados.map(linhaPedido)}
              </ul>
            </div>
          )}
        </>
      )}

      {avaliando && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Avaliar pedido LGPD"
            className="panel w-full max-w-[440px] p-5"
          >
            <h3 className="section-title">
              {avaliando.acao === 'confirmar'
                ? avaliando.pedido.tipo === 'exclusao'
                  ? 'Confirmar exclusão da conta?'
                  : 'Confirmar resgate das informações?'
                : 'Recusar o pedido?'}
            </h3>
            <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
              {avaliando.pedido.nutricionista.nome} (
              {avaliando.pedido.nutricionista.email}) pediu{' '}
              {avaliando.pedido.tipo === 'exclusao'
                ? 'a exclusão da conta'
                : 'o resgate das informações'}
              .{' '}
              {avaliando.acao === 'confirmar'
                ? avaliando.pedido.tipo === 'exclusao'
                  ? 'A conta será encerrada agora (sessões desconectadas, renovação cancelada sem reembolso) e a resposta irá para o e-mail cadastrado. Os dados ficam guardados por 1 ano para restauração — não há exclusão permanente automática.'
                  : 'Os dados serão gerados e enviados agora para o e-mail cadastrado do usuário.'
                : 'A recusa e o motivo serão enviados para o e-mail cadastrado do usuário.'}
            </p>
            <label className="mt-4 block text-[11px] font-semibold text-[var(--ink)]">
              {avaliando.acao === 'recusar'
                ? 'Motivo da recusa (obrigatório)'
                : 'Observação (opcional)'}
              <textarea
                value={observacao}
                onChange={(event) => setObservacao(event.target.value)}
                rows={3}
                maxLength={500}
                className="mt-1.5 w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] font-normal text-[var(--ink)] outline-none focus:border-[var(--line-strong)]"
              />
            </label>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setAvaliando(null)}
                disabled={enviando}
                className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void avaliar()}
                disabled={
                  enviando ||
                  (avaliando.acao === 'recusar' && !observacao.trim())
                }
                className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {enviando
                  ? 'Avaliando...'
                  : avaliando.acao === 'confirmar'
                    ? 'Confirmar pedido'
                    : 'Recusar pedido'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
