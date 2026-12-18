import Link from "next/link";
import { PLANOS_ASSINATURA } from "@salgaapp/shared";
import MarketingHeader from "../../components/marketing/MarketingHeader";
import MarketingFooter from "../../components/marketing/MarketingFooter";

/**
 * Página pública de preços — plano único de R$ 35/mês (decisão do usuário
 * em 2026-12-09). O plano vem de `PLANOS_ASSINATURA` (shared), a mesma
 * fonte que a API devolve em `GET /me/subscription`: um só plano, sem
 * variação anual e sem parâmetro `?plano=` no cadastro.
 */
const plano = PLANOS_ASSINATURA[0]!; // O catálogo tem sempre o plano único.

const recursosExtras = [
  "Biblioteca de alimentos",
  "Modelos reutilizáveis de planos",
];

function Check() {
  return <svg className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m4 10 4 4 8-8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-[#fbfcf8] text-slate-900">
      <MarketingHeader />
      <section className="relative overflow-hidden pb-16 pt-14 sm:pb-20 sm:pt-20">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-0 h-96 w-[48rem] -translate-x-1/2 rounded-full bg-emerald-100/60 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-7xl px-5 sm:px-8 lg:px-10">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-900/10 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 shadow-sm"><span className="h-2 w-2 rounded-full bg-emerald-600" />Plano único</p>
            <h1 className="mt-6 text-4xl font-semibold tracking-[-0.04em] text-slate-950 sm:text-5xl">Tudo o que o consultório precisa, em um só plano.</h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">R$ 35 por mês, tudo incluído. Comece com 15 dias grátis, sem pedir cartão no cadastro.</p>
          </div>

          <div className="entrada-suave mx-auto mt-12 max-w-xl">
            <article className="relative flex flex-col rounded-[1.75rem] border border-emerald-700 bg-white p-6 shadow-sm ring-2 ring-emerald-700/10 sm:p-7">
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-800 px-4 py-1.5 text-[11px] font-bold text-white shadow-md">Plano único</div>
              <div>
                <p className="text-lg font-bold text-slate-950">Plano Único</p>
                <p className="mt-2 min-h-12 text-sm leading-6 text-slate-600">{plano.descricao}</p>
              </div>
              <div className="mt-6 border-b border-slate-100 pb-6">
                <div className="flex items-end gap-1.5">
                  <span className="text-4xl font-semibold tracking-tight text-slate-950">{plano.preco}</span>
                </div>
                <p className="mt-2 text-xs text-slate-500">Cobrança mensal · cartão, Pix ou boleto · cancele quando quiser</p>
                <p className="mt-4 rounded-xl bg-[#f5f8f2] px-3.5 py-2.5 text-xs font-semibold text-slate-700">Pacientes ilimitados</p>
              </div>
              <ul className="mt-6 flex-1 space-y-3.5">
                {[...plano.recursos, ...recursosExtras].map((feature) => <li key={feature} className="flex gap-2.5 text-sm leading-5 text-slate-700"><Check />{feature}</li>)}
              </ul>
              <Link href="/cadastro" className="mt-8 inline-flex min-h-12 items-center justify-center rounded-full bg-emerald-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-900 focus:outline-none focus:ring-4 focus:ring-emerald-700/20">
                Testar 15 dias grátis
              </Link>
            </article>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200/70 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 lg:px-10">
          <div className="grid gap-10 md:grid-cols-[.8fr_1.2fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">Sem letra miúda</p>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight text-slate-950">Um plano, tudo incluído.</h2>
              <p className="mt-4 text-sm leading-7 text-slate-600">O que está incluído, quanto custa, como pagar e como cancelar.</p>
            </div>
            <div className="space-y-3">
              {[
                { q: "Posso conhecer a plataforma antes de pagar?", a: "Sim. Toda conta nova começa com 15 dias gratuitos, com acesso a tudo e sem pedir cartão no cadastro. Depois, a assinatura de R$ 35 por mês é feita em Configurações > Plano." },
                { q: "O que está incluído no plano único?", a: "Tudo no sistema: pacientes e histórico, medições e evolução, planos alimentares, agenda, financeiro e relatórios — sem módulos pagos à parte." },
                { q: "Como pago?", a: "Com cartão, Pix ou boleto. No cartão a cobrança é automática todo mês; no Pix e no boleto, você paga todo mês." },
                { q: "Posso cancelar quando quiser?", a: "Sim. Cancele a qualquer momento em Configurações > Plano; o acesso continua até o fim do período já pago." },
              ].map((item) => (
                <details key={item.q} className="group rounded-2xl border border-slate-200 px-5 py-4 open:border-emerald-200 open:bg-emerald-50/40">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-slate-900">
                    {item.q}<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-sm leading-6 text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="px-5 py-16 sm:px-8 sm:py-20">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-6 rounded-[1.75rem] bg-emerald-900 p-7 text-white sm:p-10 md:flex-row md:items-center">
          <div><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Pronto para organizar sua rotina?</h2><p className="mt-2 text-sm leading-6 text-emerald-50/80">Teste grátis por 15 dias, com tudo incluído.</p></div>
          <Link href="/cadastro" className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-white px-6 py-3 text-sm font-semibold text-emerald-950 hover:bg-emerald-50">Testar 15 dias grátis</Link>
        </div>
      </section>
      <MarketingFooter />
    </main>
  );
}
