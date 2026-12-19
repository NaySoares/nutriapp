import * as SecureStore from "expo-secure-store";

/**
 * Sessão do paciente guardada no aparelho.
 *
 * Os tokens (access + refresh Bearer) ficam no armazenamento seguro
 * do sistema (Keychain no iOS, Keystore no Android) via
 * expo-secure-store — nunca em armazenamento comum nem em texto solto
 * no aplicativo. A senha nunca é guardada.
 */

export type SessaoSalva = {
  accessToken: string;
  refreshToken: string;
  /** Quando o access token vence (epoch em ms); o refresh rotaciona. */
  accessTokenExpiraEm: number;
};

const CHAVE_SESSAO = "salgaapp.sessaoPaciente";

/** Valida o que veio do armazenamento; qualquer dúvida = sem sessão. */
export function validarSessaoSalva(valor: unknown): SessaoSalva | null {
  if (!valor || typeof valor !== "object") return null;
  const sessao = valor as Record<string, unknown>;
  if (
    typeof sessao.accessToken !== "string" ||
    !sessao.accessToken ||
    typeof sessao.refreshToken !== "string" ||
    !sessao.refreshToken ||
    typeof sessao.accessTokenExpiraEm !== "number" ||
    !Number.isFinite(sessao.accessTokenExpiraEm)
  ) {
    return null;
  }
  return {
    accessToken: sessao.accessToken,
    refreshToken: sessao.refreshToken,
    accessTokenExpiraEm: sessao.accessTokenExpiraEm,
  };
}

export function montarSessaoSalva(
  tokens: {
    accessToken: string;
    refreshToken: string;
    accessTokenExpiraEmSegundos: number;
  },
  agora: number = Date.now(),
): SessaoSalva {
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    accessTokenExpiraEm: agora + tokens.accessTokenExpiraEmSegundos * 1000,
  };
}

export async function lerSessaoSalva(): Promise<SessaoSalva | null> {
  try {
    const bruto = await SecureStore.getItemAsync(CHAVE_SESSAO);
    if (!bruto) return null;
    return validarSessaoSalva(JSON.parse(bruto) as unknown);
  } catch {
    // Armazenamento indisponível ou conteúdo ilegível: entra de novo.
    return null;
  }
}

export async function gravarSessaoSalva(sessao: SessaoSalva): Promise<void> {
  await SecureStore.setItemAsync(CHAVE_SESSAO, JSON.stringify(sessao));
}

export async function limparSessaoSalva(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(CHAVE_SESSAO);
  } catch {
    // Sair não pode travar por falha do armazenamento.
  }
}

const CHAVE_TOKEN_PUSH = "salgaapp.tokenPushPaciente";

/**
 * Cópia local do registro de push deste aparelho (pacote 10), no
 * mesmo armazenamento seguro da sessão: é com ela que a tela de
 * avisos sabe que este aparelho já recebe, consegue desligar só ele
 * na API e o sair da conta desliga o aparelho antes de encerrar a
 * sessão — aviso de uma conta nunca continua num aparelho deslogado.
 */
export async function lerTokenPushGuardado(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(CHAVE_TOKEN_PUSH);
  } catch {
    return null;
  }
}

export async function guardarTokenPush(token: string): Promise<void> {
  await SecureStore.setItemAsync(CHAVE_TOKEN_PUSH, token);
}

export async function limparTokenPushGuardado(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(CHAVE_TOKEN_PUSH);
  } catch {
    // Sair/desligar não pode travar por falha do armazenamento.
  }
}
