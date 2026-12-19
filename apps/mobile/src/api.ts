import {
  atalhosPlanoDiarioResponseSchema,
  consultaPacienteResponseSchema,
  consultasPacienteResponseSchema,
  horariosConsultaPacienteResponseSchema,
  buscaAlimentosDiarioResponseSchema,
  diarioCalendarioResponseSchema,
  diarioDiaResponseSchema,
  mensagensResponseSchema,
  documentoPacienteResponseSchema,
  metasPacienteResponseSchema,
  notificacoesPacienteResponseSchema,
  pacienteAppContaResponseSchema,
  pacienteAppLoginResponseSchema,
  pacienteAppPerfilResponseSchema,
  pacienteAppRefreshResponseSchema,
  pacienteAppSenhaResponseSchema,
  registroDiarioResponseSchema,
  registroSaudeResponseSchema,
  saudePacienteResponseSchema,
  type AtalhosPlanoDiarioResponse,
  type ConsultaPacienteResponse,
  type ConsultasPacienteResponse,
  type HorariosConsultaPacienteResponse,
  type MarcarConsultaPacienteInput,
  type RemarcarConsultaPacienteInput,
  type BuscaAlimentosDiarioResponse,
  type DiarioCalendarioResponse,
  type DiarioDiaResponse,
  type MensagensResponse,
  type MetasPacienteResponse,
  type NotificacoesPacienteResponse,
  type PreferenciasNotificacaoPaciente,
  type PacienteAppContaResponse,
  pacienteInicioResponseSchema,
  pacienteListaComprasMarcacaoResponseSchema,
  pacienteListaComprasResponseSchema,
  pacientePlanoDetalheResponseSchema,
  pacientePlanoResponseSchema,
  type PacienteAppLoginResponse,
  type PacienteAppPerfilResponse,
  type PacienteAppRefreshResponse,
  type PacienteAppSenhaResponse,
  type DocumentoPacienteResponse,
  type RegistroDiarioInput,
  type RegistroDiarioResponse,
  type RegistroSaudeInput,
  type RegistroSaudeResponse,
  type SaudePacienteResponse,
  type TipoDocumentoPaciente,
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
  adaptarResumoDiario,
  adaptarResumoMetas,
  CAMINHO_RESUMO_DIARIO,
  CAMINHO_RESUMO_METAS,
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
  metodo?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  corpo?: unknown;
  /** Envio de arquivo (multipart): o fetch monta o Content-Type. */
  formulario?: FormData;
  accessToken?: string;
  tempoLimiteMs?: number;
};

