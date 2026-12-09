import { Archive } from "lucide-react";

/** Exclusão bloqueada por uso: mostra onde o item está e oferece arquivar. */
export function ModalEmUso({
  titulo,
  mensagem,
  onArchive,
  onCancel,
}: {
  titulo: string;
  mensagem: string;
  onArchive: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-semibold">{titulo}</h2>
      <p className="text-xs leading-5 text-[var(--ink-soft)]">{mensagem}</p>
      <div className="flex justify-end gap-2">
        <button className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn-primary" onClick={onArchive}>
          <Archive size={14} />
          Arquivar em vez de excluir
        </button>
      </div>
    </div>
  );
}
