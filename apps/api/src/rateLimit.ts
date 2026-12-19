import type { FastifyRequest } from "fastify";
import type {
  RateLimitPluginOptions,
  errorResponseBuilderContext,
} from "@fastify/rate-limit";

export const RATE_LIMIT_ERROR_CODE = "LIMITE_REQUISICOES_EXCEDIDO";

/**
 * Limites por IP nas rotas de auth. Cada rota tem seu próprio balde
 * (o plugin cria um store filho por rota), então tentativas de login não
 * consomem o limite de recuperação de senha e vice-versa.
 *
 * Valores escolhidos para um piloto pequeno (~10 nutricionistas): rígidos
 * o bastante para travar força bruta e cadastro em massa, folgados o
 * bastante para não travar uso legítimo.
 */
export const AUTH_RATE_LIMITS = {
  /** Força bruta de senha: 10 tentativas por IP a cada 15 minutos. */
  login: { max: 10, timeWindow: "15 minutes" },
  /** Cadastro em massa: 5 contas por IP por hora. */
  register: { max: 5, timeWindow: "1 hour" },
  /** Tentativa de adivinhar token de verificação: 10 tentativas por IP a cada 15 minutos. */
  verifyEmail: { max: 10, timeWindow: "15 minutes" },
  /** Bombardeio de e-mails de verificação: 5 pedidos por IP por hora. */
  resendVerification: { max: 5, timeWindow: "1 hour" },
  /** Bombardeio de e-mails: 5 pedidos por IP por hora. */
  forgotPassword: { max: 5, timeWindow: "1 hour" },
  /** Tentativa de adivinhar token: 10 tentativas por IP a cada 15 minutos. */
  resetPassword: { max: 10, timeWindow: "15 minutes" },
  /** Tentativa de adivinhar o token de confirmação da troca de e-mail: mesmo limite do reset. */
  emailChangeConfirm: { max: 10, timeWindow: "15 minutes" },
  /** Tentativa de adivinhar o token de cancelamento da troca ("Não fui eu"): mesmo limite do reset. */
  emailChangeCancel: { max: 10, timeWindow: "15 minutes" },
  /** Renovação de sessão: limite folgado, só contra cliente com defeito. */
  refresh: { max: 60, timeWindow: "15 minutes" },
  /** Tentativa de adivinhar o token de restauração de conta: mesmo limite do reset. */
  restaurarConta: { max: 10, timeWindow: "15 minutes" },
  /** Deletar a conta exige a senha atual: limite contra força bruta da senha com sessão aberta. */
  deletarConta: { max: 5, timeWindow: "15 minutes" },
  /** Login do paciente no aplicativo: mesmo teto do login web, em balde próprio. */
  pacienteLogin: { max: 10, timeWindow: "15 minutes" },
  /** Renovação da sessão do paciente: mesmo teto folgado do refresh web. */
  pacienteRefresh: { max: 60, timeWindow: "15 minutes" },
  /** Troca de senha do paciente exige a atual: mesmo teto de deletar conta. */
  pacienteSenha: { max: 5, timeWindow: "15 minutes" },
} as const;

/**
 * Webhook do Asaas (achado M4): limite por IP generoso, só contra
 * inundação da rota pública. 300/minuto fica muito acima de qualquer
 * rajada legítima do gateway num piloto de ~10 nutricionistas
 * (eventos de assinatura/cobrança são raros e os retries do Asaas
 * são espaçados), então um evento válido nunca é rejeitado pelo
 * limite — quem passa dele é tráfego abusivo, que recebe 429.
 */
/**
 * Conferência pública do recibo (layout R1): rota sem login cujo
 * código tem 100 bits — adivinhar é inviável, o limite é contra
 * varredura/enumeração e inundação. 30 conferências por IP a cada 15
 * minutos cobrem uso legítimo (QR escaneado, código digitado com
 * erro, rede compartilhada de clínica) sem deixar varredura correr.
 */
export const RECIBO_VERIFICACAO_RATE_LIMIT = { max: 30, timeWindow: "15 minutes" } as const;

export const ASAAS_WEBHOOK_RATE_LIMIT = { max: 300, timeWindow: "1 minute" } as const;

/**
 * Envio de mensagem na caixa paciente–nutricionista (pacote 9):
 * caixa de correios, não conversa em tempo real — 30 envios por IP
 * a cada 15 minutos cobram folga de uso legítimo (inclusive rede
 * compartilhada de clínica) e seguram inundação da caixa e do sino
 * de notificações.
 */
export const MENSAGEM_RATE_LIMIT = { max: 30, timeWindow: "15 minutes" } as const;

type RateLimitError = Error & { statusCode: number; codigo: string };

/**
 * Mensagem genérica de limite, compartilhada pelo limite por IP e
 * pelo limite por conta (`accountRateLimit.ts`): não diz qual balde
 * estourou nem se a conta existe.
 */
export function rateLimitMessageFromMs(ms: number): string {
  const segundos = Math.ceil(ms / 1000);
  if (segundos >= 60) {
    const minutos = Math.ceil(segundos / 60);
    return `Muitas tentativas. Tente novamente em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`;
  }
  return `Muitas tentativas. Tente novamente em ${segundos} ${segundos === 1 ? "segundo" : "segundos"}.`;
}

function rateLimitMessage(context: errorResponseBuilderContext): string {
  return rateLimitMessageFromMs(context.ttl);
}

/**
 * O plugin lança o retorno deste builder e o erro cai no handler global
 * de app.ts, que formata `{ codigo, mensagem }`. Por isso o erro carrega
 * `statusCode` (429) e `codigo` — sem isso o handler responderia
 * `REQUISICAO_INVALIDA` com a mensagem padrão em inglês do plugin.
 */
export function buildRateLimitError(
  context: errorResponseBuilderContext
): RateLimitError {
  const error = new Error(rateLimitMessage(context)) as RateLimitError;
  error.statusCode = context.statusCode;
  error.codigo = RATE_LIMIT_ERROR_CODE;
  return error;
}

export const rateLimitOptions: RateLimitPluginOptions = {
  // Só as rotas com `config.rateLimit` são limitadas (auth e webhook).
  global: false,
  // Store em memória (padrão): uma única instância, sem Redis.
  errorResponseBuilder: (
    _request: FastifyRequest,
    context: errorResponseBuilderContext
  ) => buildRateLimitError(context),
};

/** Envio do plano por e-mail ao paciente: teto por IP contra spam. */
export const PLANO_EMAIL_RATE_LIMIT = { max: 20, timeWindow: "1 hour" } as const;
