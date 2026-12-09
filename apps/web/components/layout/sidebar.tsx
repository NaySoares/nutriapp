'use client';

import { Apple, ArrowRight, HeartPulse, LogOut, MoreHorizontal, Settings, X, LayoutDashboard, Users, CalendarDays, Wallet, Utensils, FileUser, FileText, ShieldCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { usePathname, useRouter } from 'next/navigation';
import { toast } from "sonner";
import { useAuthStore } from "../../stores/auth-store";
import { apiRequest } from "../../lib/api";
import { getInitials } from "../../utils/name";

type NavItem = {
  label: string;
  icon: LucideIcon;
  href: string;
  disabled?: boolean;
  adminOnly?: boolean;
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
      { label: "Financeiro", icon: Wallet, href: "/app/financeiro", disabled: false},
      { label: "Relatórios", icon: FileText, href: "/app/relatorios", disabled: false },
      { label: "Auditoria", icon: ShieldCheck, href: "/app/auditoria", adminOnly: true },
    ]
  }
];

const SETTINGS_HREF = "/app/configuracoes";

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

export function SideBar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const clearUser = useAuthStore((state) => state.clearUser);

  const titleSideBar = "Salga App";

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
    return (
      <div className="mb-5 rounded-xl bg-[var(--panel-soft)] p-3.5">
        <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-soft)]">
          <HeartPulse size={15} />Pagamentos em atraso!
        </div>
        <p className="mb-3 text-[10px] leading-[1.6] text-[var(--muted)]">
          Mantenha seus acessos ativos e evite interrupções no uso do sistema. Regularize sua situação para continuar aproveitando todos os recursos.
        </p>
        <button
          onClick={() => toast.error("Área ainda não disponível.")}
          className="flex items-center gap-1 text-[10px] font-bold text-[var(--green-text)]">
            Ir para a área de pagamentos
            <ArrowRight size={12} />
        </button>
      </div>
    )
  }

  return (
    <>
    {open && <button aria-label="Fechar menu" className="fixed inset-0 z-10 bg-black/20 md:hidden" onClick={onClose} />}
    <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="mb-10 flex items-center gap-3 px-2">
          <div className="brand-mark">
            <Apple size={20} strokeWidth={2.2} />
          </div>
          <div>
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

        {navGroups.map((group) =>
        <div key={group.title} className="mb-7">
          <div className="mb-2 px-3 text-[9px] font-bold tracking-[1.25px] text-[var(--muted)]">{group.title}</div>
          <nav className="space-y-1">
            {group.items.filter((item) => !item.adminOnly || user?.role === "ADMINISTRADOR").map(({ label, icon: Icon, href, disabled }) =>
              <button
                key={label}
                onClick={() => {
                  if (disabled) {
                    toast.error("Área ainda não disponível.");
                    return;
                  }
                  goTo(href)
                }}
                disabled={disabled}
                className={`nav-item ${isActive(pathname, href) ? "active" : ""} ${disabled ? "disabled" : ""}`}
              >
                <Icon
                  size={17}
                  strokeWidth={1.8}
                />
                  <span>{label}</span>{label === "Agenda" && <span className="ml-auto rounded-md bg-[var(--panel)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">2</span>}
              </button>
            )}
          </nav>
        </div>)}

        <div className="mt-auto">
          <WarningPayment />

          <button
            onClick={() => {
              goTo(SETTINGS_HREF)
            }}
            className={`nav-item mb-4 ${isActive(pathname, SETTINGS_HREF) ? "active" : ""}`}
          >
            <Settings size={17} /><span>Configurações</span>
          </button>

          <button
            onClick={handleLogout}
            className="nav-item mb-4"
          >
            <LogOut size={17} /><span>Sair</span>
          </button>

          {user &&
            <div className="flex items-center gap-3 border-t border-[var(--line)] px-2 pt-4">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-[var(--green-soft)] text-[11px] font-bold text-[var(--ink-soft)]">
                {getInitials(user.nome)}
              </div>
              <div className="min-w-0 flex-1"><div className="truncate text-[12px] font-bold">
                {user.nome}
              </div>
              <div className="mt-0.5 text-[10px] text-[var(--muted)]">
                {user.role === "ADMINISTRADOR" ? "Administrador" : "Nutricionista clínico"}
              </div>
            </div>
            <button
              aria-label="Opções do perfil"
              onClick={() => toast.error("Área ainda não disponível.")}
              className="text-[var(--muted)]"
            >
              <MoreHorizontal size={18} />
            </button>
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