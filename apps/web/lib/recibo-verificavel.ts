/**
 * Recibo verificável (layout R1): URL pública de conferência e QR code
 * impressos no PDF do recibo, no lugar da linha de assinatura.
 *
 * A URL nasce da origem onde o sistema está sendo usado
 * (`window.location.origin`): o web é export estático e não conhece o
 * `APP_URL` da API, mas quem gera o recibo está, por definição, no
 * domínio público certo — é esse domínio que o paciente vai abrir ao
 * escanear o QR. Se `NEXT_PUBLIC_APP_URL` estiver definida no build
 * (ex.: domínio canônico diferente do acesso interno), ela manda;
 * trocar exige rebuild do web, como as outras `NEXT_PUBLIC_*`.
 */
export type VerificacaoReciboPdf = {
  codigo: string;
  url: string;
  /** PNG do QR code como data URL, pronto para o @react-pdf/renderer. */
  qrDataUrl: string;
};

export function montarUrlVerificacaoRecibo(
  codigo: string,
  origem?: string,
): string {
  const base = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    origem ||
    (typeof window !== "undefined" ? window.location.origin : "")
  ).replace(/\/+$/, "");
  return `${base}/verificar-recibo/?codigo=${encodeURIComponent(codigo)}`;
}

/**
 * Monta os dados de verificação do PDF: URL pública + QR code dela
 * (import dinâmico da biblioteca `qrcode`, como os outros PDFs, para
 * não pesar o bundle inicial do financeiro).
 */
export async function montarVerificacaoRecibo(
  codigo: string,
  origem?: string,
): Promise<VerificacaoReciboPdf> {
  const url = montarUrlVerificacaoRecibo(codigo, origem);
  const QRCode = (await import("qrcode")).default;
  const qrDataUrl = await QRCode.toDataURL(url, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
    color: { dark: "#1f2a22", light: "#ffffff" },
  });
  return { codigo, url, qrDataUrl };
}
