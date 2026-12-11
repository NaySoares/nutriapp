"use client";

import { UserCog } from "lucide-react";
import { Button } from "../ui/button";

type PersonaConfirmModalProps = {
  nome: string;
  email: string;
  /** Frase da ação, ex.: "Esta exclusão altera os dados desse nutricionista". */
  acao: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Primeiro passo da confirmação dupla em modo persona: avisa que a ação
 * altera os dados de outro nutricionista e será auditada. O segundo
 * passo é o diálogo normal da ação (excluir, salvar...). Segue o padrão
 * do site (seção com título 16px e texto 11px, tokens var(--...)).
 */
export function PersonaConfirmModal({
  nome,
  email,
  acao,
  onConfirm,
  onCancel,
}: PersonaConfirmModalProps) {
  return (
    <div>
      <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)]">
        <UserCog size={19} />
      </div>
      <h2 className="text-[16px] font-bold text-[var(--ink)]">
        Alterar dados de {nome}?
      </h2>
      <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">
        Você está em modo persona, agindo como {nome} ({email}). {acao} e será
        registrada em auditoria em seu nome. Deseja continuar?
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          Voltar
        </Button>
        <button className="btn-primary" onClick={onConfirm}>
          Continuar
        </button>
      </div>
    </div>
  );
}
