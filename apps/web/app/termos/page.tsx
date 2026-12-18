import MarketingHeader from "../../components/marketing/MarketingHeader";
import MarketingFooter from "../../components/marketing/MarketingFooter";
import { TermoLgpdTexto } from "../../components/termo-lgpd-texto";

/**
 * Página pública de termos e privacidade: o mesmo texto vigente do
 * modal de consentimento e de Configurações > Termos e direitos
 * (`TERMO_SECOES` no shared), para poder ser lido antes do cadastro.
 * Visual no padrão do site (globals.css: `.panel`, `.section-title`
 * 15px, `.section-subtitle` 11px, escala 11/12/13px, `mb-5`).
 */
export default function TermosPage() {
  return (
    <main className="min-h-screen bg-[#fbfcf8] text-slate-900">
      <MarketingHeader />
      <section className="mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="entrada-suave">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Termos e privacidade
          </h1>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            O texto abaixo é o termo vigente do SalgaApp, o mesmo que você
            lê e aceita no primeiro acesso à conta.
          </p>
          <div className="panel mb-5 mt-8 p-6 sm:p-8">
            <h2 className="section-title mb-5">Termo de uso e privacidade</h2>
            <TermoLgpdTexto />
          </div>
        </div>
      </section>
      <MarketingFooter />
    </main>
  );
}
