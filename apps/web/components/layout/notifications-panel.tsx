import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  CalendarX,
  CheckCheck,
  Clock,
  Wallet,
} from "lucide-react";
import { notificationListResponseSchema } from "@salgaapp/shared";
import type { NotificationKind } from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";

export type { NotificationKind };

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  description: string;
  time: string;
  read: boolean;
  link: string | null;
};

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

/** "há 2 horas", "ontem" — a partir do `criadoEm` (ISO) da notificação. */
function tempoRelativo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 60_000) return "agora mesmo";
  const minutos = Math.floor(diffMs / 60_000);
  if (minutos < 60) return minutos === 1 ? "há 1 min" : `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return horas === 1 ? "há 1 hora" : `há ${horas} horas`;
  const dias = Math.floor(horas / 24);
  if (dias === 1) return "ontem";
  return `há ${dias} dias`;
}

export function NotificationsBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);

  const unreadCount = (items ?? []).filter((item) => !item.read).length;

  const carregar = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setErro(false);
    try {
      const data = await apiRequest("/notifications", {
        schema: notificationListResponseSchema,
      });
      setItems(
        data.notificacoes.items.map((record) => ({
          id: record.id,
          kind: record.tipo,
          title: record.titulo,
          description: record.mensagem,
          time: tempoRelativo(record.criadoEm),
          read: record.lida,
          link: record.link,
        }))
      );
    } catch {
      setErro(true);
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, []);

  // Carrega ao montar (para o contador do sino) e ao abrir o card.
  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (open) void carregar();
  }, [open, carregar]);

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

  async function markAsRead(item: NotificationItem) {
    setItems((current) =>
      (current ?? []).map((entry) =>
        entry.id === item.id ? { ...entry, read: true } : entry
      )
    );
    try {
      await apiRequest(`/notifications/${item.id}/read`, { method: "PATCH" });
    } catch {
      // Sem conexão, o estado volta na próxima abertura do card.
      void carregar();
    }
    if (item.link) {
      setOpen(false);
      router.push(item.link);
    }
  }

  async function markAllAsRead() {
    setItems((current) =>
      (current ?? []).map((item) => ({ ...item, read: true }))
    );
    try {
      await apiRequest("/notifications/read-all", { method: "POST" });
    } catch {
      void carregar();
    }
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
                onClick={() => void markAllAsRead()}
                className="flex items-center gap-1 text-xs font-semibold text-[var(--green-text)] hover:underline"
              >
                <CheckCheck size={14} />
                Marcar todas como lidas
              </button>
            )}
          </div>

          {loading && items === null && (
            <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
              Carregando notificações…
            </p>
          )}

          {erro && items === null && (
            <div className="px-4 py-6 text-center">
              <p className="text-sm text-[var(--muted)]">
                Não foi possível carregar as notificações.
              </p>
              <button
                type="button"
                onClick={() => void carregar()}
                className="mt-2 text-xs font-semibold text-[var(--green-text)] hover:underline"
              >
                Tentar novamente
              </button>
            </div>
          )}

          {items !== null && items.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
              Nenhuma notificação por aqui.
            </p>
          )}

          {items !== null && items.length > 0 && (
            <ul className="max-h-[320px] overflow-y-auto">
              {items.map((item) => {
                const Icon = KIND_ICON[item.kind];
                return (
                  <li
                    key={item.id}
                    className={`border-b border-[var(--line)] last:border-b-0 ${
                      item.read ? "" : "bg-[var(--panel-soft)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void markAsRead(item)}
                      className="flex w-full gap-3 px-4 py-3 text-left"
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
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
