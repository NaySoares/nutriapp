/**
 * Abertura da página de pagamento (Asaas) em outra aba, sem tirar a
 * pessoa do SalgaApp.
 *
 * A URL da cobrança só existe depois da chamada assíncrona à API
 * (checkout/portal), e navegador bloqueia `window.open` fora do
 * clique. Por isso a aba em branco é aberta de forma síncrona no
 * clique (`abrirAbaPagamento`) e só depois navega para a URL
 * recebida (`navegarAbaPagamento`). Se o navegador bloquear mesmo
 * assim (retorna null) ou a aba for fechada antes da resposta, quem
 * chama oferece a mesma URL como link clicável — sem repetir a
 * chamada que cria a assinatura.
 *
 * Segurança: `window.open(url, "_blank", "noopener")` retorna null e
 * não permite navegar a aba depois, então a aba é aberta sem a flag
 * e o `opener` é anulado na hora (mesmo efeito do `noopener`: a
 * página de pagamento não alcança esta aba). O documento provisório
 * leva `referrer: no-referrer`, o equivalente ao `noreferrer` para a
 * navegação seguinte.
 */
export type AbaPagamento = Window | null;

/** Abre a aba provisória. Deve ser chamado no clique, antes de qualquer await. */
export function abrirAbaPagamento(): AbaPagamento {
  const aba = window.open("about:blank", "_blank");
  if (!aba) return null;
  try {
    aba.opener = null;
  } catch {
    // Sem acesso ao opener, a aba continua utilizável; o risco é só
    // a página de destino enxergar window.opener.
  }
  try {
    aba.document.open();
    aba.document.write(
      '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
        '<meta name="referrer" content="no-referrer">' +
        "<title>Abrindo a página de pagamento…</title></head>" +
        '<body style="font-family: system-ui, sans-serif; padding: 24px; color: #334155">' +
        "<p>Abrindo a página de pagamento…</p>" +
        "<p>Você pode voltar para a aba do SalgaApp ao concluir.</p>" +
        "</body></html>",
    );
    aba.document.close();
  } catch {
    // Aba em branco sem texto provisório continua válida.
  }
  return aba.closed ? null : aba;
}

/**
 * Leva a aba provisória para a URL da cobrança. False quando a aba
 * foi bloqueada/fechada — quem chama mostra o link clicável.
 */
export function navegarAbaPagamento(aba: AbaPagamento, url: string): boolean {
  if (!aba || aba.closed) return false;
  try {
    // replace: o "voltar" da aba de pagamento não cai no about:blank.
    aba.location.replace(url);
    return true;
  } catch {
    return false;
  }
}

/** Fecha a aba provisória quando a API recusa (nada para pagar). */
export function fecharAbaPagamento(aba: AbaPagamento): void {
  try {
    if (aba && !aba.closed) aba.close();
  } catch {
    // Aba já fechada ou inacessível: nada a fazer.
  }
}
