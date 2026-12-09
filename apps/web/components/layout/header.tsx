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
      <div className="flex items-center gap-3">
        <button
          className="mobile-menu rounded-lg border border-[var(--line)] p-2 text-[var(--ink-soft)]"
          aria-label="Abrir menu"
          onClick={onMenuClick}
        >
          <Menu size={18} />
        </button>

        <div>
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
      <div className="flex items-center gap-3">
        {config.actions}
        <ThemeToggle />
        <NotificationsBell />
      </div>
    </header>
  )
}