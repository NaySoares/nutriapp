import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import {
  TERMO_VERSAO_ATUAL,
  type ConsentimentoInput,
  type PacienteAppLoginResponse,
  type PendenciasPacienteApp,
} from "@salgaapp/shared";
import {
  AccountRateLimiter,
  LOGIN_ACCOUNT_LIMIT,
} from "../accountRateLimit.js";
import type {
  ContaPacienteComVinculo,
  ContaPacienteRepository,
} from "../repositories/contaPacienteRepository.js";
import type { SystemSettingsRepository } from "../repositories/systemSettingsRepository.js";
import {
  ACCESS_TTL_SECONDS,
  REFRESH_TTL_MS,
  sessionAbsoluteExpiry,
} from "../sessionPolicy.js";
import { createPacienteAccessToken } from "../sessionSecret.js";
import { emailSuporte } from "../email.js";
import { cobrancaAsaasConfigurada } from "./acessoAssinatura.js";
import type { AuditRecorder } from "./auditService.js";
import { atendimentoDaContaPaciente } from "./atendimentoPaciente.js";
import {
  detalhesLoginFalha,
  tokenHash,
  verifyAgainstDummyHash,
} from "./authService.js";

/**
 * Autenticação do paciente no aplicativo (fundação mobile, pacote 2
 * — ver docs/decisoes.md): login com o e-mail da ficha e a senha
 * padrão/definida, tokens Bearer (sem cookie), sessão limitada até
 * trocar a senha e consentir o termo vigente (guard em
 * middleware/pacienteAuth.ts), refresh com rotação e detecção de
 * reuso no padrão web.
 *
 * Erro de login é sempre genérico (anti-enumeração): e-mail sem
 * acesso liberado, senha errada, acesso revogado, paciente arquivado
 * e nutricionista bloqueada respondem igual, e e-mail desconhecido
 * paga o mesmo custo de argon2. Limite por IP fica na rota; limite
 * por conta (e-mail alvo) é o mesmo mecanismo da web.
 *
 * Vínculo/permissões (pacote 3): login, refresh e perfil trazem o
 * `atendimento` derivado da conta da nutricionista (ativo, pausado
 * na somente-leitura dela, encerrado se a conta dela foi deletada —
 * ver services/atendimentoPaciente.ts). Com a credencial correta e
 * o atendimento encerrado, o login abre uma sessão limitada ao
 * perfil mínimo e ao logout, para o aplicativo mostrar o aviso e o
 * resgate LGPD; sem a credencial correta, continua o erro genérico.
 *
 * Não há troca de e-mail do paciente nesta PR: sessão aberta não é
 * prova de identidade para troca sensível — quando ela existir, segue
 * o modelo da web (senha atual, revogação e aviso ao endereço antigo).
 */

export type PacienteLoginResult =
  | null
  | { limitado: true; retryAfterMs: number }
  | PacienteAppLoginResponse;

type Dependencies = {
  contasPaciente: ContaPacienteRepository;
  configuracoesSistema: SystemSettingsRepository;
  audit?: AuditRecorder;
  /** Cobrança configurada (a somente-leitura dela só vale com ela). */
  cobrancaConfigurada?: boolean;
  /** Canal do resgate LGPD exibido no atendimento encerrado. */
  suporteEmail?: string;
  /** Injetável para testes com relógio manual, como na web. */
  loginLimit?: AccountRateLimiter;
};

/**
 * A credencial pode abrir sessão? Conta da nutricionista deletada
 * pode: a sessão nasce limitada (atendimento encerrado, guard em
 * middleware/pacienteAuth.ts) para o aviso e o resgate LGPD.
 */
function contaPodeEntrar(conta: ContaPacienteComVinculo): boolean {
  return (
    !conta.revogadoEm &&
    !conta.paciente.arquivadoEm &&
    !conta.paciente.nutricionista.bloqueadoEm
  );
}

