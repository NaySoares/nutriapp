import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  Bell,
  CalendarDays,
  CalendarX,
  CheckCheck,
  Clock,
  Mail,
  Megaphone,
  UserX,
  Wallet,
} from "lucide-react";
import { notificationListResponseSchema } from "@salgaapp/shared";
import type {
  NotificationAction,
  NotificationKind,
} from "@salgaapp/shared";
import { apiRequest } from "../../lib/api";
import { usePersonaStore } from "../../stores/persona-store";

export type { NotificationKind };

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  description: string;
  time: string;
  read: boolean;
  link: string | null;
  agendamentoId: string | null;
  acoes: NotificationAction[];
};

const KIND_ICON: Record<NotificationKind, typeof CalendarX> = {
  falta: CalendarX,
  retorno: Clock,
  consulta: CalendarDays,
  pagamento: Wallet,
  consulta_vencida: AlarmClock,
  dados_faltando: UserX,
  pagamento_vencido: Wallet,
  retorno_vencido: Clock,
  aviso: Megaphone,
  mensagem_paciente: Mail,
};

/** Chip colorido por tipo, usando os tokens de tema (claro/escuro). */
const KIND_CHIP_CLASS: Record<NotificationKind, string> = {
  falta: "bg-[var(--red-soft)] text-[var(--red-text)]",
  retorno: "bg-[var(--amber-soft)] text-[var(--amber-text)]",
  consulta: "bg-[var(--blue-soft)] text-[var(--blue-text)]",
  pagamento: "bg-[var(--green-soft)] text-[var(--green-text)]",
  consulta_vencida: "bg-[var(--red-soft)] text-[var(--red-text)]",
  dados_faltando: "bg-[var(--amber-soft)] text-[var(--amber-text)]",
  pagamento_vencido: "bg-[var(--red-soft)] text-[var(--red-text)]",
  retorno_vencido: "bg-[var(--amber-soft)] text-[var(--amber-text)]",
  aviso: "bg-[var(--blue-soft)] text-[var(--blue-text)]",
  mensagem_paciente: "bg-[var(--green-soft)] text-[var(--green-text)]",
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

/** O agendador cria avisos no servidor; o sino atualiza sozinho. */
const INTERVALO_ATUALIZACAO_MS = 60_000;

export function NotificationsBell() {
  const router = useRouter();
  // Modo persona: o sino mostra as notificações do nutricionista-alvo
  // (a API resolve o dono pelos dados do header de persona). Marcar
  // como lida / limpar lidas não pede confirmação dupla: é estado
  // efêmero de leitura, sem auditoria nem dado clínico/financeiro.
  const persona = usePersonaStore((state) => state.persona);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState(false);
  const [acaoEmExecucao, setAcaoEmExecucao] = useState<string | null>(null);
  const [erroAcaoId, setErroAcaoId] = useState<string | null>(null);
  const [confirmandoLimpeza, setConfirmandoLimpeza] = useState(false);
  const [erroLimpeza, setErroLimpeza] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(false);

  const unreadCount = (items ?? []).filter((item) => !item.read).length;
  const hasRead = (items ?? []).some((item) => item.read);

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
          agendamentoId: record.agendamentoId,
          acoes: record.acoes,
        }))
      );
    } catch {
      setErro(true);
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, []);

  // Carrega ao montar (para o contador do sino) e ao abrir o card; depois
  // atualiza sozinho a cada minuto, para os avisos do agendador aparecerem
  // sem precisar recarregar a página. Trocar de persona recarrega.
  useEffect(() => {
    void carregar();
    const timer = setInterval(() => {
      void carregar();
    }, INTERVALO_ATUALIZACAO_MS);
    return () => clearInterval(timer);
  }, [carregar, persona?.nutricionistaId]);

  useEffect(() => {
    if (open) void carregar();
  }, [open, carregar]);

  // Fechar o card desarma a confirmação da limpeza.
  useEffect(() => {
    if (!open) setConfirmandoLimpeza(false);
  }, [open ]);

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

  async function marcarComoLida(item: NotificationItem) {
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
  }

  async function markAsRead(item: NotificationItem) {
    await marcarComoLida(item);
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

  // "Limpar lidas": apaga em lote só as notificações já lidas, para a
  // lista não crescer para sempre. As não lidas ficam — são trabalho
  // pendente. Dois cliques (o segundo confirma), no padrão dos outros
  // botões de confirmação do site. A limpeza registra a dispensa de
  // cada notificação apagada, então uma derivada cuja condição persiste
  // NÃO volta na próxima leitura (ver docs/decisoes.md) — só reaparece
  // se a condição mudar (novo conteúdo ou nova chave).
  async function limparLidas() {
    if (!confirmandoLimpeza) {
      setConfirmandoLimpeza(true);
      return;
    }
    setConfirmandoLimpeza(false);
    setErroLimpeza(false);
    try {
      await apiRequest("/notifications/clear-read", { method: "POST" });
      void carregar();
    } catch {
      setErroLimpeza(true);
    }
  }

  // Ações da notificação (ex.: concluir, marcar falta, contato, remarcar).
  // Agir numa notificação resolve a pendência: ela é marcada como lida.
  async function executarAcao(item: NotificationItem, acao: NotificationAction) {
    const chave = `${item.id}:${acao.id}`;
    setAcaoEmExecucao(chave);
    setErroAcaoId(null);
    try {
      if (acao.tipo === "link") {
        if (acao.url) {
          if (acao.url.startsWith("http") || acao.url.startsWith("tel:")) {
            window.open(acao.url, "_blank", "noopener");
          } else {
            setOpen(false);
            router.push(acao.url);
          }
        }
      } else if (
        acao.tipo === "concluir_consulta" ||
        acao.tipo === "marcar_falta"
      ) {
        if (!item.agendamentoId) {
          throw new Error("Notificação sem consulta vinculada.");
        }
        // Concluir sem dados financeiros: conclui a consulta sem gerar
        // lançamento (o financeiro pode ser lançado depois, no Financeiro).
        await apiRequest(`/appointments/${item.agendamentoId}`, {
          method: "PATCH",
          data: {
            status:
              acao.tipo === "concluir_consulta" ? "concluida" : "falta",
          },
        });
      }
      await marcarComoLida(item);
      void carregar();
    } catch {
      setErroAcaoId(item.id);
    } finally {
      setAcaoEmExecucao(null);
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
        className="relative shrink-0 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2.5 text-[var(--muted)]"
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
            <span className="section-title text-[var(--ink)]">
              Notificações
            </span>
            <span className="flex items-center gap-3">
              {hasRead && (
                <button
                  type="button"
                  onClick={() => void limparLidas()}
                  className={`flex items-center gap-1 text-xs font-semibold hover:underline ${
                    confirmandoLimpeza
                      ? "text-[var(--red-text)]"
                      : "text-[var(--green-text)]"
                  }`}
                >
                  {confirmandoLimpeza ? "Confirmar limpeza?" : "Limpar lidas"}
                </button>
              )}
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
            </span>
          </div>

          {erroLimpeza && (
            <p className="border-b border-[var(--line)] px-4 py-2 text-[11px] text-[var(--red-text)]">
              Não foi possível limpar as notificações lidas. Tente
              novamente.
            </p>
          )}

          {loading && items === null && (
            <p className="px-4 py-6 text-center text-[12px] text-[var(--muted)]">
              Carregando notificações…
            </p>
          )}

          {erro && items === null && (
            <div className="px-4 py-6 text-center">
              <p className="text-[12px] text-[var(--muted)]">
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
            <p className="px-4 py-6 text-center text-[12px] text-[var(--muted)]">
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
                          <span className="text-[12px] font-semibold leading-snug text-[var(--ink)]">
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
                    {item.acoes.length > 0 && (
                      <div className="flex flex-wrap gap-2 px-4 pb-3 pl-[60px]">
                        {item.acoes.map((acao, indice) => {
                          const emExecucao =
                            acaoEmExecucao === `${item.id}:${acao.id}`;
                          // Hierarquia de ação (skill salgaapp-design): a
                          // primeira ação da lista é a primária — a API as
                          // ordena por importância — e vai em destaque
                          // (verde); as demais são secundárias (borda).
                          const primaria = indice === 0;
                          return (
                            <button
                              key={acao.id}
                              type="button"
                              disabled={emExecucao}
                              onClick={() => void executarAcao(item, acao)}
                              className={
                                primaria
                                  ? "rounded-lg bg-[var(--green)] px-2.5 py-1 text-[11px] font-semibold text-[var(--on-green)] disabled:opacity-50"
                                  : "rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] disabled:opacity-50"
                              }
                            >
                              {emExecucao ? "Aguarde…" : acao.rotulo}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {erroAcaoId === item.id && (
                      <p className="px-4 pb-3 pl-[60px] text-[11px] text-[var(--red-text)]">
                        Não foi possível executar a ação. Tente novamente.
                      </p>
                    )}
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