async function chamar(caminho: string, opcoes: Opcoes = {}): Promise<unknown> {
  const controle = new AbortController();
  const relogio = setTimeout(
    () => controle.abort(),
    opcoes.tempoLimiteMs ?? TEMPO_LIMITE_MS,
  );
  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}${caminho}`, {
      method: opcoes.metodo ?? "GET",
      headers: {
        // Multipart não leva Content-Type manual: o fetch inclui a
        // fronteira (boundary) do FormData.
        ...(opcoes.formulario
          ? {}
          : { "Content-Type": "application/json" }),
        ...(opcoes.accessToken
          ? { Authorization: `Bearer ${opcoes.accessToken}` }
          : {}),
      },
      body: opcoes.formulario
        ? opcoes.formulario
        : opcoes.corpo === undefined
          ? undefined
          : JSON.stringify(opcoes.corpo),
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
 * Resumo do diário real (`GET /paciente/diario`), resiliente (ver
 * resumoOpcional.ts): qualquer falha vira null e o início mostra o
 * cartão sem número inventado. Atendimento pausado não bloqueia.
 */
export async function apiResumoDiarioOpcional(
  accessToken: string,
  data: string,
): Promise<ResumoDiarioPaciente | null> {
  try {
    const dados = await chamar(`${CAMINHO_RESUMO_DIARIO}?data=${data}`, {
      accessToken,
    });
    return adaptarResumoDiario(validar(diarioDiaResponseSchema, dados), data);
  } catch {
    return null;
  }
}

/**
 * Resumo das metas reais (`GET /paciente/metas`), resiliente como o
 * do diário. Calorias/proteína já vêm somadas do diário pela API.
 */
export async function apiResumoMetasOpcional(
  accessToken: string,
  data: string,
): Promise<ResumoMetasPaciente | null> {
  try {
    const dados = await chamar(CAMINHO_RESUMO_METAS, { accessToken });
    return adaptarResumoMetas(
      validar(metasPacienteResponseSchema, dados),
      data,
    );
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

// --- Diário alimentar (pacote 5) ---
// Atendimento pausado não bloqueia o diário: estas chamadas são as
// mesmas com o atendimento ativo ou pausado.

export async function apiDiarioDia(
  accessToken: string,
  data: string,
): Promise<DiarioDiaResponse> {
  const dados = await chamar(`/paciente/diario?data=${data}`, { accessToken });
  return validar(diarioDiaResponseSchema, dados);
}

export async function apiDiarioCalendario(
  accessToken: string,
  mes: string,
): Promise<DiarioCalendarioResponse> {
  const dados = await chamar(`/paciente/diario/calendario?mes=${mes}`, {
    accessToken,
  });
  return validar(diarioCalendarioResponseSchema, dados);
}

export async function apiDiarioCriar(
  accessToken: string,
  input: RegistroDiarioInput,
): Promise<RegistroDiarioResponse> {
  const dados = await chamar("/paciente/diario", {
    metodo: "POST",
    accessToken,
    corpo: input,
  });
  return validar(registroDiarioResponseSchema, dados);
}

export async function apiDiarioAtualizar(
  accessToken: string,
  registroId: string,
  input: RegistroDiarioInput,
): Promise<RegistroDiarioResponse> {
  const dados = await chamar(`/paciente/diario/${registroId}`, {
    metodo: "PATCH",
    accessToken,
    corpo: input,
  });
  return validar(registroDiarioResponseSchema, dados);
}

export async function apiDiarioExcluir(
  accessToken: string,
  registroId: string,
): Promise<void> {
  await chamar(`/paciente/diario/${registroId}`, {
    metodo: "DELETE",
    accessToken,
  });
}

export type ArquivoFotoEscolhido = {
  uri: string;
  nome: string;
  mime: string;
};

/**
 * Envia (ou troca) a foto da refeição em multipart, no mesmo formato
 * do exame/documento. Tempo limite maior: foto em rede móvel demora.
 */
export async function apiDiarioEnviarFoto(
  accessToken: string,
  registroId: string,
  arquivo: ArquivoFotoEscolhido,
): Promise<RegistroDiarioResponse> {
  const formulario = new FormData();
  formulario.append("arquivo", {
    uri: arquivo.uri,
    name: arquivo.nome,
    type: arquivo.mime,
  } as unknown as Blob);
  const dados = await chamar(`/paciente/diario/${registroId}/foto`, {
    metodo: "POST",
    accessToken,
    formulario,
    tempoLimiteMs: 60_000,
  });
  return validar(registroDiarioResponseSchema, dados);
}

export async function apiDiarioRemoverFoto(
  accessToken: string,
  registroId: string,
): Promise<RegistroDiarioResponse> {
  const dados = await chamar(`/paciente/diario/${registroId}/foto`, {
    metodo: "DELETE",
    accessToken,
  });
  return validar(registroDiarioResponseSchema, dados);
}

/**
 * Fonte da foto para o componente de imagem: a rota é autenticada
 * (Bearer), então a imagem leva o cabeçalho — nunca URL pública.
 */
export function fonteFotoDiario(
  fotoUrl: string,
  accessToken: string,
): { uri: string; headers: { Authorization: string } } {
  return {
    uri: `${apiUrl}${fotoUrl}`,
    headers: { Authorization: `Bearer ${accessToken}` },
  };
}

export async function apiDiarioBuscarAlimentos(
  accessToken: string,
  q: string,
): Promise<BuscaAlimentosDiarioResponse> {
  const dados = await chamar(
    `/paciente/diario/alimentos?q=${encodeURIComponent(q.trim())}`,
    { accessToken },
  );
  return validar(buscaAlimentosDiarioResponseSchema, dados);
}

export async function apiDiarioAtalhosPlano(
  accessToken: string,
): Promise<AtalhosPlanoDiarioResponse> {
  const dados = await chamar("/paciente/diario/atalhos-plano", {
    accessToken,
  });
  return validar(atalhosPlanoDiarioResponseSchema, dados);
}

/** Mensagem amigável de um erro da API (nunca o erro cru). */
export function mensagemAmigavel(erro: unknown, padrao: string): string {
  return erro instanceof ErroApi && erro.message ? erro.message : padrao;
}

/** Sessão vencida/revogada: a tela orienta a entrar de novo. */
export function ehSessaoExpirada(erro: unknown): boolean {
  return erro instanceof ErroApi && erro.status === 401;
}

/**
 * Metas do dia (pacote 6): conjunto escolhido pela nutricionista com
 * o progresso do período. Atendimento pausado não bloqueia metas —
 * são do paciente, como o diário.
 */
export async function apiMetas(
  accessToken: string,
): Promise<MetasPacienteResponse> {
  const dados = await chamar("/paciente/metas", { accessToken });
  return validar(metasPacienteResponseSchema, dados);
}

export async function apiRegistrarMeta(
  accessToken: string,
  metaId: string,
  registro: { valor?: number; feito?: boolean; nota?: string },
): Promise<MetasPacienteResponse> {
  const dados = await chamar(`/paciente/metas/${metaId}/registro`, {
    metodo: "PUT",
    accessToken,
    corpo: registro,
  });
  return validar(metasPacienteResponseSchema, dados);
}

export async function apiDesfazerMeta(
  accessToken: string,
  metaId: string,
): Promise<MetasPacienteResponse> {
  const dados = await chamar(`/paciente/metas/${metaId}/registro`, {
    metodo: "DELETE",
    accessToken,
  });
  return validar(metasPacienteResponseSchema, dados);
}

/**
 * Consultas (pacote 8): próximas e histórico, horários livres do
 * expediente dela, marcar, remarcar e cancelar com prazo. Na pausa
 * do atendimento, marcar e remarcar respondem 403 acolhedor da API;
 * listar e cancelar continuam.
 */
export async function apiConsultas(
  accessToken: string,
): Promise<ConsultasPacienteResponse> {
  const dados = await chamar("/paciente/consultas", { accessToken });
  return validar(consultasPacienteResponseSchema, dados);
}

export async function apiConsultasHorarios(
  accessToken: string,
  data: string,
  remarcandoId?: string,
): Promise<HorariosConsultaPacienteResponse> {
  const query = remarcandoId
    ? `?data=${data}&remarcandoId=${remarcandoId}`
    : `?data=${data}`;
  const dados = await chamar(`/paciente/consultas/horarios${query}`, {
    accessToken,
  });
  return validar(horariosConsultaPacienteResponseSchema, dados);
}

export async function apiMarcarConsulta(
  accessToken: string,
  input: MarcarConsultaPacienteInput,
): Promise<ConsultaPacienteResponse> {
  const dados = await chamar("/paciente/consultas", {
    metodo: "POST",
    accessToken,
    corpo: input,
  });
  return validar(consultaPacienteResponseSchema, dados);
}

export async function apiRemarcarConsulta(
  accessToken: string,
  consultaId: string,
  input: RemarcarConsultaPacienteInput,
): Promise<ConsultaPacienteResponse> {
  const dados = await chamar(`/paciente/consultas/${consultaId}/remarcar`, {
    metodo: "POST",
    accessToken,
    corpo: input,
  });
  return validar(consultaPacienteResponseSchema, dados);
}

export async function apiCancelarConsulta(
  accessToken: string,
  consultaId: string,
): Promise<ConsultaPacienteResponse> {
  const dados = await chamar(`/paciente/consultas/${consultaId}/cancelar`, {
    metodo: "POST",
    accessToken,
    corpo: {},
  });
  return validar(consultaPacienteResponseSchema, dados);
}

/**
 * Saúde e evolução (pacote 7): anotação do dia, gráfico com as
 * pesagens das consultas e exames/documentos enviados pelo
 * paciente. Atendimento pausado não bloqueia saúde — é do paciente,
 * como diário e metas.
 */
export async function apiSaude(
  accessToken: string,
): Promise<SaudePacienteResponse> {
  const dados = await chamar("/paciente/saude", { accessToken });
  return validar(saudePacienteResponseSchema, dados);
}

export async function apiRegistrarSaude(
  accessToken: string,
  input: RegistroSaudeInput,
): Promise<RegistroSaudeResponse> {
  const dados = await chamar("/paciente/saude/registro", {
    metodo: "PUT",
    accessToken,
    corpo: input,
  });
  return validar(registroSaudeResponseSchema, dados);
}

export async function apiExcluirRegistroSaude(
  accessToken: string,
  registroId: string,
): Promise<void> {
  await chamar(`/paciente/saude/registro/${registroId}`, {
    metodo: "DELETE",
    accessToken,
  });
}

export type ArquivoDocumentoEscolhido = {
  uri: string;
  nome: string;
  mime: string;
};

/**
 * Envia o exame/documento em multipart. O arquivo vai como
 * { uri, name, type } — o formato que o React Native entende para
 * ler o arquivo do aparelho. Tempo limite maior que o das chamadas
 * comuns: foto de exame em rede móvel demora mais.
 */
export async function apiEnviarDocumento(
  accessToken: string,
  dados: {
    titulo: string;
    tipo: TipoDocumentoPaciente;
    arquivo: ArquivoDocumentoEscolhido;
  },
): Promise<DocumentoPacienteResponse> {
  const formulario = new FormData();
  formulario.append("titulo", dados.titulo);
  formulario.append("tipo", dados.tipo);
  formulario.append("arquivo", {
    uri: dados.arquivo.uri,
    name: dados.arquivo.nome,
    type: dados.arquivo.mime,
  } as unknown as Blob);
  const resposta = await chamar("/paciente/saude/documentos", {
    metodo: "POST",
    accessToken,
    formulario,
    tempoLimiteMs: 60_000,
  });
  return validar(documentoPacienteResponseSchema, resposta);
}

export async function apiExcluirDocumento(
  accessToken: string,
  documentoId: string,
): Promise<void> {
  await chamar(`/paciente/saude/documentos/${documentoId}`, {
    metodo: "DELETE",
    accessToken,
  });
}

/**
 * Mensagens com a nutricionista (pacote 9): caixa de correios, sem
 * tempo real. Ler o histórico continua com o atendimento pausado;
 * enviar mensagem nova pausa (a API recusa com aviso acolhedor, e a
 * tela nem oferece o envio na pausa).
 */
export async function apiMensagens(
  accessToken: string,
): Promise<MensagensResponse> {
  const dados = await chamar("/paciente/mensagens", { accessToken });
  return validar(mensagensResponseSchema, dados);
}

export async function apiEnviarMensagem(
  accessToken: string,
  texto: string,
): Promise<MensagensResponse> {
  const dados = await chamar("/paciente/mensagens", {
    metodo: "POST",
    accessToken,
    corpo: { texto },
  });
  return validar(mensagensResponseSchema, dados);
}

/**
 * Avisos do paciente (pacote 10): preferências por tipo, horário de
 * silêncio e registro do aparelho para push. Atendimento pausado
 * não bloqueia — os avisos são do paciente, como diário e metas. O
 * token do aparelho só sobe; a resposta nunca o devolve.
 */
export async function apiNotificacoes(
  accessToken: string,
): Promise<NotificacoesPacienteResponse> {
  const dados = await chamar("/paciente/notificacoes", { accessToken });
  return validar(notificacoesPacienteResponseSchema, dados);
}

export async function apiSalvarPreferenciasNotificacao(
  accessToken: string,
  preferencias: PreferenciasNotificacaoPaciente,
): Promise<NotificacoesPacienteResponse> {
  const dados = await chamar("/paciente/notificacoes/preferencias", {
    metodo: "PUT",
    accessToken,
    corpo: preferencias,
  });
  return validar(notificacoesPacienteResponseSchema, dados);
}

export async function apiRegistrarDispositivo(
  accessToken: string,
  token: string,
  plataforma: "ios" | "android",
): Promise<NotificacoesPacienteResponse> {
  const dados = await chamar("/paciente/notificacoes/dispositivo", {
    metodo: "POST",
    accessToken,
    corpo: { token, plataforma },
  });
  return validar(notificacoesPacienteResponseSchema, dados);
}

export async function apiRemoverDispositivo(
  accessToken: string,
  token: string,
): Promise<NotificacoesPacienteResponse> {
  const dados = await chamar("/paciente/notificacoes/dispositivo", {
    metodo: "DELETE",
    accessToken,
    corpo: { token },
  });
  return validar(notificacoesPacienteResponseSchema, dados);
}

/**
 * Conta e direitos (pacote 11): dados pessoais da ficha, acesso e
 * termo aceito. Atendimento pausado não bloqueia — conta e direitos
 * são do paciente. Troca de senha e logout reusam `apiTrocarSenha`
 * (senha atual obrigatória, outras sessões revogadas na API) e
 * `apiLogout` acima.
 */
export async function apiConta(
  accessToken: string,
): Promise<PacienteAppContaResponse> {
  const dados = await chamar("/paciente/conta", { accessToken });
  return validar(pacienteAppContaResponseSchema, dados);
}
