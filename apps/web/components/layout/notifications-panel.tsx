import { useEffect, useRef, useState } from "react";
import {
  Bell,
  CalendarDays,
  CalendarX,
  CheckCheck,
  Clock,
  Wallet,
} from "lucide-react";

export type NotificationKind = "falta" | "retorno" | "consulta" | "pagamento";

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  description: string;
  time: string;
  read: boolean;
};

/**
 * Notificações DE EXEMPLO, só para revisão visual do card.
 *
 * Ainda não existe backend de notificações (sem endpoint, sem tabela, sem
 * push) — estes itens são dados fixos no front e devem ser substituídos pela
 * lista real quando o backend existir. Não inventar persistência aqui.
 */
export const EXAMPLE_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "exemplo-falta",
    kind: "falta",
    title: "Rafael Almeida faltou à consulta",
    description: "Consulta das 14h de hoje não foi realizada.",
    time: "há 2 horas",
    read: false,
  },
  {
    id: "exemplo-retorno",
    kind: "retorno",
    title: "Retorno de Fernanda Lima vencendo",
    description: "Retorno marcado para amanhã, às 10h.",
    time: "há 5 horas",
    read: false,
  },
  {
    id: "exemplo-consulta",
    kind: "consulta",
    title: "Consulta amanhã com Júlia Santos",
    description: "Amanhã, às 09h30 — primeira consulta.",
    time: "ontem",
    read: false,
  },
  {
    id: "exemplo-pagamento",
    kind: "pagamento",
    title: "Pagamento pendente de Marcos Pereira",
    description: "Consulta de 05/12 ainda não foi paga.",
    time: "ontem",
    read: true,
  },
];

const KIND_ICON: Record<NotificationKind, typeof CalendarX> = {
  falta: CalendarX,
  retorno: Clock,
  consulta: CalendarDays,
  pagamento: Wallet,
};

/** Chip colorido por tipo, usando os tokens de tema (claro/escuro). */
const KIND_CHIP_CLASS: Record<NotificationKind, string> = {
  falta: "bg-[var(--red-soft)] text-[var(--red-text)]",
  retorno: "bg-[var(--amber-soft)] text-[var(--amber-text)]",
  consulta: "bg-[var(--blue-soft)] text-[var(--blue-text)]",
  pagamento: "bg-[var(--green-soft)] text-[var(--green-text)]",
};

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>(EXAMPLE_NOTIFICATIONS);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const unreadCount = items.filter((item) => !item.read).length;

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open ]);

  function markAllAsRead() {
    setItems((current) => current.map((item) => ({ ...item, read: true })));
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        aria-label="Notificações"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((current) => !current)}
        className="relative rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5 text-[var(--muted)]"
      >
        <Bell size={16} />
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} notificações não lidas`}
            className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--red)] px-1 text-[10px] font-bold leading-none text-[var(--on-red)]"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Lista de notificações"
          className="notifications-panel absolute right-0 top-full z-50 mt-2 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)] text-left shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
            <span className="text-sm font-bold text-[var(--ink)]">
              Notificações
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="flex items-center gap-1 text-xs font-semibold text-[var(--green-text)] hover:underline"
              >
                <CheckCheck size={14} />
                Marcar todas como lidas
              </button>
            )}
          </div>

          <ul className="max-h-[320px] overflow-y-auto">
            {items.map((item) => {
              const Icon = KIND_ICON[item.kind];
              return (
                <li
                  key={item.id}
                  className={`flex gap-3 border-b border-[var(--line)] px-4 py-3 last:border-b-0 ${
                    item.read ? "" : "bg-[var(--panel-soft)]"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${KIND_CHIP_CLASS[item.kind]}`}
                  >
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[13px] font-semibold leading-snug text-[var(--ink)]">
                        {item.title}
                      </span>
                      {!item.read && (
                        <span
                          aria-label="Não lida"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--green)]"
                        />
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-[var(--ink-soft)]">
                      {item.description}
                    </span>
                    <span className="mt-1 block text-[11px] text-[var(--muted)]">
                      {item.time}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="border-t border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2 text-[11px] text-[var(--muted)]">
            Notificações de exemplo — ainda não há backend de notificações.
          </p>
        </div>
      )}
    </div>
  );
}
