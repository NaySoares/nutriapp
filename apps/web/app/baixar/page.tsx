import Link from "next/link";
import MarketingHeader from "../../components/marketing/MarketingHeader";
import MarketingFooter from "../../components/marketing/MarketingFooter";

/**
 * Página do aplicativo do paciente. O aplicativo ainda não foi
 * lançado (decisão futura, sem data): esta página existe para quem
 * chega por links antigos e diz isso com clareza, sem botões de loja
 * nem promessa de disponibilidade. Hoje o paciente recebe o plano
 * alimentar em PDF por e-mail.
 */
export default function DownloadPage() {
  return (
    <main className="min-h-screen bg-[#fbfcf8] text-slate-900">
      <MarketingHeader />
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -right-28 top-0 h-[35rem] w-[35rem] rounded-full bg-emerald-100/70 blur-3xl" />
          <div className="absolute -left-32 bottom-0 h-72 w-72 rounded-full bg-lime-100/60 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
          <div className="entrada-suave">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-900/10 bg-white/80 px-3.5 py-2 text-xs font-semibold text-emerald-900 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-600" />
              Aplicativo do paciente
            </p>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-slate-950 sm:text-5xl">
              Ainda não há aplicativo para baixar.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
              O aplicativo do paciente ainda não foi lançado. Hoje, o plano
              alimentar chega ao paciente em PDF por e-mail, em versão
              simples para seguir no dia a dia.
            </p>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-600">
              Você é paciente? Peça o plano ao seu nutricionista. Você é
              nutricionista? A gestão do consultório é pelo site, com 15
              dias grátis para testar.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/cadastro" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-900/15 transition motion-safe:hover:-translate-y-0.5 hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-700/20">
                Testar 15 dias grátis
              </Link>
              <Link href="/precos" className="inline-flex min-h-12 items-center justify-center rounded-full border border-slate-200 bg-white/80 px-6 py-3 text-sm font-semibold text-slate-800 transition hover:border-emerald-300 hover:bg-white">
                Conhecer o plano
              </Link>
            </div>
          </div>
        </div>
      </section>
      <MarketingFooter />
    </main>
  );
}
