import {
  pacienteAppLoginResponseSchema,
  pacienteAppPerfilResponseSchema,
  pacienteAppRefreshResponseSchema,
  pacienteAppSenhaResponseSchema,
  pacienteInicioResponseSchema,
  pacienteListaComprasMarcacaoResponseSchema,
  pacienteListaComprasResponseSchema,
  pacientePlanoDetalheResponseSchema,
  pacientePlanoResponseSchema,
  type PacienteAppLoginResponse,
  type PacienteAppPerfilResponse,
  type PacienteAppRefreshResponse,
  type PacienteAppSenhaResponse,
  type PacienteInicioResponse,
  type PacienteListaComprasMarcacaoResponse,
  type PacienteListaComprasResponse,
  type PacientePlanoDetalheResponse,
  type PacientePlanoResponse,
  type ResumoDiarioPaciente,
  type ResumoMetasPaciente,
} from "@salgaapp/shared";
import { apiUrl } from "./config";
import {
  CAMINHO_RESUMO_DIARIO,
  CAMINHO_RESUMO_METAS,
  interpretarResumoDiario,
  interpretarResumoMetas,
} from "./resumoOpcional";
import { textosAcesso } from "./textos";

/**
 * Cliente da API do paciente (tokens Bearer, sem cookie).
 *
 * Toda resposta é validada com os schemas do shared: resposta fora do
 * contrato vira mensagem amigável, nunca erro cru de validação na
 * tela. Erro de login é genérico (a API não revela se a conta
 * existe) e o aplicativo mantém esse cuidado no texto.
 */

export class ErroApi extends Error {
  readonly codigo: string;
  readonly status: number;

  constructor(codigo: string, mensagem: string, status: number) {
    super(mensagem);
    this.codigo = codigo;
    this.status = status;
  }
}

const TEMPO_LIMITE_MS = 15_000;

type Opcoes = {
  metodo?: "GET" | "POST";
  corpo?: unknown;
  accessToken?: string;
};

