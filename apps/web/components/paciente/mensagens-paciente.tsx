'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';
import {
  AVISO_MENSAGENS_NAO_URGENCIA,
  MENSAGEM_TEXTO_MAX,
  mensagemInputSchema,
  mensagensResponseSchema,
  type MensagemPaciente,
  type MensagensResponse,
} from '@salgaapp/shared';
import { apiRequest } from '../../lib/api';
import { confirmarAcaoEmPersona } from '../../lib/persona';

/**
 * Aba "Mensagens" da ficha (pacote 9 — ver docs/decisoes.md), no
 * padrão visual do site (globals.css: `.panel`, `.section-title`
 * 15px, `.section-subtitle` 11px, escala de texto 11/12/13px, `mb-5`
 * entre blocos) e na hierarquia da revenue-centric-design: o que
 * importa num relance primeiro — quantas mensagens novas chegaram e
 * o histórico —, uma ação primária (responder) e o aviso de que a
 * caixa não é urgência sempre visível, para ninguém esperar resposta
 * imediata. Caixa de correios, não conversa em tempo real: sem
 * assunto, sem anexo, sem edição/exclusão.
 *
 * Abrir a aba marca as mensagens do paciente como lidas (a API faz
 * isso na listagem). Nenhum controle morto: enviar vazio fica
 * desabilitado com o motivo, a validação roda antes do loading e o
 * erro de carregar tem tentar de novo.
 */

function formatarQuando(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function BolhaMensagem({ mensagem }: { mensagem: MensagemPaciente }) {
  const doPaciente = mensagem.autor === 'paciente';
  return (
    <li className={`flex ${doPaciente ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`max-w-[85%] rounded-2xl border px-3 py-2 sm:max-w-[70%] ${
          doPaciente
            ? 'border-[var(--line)] bg-[var(--panel-soft)]'
            : 'border-transparent bg-[var(--green-soft)]'
        }`}
      >
        <p className="text-[11px] font-semibold text-[var(--ink)]">
          {doPaciente ? 'Paciente' : 'Você'}{' '}
          <span className="font-normal text-[var(--muted)]">
            · {formatarQuando(mensagem.criadoEm)}
          </span>
        </p>
        <p className="mt-1 whitespace-pre-wrap text-[13px] leading-5 text-[var(--ink)]">
          {mensagem.texto}
        </p>
        {!doPaciente && (
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            {mensagem.lidaEm
              ? `Lida pelo paciente em ${formatarQuando(mensagem.lidaEm)}`
              : 'Ainda não lida pelo paciente'}
          </p>
        )}
      </div>
    </li>
  );
}

export function MensagensPacienteTab({ pacienteId }: { pacienteId: string }) {
  const [dados, setDados] = useState<MensagensResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const historicoRef = useRef<HTMLUListElement>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const resposta = await apiRequest(`/patients/${pacienteId}/mensagens`, {
        schema: mensagensResponseSchema,
      });
      setDados(resposta);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar as mensagens.',
      );
    } finally {
      setCarregando(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Histórico abre na mensagem mais recente, como uma caixa de
  // correios lida de cima para baixo até a última.
  useEffect(() => {
    const lista = historicoRef.current;
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [dados]);

  async function enviar() {
    // Validação antes do loading (mesma regra da API, no shared).
    const input = mensagemInputSchema.safeParse({ texto });
    if (!input.success) {
      toast.error(
        input.error.issues[0]?.message ?? 'Escreva a mensagem antes de enviar.',
      );
      return;
    }
    if (
      !(await confirmarAcaoEmPersona(
        'Enviar esta mensagem altera os dados desse nutricionista',
      ))
    ) {
      return;
    }
    setEnviando(true);
    try {
      const resposta = await apiRequest(`/patients/${pacienteId}/mensagens`, {
        method: 'POST',
        data: input.data,
        schema: mensagensResponseSchema,
      });
      setDados(resposta);
      setTexto('');
      toast.success('Mensagem enviada. O paciente lê no aplicativo.');
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível enviar a mensagem. Tente novamente.',
      );
    } finally {
      setEnviando(false);
    }
  }

  if (carregando) {
    return (
      <section className="panel mb-5 p-4 sm:p-5">
        <h2 className="section-title">Mensagens</h2>
        <p className="section-subtitle">Carregando a caixa de mensagens…</p>
      </section>
    );
  }

  if (erro || !dados) {
    return (
      <section className="panel mb-5 p-4 sm:p-5">
        <h2 className="section-title">Mensagens</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-[12px] leading-5 text-[var(--red-text)]">
            {erro ?? 'Não foi possível carregar as mensagens.'}
          </p>
          <button className="btn-secondary" onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </div>
      </section>
    );
  }

  const textoValido = texto.trim().length > 0;

  return (
    <section className="panel mb-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title">Mensagens</h2>
          <p className="section-subtitle">
            Caixa de correios com o paciente no aplicativo: ele escreve por
            lá, você lê e responde por aqui, no ritmo do acompanhamento.
          </p>
        </div>
        {dados.naoLidas > 0 && (
          <span className="pill bg-[var(--green-soft)] text-[var(--green-text)]">
            <Mail size={11} />
            {dados.naoLidas}{' '}
            {dados.naoLidas === 1 ? 'mensagem nova' : 'mensagens novas'}
          </span>
        )}
      </div>

      <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--amber-soft)] p-3 text-[11px] leading-5 text-[var(--ink)]">
        <CircleAlert size={14} className="mt-0.5 shrink-0" />
        {AVISO_MENSAGENS_NAO_URGENCIA}
      </p>

      {dados.mensagens.length === 0 ? (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] leading-5 text-[var(--muted)]">
          <Mail size={14} className="mt-0.5 shrink-0" />
          Nenhuma mensagem ainda. Quando o paciente escrever pelo
          aplicativo, a mensagem aparece aqui e o sino avisa. Você também
          pode começar a conversa respondendo abaixo — ele lê no
          aplicativo.
        </p>
      ) : (
        <ul
          ref={historicoRef}
          className="mt-3 flex max-h-[480px] flex-col gap-2 overflow-y-auto pr-1"
        >
          {dados.mensagens.map((mensagem) => (
            <BolhaMensagem key={mensagem.id} mensagem={mensagem} />
          ))}
        </ul>
      )}

      <div className="mt-4">
        <label
          className="mb-1 block text-[11px] font-semibold text-[var(--ink)]"
          htmlFor="mensagem-resposta"
        >
          Responder ao paciente
        </label>
        <textarea
          id="mensagem-resposta"
          className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[13px] leading-5 text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50"
          disabled={enviando}
          maxLength={MENSAGEM_TEXTO_MAX}
          onChange={(event) => setTexto(event.target.value)}
          placeholder="Escreva sua resposta…"
          rows={3}
          value={texto}
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            className="btn-primary disabled:opacity-50"
            disabled={enviando || !textoValido}
            onClick={() => void enviar()}
          >
            <Send size={13} />
            {enviando ? 'Enviando…' : 'Enviar mensagem'}
          </button>
          <span className="text-[11px] text-[var(--muted)]">
            {textoValido
              ? `${texto.length} de ${MENSAGEM_TEXTO_MAX} caracteres`
              : 'Escreva a resposta para poder enviar.'}
          </span>
        </div>
      </div>
    </section>
  );
}
