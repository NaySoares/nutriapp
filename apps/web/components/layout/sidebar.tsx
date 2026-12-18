'use client';

import { Apple, ArrowRight, ChevronsLeft, ChevronsRight, HeartPulse, LogOut, Settings, X, LayoutDashboard, Users, CalendarDays, Wallet, Utensils, FileUser, FileText, ShieldCheck, UserCog } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from 'next/navigation';
import { toast } from "sonner";
import { nomeComPrefixo, subscriptionResponseSchema, type SubscriptionResponse } from "@salgaapp/shared";
import { useAuthStore } from "../../stores/auth-store";
import { useSidebarStore } from "../../stores/sidebar-store";
import { Tooltip } from "../ui/tooltip";
import { apiRequest } from "../../lib/api";
import { getInitials } from "../../utils/name";

type NavItem = {
  label: string;
  icon: LucideIcon;
  href: string;
  disabled?: boolean;
  adminOnly?: boolean;
  /**
   * Destino do admin quando difere do nutricionista: o financeiro e os
   * relatórios do admin são telas próprias (visão da plataforma), não
   * as do consultório (ver docs/decisoes.md).
   */
  adminHref?: string;
};

const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "ESPAÇO DE TRABALHO",
    items: [
      { label: "Visão geral", icon: LayoutDashboard, href: "/app/dashboard", disabled: false },
      { label: "Pacientes", icon: Users, href: "/app/pacientes", disabled: false },
      { label: "Agenda", icon: CalendarDays, href: "/app/agenda", disabled: false },
      { label: "Alimentos", icon: Apple, href: "/app/alimentos", disabled: false },
      { label: "Refeições", icon: Utensils, href: "/app/refeicoes", disabled: false },
      { label: "Planos alimentares", icon: FileUser, href: "/app/planos", disabled: false }
    ]
  },
  {
    title: "GESTÃO",
    items: [
      { label: "Financeiro", icon: Wallet, href: "/app/financeiro", adminHref: "/app/admin/financeiro", disabled: false},
      { label: "Relatórios", icon: FileText, href: "/app/relatorios", adminHref: "/app/admin/relatorios", disabled: false },
    ]
  },
  {
    // Itens de administração agrupados sob categoria própria, separados da
    // gestão (decisão da rodada 2): só aparecem para ADMINISTRADOR.
    title: "ADMINISTRAÇÃO",
    items: [
      { label: "Auditoria", icon: ShieldCheck, href: "/app/auditoria", adminOnly: true },
      { label: "Administração", icon: UserCog, href: "/app/admin", adminOnly: true },
    ]
  }
];

const SETTINGS_HREF = "/app/configuracoes";

// Itens destacados pelo tour de boas-vindas (components/tour-onboarding):
// o `data-tour` marca o elemento de cada passo no menu.
const TOUR_POR_HREF: Record<string, string> = {
  "/app/dashboard": "visao-geral",
  "/app/pacientes": "pacientes",
  "/app/planos": "planos",
  "/app/agenda": "agenda",
  "/app/financeiro": "financeiro",
};

// "/app/admin" só é ativo na própria tela: as telas do admin sob
// "/app/admin/financeiro" e "/app/admin/relatorios" têm item próprio e
// não devem acender "Administração" junto.
const isActive = (pathname: string, href: string) =>
  pathname === href ||
  (href !== "/app/admin" && pathname.startsWith(`${href}/`));

