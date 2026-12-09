'use client';

import "./../globals.css";
import { SideBar } from "../../components/layout/sidebar";
import { useState } from "react";
import { HeaderApp } from "../../components/layout/header";
import { Toaster } from "sonner";
import { AuthBoundary } from "../../components/auth-boundary";
import { ModalHost } from "../../components/ui/modal/modal-host";
import { useThemeStore } from "../../stores/theme-store";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const theme = useThemeStore((state) => state.theme);

  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Salga App</title>
        <meta name="description" content="Gestão nutricional para profissionais" />
      </head>
      <body>
        <AuthBoundary>
          {/* .app-theme é o escopo do dark mode (ver app/globals.css): só a
              área logada recebe os tokens escuros; Toaster e ModalHost ficam
              dentro para herdarem o tema. Rotas públicas não têm .app-theme
              e permanecem sempre claras. */}
          <div className="app-theme min-h-screen">
            <Toaster position="top-right" richColors theme={theme} />
            <ModalHost />

            <SideBar open={sidebarOpen} onClose={() => setSidebarOpen(!sidebarOpen)} />
            <div>
              <HeaderApp onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
              {children}
            </div>
          </div>
        </AuthBoundary>
      </body>
    </html>
  );
}
