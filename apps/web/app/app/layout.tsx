'use client';

import { SideBar } from "../../components/layout/sidebar";
import { useEffect, useState } from "react";
import { HeaderApp } from "../../components/layout/header";
import { PersonaBanner } from "../../components/layout/persona-banner";
import { AssinaturaBanner } from "../../components/layout/assinatura-banner";
import { Toaster } from "sonner";
import { AuthBoundary } from "../../components/auth-boundary";
import { ModalHost } from "../../components/ui/modal/modal-host";
import { useThemeStore } from "../../stores/theme-store";
import { useSidebarStore } from "../../stores/sidebar-store";

export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const theme = useThemeStore((state) => state.theme);
  const initSidebar = useSidebarStore((state) => state.initSidebar);

  // Sincroniza a store com a preferência de sidebar recolhida aplicada
  // pelo script anti-flash (localStorage) na montagem.
  useEffect(() => {
    initSidebar();
  }, [initSidebar]);

  // Layout aninhado do App Router: NÃO renderiza <html>/<head>/<body> —
  // só o RootLayout os tem. A versão anterior os renderizava e o HTML
  // estático saía com <html> e <body> duplicados (2x no dashboard),
  // o que quebrava a hidratação do React (a árvore do cliente não
  // batia com o DOM que o navegador monta) e triplicava o <title>.
  return (
    // .app-theme é o escopo do dark mode (ver app/globals.css): só a
    // área logada recebe os tokens escuros. Toaster, ModalHost e
    // AuthBoundary ficam dentro para herdarem o tema — o ModalHost faz
    // portal dos modais para um container próprio dentro daqui (nunca
    // para document.body, que está fora do escopo), e o AuthBoundary
    // renderiza o modal de acesso (assinatura cancelada / conta
    // bloqueada) também dentro. Rotas públicas não têm .app-theme e
    // permanecem sempre claras.
    <div className="app-theme min-h-screen">
      <AuthBoundary>
        <Toaster position="top-right" richColors theme={theme} />
        <ModalHost />

        <SideBar open={sidebarOpen} onClose={() => setSidebarOpen(!sidebarOpen)} />
        <div>
          <HeaderApp onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
          <PersonaBanner />
          <AssinaturaBanner />
          {children}
        </div>
      </AuthBoundary>
    </div>
  );
}
