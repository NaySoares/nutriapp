import { randomBytes } from "node:crypto";

/**
 * Guardas e senhas do seed de demonstração (achado C1 do relatório de
 * segurança de 2026-12-09).
 *
 * O seed cria contas com papel de administrador, então ele é tratado
 * como operação perigosa por padrão:
 *
 * - só roda com `ALLOW_SEED=true` explícito E `NODE_ENV` igual a
 *   `development` ou `test` — `NODE_ENV` ausente, `production` ou
 *   qualquer outro valor recusam a execução;
 * - nenhuma senha fica escrita no código: as senhas vêm de
 *   `SEED_DEMO_PASSWORD` / `SEED_ADMIN_PASSWORD` ou, sem as
 *   variáveis, são geradas aleatórias a cada execução e impressas
 *   uma única vez, só para as contas que o seed realmente criou;
 * - conta que já existe nunca tem a senha redefinida pelo seed (ver
 *   `seed.ts`): rodar o seed de novo não volta a senha de ninguém
 *   para um valor conhecido.
 */

export type SeedEnv = Record<string, string | undefined>;

export interface SeedPasswords {
  demoPassword: string;
  adminPassword: string;
  /** true quando a senha veio da variável de ambiente (não exibir). */
  demoPasswordFromEnv: boolean;
  adminPasswordFromEnv: boolean;
}

const ALLOWED_NODE_ENVS = new Set(["development", "test"]);

/** Recusa o seed fora de desenvolvimento/teste explicitamente liberado. */
export function assertSeedAllowed(env: SeedEnv): void {
  if (env.ALLOW_SEED !== "true") {
    throw new Error(
      "Seed recusado: defina ALLOW_SEED=true para executar o seed de demonstração " +
        "(ex.: ALLOW_SEED=true NODE_ENV=development pnpm --filter @salgaapp/api seed).",
    );
  }
  if (!env.NODE_ENV || !ALLOWED_NODE_ENVS.has(env.NODE_ENV)) {
    throw new Error(
      "Seed recusado: NODE_ENV precisa ser explicitamente \"development\" ou \"test\" " +
        `(valor atual: ${env.NODE_ENV ? `"${env.NODE_ENV}"` : "ausente"}). ` +
        "O seed de demonstração nunca roda em produção nem com NODE_ENV ausente.",
    );
  }
}

/**
 * Senha aleatória forte para conta criada pelo seed: 24 bytes de
 * entropia em base64url, com sufixo garantindo as quatro classes de
 * caracteres que a política de senha do sistema exige.
 */
export function generateSeedPassword(): string {
  return `${randomBytes(24).toString("base64url")}Aa1!`;
}

function resolvePassword(
  env: SeedEnv,
  variable: "SEED_DEMO_PASSWORD" | "SEED_ADMIN_PASSWORD",
  generate: () => string,
): { password: string; fromEnv: boolean } {
  const fromEnv = env[variable]?.trim();
  if (!fromEnv) return { password: generate(), fromEnv: false };
  if (fromEnv.length < 12) {
    throw new Error(`${variable} precisa ter pelo menos 12 caracteres.`);
  }
  return { password: fromEnv, fromEnv: true };
}

/**
 * Resolve as senhas das contas de demonstração sem nenhum valor fixo
 * no código: variável de ambiente quando definida, aleatória quando
 * não. A senha da demonstração vale para demo@ e demo2@ quando as
 * contas são criadas; conta existente mantém a senha que já tem.
 */
export function resolveSeedPasswords(
  env: SeedEnv,
  generate: () => string = generateSeedPassword,
): SeedPasswords {
  const demo = resolvePassword(env, "SEED_DEMO_PASSWORD", generate);
  const admin = resolvePassword(env, "SEED_ADMIN_PASSWORD", generate);
  return {
    demoPassword: demo.password,
    adminPassword: admin.password,
    demoPasswordFromEnv: demo.fromEnv,
    adminPasswordFromEnv: admin.fromEnv,
  };
}
