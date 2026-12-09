export function ModalDelete ({
  title,
  description,
  onConfirm,
  onCancel
}: {
  title: string;
  description: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-xs text-[var(--ink-soft)]">{description}</p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg bg-[var(--panel-soft)] px-4 py-2 text-xs font-medium text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
        >
          Confirmar
        </button>
      </div>
    </div>
  );
}