export function createPacienteAuthService({
  contasPaciente,
  configuracoesSistema,
  audit,
  cobrancaConfigurada = cobrancaAsaasConfigurada(),
  suporteEmail = emailSuporte(),
  loginLimit = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT),
}: Dependencies) {
  function atendimento(conta: ContaPacienteComVinculo) {
    return atendimentoDaContaPaciente(conta, {
      cobrancaConfigurada,
      suporteEmail,
    });
  }

  async function pendencias(
    conta: ContaPacienteComVinculo,
  ): Promise<PendenciasPacienteApp> {
    const consentimento = await contasPaciente.findConsentimento(
      conta.id,
      TERMO_VERSAO_ATUAL,
    );
    return {
      deveTrocarSenha: conta.deveTrocarSenhaEm !== null,
      consentimentoPendente: !consentimento,
      versaoTermoAtual: TERMO_VERSAO_ATUAL,
    };
  }

  async function criarSessao(conta: ContaPacienteComVinculo) {
    const refreshToken = randomBytes(32).toString("base64url");
    const sessao = await contasPaciente.createSessao({
      contaPacienteId: conta.id,
      refreshTokenHash: tokenHash(refreshToken),
      expiraEm: new Date(Date.now() + REFRESH_TTL_MS),
    });
    return {
      accessToken: createPacienteAccessToken(sessao.id),
      refreshToken,
      accessTokenExpiraEmSegundos: ACCESS_TTL_SECONDS,
    };
  }

  function resumo(conta: ContaPacienteComVinculo) {
    return {
      paciente: {
        id: conta.paciente.id,
        nome: conta.paciente.nome,
        email: conta.email,
      },
      nutricionista: {
        nome: conta.paciente.nutricionista.nome,
        prefixoNome: conta.paciente.nutricionista.prefixoNome,
      },
    };
  }

  /** Conta da sessão válida e ainda com acesso; null derruba o pedido. */
  async function contaDaSessao(sessionId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessionId);
    if (!sessao || !contaPodeEntrar(sessao.contaPaciente)) return null;
    return sessao;
  }

  return {
    async login(input: {
      email: string;
      senha: string;
    }): Promise<PacienteLoginResult> {
      const email = input.email.trim().toLowerCase();
      const limite = loginLimit.verificar(email);
      if (limite.bloqueado) {
        return { limitado: true as const, retryAfterMs: limite.retryAfterMs };
      }
      const conta = await contasPaciente.findAtivaByEmail(email);
      const senhaConfere = conta
        ? await argon2.verify(conta.senhaHash, input.senha)
        : await verifyAgainstDummyHash(input.senha);
      if (!conta || !senhaConfere || !contaPodeEntrar(conta)) {
        loginLimit.registrarTentativa(email);
        await audit?.record({
          nutricionistaId: conta?.paciente.nutricionistaId ?? null,
          acao: "PACIENTE_LOGIN_FALHA",
          entidade: "conta_paciente",
          entidadeId: conta?.pacienteId ?? null,
          sucesso: false,
          // Sem e-mail cru na auditoria (mesmo padrão B3 da web).
          detalhes: detalhesLoginFalha(email),
        });
        return null;
      }
      loginLimit.registrarSucesso(email);
      await audit?.record({
        nutricionistaId: conta.paciente.nutricionistaId,
        acao: "PACIENTE_LOGIN_SUCESSO",
        entidade: "conta_paciente",
        entidadeId: conta.pacienteId,
      });
      try {
        await contasPaciente.registrarUltimoLogin(conta.id);
      } catch (error) {
        console.error(
          "Falha ao registrar o último login do paciente:",
          error,
        );
      }
      return {
        ...(await criarSessao(conta)),
        ...resumo(conta),
        pendencias: await pendencias(conta),
        atendimento: atendimento(conta),
      };
    },

    /**
     * Refresh com rotação, validade absoluta e detecção de reuso —
     * mesmo desenho da web (authService.refresh): token já rotacionado
     * apresentado de novo revoga todas as sessões da conta e audita;
     * token de sessão revogada deliberadamente só falha.
     */
    async refresh(refreshToken: string) {
      const hash = tokenHash(refreshToken);
      const sessao = await contasPaciente.findSessaoValidaByRefreshHash(hash);
      if (!sessao || !contaPodeEntrar(sessao.contaPaciente)) {
        await revogarTudoEmReuso(contasPaciente, audit, hash);
        return null;
      }
      const agora = new Date();
      const tetoAbsoluto = sessionAbsoluteExpiry(sessao.criadoEm);
      if (tetoAbsoluto.getTime() <= agora.getTime()) return null;
      const novoRefreshToken = randomBytes(32).toString("base64url");
      const rotacionadas = await contasPaciente.rotateSessao(
        sessao.id,
        hash,
        tokenHash(novoRefreshToken),
        new Date(
          Math.min(agora.getTime() + REFRESH_TTL_MS, tetoAbsoluto.getTime()),
        ),
      );
      if (rotacionadas !== 1) {
        await revogarTudoEmReuso(contasPaciente, audit, hash);
        return null;
      }
      return {
        accessToken: createPacienteAccessToken(sessao.id),
        refreshToken: novoRefreshToken,
        accessTokenExpiraEmSegundos: ACCESS_TTL_SECONDS,
        pendencias: await pendencias(sessao.contaPaciente),
        atendimento: atendimento(sessao.contaPaciente),
      };
    },

    /**
     * Logout: encerra a sessão do access token e/ou a do refresh
     * informado. Idempotente e genérico — token desconhecido também
     * responde ok, sem revelar se a sessão existia.
     */
    async logout(sessionId: string | undefined, refreshToken?: string) {
      let conta: ContaPacienteComVinculo | null = null;
      if (sessionId) {
        const sessao = await contasPaciente.findSessaoValidaById(sessionId);
        conta = sessao?.contaPaciente ?? null;
        await contasPaciente.revokeSessao(sessionId);
      }
      if (refreshToken) {
        const sessao = await contasPaciente.findSessaoValidaByRefreshHash(
          tokenHash(refreshToken),
        );
        conta ??= sessao?.contaPaciente ?? null;
        if (sessao) await contasPaciente.revokeSessao(sessao.id);
      }
      if (conta) {
        await audit?.record({
          nutricionistaId: conta.paciente.nutricionistaId,
          acao: "PACIENTE_LOGOUT",
          entidade: "conta_paciente",
          entidadeId: conta.pacienteId,
        });
      }
      return { status: "ok" as const };
    },

    /** Perfil mínimo: nome do paciente e nutricionista vinculada. */
    async perfil(sessionId: string) {
      const sessao = await contaDaSessao(sessionId);
      if (!sessao) return null;
      return {
        ...resumo(sessao.contaPaciente),
        pendencias: await pendencias(sessao.contaPaciente),
        atendimento: atendimento(sessao.contaPaciente),
      };
    },

    /**
     * Conta e direitos (pacote 11): dados pessoais da ficha, acesso
     * liberado e termo aceito, para a tela "Minha conta" do
     * aplicativo. Atendimento pausado não bloqueia (conta e direitos
     * são do paciente, como o diário); encerrado continua limitado
     * ao aviso/resgate pelo suporte — o guard já barra a rota e
     * aqui é a segunda linha. O IP do aceite não sai da API.
     */
    async conta(sessionId: string) {
      const sessao = await contaDaSessao(sessionId);
      if (!sessao) return null;
      const conta = sessao.contaPaciente;
      if (conta.paciente.nutricionista.deletadoEm) return null;
      const [pend, ultimoAceite] = await Promise.all([
        pendencias(conta),
        contasPaciente.findUltimoConsentimento(conta.id),
      ]);
      return {
        paciente: {
          id: conta.paciente.id,
          nome: conta.paciente.nome,
          email: conta.email,
          telefone: conta.paciente.telefone ?? null,
          dataNascimento: conta.paciente.dataNascimento ?? null,
        },
        nutricionista: {
          nome: conta.paciente.nutricionista.nome,
          prefixoNome: conta.paciente.nutricionista.prefixoNome,
        },
        acesso: {
          liberadoEm: conta.liberadoEm.toISOString(),
          ultimoLoginEm: conta.ultimoLoginEm?.toISOString() ?? null,
        },
        termos: {
          versaoAtual: TERMO_VERSAO_ATUAL,
          consentimentoPendente: pend.consentimentoPendente,
          aceite: ultimoAceite
            ? {
                versaoTermo: ultimoAceite.versaoTermo,
                aceitoEm: ultimoAceite.aceitoEm.toISOString(),
              }
            : null,
        },
        atendimento: atendimento(conta),
      };
    },

    /**
     * Troca de senha (obrigatória no primeiro acesso e voluntária
     * depois): exige a senha atual, recusa a nova igual à atual ou à
     * senha padrão do sistema e revoga as outras sessões.
     */
    async trocarSenha(
      sessionId: string,
      input: { senhaAtual: string; senhaNova: string },
    ): Promise<
      | { success: true; pendencias: PendenciasPacienteApp }
      | {
          success: false;
          reason: "UNAUTHORIZED" | "SENHA_ATUAL_INVALIDA" | "INVALID_INPUT";
          mensagem?: string;
        }
    > {
      const sessao = await contaDaSessao(sessionId);
      if (!sessao) return { success: false, reason: "UNAUTHORIZED" };
      const conta = sessao.contaPaciente;
      // Atendimento encerrado: sessão limitada ao aviso/resgate.
      if (conta.paciente.nutricionista.deletadoEm) {
        return { success: false, reason: "UNAUTHORIZED" };
      }

      const atualConfere = await argon2.verify(
        conta.senhaHash,
        input.senhaAtual,
      );
      if (!atualConfere) {
        return { success: false, reason: "SENHA_ATUAL_INVALIDA" };
      }
      if (input.senhaNova === input.senhaAtual) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "A nova senha deve ser diferente da senha atual. Escolha uma senha só sua.",
        };
      }
      const senhaPadrao = await configuracoesSistema.getSenhaPadrao();
      if (senhaPadrao && input.senhaNova === senhaPadrao) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "A nova senha não pode ser a senha padrão do sistema. Escolha uma senha só sua.",
        };
      }

      await contasPaciente.updateSenha(
        conta.id,
        await argon2.hash(input.senhaNova, { type: argon2.argon2id }),
      );
      await contasPaciente.revokeSessoes(conta.id, sessionId);
      await audit?.record({
        nutricionistaId: conta.paciente.nutricionistaId,
        acao: "PACIENTE_SENHA_ALTERADA",
        entidade: "conta_paciente",
        entidadeId: conta.pacienteId,
      });
      return {
        success: true,
        pendencias: await pendencias({ ...conta, deveTrocarSenhaEm: null }),
      };
    },

    /**
     * Consentimento LGPD do paciente: registra versão, data/hora e IP
     * da versão vigente. Idempotente na mesma versão; versão diferente
     * da vigente recusa para o aplicativo recarregar o termo novo
     * (mesmo padrão da web).
     */
    async consentir(
      sessionId: string,
      input: ConsentimentoInput,
      ip: string,
    ): Promise<
      | {
          success: true;
          data: { status: "ok"; versaoTermo: string; aceitoEm: string };
        }
      | {
          success: false;
          reason: "UNAUTHORIZED" | "INVALID_INPUT";
          mensagem?: string;
        }
    > {
      const sessao = await contaDaSessao(sessionId);
      if (!sessao) return { success: false, reason: "UNAUTHORIZED" };
      const conta = sessao.contaPaciente;
      if (conta.paciente.nutricionista.deletadoEm) {
        return { success: false, reason: "UNAUTHORIZED" };
      }

      if (input.versaoTermo !== TERMO_VERSAO_ATUAL) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Os termos foram atualizados. Recarregue o aplicativo para ler a versão nova.",
        };
      }
      const existente = await contasPaciente.findConsentimento(
        conta.id,
        TERMO_VERSAO_ATUAL,
      );
      if (existente) {
        return {
          success: true,
          data: {
            status: "ok",
            versaoTermo: existente.versaoTermo,
            aceitoEm: existente.aceitoEm.toISOString(),
          },
        };
      }
      const aceite = await contasPaciente.createConsentimento({
        contaPacienteId: conta.id,
        versaoTermo: TERMO_VERSAO_ATUAL,
        aceitoEm: new Date(),
        ip,
      });
      await audit?.record({
        nutricionistaId: conta.paciente.nutricionistaId,
        acao: "PACIENTE_CONSENTIMENTO",
        entidade: "conta_paciente",
        entidadeId: conta.pacienteId,
        detalhes: `Termo versão ${TERMO_VERSAO_ATUAL} aceito no aplicativo`,
      });
      return {
        success: true,
        data: {
          status: "ok",
          versaoTermo: aceite.versaoTermo,
          aceitoEm: aceite.aceitoEm.toISOString(),
        },
      };
    },
  };
}

export type PacienteAuthService = ReturnType<typeof createPacienteAuthService>;

async function revogarTudoEmReuso(
  contasPaciente: ContaPacienteRepository,
  audit: AuditRecorder | undefined,
  refreshTokenHash: string,
): Promise<void> {
  const anterior = await contasPaciente.findRefreshAnterior(refreshTokenHash);
  if (!anterior) return;
  await contasPaciente.revokeSessoes(anterior.contaPacienteId);
  await audit?.record({
    nutricionistaId: anterior.nutricionistaId,
    acao: "PACIENTE_REFRESH_REUTILIZADO",
    entidade: "conta_paciente",
    entidadeId: null,
    sucesso: false,
    detalhes:
      "Refresh token do paciente já rotacionado apresentado de novo; todas as sessões da conta foram revogadas",
  });
}
