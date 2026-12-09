import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Salga App",
  description: "Gestão nutricional para profissionais"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{metadata.title as string}</title>
        <meta name="description" content={metadata.description as string} />
        {/* Aplica o tema (salvo ou do sistema) antes da pintura, sem flash. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("salgaapp-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        {/* <Header /> */}
        {children}
      </body>
    </html>
  );
}