export function SideBar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const clearUser = useAuthStore((state) => state.clearUser);
  // Sidebar recolhida (só ícones) no desktop, preferência salva em
  // localStorage (ver stores/sidebar-store e o bloco recolhido do
  // globals.css). No mobile (≤800px) o CSS ignora o estado e o drawer
  // continua expandido, como antes.
  const recolhida = useSidebarStore((state) => state.recolhida);
  const alternarRecolhida = useSidebarStore((state) => state.alternarRecolhida);

  // Recolhida, o nome da seção aparece em tooltip à direita do ícone —
  // no hover e no foco por teclado (o Tooltip abre nos dois). Expandida,
  // o rótulo já está visível e o tooltip fica desligado — mas o wrapper
  // continua no DOM (disabled) para os itens não remontarem ao alternar
  // e o botão de recolher não perder o foco do teclado.
  const comTooltip = (conteudo: string, filho: ReactNode, className = "w-full") => (
    <Tooltip content={conteudo} position="right" className={className} disabled={!recolhida}>
      {filho}
    </Tooltip>
  );

  const titleSideBar = "Salga App";

  // Status da assinatura (GET /me/subscription, modelo da PR #34): o card
  // de pagamento só aparece quando a assinatura não está em dia
  // (inadimplente ou sem plano). Sem status confiável (ainda carregando ou
  // falha na API) o card fica oculto — nunca avisa de atraso sem certeza.
  const [statusAssinatura, setStatusAssinatura] = useState<SubscriptionResponse["assinatura"]["status"] | null>(null);
  // Dismiss local, só em memória: ocultar esconde o card até o próximo
  // login, quando a sidebar remonta e o aviso volta a aparecer.
  const [avisoPagamentoOculto, setAvisoPagamentoOculto] = useState(false);

  // Administradores não têm assinatura própria (a cobrança é do
  // nutricionista), então nem buscamos o status nem exibimos o card.
  useEffect(() => {
    if (user?.role === "ADMINISTRADOR") return;
    let ignore = false;
    apiRequest<SubscriptionResponse>("/me/subscription", {
      schema: subscriptionResponseSchema,
    })
      .then(({ assinatura }) => {
        if (!ignore) setStatusAssinatura(assinatura.status);
      })
      .catch(() => {
        // sem status, o card fica oculto (ver acima)
      });
    return () => {
      ignore = true;
    };
  }, [user?.role]);

  const goTo = (href: string) => {
    if (open) onClose();
    router.push(href);
  };

  // Encerra a sessão no servidor e limpa o estado local. Se a API falhar,
  // o estado local é limpo mesmo assim para o usuário não ficar preso logado,
  // a sessão do servidor expira sozinha (access token em 15 min).
  const handleLogout = async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST", data: {} });
    } catch {
      // ignora: o logout local acontece de qualquer forma (ver acima)
    } finally {
      clearUser();
      router.replace("/login");
    }
  };

  function WarningPayment() {
    // O card de assinatura atrasada é só do nutricionista: administradores
    // não têm assinatura e nunca veem o aviso, mesmo inadimplentes.
    if (
      user?.role === "ADMINISTRADOR" ||
      avisoPagamentoOculto ||
      (statusAssinatura !== "inadimplente" && statusAssinatura !== "sem_plano")
    ) {
      return null;
    }
    const emAtraso = statusAssinatura === "inadimplente";
    return (
      <>
      {/* Recolhida, o card não cabe: o CSS esconde este bloco e mostra
          só o ícone abaixo (com tooltip), que leva à mesma área de
          pagamentos. Ocultar o aviso continua possível expandindo. */}
      <div className="sidebar-aviso-icone mb-5">
        {comTooltip(
          emAtraso
            ? "Pagamentos em atraso! Ir para a área de pagamentos"
            : "Sem plano ativo. Ir para a área de pagamentos",
          <button
            type="button"
            onClick={() => goTo("/app/configuracoes?aba=Plano")}
            aria-label={
              emAtraso
                ? "Pagamentos em atraso! Ir para a área de pagamentos"
                : "Sem plano ativo. Ir para a área de pagamentos"
            }
            className="nav-item bg-[var(--amber-soft)] text-[var(--amber-text)]"
          >
            <HeartPulse size={17} strokeWidth={1.8} />
          </button>,
        )}
      </div>
      <div className="sidebar-aviso mb-5 rounded-xl bg-[var(--panel-soft)] p-3.5">
        <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-soft)]">
          <HeartPulse size={15} />
          <span className="flex-1">{emAtraso ? "Pagamentos em atraso!" : "Sem plano ativo"}</span>
          <button
            type="button"
            onClick={() => setAvisoPagamentoOculto(true)}
            aria-label="Ocultar aviso de pagamento"
            className="shrink-0 text-[var(--muted)] hover:text-[var(--ink-soft)]"
          >
            <X size={14} />
          </button>
        </div>
        <p className="mb-3 text-[10px] leading-[1.6] text-[var(--muted)]">
          {emAtraso
            ? "Mantenha seus acessos ativos e evite interrupções no uso do sistema. Regularize sua situação para continuar aproveitando todos os recursos."
            : "Você ainda não tem um plano ativo. Assine para manter todos os recursos do sistema disponíveis."}
        </p>
        <button
          onClick={() => goTo("/app/configuracoes?aba=Plano")}
          className="flex items-center gap-1 text-[10px] font-bold text-[var(--green-text)]">
            Ir para a área de pagamentos
            <ArrowRight size={12} />
        </button>
      </div>
      </>
    )
  }

  return (
    <>
    {open && <button aria-label="Fechar menu" className="fixed inset-0 z-10 bg-black/20 md:hidden" onClick={onClose} />}
    <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="sidebar-marca mb-10 flex items-center gap-3 px-2">
          {comTooltip(
            titleSideBar,
            <div className="brand-mark">
              <Apple size={20} strokeWidth={2.2} />
            </div>,
            "",
          )}
          <div className="sidebar-marca-texto">
            <div className="text-[20px] font-bold tracking-[-.8px]">
              {titleSideBar}<span className="text-[var(--green-text)]">.</span>
            </div>
            <div className="text-[10px] tracking-[1.2px] text-[var(--muted)]">
              GESTÃO CLÍNICA
            </div>
          </div>

          <button
            className="ml-auto text-[var(--muted)] md:hidden"
            onClick={onClose}
            aria-label="Fechar menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* .sidebar-nav rola dentro da sidebar (ver globals.css): com muitos
            itens (administrador) a lista passava da viewport sem rolagem. */}
        <div className="sidebar-nav">
        {navGroups.map((group) => {
        // Grupos sem item visível para o papel atual (ex.: ADMINISTRAÇÃO
        // para nutricionista) não renderizam nem o título, para não deixar
        // uma categoria vazia na sidebar.
        const visibleItems = group.items.filter((item) => !item.adminOnly || user?.role === "ADMINISTRADOR");
        if (visibleItems.length === 0) return null;
        return (
        <div key={group.title} className="sidebar-grupo mb-7">
          <div className="sidebar-grupo-titulo mb-2 px-3 text-[9px] font-bold tracking-[1.25px] text-[var(--muted)]">{group.title}</div>
          <nav className="space-y-1">
            {visibleItems.map(({ label, icon: Icon, href, adminHref, disabled }) => {
              // Destino do admin quando a tela dele é outra (financeiro e
              // relatórios exclusivos); o nutricionista usa o href comum.
              const destino = adminHref && user?.role === "ADMINISTRADOR" ? adminHref : href;
              const ativo = isActive(pathname, destino);
              return (
              <Fragment key={label}>
              {comTooltip(
                label,
                <button
                  onClick={() => {
                    if (disabled) {
                      toast.error("Área ainda não disponível.");
                      return;
                    }
                    goTo(destino)
                  }}
                  disabled={disabled}
                  aria-label={label}
                  data-tour={TOUR_POR_HREF[href]}
                  aria-current={ativo ? "page" : undefined}
                  className={`nav-item ${ativo ? "active" : ""} ${disabled ? "disabled" : ""}`}
                >
                  <Icon
                    size={17}
                    strokeWidth={1.8}
                  />
                    <span className="nav-label">{label}</span>
                </button>,
              )}
              </Fragment>
              );
            })}
          </nav>
        </div>
        );
      })}
        </div>

        <div className="mt-auto">
          <WarningPayment />

          {comTooltip(
            "Configurações",
            <button
              onClick={() => {
                goTo(SETTINGS_HREF)
              }}
              aria-label="Configurações"
              aria-current={isActive(pathname, SETTINGS_HREF) ? "page" : undefined}
              className={`nav-item mb-4 ${isActive(pathname, SETTINGS_HREF) ? "active" : ""}`}
            >
              <Settings size={17} /><span className="nav-label">Configurações</span>
            </button>,
          )}

          {comTooltip(
            "Sair",
            <button
              onClick={handleLogout}
              aria-label="Sair"
              className="nav-item mb-4"
            >
              <LogOut size={17} /><span className="nav-label">Sair</span>
            </button>,
          )}

          {/* Recolher/expandir a sidebar (só desktop: no mobile o CSS
              esconde este botão e o drawer segue como antes). A
              preferência fica salva em localStorage. */}
          {comTooltip(
            "Expandir menu",
            <button
              type="button"
              onClick={alternarRecolhida}
              aria-label={recolhida ? "Expandir menu lateral" : "Recolher menu lateral"}
              aria-expanded={!recolhida}
              className="nav-item sidebar-alternar mb-4"
            >
              {recolhida ? <ChevronsRight size={17} /> : <ChevronsLeft size={17} />}
              <span className="nav-label">Recolher menu</span>
            </button>,
          )}

          {user &&
            <div className="sidebar-usuario flex items-center gap-3 border-t border-[var(--line)] px-2 pt-4">
              {comTooltip(
                `${nomeComPrefixo(user.nome, user.prefixoNome)} — ${user.role === "ADMINISTRADOR" ? "Administrador" : "Nutricionista clínico"}`,
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--green-soft)] text-[11px] font-bold text-[var(--ink-soft)]">
                  {getInitials(user.nome)}
                </div>,
                "",
              )}
              <div className="sidebar-usuario-texto min-w-0 flex-1">
                <div className="truncate text-[12px] font-bold">
                  {nomeComPrefixo(user.nome, user.prefixoNome)}
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--muted)]">
                  {user.role === "ADMINISTRADOR" ? "Administrador" : "Nutricionista clínico"}
                </div>
              </div>
            </div>
          }
      </div>
      <style jsx>{`
        .disabled:hover {
          cursor: not-allowed;
          background-color: var(--red-soft);
          transition: background-color 0.3s ease;
        }
      `}</style>
    </aside>
  </>
  );
}