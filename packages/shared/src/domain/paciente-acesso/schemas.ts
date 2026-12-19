import { z } from "zod";
import { senhaNovaSchema } from "../auth/passwordPolicy.js";
import { prefixoNomeSchema } from "../nutritionist/schemas.js";

/**
 * Contas do paciente no aplicativo (fundação mobile, pacote 2 — ver
 * docs/decisoes.md): a nutricionista libera o acesso na ficha, o
 * paciente entra com o e-mail da ficha e a senha padrão do sistema
 * (a mesma do reset feito pelo admin) e troca a senha no primeiro
 * acesso. Uma nutricionista por paciente na primeira versão.
 *
 * Tokens do aplicativo são Bearer (access + refresh no corpo da
 * resposta), nunca cookie: o aplicativo não é navegador e não tem
 * CSRF. Nenhuma resposta desta área traz senha ou hash.
 */

/** Estado do acesso derivado na leitura (sem conta / revogada / ativa). */
export const STATUS_ACESSO_PACIENTE_APP = [
  "nao_liberado",
  "liberado",
  "revogado",
] as const;
export const statusAcessoPacienteAppSchema = z.enum(
  STATUS_ACESSO_PACIENTE_APP,
);
export type StatusAcessoPacienteApp = z.infer<
  typeof statusAcessoPacienteAppSchema
>;

export const STATUS_ACESSO_PACIENTE_APP_LABELS: Record<
  StatusAcessoPacienteApp,
  string
> = {
  nao_liberado: "Não liberado",
  liberado: "Liberado",
  revogado: "Revogado",
};

/**
 * Estado do acesso visto pela nutricionista na ficha
 * (`GET /patients/:id/acesso-app` e resposta das ações de
 * liberar/revogar/resetar). `senhaPadraoConfigurada` é só o sim/não
 * para a tela orientar antes de tentar — a senha padrão em si nunca
 * sai da área do administrador.
 */
export const acessoPacienteAppSchema = z.object({
  status: statusAcessoPacienteAppSchema,
  /** E-mail de login (o da ficha no momento da liberação). Null sem liberação. */
  emailLogin: z.string().email().nullable(),
  /** E-mail atual da ficha, para a tela apontar o que falta/corrigir. */
  emailFicha: z.string().nullable(),
  /** True enquanto o paciente ainda não trocou a senha padrão. */
  deveTrocarSenha: z.boolean(),
  /** True enquanto falta o aceite da versão vigente do termo. */
  consentimentoPendente: z.boolean(),
  liberadoEm: z.string().datetime({ offset: true }).nullable(),
  revogadoEm: z.string().datetime({ offset: true }).nullable(),
  ultimoLoginEm: z.string().datetime({ offset: true }).nullable(),
  senhaPadraoConfigurada: z.boolean(),
});

export type AcessoPacienteApp = z.infer<typeof acessoPacienteAppSchema>;

export const acessoPacienteAppResponseSchema = z.object({
  acesso: acessoPacienteAppSchema,
});

export type AcessoPacienteAppResponse = z.infer<
  typeof acessoPacienteAppResponseSchema
>;

/**
 * Pendências do primeiro acesso: enquanto `deveTrocarSenha` ou
 * `consentimentoPendente` estiverem verdadeiras, a sessão do paciente
 * é limitada (só troca de senha, consentimento, perfil mínimo e
 * logout — guard na API).
 */
export const pendenciasPacienteAppSchema = z.object({
  deveTrocarSenha: z.boolean(),
  consentimentoPendente: z.boolean(),
  versaoTermoAtual: z.string(),
});

export type PendenciasPacienteApp = z.infer<
  typeof pendenciasPacienteAppSchema
>;

/**
 * Estado do atendimento visto pelo paciente (fundação mobile,
 * pacote 3 — vínculo e permissões; decisão do usuário em
 * 2026-12-19, ver docs/decisoes.md). Derivado na leitura a partir da
 * conta da nutricionista vinculada, sem expor motivo financeiro:
 *
 * - `ativo`: atendimento normal (inclusive nos 7 dias de carência de
 *   um atraso dela — para o paciente nada muda).
 * - `pausado`: a nutricionista está somente-leitura; o paciente
 *   continua com diário, plano e histórico e com as consultas já
 *   marcadas, mas não marca consulta nova nem envia mensagem nova.
 *   O aplicativo mostra só o aviso acolhedor de atendimento pausado.
 * - `encerrado`: a conta da nutricionista foi deletada; o acesso do
 *   paciente ao atendimento termina e resta o caminho de resgate dos
 *   dados (LGPD) pelo suporte.
 */
export const ESTADOS_ATENDIMENTO_PACIENTE_APP = [
  "ativo",
  "pausado",
  "encerrado",
] as const;
export const estadoAtendimentoPacienteAppSchema = z.enum(
  ESTADOS_ATENDIMENTO_PACIENTE_APP,
);
export type EstadoAtendimentoPacienteApp = z.infer<
  typeof estadoAtendimentoPacienteAppSchema
>;

export const atendimentoPacienteAppSchema = z.object({
  estado: estadoAtendimentoPacienteAppSchema,
  /** Diário, plano e histórico continuam disponíveis. */
  podeUsarDiarioPlanoHistorico: z.boolean(),
  /** Marcar uma consulta nova (as já marcadas são mantidas). */
  podeMarcarConsulta: z.boolean(),
  /** Enviar uma mensagem nova para a nutricionista. */
  podeEnviarMensagem: z.boolean(),
  /** Canal do resgate de dados (LGPD) e de dúvidas de acesso. */
  suporteEmail: z.string().email(),
});

