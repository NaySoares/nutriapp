import Link from "next/link";

export function AuthShell({ children, title, description }: {
  children: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <main className="min-h-screen bg-slate-950 px-6 py-12 text-[var(--ink)]">
      <div className="mx-auto grid min-h-[calc(100vh-6rem)] max-w-5xl items-center gap-10 lg:grid-cols-[1fr_420px]">
        <section className="hidden text-white lg:block">
          <Link href="/" className="text-sm font-bold uppercase tracking-[0.3em] text-emerald-300">Salga App</Link>
          <h1 className="mt-8 max-w-lg text-5xl font-bold leading-tight">Cuidado nutricional organizado, humano e inteligente.</h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-[var(--muted)]">Tenha seus pacientes, medições e planos alimentares em um só lugar.</p>
        </section>
        <section className="rounded-3xl bg-[var(--panel)] p-8 shadow-2xl sm:p-10">
          <Link href="/" className="text-sm font-bold uppercase tracking-[0.25em] text-[var(--green-text)] lg:hidden">Salga App</Link>
          <h2 className="mt-5 text-3xl font-bold tracking-tight">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{description}</p>
          <div className="mt-8">{children}</div>
        </section>
      </div>
    </main>
  );
}

export function FormMessage({ message, error = false }: { message?: string; error?: boolean }) {
  if (!message) return null;
  return <p role={error ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-sm ${error ? "bg-[var(--red-soft)] text-[var(--red-text)]" : "bg-[var(--green-soft)] text-[var(--green-text)]"}`}>{message}</p>;
}
