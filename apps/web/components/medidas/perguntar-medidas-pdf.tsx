"use client";

import { useEffect } from "react";
import { Printer, X } from "lucide-react";
import type { TipoPdfPlanoAlimentar } from "../../lib/baixar-plano-alimentar-pdf";

/**
 * Pergunta ao gerar o PDF do plano (decisão do usuário, 2026-12-15):
 * incluir medidas caseiras ou só gramas — nos dois documentos
 * (nutricionista e paciente) e em todos os pontos de exportação
 * (editor do plano e resumo da ficha; o envio por e-mail pergunta no
 * próprio modal de confirmação). O aviso de leve alteração de valores
 * fica visível antes da escolha: item sem medida na tela ganha a
 * medida padrão mais próxima, arredondando para cima.
 *
 * Padrão visual do site (globals.css): `.panel`, `.section-title`
 * (15px), `.section-subtitle` (11px), escala de texto 11/12/13px e
 * `mb-5` entre blocos; ação principal é o botão primário. ESC e clique
 * fora fecham sem gerar.
 */
export function ModalMedidasCaseirasPdf({
  tipo,
  onConfirmar,
  onCancelar,
}: {
  tipo: TipoPdfPlanoAlimentar;
  onConfirmar: (incluirMedidasCaseiras: boolean) => void;
  onCancelar: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancelar();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancelar]);

  const documento =
    tipo === "paciente" ? "PDF do paciente" : "PDF do nutricionista";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17251c]/35 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancelar();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Incluir medidas caseiras no PDF?"
        className="panel w-full max-w-md p-5 shadow-xl"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h3 className="section-title">
              Incluir medidas caseiras no PDF?
            </h3>
            <p className="section-subtitle">
              {documento} do plano alimentar.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelar}
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--panel-soft)]"
            aria-label="Fechar"
          >
            <X size={17} />
          </button>
        </div>
        <div className="mb-5 space-y-2 text-[12px] leading-5 text-[var(--ink-soft)]">
          <p>
            Incluindo, o item que já tem medida na tela usa essa medida;
            o item sem medida usa a medida padrão do sistema mais
            próxima da quantidade, arredondando para cima — e, sem
            medida padrão cadastrada, sai só em gramas.
          </p>
          <p className="text-[11px] text-[var(--amber-text)]">
            Isso pode alterar levemente os valores de alguns itens
            (gramas e macros sobem para o múltiplo da medida). Confira
            o documento gerado.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => onConfirmar(false)}
            className="btn-secondary"
          >
            <Printer size={14} />
            Só gramas
          </button>
          <button
            type="button"
            onClick={() => onConfirmar(true)}
            className="btn-primary"
          >
            <Printer size={14} />
            Incluir medidas caseiras
          </button>
        </div>
      </div>
    </div>
  );
}
