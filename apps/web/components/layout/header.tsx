import { Menu } from "lucide-react";
import { useHeaderStore } from "../../stores/header-store";
import { ThemeToggle } from "../theme-toggle";
import { NotificationsBell } from "./notifications-panel";

type HeaderApp = {
  onMenuClick?: () => void;
}

export function HeaderApp({ onMenuClick }: HeaderApp) {
  const config = useHeaderStore((state) => state.config);

  return (
    <header className="topbar">
      {/* Título ocupa o espaço livre (flex-1 + min-w-0): em telas pequenas
          ele encolhe/quebra em vez de empurrar as ações para fora da
          viewport; o botão de menu nunca encolhe. */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          className="mobile-menu shrink-0 rounded-lg border border-[var(--line)] p-2 text-[var(--ink-soft)]"
          aria-label="Abrir menu"
          onClick={onMenuClick}
        >
          <Menu size={18} />
        </button>

        <div className="min-w-0">
          {config.subtitle && (
            <div className="text-[11px] text-[var(--muted)]">
              {config.subtitle}
            </div>
          )}
          <div className="mt-1 text-[17px] font-bold tracking-[-.45px]">
            {config.title}
          </div>
        </div>
      </div>
      {/* Ações nunca encolhem (shrink-0) e quebram de linha dentro do
          próprio grupo quando não cabem; ml-auto as mantém à direita
          quando o .topbar quebra e elas caem para a segunda linha, e o
          header cresce em altura em vez de espremer o conteúdo numa
          única linha. */}
      <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-3">
        {config.actions}
        <ThemeToggle />
        <NotificationsBell />
      </div>
    </header>
  )
}