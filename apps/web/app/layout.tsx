import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SalgaApp — o consultório digital do nutricionista",
  description: "Pacientes, agenda, planos alimentares e financeiro em um só lugar. Plano único de R$ 35/mês, com 15 dias grátis."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: o script anti-flash abaixo escreve
    // data-theme e data-sidebar no <html> antes da primeira pintura (e antes da
    // hidratação), por desenho — o atributo do servidor (ausente) e o
    // do cliente (light/dark) divergem, e sem isso o React avisa de
    // hydration mismatch a cada carregamento. O <body> também suprime:
    // extensões do navegador injetam atributos nele (ex.:
    // cz-shortcut-listen="true"), que o HTML do servidor não tem — o
    // mesmo mismatch, fora do nosso controle. O <title> e as metas
    // (charset, viewport, description) vêm do `metadata` acima — as
    // tags manuais aqui duplicavam o HTML gerado (2 <title> no login,
    // 3 no dashboard, viewport e description duplicados).
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* Aplica o tema (salvo ou do sistema) e a sidebar recolhida
            (preferência salva) antes da pintura, sem flash: sem isso a
            área logada nasceria expandida e encolheria após a hidratação
            a cada carregamento para quem recolheu o menu. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("salgaapp-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t);var s=localStorage.getItem("salgaapp-sidebar-recolhida");document.documentElement.setAttribute("data-sidebar",s==="recolhida"?"recolhida":"expandida")}catch(e){}})();`,
          }}
        />
      </head>
      <body suppressHydrationWarning>
        {/* <Header /> */}
        {children}
      </body>
    </html>
  );
}
