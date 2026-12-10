import { z } from "zod";

export const registerSchema = z.object({
  email: z.string().trim().email().max(320),
  senha: z.string().min(12).max(128),
  nome: z.string().trim().min(1).max(120),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(320),
  senha: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(320),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(32).max(256),
  novaSenha: z.string().min(12).max(128),
});

/**
 * Acesso do usuário logado, devolvido no login e no GET /me (ver
 * docs/decisoes.md): o bloqueio impede o uso do sistema e a assinatura
 * cancelada leva ao modal que aponta para a tela de assinatura. O web
 * lê este objeto a cada carregamento do app logado (AuthBoundary).
 */
export const acessoUsuarioSchema = z.object({
  bloqueado: z.boolean(),
  bloqueioMotivo: z.string().nullable(),
  assinaturaCancelada: z.boolean(),
});

export type AcessoUsuario = z.infer<typeof acessoUsuarioSchema>;

/** Resposta de POST /auth/login quando a senha confere. */
export const loginResponseSchema = z.object({
  nutricionista: z.object({
    id: z.string().uuid(),
    email: z.string().email(),
    nome: z.string(),
    role: z.enum(["NUTRICIONISTA", "ADMINISTRADOR"]),
  }),
  acesso: acessoUsuarioSchema,
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;

/** Resposta de POST /auth/login quando a conta está bloqueada: sem sessão. */
export const loginBloqueadoResponseSchema = z.object({
  codigo: z.literal("USUARIO_BLOQUEADO"),
  mensagem: z.string(),
  motivo: z.string().nullable(),
});

export type LoginBloqueadoResponse = z.infer<
  typeof loginBloqueadoResponseSchema
>;

/** Resposta de GET /me. */
export const meResponseSchema = z.object({
  nutricionista: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    email: z.string().email(),
    role: z.enum(["NUTRICIONISTA", "ADMINISTRADOR"]),
    crn: z.string().nullable(),
    logoPath: z.string().nullable(),
  }),
  acesso: acessoUsuarioSchema,
});

export type MeResponse = z.infer<typeof meResponseSchema>;
