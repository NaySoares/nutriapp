import { z } from "zod";
import { senhaNovaSchema } from "./passwordPolicy.js";
import { prefixoNomeSchema } from "../nutritionist/schemas.js";

export const registerSchema = z.object({
  email: z.string().trim().email().max(320),
  senha: senhaNovaSchema("A senha"),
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
  novaSenha: senhaNovaSchema("A nova senha"),
});

/** Token do link de confirmação de e-mail (`/verificar-email?token=`). */
export const verifyEmailSchema = z.object({
  token: z.string().min(32).max(256),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email().max(320),
});

/** Resposta de POST /auth/register: a conta nasce sem sessão — o login
 * só é liberado depois da confirmação do e-mail (ver docs/decisoes.md).
 * Sem enumeração (segurança A2): a resposta é idêntica para e-mail
 * novo e para e-mail que já tem conta — não traz id/nome da conta nem
 * confirma a existência dela; o dono do e-mail é avisado por e-mail. */
export const registerResponseSchema = z.object({
  status: z.literal("ok"),
  precisaVerificarEmail: z.literal(true),
  mensagem: z.string(),
});

export type RegisterResponse = z.infer<typeof registerResponseSchema>;

/** Resposta de POST /auth/login quando a senha confere mas o e-mail
 * ainda não foi confirmado: sem sessão (ver docs/decisoes.md). */
export const loginNaoVerificadoResponseSchema = z.object({
  codigo: z.literal("EMAIL_NAO_VERIFICADO"),
  mensagem: z.string(),
});

export type LoginNaoVerificadoResponse = z.infer<
  typeof loginNaoVerificadoResponseSchema
>;

/**
 * Acesso do usuário logado, devolvido no login e no GET /me (ver
 * docs/decisoes.md): o bloqueio impede o uso do sistema e a assinatura
 * cancelada leva ao modal que aponta para a tela de assinatura. O web
 * lê este objeto a cada carregamento do app logado (AuthBoundary).
 * O motivo do bloqueio NÃO viaja aqui: ele fica só no admin e na
 * auditoria — o usuário bloqueado vê apenas o modal genérico com o
 * e-mail de contato do suporte.
 * `deveTrocarSenha`: true quando um administrador resetou a senha do
 * usuário para a senha padrão — o web exibe o modal de troca
 * obrigatória e o usuário só usa o sistema depois de criar uma senha
 * própria (a flag só é limpa na troca bem-sucedida).
 */
export const acessoUsuarioSchema = z.object({
  bloqueado: z.boolean(),
  assinaturaCancelada: z.boolean(),
  deveTrocarSenha: z.boolean(),
});

export type AcessoUsuario = z.infer<typeof acessoUsuarioSchema>;

/** Resposta de POST /auth/login quando a senha confere. */
export const loginResponseSchema = z.object({
  nutricionista: z.object({
    id: z.string().uuid(),
    email: z.string().email(),
    nome: z.string(),
    prefixoNome: prefixoNomeSchema,
    role: z.enum(["NUTRICIONISTA", "ADMINISTRADOR"]),
  }),
  acesso: acessoUsuarioSchema,
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;

/** Resposta de POST /auth/login quando a conta está bloqueada: sem sessão e sem o motivo (ver docs/decisoes.md). */
export const loginBloqueadoResponseSchema = z.object({
  codigo: z.literal("USUARIO_BLOQUEADO"),
  mensagem: z.string(),
});

export type LoginBloqueadoResponse = z.infer<
  typeof loginBloqueadoResponseSchema
>;

/** Resposta de GET /me. */
export const meResponseSchema = z.object({
  nutricionista: z.object({
    id: z.string().uuid(),
    nome: z.string(),
    prefixoNome: prefixoNomeSchema,
    email: z.string().email(),
    role: z.enum(["NUTRICIONISTA", "ADMINISTRADOR"]),
    crn: z.string().nullable(),
    logoPath: z.string().nullable(),
  }),
  acesso: acessoUsuarioSchema,
});

export type MeResponse = z.infer<typeof meResponseSchema>;
