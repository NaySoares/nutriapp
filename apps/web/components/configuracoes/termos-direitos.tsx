'use client';

import { Download, FileText, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  STATUS_PEDIDO_LGPD_LABELS,
  TERMO_TITULO,
  TIPO_PEDIDO_LGPD_LABELS,
  meusPedidosLgpdResponseSchema,
  pedidoLgpdResponseSchema,
  termosStatusResponseSchema,
  type MeusPedidosLgpdResponse,
  type TermosStatusResponse,
  type TipoPedidoLgpd,
} from '@salgaapp/shared';
import { ApiError, apiRequest } from '../../lib/api';
import { EMAIL_SUPORTE } from '../../lib/email-suporte';
import { useAuthStore } from '../../stores/auth-store';
import { TermoLgpdTexto } from '../termo-lgpd-texto';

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
 * Aba "Termos e direitos" das Configurações (LGPD, ver
 * docs/decisoes.md): ver o termo aceito e baixar em PDF (com
 * data/versão do aceite), pedir exclusão da conta e pedir o
 * resgate/exportação das informações. Os pedidos são automáticos:
 * registro no banco + aviso ao admin; a resposta (e os dados, na
 * exportação) vai para o e-mail cadastrado — o aviso fica em tela.
 *
 * Padrão visual do site (globals.css): `.panel`, `.section-title`
 * 15px, `.section-subtitle` 11px, escala de texto 11/12/13px e
 * `mb-5` entre blocos.
 */
