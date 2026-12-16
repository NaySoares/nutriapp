'use client';

import { useEffect, useState } from "react";
import { Mail, X } from "lucide-react";
import { toast } from "sonner";
import { apiRequest } from "../../lib/api";
import { confirmarAcaoEmPersona } from "../../lib/persona";

/** Mensagem única do aviso inline e do toast de paciente sem e-mail. */
export const MENSAGEM_PACIENTE_SEM_EMAIL =
  "Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha do paciente para enviar o plano.";

/**
 * Fluxo compartilhado de "Enviar por e-mail" do plano alimentar, usado
 * pela aba Plano alimentar e pelo cabeçalho/resumo da ficha do
 * paciente: verifica ANTES se o paciente tem e-mail cadastrado (sem
 * e-mail o botão continua clicável e o clique avisa com toast — botão
 * desabilitado parecia não fazer nada; o aviso inline ao lado do
 * botão fica só na aba Plano alimentar), pede a confirmação em
 * persona, abre o modal de confirmação com destinatário (nome +
 * e-mail) e plano, gera o PDF
 * (quem chama fornece o `gerarPdf` — do editor na aba Planos, do
 * registro salvo no Resumo; a pergunta de incluir medidas caseiras
 * no PDF, com o aviso de leve alteração de valores, fica neste
 * modal) e envia em anexo via POST /plans/:id/enviar-email, com
 * progresso segurado em 99% até a API confirmar o envio. ESC fecha o
 * modal (menos durante o envio). A API revalida tudo antes de enviar.
 */
export function useEnviarPlanoEmail({
  pacienteNome,
  pacienteEmail,
  planoId,
  planoNome,
  gerarPdf,
  onEnviado,
}: {
  pacienteNome: string | null;
  pacienteEmail: string | null | undefined;
  /** Plano salvo que será enviado; `null` = ainda não há plano enviável. */
  planoId: string | null;
  planoNome: string;
  gerarPdf: (
    incluirMedidasCaseiras: boolean,
  ) => Promise<{ blob: Blob; filename: string }>;
  onEnviado: (destinatario: string) => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [incluirMedidas, setIncluirMedidas] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [progresso, setProgresso] = useState(0);

  const emailPaciente = pacienteEmail?.trim() ?? "";
  const podeEnviar = Boolean(planoId && pacienteNome && emailPaciente);
  // O botão só desabilita sem plano (ou sem paciente): sem e-mail ele
  // precisa receber o clique para avisar com toast.
  const podeClicar = Boolean(planoId && pacienteNome);

  // ESC fecha o modal de confirmação (durante o envio, espera a API).
  useEffect(() => {
    if (!confirmando) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !enviando) setConfirmando(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmando, enviando]);

  async function abrirConfirmacao() {
    if (enviando || !podeClicar) return;
    if (!emailPaciente) {
      toast.warning(MENSAGEM_PACIENTE_SEM_EMAIL);
      return;
    }
    const confirmado = await confirmarAcaoEmPersona(
      "enviar o plano alimentar por e-mail ao paciente",
    );
    if (!confirmado) return;
    setProgresso(0);
    setConfirmando(true);
  }

  async function enviar() {
    if (!planoId || !emailPaciente || enviando) return;
    setEnviando(true);
    setProgresso(0);
    try {
      const { blob, filename } = await gerarPdf(incluirMedidas);
      const formData = new FormData();
      formData.append(
        "arquivo",
        new File([blob], filename, { type: "application/pdf" }),
      );
      const response = await apiRequest<{ destinatario: string }>(
        `/plans/${planoId}/enviar-email`,
        {
          method: "POST",
          data: formData,
          timeout: 60_000,
          onUploadProgress: (event) => {
            if (!event.total) return;
            // Segura em 99%: 100% só quando a API confirma o envio.
            setProgresso(
              Math.min(99, Math.round((event.loaded / event.total) * 100)),
            );
          },
        },
      );
      setProgresso(100);
      setConfirmando(false);
      onEnviado(response.destinatario);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar o plano por e-mail. Tente novamente.",
      );
    } finally {
      setEnviando(false);
      setProgresso(0);
    }
  }

  const modal =
    confirmando && planoId && pacienteNome ? (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251c]/35 p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !enviando) {
            setConfirmando(false);
          }
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Enviar plano por e-mail"
          className="panel w-full max-w-md p-5 shadow-xl"
        >
          <div className="mb-5 flex items-start justify-between">
            <div>
              <h3 className="section-title">Enviar plano por e-mail</h3>
              <p className="section-subtitle">
                O PDF do paciente (simplificado, sem macros) vai em anexo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              disabled={enviando}
              className="rounded-lg p-1.5 text-[var(--muted)]"
              aria-label="Fechar"
            >
              <X size={17} />
            </button>
          </div>
          <div className="mb-5 space-y-2 text-[12px] leading-5 text-[var(--ink-soft)]">
            <p>
              <span className="font-semibold text-[var(--ink)]">Para:</span>{" "}
              {pacienteNome} ({emailPaciente})
            </p>
            <p>
              <span className="font-semibold text-[var(--ink)]">Plano:</span>{" "}
              {planoNome}
            </p>
            <label className="flex items-start gap-2 text-[12px] text-[var(--ink)]">
              <input
                type="checkbox"
                checked={incluirMedidas}
                onChange={(e) => setIncluirMedidas(e.target.checked)}
                disabled={enviando}
                className="mt-0.5"
              />
              <span>
                Incluir medidas caseiras no PDF
                <span className="block text-[11px] leading-5 text-[var(--muted)]">
                  Item sem medida na tela usa a medida padrão do sistema
                  mais próxima da quantidade, arredondando para cima;
                  sem padrão, só gramas. Isso pode alterar levemente os
                  valores de alguns itens — confira antes de enviar.
                </span>
              </span>
            </label>
            <p className="text-[11px] text-[var(--muted)]">
              O plano alimentar contém informações de saúde do paciente e
              será enviado ao e-mail cadastrado acima. Confira o endereço
              antes de enviar.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              disabled={enviando}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void enviar()}
              disabled={enviando}
              className="btn-primary"
            >
              <Mail size={14} />
              {enviando ? `Enviando… ${progresso}%` : "Enviar agora"}
            </button>
          </div>
        </div>
      </div>
    ) : null;

  return {
    emailPaciente,
    podeEnviar,
    podeClicar,
    enviando,
    abrirConfirmacao,
    modal,
  };
}

/** Aviso exibido ao lado do botão quando o paciente não tem e-mail. */
export function AvisoPacienteSemEmail() {
  return (
    <p className="mt-2 text-[11px] leading-5 text-[var(--amber-text)]">
      {MENSAGEM_PACIENTE_SEM_EMAIL}
    </p>
  );
}