async function chamar(caminho: string, opcoes: Opcoes = {}): Promise<unknown> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}${caminho}`, {
      method: opcoes.metodo ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(opcoes.accessToken
          ? { Authorization: `Bearer ${opcoes.accessToken}` }
          : {}),
      },
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
      signal: controle.signal,
    });
  } catch {
    throw new ErroApi("SEM_CONEXAO", textosAcesso.login.semConexao, 0);
  } finally {
    clearTimeout(relogio);
  }

  const dados: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = (dados ?? {}) as { codigo?: unknown; mensagem?: unknown };
    const codigo =
      typeof erro.codigo === "string" ? erro.codigo : "ERRO_GENERICO";
    // Credencial errada não revela existência de conta: texto único.
    const mensagem =
      codigo === "CREDENCIAIS_INVALIDAS"
        ? textosAcesso.login.credenciaisInvalidas
        : typeof erro.mensagem === "string" && erro.mensagem
          ? erro.mensagem
          : textosAcesso.login.erroGenerico;
    throw new ErroApi(codigo, mensagem, resposta.status);
  }
  return dados;
}

function validar<T>(
  schema: { safeParse: (valor: unknown) => { success: boolean; data?: T } },
  dados: unknown,
): T {
  const resultado = schema.safeParse(dados);
  if (!resultado.success || resultado.data === undefined) {
    throw new ErroApi(
      "RESPOSTA_INVALIDA",
      textosAcesso.login.erroGenerico,
      0,
    );
  }
  return resultado.data;
}

export async function apiLogin(
  email: string,
  senha: string,
): Promise<PacienteAppLoginResponse> {
  const dados = await chamar("/paciente/auth/login", {
    metodo: "POST",
    corpo: { email: email.trim().toLowerCase(), senha },
  });
  return validar(pacienteAppLoginResponseSchema, dados);
}

export async function apiRefresh(
  refreshToken: string,
): Promise<PacienteAppRefreshResponse> {
  const dados = await chamar("/paciente/auth/refresh", {
    metodo: "POST",
    corpo: { refreshToken },
  });
  return validar(pacienteAppRefreshResponseSchema, dados);
}

export async function apiPerfil(
  accessToken: string,
): Promise<PacienteAppPerfilResponse> {
  const dados = await chamar("/paciente/me", { accessToken });
  return validar(pacienteAppPerfilResponseSchema, dados);
}

export async function apiTrocarSenha(
  accessToken: string,
  senhaAtual: string,
  senhaNova: string,
): Promise<PacienteAppSenhaResponse> {
  const dados = await chamar("/paciente/senha", {
    metodo: "POST",
    accessToken,
    corpo: { senhaAtual, senhaNova },
  });
  return validar(pacienteAppSenhaResponseSchema, dados);
}

export async function apiConsentir(
  accessToken: string,
  versaoTermo: string,
): Promise<void> {
  await chamar("/paciente/consentimento", {
    metodo: "POST",
    accessToken,
    corpo: { versaoTermo, aceito: true },
  });
}

/** Resumo do dia (pacote 4): plano, refeições de hoje e próxima consulta. */
export async function apiInicio(
  accessToken: string,
): Promise<PacienteInicioResponse> {
  const dados = await chamar("/paciente/inicio", { accessToken });
  return validar(pacienteInicioResponseSchema, dados);
}

/** Plano atual completo + anteriores resumidos. */
export async function apiPlano(
  accessToken: string,
): Promise<PacientePlanoResponse> {
  const dados = await chamar("/paciente/plano", { accessToken });
  return validar(pacientePlanoResponseSchema, dados);
}

/** Um plano do próprio paciente, em leitura (anterior ou atual). */
export async function apiPlanoDetalhe(
  accessToken: string,
  planoId: string,
): Promise<PacientePlanoDetalheResponse> {
  const dados = await chamar(`/paciente/planos/${planoId}`, { accessToken });
  return validar(pacientePlanoDetalheResponseSchema, dados);
}

/** Lista de compras derivada do plano atual, com as marcações. */
export async function apiListaCompras(
  accessToken: string,
): Promise<PacienteListaComprasResponse> {
  const dados = await chamar("/paciente/plano/lista-compras", {
    accessToken,
  });
  return validar(pacienteListaComprasResponseSchema, dados);
}

export async function apiMarcarItemListaCompras(
  accessToken: string,
  chave: string,
  marcado: boolean,
): Promise<PacienteListaComprasMarcacaoResponse> {
  const dados = await chamar("/paciente/plano/lista-compras/marcacao", {
    metodo: "POST",
    accessToken,
    corpo: { chave, marcado },
  });
  return validar(pacienteListaComprasMarcacaoResponseSchema, dados);
}

export async function apiLimparListaCompras(
  accessToken: string,
): Promise<void> {
  await chamar("/paciente/plano/lista-compras/limpar", {
    metodo: "POST",
    accessToken,
    corpo: {},
  });
}

/**
 * Resumo do diário, opcional e resiliente (ver resumoOpcional.ts):
 * qualquer falha — inclusive a rota ainda não existir — vira null e o
 * início mostra o cartão sem número inventado.
 */
export async function apiResumoDiarioOpcional(
  accessToken: string,
  data: string,
): Promise<ResumoDiarioPaciente | null> {
  try {
    const dados = await chamar(`${CAMINHO_RESUMO_DIARIO}?data=${data}`, {
      accessToken,
    });
    return interpretarResumoDiario(dados, data);
  } catch {
    return null;
  }
}

/** Resumo das metas, opcional e resiliente como o do diário. */
export async function apiResumoMetasOpcional(
  accessToken: string,
  data: string,
): Promise<ResumoMetasPaciente | null> {
  try {
    const dados = await chamar(`${CAMINHO_RESUMO_METAS}?data=${data}`, {
      accessToken,
    });
    return interpretarResumoMetas(dados, data);
  } catch {
    return null;
  }
}

/** Logout é idempotente na API; falha de rede não impede sair daqui. */
export async function apiLogout(
  accessToken: string | undefined,
  refreshToken: string | undefined,
): Promise<void> {
  try {
    await chamar("/paciente/auth/logout", {
      metodo: "POST",
      accessToken,
      corpo: refreshToken ? { refreshToken } : {},
    });
  } catch {
    // A sessão local é limpa de qualquer forma por quem chama.
  }
}