export function TermosDireitos() {
  const user = useAuthStore((state) => state.user);
  const [status, setStatus] = useState<TermosStatusResponse | null>(null);
  const [pedidos, setPedidos] = useState<MeusPedidosLgpdResponse | null>(
    null,
  );
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [confirmando, setConfirmando] = useState<TipoPedidoLgpd | null>(
    null,
  );
  const [enviando, setEnviando] = useState(false);
  const [baixandoPdf, setBaixandoPdf] = useState(false);

  async function carregar() {
    setCarregando(true);
    setErro('');
    try {
      const [termos, meusPedidos] = await Promise.all([
        apiRequest('/me/termos', {
          schema: termosStatusResponseSchema,
          skipPersona: true,
        }),
        apiRequest('/me/pedidos-lgpd', {
          schema: meusPedidosLgpdResponseSchema,
          skipPersona: true,
        }),
      ]);
      setStatus(termos);
      setPedidos(meusPedidos);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar os termos e pedidos.',
      );
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregar();
    // Só na abertura da aba.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Todo modal fecha com ESC (regra do usuário), sem enviar o pedido.
  useEffect(() => {
    if (!confirmando) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !enviando) setConfirmando(null);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmando, enviando]);

  async function baixarPdf() {
    if (!status?.aceite || !user || baixandoPdf) return;
    setBaixandoPdf(true);
    try {
      const { gerarTermoLgpdPdfBlob } = await import(
        '../../lib/pdf/termo-lgpd'
      );
      const blob = await gerarTermoLgpdPdfBlob({
        nome: user.nome,
        email: pedidos?.emailDestino ?? user.email,
        versaoTermo: status.aceite.versaoTermo,
        aceitoEm: status.aceite.aceitoEm,
        ip: status.aceite.ip,
        emailSuporte: EMAIL_SUPORTE,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `salgaapp-termos-v${status.aceite.versaoTermo}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Não foi possível gerar o PDF do termo.');
    } finally {
      setBaixandoPdf(false);
    }
  }

  async function enviarPedido(tipo: TipoPedidoLgpd) {
    if (enviando) return;
    setEnviando(true);
    try {
      const resposta = await apiRequest('/me/pedidos-lgpd', {
        method: 'POST',
        data: { tipo },
        schema: pedidoLgpdResponseSchema,
        skipPersona: true,
      });
      toast.success(
        `Pedido registrado. A resposta será enviada para ${resposta.emailDestino}.`,
      );
      setConfirmando(null);
      await carregar();
    } catch (reason) {
      toast.error(
        reason instanceof ApiError
          ? reason.message
          : 'Não foi possível registrar o pedido.',
      );
    } finally {
      setEnviando(false);
    }
  }

  const emailDestino = pedidos?.emailDestino ?? user?.email ?? '';
  const pendente = (tipo: TipoPedidoLgpd) =>
    pedidos?.pedidos.some(
      (pedido) => pedido.tipo === tipo && pedido.status === 'pendente',
    ) ?? false;

  if (carregando) {
    return (
      <div className="p-5 text-[12px] text-[var(--muted)]">
        Carregando termos e direitos...
      </div>
    );
  }

  if (erro) {
    return (
      <div className="p-5">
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
    );
  }

  return (
    <>
      <div className="border-b border-[var(--line)] p-5">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--green-soft)] text-[var(--green-text)]">
            <ShieldCheck size={19} />
          </div>
          <div>
            <h2 className="section-title">Termos e direitos</h2>
            <p className="section-subtitle">
              O termo que você aceitou e os pedidos sobre os seus dados.
            </p>
          </div>
        </div>
      </div>

      <div className="p-5">
        <div className="panel mb-5 p-5">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-[13px] font-bold text-[var(--ink)]">
                {TERMO_TITULO}
              </h3>
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                {status?.aceite
                  ? `Versão ${status.aceite.versaoTermo} aceita em ${formatarDataHora(status.aceite.aceitoEm)}.`
                  : 'Nenhum aceite registrado ainda.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void baixarPdf()}
              disabled={!status?.aceite || baixandoPdf}
              className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={14} />
              {baixandoPdf ? 'Gerando PDF...' : 'Baixar termo em PDF'}
            </button>
          </div>
          <div className="max-h-[420px] overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-4">
            <TermoLgpdTexto />
          </div>
        </div>

        <div className="panel mb-5 p-5">
          <h3 className="text-[13px] font-bold text-[var(--ink)]">
            Pedidos sobre os seus dados
          </h3>
          <p className="mt-1 text-[11px] leading-4 text-[var(--muted)]">
            Os pedidos são registrados e avaliados pela administração. A
            resposta — e, no resgate, as suas informações — será enviada
            para o e-mail cadastrado da sua conta
            {emailDestino ? (
              <>
                {' '}
                (<strong>{emailDestino}</strong>)
              </>
            ) : null}
            .
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--line)] p-4">
              <div className="text-[12px] font-semibold text-[var(--ink)]">
                Resgate das informações
              </div>
              <p className="mt-1 text-[11px] leading-4 text-[var(--muted)]">
                Receba uma cópia das informações da sua conta e do
                consultório no seu e-mail cadastrado.
              </p>
              <button
                type="button"
                onClick={() => setConfirmando('exportacao')}
                disabled={pendente('exportacao')}
                className="btn-secondary mt-3 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileText size={14} />
                {pendente('exportacao')
                  ? 'Pedido em avaliação'
                  : 'Pedir resgate'}
              </button>
            </div>
            <div className="rounded-xl border border-[var(--line)] p-4">
              <div className="text-[12px] font-semibold text-[var(--ink)]">
                Exclusão da conta
              </div>
              <p className="mt-1 text-[11px] leading-4 text-[var(--muted)]">
                Peça o encerramento da conta. Confirmado o pedido, o
                acesso é encerrado e os dados ficam guardados por 1 ano
                para restauração.
              </p>
              <button
                type="button"
                onClick={() => setConfirmando('exclusao')}
                disabled={pendente('exclusao')}
                className="btn-secondary mt-3 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={14} />
                {pendente('exclusao')
                  ? 'Pedido em avaliação'
                  : 'Pedir exclusão'}
              </button>
            </div>
          </div>

          {pedidos && pedidos.pedidos.length > 0 && (
            <div className="mt-5">
              <h4 className="text-[12px] font-semibold text-[var(--ink)]">
                Seus pedidos
              </h4>
              <ul className="mt-2 divide-y divide-[var(--line)]">
                {pedidos.pedidos.map((pedido) => (
                  <li
                    key={pedido.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div>
                      <div className="text-[12px] font-semibold text-[var(--ink-soft)]">
                        {TIPO_PEDIDO_LGPD_LABELS[pedido.tipo]}
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        Pedido em {formatarDataHora(pedido.criadoEm)}
                        {pedido.avaliadoEm
                          ? ` — avaliado em ${formatarDataHora(pedido.avaliadoEm)}`
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-1 text-[11px] font-semibold ${STATUS_CLASSES[pedido.status]}`}
                    >
                      {STATUS_PEDIDO_LGPD_LABELS[pedido.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <p className="text-[11px] leading-4 text-[var(--muted)]">
          Encarregado de proteção de dados:{" "}
          <a
            href="https://axioslab.com.br"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[var(--green-text)] underline"
          >
            AxiosLab
          </a>{" "}
          —{" "}
          <a
            href={`mailto:${EMAIL_SUPORTE}`}
            className="font-semibold text-[var(--green-text)] underline"
          >
            {EMAIL_SUPORTE}
          </a>
          .
        </p>
      </div>

      {confirmando && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#17251d]/35 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={TIPO_PEDIDO_LGPD_LABELS[confirmando]}
            className="panel w-full max-w-[420px] p-5"
          >
            <h3 className="section-title">
              {confirmando === 'exclusao'
                ? 'Pedir exclusão da conta?'
                : 'Pedir resgate das informações?'}
            </h3>
            <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
              {confirmando === 'exclusao'
                ? 'O pedido será registrado e avaliado pela administração. Se confirmado, sua conta será encerrada e suas sessões desconectadas. A resposta será enviada para o e-mail cadastrado'
                : 'O pedido será registrado e avaliado pela administração. Se confirmado, suas informações serão geradas e enviadas para o e-mail cadastrado'}
              {emailDestino ? (
                <>
                  {' '}
                  (<strong>{emailDestino}</strong>)
                </>
              ) : null}
              .
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmando(null)}
                disabled={enviando}
                className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void enviarPedido(confirmando)}
                disabled={enviando}
                className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {enviando ? 'Registrando...' : 'Registrar pedido'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
