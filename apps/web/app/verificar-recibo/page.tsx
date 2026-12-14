'use client'

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ReciboVerificado } from "@salgaapp/shared";
import { AuthShell, FormMessage } from "../../components/auth-shell";
import { apiRequest } from "../../lib/api";

const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatarData(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

type Estado = "inicial" | "conferindo" | "ok" | "erro";

/**
 * Página pública de conferência do recibo verificável (layout R1),
 * sem login: quem recebeu o recibo escaneia o QR (o código vem na
 * query) ou digita o código impresso. A API devolve só o mínimo —
 * profissional, valor, data, número, iniciais do paciente e status
 * válido/cancelado (LGPD) — e o mesmo erro genérico para código
 * inválido, inexistente ou de lançamento excluído.
 */
function VerificarReciboPageContent() {
  const searchParams = useSearchParams();
  const codigoDaUrl = searchParams?.get("codigo") ?? "";
  const [codigo, setCodigo] = useState(codigoDaUrl);
  const [estado, setEstado] = useState<Estado>("inicial");
  const [recibo, setRecibo] = useState<ReciboVerificado | null>(null);

  async function conferir(valor: string) {
    if (!valor.trim()) return;
    setEstado("conferindo");
    setRecibo(null);
    try {
      const response = await apiRequest<{ recibo: ReciboVerificado }>(
        "/public/recibos/verificar",
        { method: "POST", data: { codigo: valor.trim() } },
      );
      setRecibo(response.recibo);
      setEstado("ok");
    } catch {
      setEstado("erro");
    }
  }

  useEffect(() => {
    if (codigoDaUrl) void conferir(codigoDaUrl);
    // Só na abertura da página (QR code): digitar outro código usa o botão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoDaUrl]);

  return (
    <AuthShell
      title="Conferir recibo"
      description="Confira a autenticidade de um recibo emitido pelo SalgaApp com o código impresso nele."
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void conferir(codigo);
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ink-soft)]">
            Código verificador
          </span>
          <input
            value={codigo}
            onChange={(event) => setCodigo(event.target.value)}
            placeholder="SALG-XXXX-XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            className="w-full rounded-lg border border-[var(--line)] px-3 py-2.5 text-[12px] uppercase outline-none focus:border-[var(--line-strong)]"
          />
        </label>
        <button
          type="submit"
          className="btn-primary w-full justify-center"
          disabled={estado === "conferindo" || !codigo.trim()}
        >
          {estado === "conferindo" ? "Conferindo..." : "Conferir recibo"}
        </button>
      </form>

      {estado === "erro" && (
        <div className="mt-5">
          <FormMessage
            message="Não foi possível conferir este recibo. Confira o código impresso e tente novamente."
            error
          />
        </div>
      )}

      {estado === "ok" && recibo && (
        <div className="mt-5 space-y-4">
          <FormMessage
            message={
              recibo.status === "valido"
                ? "Recibo válido."
                : "Este recibo foi cancelado e não vale mais."
            }
            error={recibo.status === "cancelado"}
          />
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">Profissional</dt>
              <dd className="text-right font-semibold">
                {recibo.profissionalNome}
                {recibo.crn ? ` — CRN ${recibo.crn}` : ""}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">Valor</dt>
              <dd className="text-right font-semibold">{money(recibo.valor)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">Data</dt>
              <dd className="text-right font-semibold">
                {formatarData(recibo.data)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--muted)]">Recibo nº</dt>
              <dd className="text-right font-semibold">{recibo.numero}</dd>
            </div>
            {recibo.pacienteIniciais && (
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--muted)]">Paciente</dt>
                <dd className="text-right font-semibold">
                  {recibo.pacienteIniciais}
                </dd>
              </div>
            )}
            {recibo.nfseNumero && (
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--muted)]">NFS-e nº</dt>
                <dd className="text-right font-semibold">{recibo.nfseNumero}</dd>
              </div>
            )}
          </dl>
          <p className="text-[11px] leading-5 text-[var(--muted)]">
            Por privacidade, esta página mostra só as iniciais do paciente
            e nenhum dado de saúde.
          </p>
        </div>
      )}
    </AuthShell>
  );
}

// O `useSearchParams()` exige Suspense boundary no export estático —
// mesmo padrão de verificar-email.
export default function VerificarReciboPage() {
  return (
    <Suspense>
      <VerificarReciboPageContent />
    </Suspense>
  );
}