export type AtendimentoPacienteApp = z.infer<
  typeof atendimentoPacienteAppSchema
>;

const pacienteAppResumoSchema = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string().email(),
});

const nutricionistaVinculadaSchema = z.object({
  nome: z.string(),
  prefixoNome: prefixoNomeSchema,
});

/** Login do paciente (`POST /paciente/auth/login`). */
export const pacienteAppLoginInputSchema = z.object({
  email: z.string().trim().email().max(320),
  senha: z.string().min(1).max(128),
});

export type PacienteAppLoginInput = z.infer<
  typeof pacienteAppLoginInputSchema
>;

export const pacienteAppLoginResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  /** Validade do access token em segundos (o refresh rotaciona). */
  accessTokenExpiraEmSegundos: z.number().int().positive(),
  paciente: pacienteAppResumoSchema,
  nutricionista: nutricionistaVinculadaSchema,
  pendencias: pendenciasPacienteAppSchema,
  atendimento: atendimentoPacienteAppSchema,
});

export type PacienteAppLoginResponse = z.infer<
  typeof pacienteAppLoginResponseSchema
>;

/** Renovação da sessão (`POST /paciente/auth/refresh`): rotaciona o refresh. */
export const pacienteAppRefreshInputSchema = z.object({
  refreshToken: z.string().min(1).max(512),
});

export type PacienteAppRefreshInput = z.infer<
  typeof pacienteAppRefreshInputSchema
>;

export const pacienteAppRefreshResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  accessTokenExpiraEmSegundos: z.number().int().positive(),
  pendencias: pendenciasPacienteAppSchema,
  atendimento: atendimentoPacienteAppSchema,
});

export type PacienteAppRefreshResponse = z.infer<
  typeof pacienteAppRefreshResponseSchema
>;

/**
 * Logout (`POST /paciente/auth/logout`): o refresh no corpo é
 * opcional quando o access token Bearer ainda vale — um dos dois
 * identifica a sessão a encerrar.
 */
export const pacienteAppLogoutInputSchema = z.object({
  refreshToken: z.string().min(1).max(512).optional(),
});

export type PacienteAppLogoutInput = z.infer<
  typeof pacienteAppLogoutInputSchema
>;

export const pacienteAppOkResponseSchema = z.object({
  status: z.literal("ok"),
});

/** Perfil mínimo (`GET /paciente/me`), liberado mesmo com pendências. */
export const pacienteAppPerfilResponseSchema = z.object({
  paciente: pacienteAppResumoSchema,
  nutricionista: nutricionistaVinculadaSchema,
  pendencias: pendenciasPacienteAppSchema,
  atendimento: atendimentoPacienteAppSchema,
});

export type PacienteAppPerfilResponse = z.infer<
  typeof pacienteAppPerfilResponseSchema
>;

/**
 * Troca de senha do paciente (`POST /paciente/senha`): exige a senha
 * atual (sessão aberta não é prova de identidade) e a nova segue a
 * política vigente. A API também recusa a nova igual à atual ou à
 * senha padrão do sistema — senão a troca obrigatória seria cumprida
 * mantendo a senha compartilhada.
 */
export const pacienteAppSenhaInputSchema = z.object({
  senhaAtual: z.string().min(1, "Informe a senha atual.").max(128),
  senhaNova: senhaNovaSchema("A nova senha"),
});

export type PacienteAppSenhaInput = z.infer<
  typeof pacienteAppSenhaInputSchema
>;

export const pacienteAppSenhaResponseSchema = z.object({
  status: z.literal("ok"),
  pendencias: pendenciasPacienteAppSchema,
});

export type PacienteAppSenhaResponse = z.infer<
  typeof pacienteAppSenhaResponseSchema
>;

/**
 * Conta e direitos do paciente (`GET /paciente/conta`, pacote 11):
 * os dados pessoais como estão na ficha (nome, e-mail de acesso,
 * telefone e data de nascimento — a ficha é da nutricionista, o
 * aplicativo mostra e orienta a correção, não edita), a
 * nutricionista vinculada, desde quando o acesso foi liberado e o
 * termo aceito (versão e data/hora do aceite registrado), no mesmo
 * espírito da aba "Termos e direitos" da web. O IP do aceite fica
 * no registro, sem viajar para o aplicativo. Pedir exclusão ou
 * resgate das informações é pelo suporte/encarregado (AxiosLab),
 * no `suporteEmail` — como no atendimento encerrado, sem pedido
 * automático inventado para a ficha de outra pessoa. Atendimento
 * pausado não bloqueia esta tela: conta e direitos são do paciente.
 */
export const pacienteAppContaResponseSchema = z.object({
  paciente: pacienteAppResumoSchema.extend({
    /** Telefone da ficha; null quando a nutricionista não preencheu. */
    telefone: z.string().nullable(),
    /** Data de nascimento da ficha (DD/MM/AAAA); null sem registro. */
    dataNascimento: z.string().nullable(),
  }),
  nutricionista: nutricionistaVinculadaSchema,
  acesso: z.object({
    liberadoEm: z.string().datetime({ offset: true }),
    ultimoLoginEm: z.string().datetime({ offset: true }).nullable(),
  }),
  termos: z.object({
    versaoAtual: z.string(),
    consentimentoPendente: z.boolean(),
    /** Aceite registrado mais recente; null se nunca consentiu. */
    aceite: z
      .object({
        versaoTermo: z.string(),
        aceitoEm: z.string().datetime({ offset: true }),
      })
      .nullable(),
  }),
  atendimento: atendimentoPacienteAppSchema,
});

export type PacienteAppContaResponse = z.infer<
  typeof pacienteAppContaResponseSchema
>;
