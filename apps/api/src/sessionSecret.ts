import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ACCESS_TTL_SECONDS } from "./sessionPolicy.js";

/**
 * Segredo que assina o access token (segurança item 5 — B2).
 *
 * Antes, `SESSION_SECRET` só era validado quando um token era criado
 * ou lido: com o segredo ausente, a API subia e todas as rotas
 * autenticadas respondiam 500. Agora a inicialização valida e falha
 * rápido (`server.ts` sempre; `buildApp` em produção).
 *
 * Rotação sem derrubar sessões: `SESSION_SECRET` é o segredo atual
 * (assina os tokens novos) e `SESSION_SECRET_PREVIOUS`, opcional, é o
 * anterior (só verifica). Para rotacionar: gere um segredo novo, ponha
 * o atual em `SESSION_SECRET_PREVIOUS` e o novo em `SESSION_SECRET`,
 * reinicie; depois de 15 minutos (validade do access token) nenhum
 * token antigo existe mais e o `SESSION_SECRET_PREVIOUS` pode sair.
 * O refresh token não depende do segredo (é opaco, guardado como
 * hash), então a rotação não desloga ninguém.
 */

const MIN_SECRET_LENGTH = 32;

// Segredo de desenvolvimento versionado no docker-compose.yml: em
// produção ele é público e conhecido, então não pode assinar nada.
const KNOWN_WEAK_SECRETS = new Set([
  "local-development-secret-change-me-please-32",
]);

export type SessionSecrets = {
  current: string;
  previous?: string;
};

function readSecret(
  env: NodeJS.ProcessEnv,
  name: "SESSION_SECRET" | "SESSION_SECRET_PREVIOUS",
  required: boolean,
): string | undefined {
  const secret = env[name]?.trim();
  if (!secret) {
    if (required) {
      throw new Error(
        `${name} não está definido: a API não sobe sem o segredo de sessão (mínimo de ${MIN_SECRET_LENGTH} caracteres).`,
      );
    }
    return undefined;
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `${name} é fraco: deve ter pelo menos ${MIN_SECRET_LENGTH} caracteres.`,
    );
  }
  if (env.NODE_ENV === "production" && KNOWN_WEAK_SECRETS.has(secret)) {
    throw new Error(
      `${name} é o segredo de desenvolvimento do docker-compose.yml e não pode ser usado em produção: gere um segredo aleatório novo.`,
    );
  }
  return secret;
}

/**
 * Valida os segredos de sessão e devolve o par atual/anterior.
 * Lança erro (falha rápido na inicialização) se o atual estiver
 * ausente ou fraco, ou se o anterior estiver definido e fraco.
 */
export function validateSessionSecrets(
  env: NodeJS.ProcessEnv = process.env,
): SessionSecrets {
  const current = readSecret(env, "SESSION_SECRET", true) as string;
  const previous = readSecret(env, "SESSION_SECRET_PREVIOUS", false);
  if (previous !== undefined && previous === current) {
    throw new Error(
      "SESSION_SECRET_PREVIOUS é igual ao SESSION_SECRET: na rotação, o anterior deve ser o segredo antigo e o atual, um segredo novo.",
    );
  }
  return previous === undefined ? { current } : { current, previous };
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Access token assinado sempre com o segredo atual. */
export function createAccessToken(sessionId: string): string {
  return createToken(sessionId, "nutricionista");
}

/**
 * Access token do paciente no aplicativo (Bearer, sem cookie): mesmo
 * segredo e validade da web, mas com `tipo: "paciente"` no payload —
 * token de paciente nunca é aceito como sessão de nutricionista e
 * vice-versa, além de as sessões viverem em tabelas separadas.
 */
export function createPacienteAccessToken(sessionId: string): string {
  return createToken(sessionId, "paciente");
}

function createToken(
  sessionId: string,
  tipo: "nutricionista" | "paciente",
): string {
  const { current } = validateSessionSecrets();
  const payload = Buffer.from(
    JSON.stringify({
      sessionId,
      tipo,
      exp: Math.floor(Date.now() / 1000) + ACCESS_TTL_SECONDS,
    }),
  ).toString("base64url");
  return `${payload}.${sign(payload, current)}`;
}

/**
 * Lê o access token verificando com o segredo atual e, na rotação,
 * também com o anterior. Devolve o id da sessão ou `undefined`.
 * Token de paciente (`tipo: "paciente"`) não vale aqui; tokens web
 * antigos, sem `tipo`, continuam valendo até vencerem (15 min).
 */
export function readAccessToken(
  token: string | undefined,
): string | undefined {
  const data = readToken(token);
  if (!data || data.tipo === "paciente") return undefined;
  return data.sessionId;
}

/** Lê o access token do paciente: só aceita `tipo: "paciente"`. */
export function readPacienteAccessToken(
  token: string | undefined,
): string | undefined {
  const data = readToken(token);
  if (!data || data.tipo !== "paciente") return undefined;
  return data.sessionId;
}

function readToken(
  token: string | undefined,
): { sessionId: string; tipo?: string } | undefined {
  if (!token) return undefined;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return undefined;

  const { current, previous } = validateSessionSecrets();
  const received = Buffer.from(signature, "base64url");
  const secrets = previous === undefined ? [current] : [current, previous];
  const signatureOk = secrets.some((secret) => {
    const expected = createHmac("sha256", secret).update(payload).digest();
    return (
      received.length === expected.length &&
      timingSafeEqual(received, expected)
    );
  });
  if (!signatureOk) return undefined;

  try {
    const data = z
      .object({
        sessionId: z.string().uuid(),
        tipo: z.enum(["nutricionista", "paciente"]).optional(),
        exp: z.number(),
      })
      .parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    return data.exp > Date.now() / 1000 ? data : undefined;
  } catch {
    return undefined;
  }
}
