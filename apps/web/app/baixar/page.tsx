import Link from "next/link";
import MarketingHeader from "../../components/marketing/MarketingHeader";
import MarketingFooter from "../../components/marketing/MarketingFooter";

/**
 * Página do aplicativo do paciente: ele está a caminho e chega em
 * breve (sem data anunciada). Enquanto isso, o paciente já recebe o
 * plano alimentar em PDF por e-mail, sem cadastro, e o consultório
 * do nutricionista funciona pelo site. Sem botões de loja até o
 * lançamento.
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
              O aplicativo do paciente está a caminho.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
              O SalgaApp está crescendo: o aplicativo do paciente chega em
              breve, para acompanhar o plano alimentar de perto, direto do
              celular.
            </p>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-600">
              Você é paciente? Seu plano já chega até você em PDF, direto
              do seu nutricionista — organizado refeição por refeição,
              para abrir no celular quando quiser, sem cadastro e sem
              aplicativo para baixar.
            </p>
            <p className="mt-4 max-w-xl text-sm leading-6 text-slate-600">
              Você é nutricionista? O consultório já funciona pelo site,
              com pacientes, planos, agenda e financeiro em um só lugar —
              e 15 dias grátis para testar.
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
