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
  /**
   * Somente-leitura por assinatura (bloqueio sem pagar, decisão de
   * 2026-12-18, unificando a conta restaurada expirada de
   * 2026-12-15): teste vencido, cancelada ou sem plano só conferem
   * os dados até assinar — o web leva para Configurações > Plano e
   * a API recusa mutações. Atraso tem 7 dias de tolerância e
   * cancelamento com período pago vigente vale até o fim (ver
   * `acessoAssinatura`). O bloqueio geral só vale com o Asaas
   * configurado.
   */
  somenteLeitura: z.boolean(),
  /** Estado do acesso pela assinatura, para o aviso em tela. */
  acessoAssinatura: z.enum([
    "liberado",
    "tolerancia",
    "somente_leitura",
    "cancelamento_agendado",
  ]),
  /** Motivo do somente-leitura (null fora dele), para o texto do aviso. */
  motivoSomenteLeitura: z
    .enum([
      "sem_plano",
      "teste_expirado",
      "cancelada",
      "atraso",
      "restaurada_sem_assinatura",
    ])
    .nullable(),
  /** Fim da tolerância do atraso (ISO), null fora dela. */
  toleranciaAteEm: z.string().nullable(),
  /** Dias de tolerância restantes, null fora dela. */
  diasRestantesTolerancia: z.number().int().nullable(),
  /** Acesso normal até esta data no cancelamento agendado (ISO). */
  acessoAteEm: z.string().nullable(),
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

/**
 * Deletar a própria conta (POST /me/deletar-conta): ação sensível —
 * sessão aberta não é prova de identidade, então exige a senha atual
 * e a confirmação explícita digitada ("EXCLUIR"), validada também no
 * servidor. A conta é marcada como deletada sem apagar os dados; a
 * renovação da assinatura é cancelada sem reembolso (ver
 * docs/decisoes.md).
 */
export const deletarContaInputSchema = z.object({
  senhaAtual: z.string().min(1).max(128),
  confirmacao: z.literal("EXCLUIR"),
});

export type DeletarContaInput = z.infer<typeof deletarContaInputSchema>;

/** Resposta de POST /me/deletar-conta. */
export const deletarContaResponseSchema = z.object({
  status: z.literal("ok"),
});

export type DeletarContaResponse = z.infer<typeof deletarContaResponseSchema>;

/**
 * Consulta do link de restauração (POST /auth/restaurar-conta/consulta):
 * o token enviado ao e-mail da conta deletada prova a posse do
 * endereço — só depois dele a existência da conta encerrada é
 * revelada. A consulta não consome o token; quem consome é a
 * confirmação da escolha.
 */
export const restaurarContaConsultaInputSchema = z.object({
  token: z.string().min(1).max(256),
});

export type RestaurarContaConsultaInput = z.infer<
  typeof restaurarContaConsultaInputSchema
>;

/** O que a tela de restauração mostra antes da escolha. */
export const restaurarContaConsultaResponseSchema = z.object({
  nome: z.string(),
  email: z.string().email(),
  deletadoEm: z.string().datetime({ offset: true }),
  assinatura: z.object({
    /** Status efetivo guardado (sem_plano quando não há assinatura). */
    status: z.enum([
      "sem_plano",
      "ativa",
      "inadimplente",
      "cancelada",
      "teste",
      "vip",
    ]),
    /** Fim do período já pago, quando ainda vigente na restauração. */
    periodoPagoAte: z.string().datetime({ offset: true }).nullable(),
    /** Fim do teste gratuito, quando ainda vigente. */
    testeAte: z.string().datetime({ offset: true }).nullable(),
  }),
  /**
   * True quando, ao restaurar/reiniciar, a conta fica somente-leitura
   * até assinar (sem assinatura vigente e sem novo teste gratuito).
   */
  somenteLeituraAposRestaurar: z.boolean(),
});

export type RestaurarContaConsultaResponse = z.infer<
  typeof restaurarContaConsultaResponseSchema
>;

/**
 * Confirmação da escolha (POST /auth/restaurar-conta), com o token do
 * link. Restaurar exige senha nova obrigatória (a antiga não volta) e
 * mantém os dados; começar do zero exige nome, senha nova e a
 * confirmação explícita digitada ("APAGAR_TUDO"), porque limpa os
 * dados da conta de forma irreversível. Nenhuma das duas cria sessão:
 * o login é feito depois, com a senha nova.
 */
export const restaurarContaInputSchema = z.discriminatedUnion("acao", [
  z.object({
    token: z.string().min(1).max(256),
    acao: z.literal("restaurar"),
    novaSenha: senhaNovaSchema("A nova senha"),
  }),
  z.object({
    token: z.string().min(1).max(256),
    acao: z.literal("comecar_do_zero"),
    nome: z.string().trim().min(1).max(120),
    novaSenha: senhaNovaSchema("A nova senha"),
    confirmacao: z.literal("APAGAR_TUDO"),
  }),
]);

export type RestaurarContaInput = z.infer<typeof restaurarContaInputSchema>;

/** Resposta de POST /auth/restaurar-conta. */
export const restaurarContaResponseSchema = z.object({
  status: z.literal("ok"),
  acao: z.enum(["restaurar", "comecar_do_zero"]),
});

export type RestaurarContaResponse = z.infer<
  typeof restaurarContaResponseSchema
>;
