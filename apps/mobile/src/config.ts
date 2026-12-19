/**
 * Configuração do aplicativo vinda do ambiente.
 *
 * A única variável hoje é EXPO_PUBLIC_API_URL (ver .env.example): o endereço
 * da API do SalgaApp. Variáveis EXPO_PUBLIC_* são embutidas no aplicativo na
 * hora do build, então nada de segredo aqui — só endereço público.
 */

/** Endereço usado quando a variável não está definida (API local de desenvolvimento). */
export const API_URL_PADRAO = "http://localhost:3001";

/**
 * Normaliza o endereço da API: sem espaços, sem barra no final (para juntar
 * caminhos como `${apiUrl}/paciente/...` sem barra dupla) e só http/https.
 * Valor ausente ou inválido cai no padrão de desenvolvimento.
 */
export function normalizarApiUrl(valor: string | undefined): string {
  const limpo = valor?.trim().replace(/\/+$/, "");
  if (!limpo) return API_URL_PADRAO;
  try {
    const url = new URL(limpo);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return API_URL_PADRAO;
    }
    return limpo;
  } catch {
    return API_URL_PADRAO;
  }
}

/** Endereço da API já normalizado, pronto para as próximas telas usarem. */
export const apiUrl = normalizarApiUrl(process.env.EXPO_PUBLIC_API_URL);
