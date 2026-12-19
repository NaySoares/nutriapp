import argon2 from "argon2";
import { z } from "zod";
import {
  TERMO_VERSAO_ATUAL,
  type AcessoPacienteApp,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { SystemSettingsRepository } from "../repositories/systemSettingsRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { comDetalhesPersona, resolvePersonaOwner } from "./personaService.js";

/**
 * Liberação do acesso do paciente ao aplicativo pela nutricionista
 * (fundação mobile, pacote 2 — ver docs/decisoes.md).
 *
 * Persona: segue o padrão dos dados do paciente (ficha, planos) — o
 * admin em modo persona libera/revoga/reseta em nome da
 * nutricionista-alvo, com a auditoria no nome do admin e o detalhe
 * dizendo em nome de quem foi. Não é ato de identidade da
 * nutricionista (como trocar a senha dela), é gestão da ficha.
 *
 * A senha inicial é a senha padrão do sistema (a mesma do reset do
 * admin, `configuracoes_sistema.senha_padrao`): aqui ela só é lida
 * para gerar o hash da conta — nunca vai para resposta, log ou
 * auditoria. Sem senha padrão definida, liberar/resetar recusa com
 * orientação, como o reset do admin.
 */

export type AcessoPacienteResult =
  | { success: true; data: AcessoPacienteApp }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "PERSONA_INVALIDA"
        | "NOT_FOUND"
        | "INVALID_INPUT"
        | "PACIENTE_SEM_EMAIL"
        | "EMAIL_PACIENTE_INVALIDO"
        | "SENHA_PADRAO_NAO_CONFIGURADA"
        | "EMAIL_EM_USO_NO_APP";
      mensagem?: string;
    };

const MENSAGEM_SEM_SENHA_PADRAO =
  "A senha padrão do sistema ainda não foi definida. Peça ao administrador para defini-la em Administração, no bloco Senha padrão do reset, e tente de novo.";

const MENSAGEM_EMAIL_EM_USO =
  "Não foi possível liberar: este e-mail já está em uso no aplicativo. Confira o e-mail cadastrado na ficha do paciente.";

type Dependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  contasPaciente: ContaPacienteRepository;
  configuracoesSistema: SystemSettingsRepository;
  nutritionists?: NutritionistRepository;
  audit?: AuditRecorder;
};

export function createAcessoPacienteService({
  sessions,
  patients,
  contasPaciente,
  configuracoesSistema,
  nutritionists,
  audit,
}: Dependencies) {
  async function estado(
    pacienteId: string,
    emailFicha: string | null,
  ): Promise<AcessoPacienteApp> {
    const [conta, senhaPadrao] = await Promise.all([
      contasPaciente.findByPacienteId(pacienteId),
      configuracoesSistema.getSenhaPadrao(),
    ]);
    const consentimento =
      conta && !conta.revogadoEm
        ? await contasPaciente.findConsentimento(
            conta.id,
            TERMO_VERSAO_ATUAL,
          )
        : null;
    return {
      status: !conta
        ? "nao_liberado"
        : conta.revogadoEm
          ? "revogado"
          : "liberado",
      emailLogin: conta?.email ?? null,
      emailFicha,
      deveTrocarSenha: Boolean(conta && !conta.revogadoEm && conta.deveTrocarSenhaEm),
      consentimentoPendente: Boolean(
        conta && !conta.revogadoEm && !consentimento,
      ),
      liberadoEm: conta?.liberadoEm.toISOString() ?? null,
      revogadoEm: conta?.revogadoEm?.toISOString() ?? null,
      ultimoLoginEm: conta?.ultimoLoginEm?.toISOString() ?? null,
      // Só o sim/não: a senha padrão nunca sai da área do admin.
      senhaPadraoConfigurada: Boolean(senhaPadrao),
    };
  }

  async function pacienteDoDono(
    sessionId: string,
    pacienteId: string,
    personaAlvoId?: string | null,
  ) {
    const dono = await resolvePersonaOwner(
      { sessions, nutritionists },
      sessionId,
      personaAlvoId,
    );
    if (!dono.success) return dono;
    const paciente = await patients.findPatient(dono.ownerId, pacienteId);
    if (!paciente) return { success: false, reason: "NOT_FOUND" } as const;
    return { success: true, dono, paciente } as const;
  }

  return {
    async getEstado(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<AcessoPacienteResult> {
      const ctx = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!ctx.success) return ctx;
      return {
        success: true,
        data: await estado(pacienteId, ctx.paciente.email),
      };
    },

    async liberar(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<AcessoPacienteResult> {
      const ctx = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!ctx.success) return ctx;
      const { dono, paciente } = ctx;

      if (paciente.arquivadoEm) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Este paciente está arquivado. Restaure o paciente antes de liberar o acesso ao aplicativo.",
        };
      }
      const emailFicha = paciente.email?.trim() ?? "";
      if (!emailFicha) {
        return {
          success: false,
          reason: "PACIENTE_SEM_EMAIL",
          mensagem:
            "Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha do paciente para liberar o acesso ao aplicativo.",
        };
      }
      if (!z.string().email().max(320).safeParse(emailFicha).success) {
        return {
          success: false,
          reason: "EMAIL_PACIENTE_INVALIDO",
          mensagem:
            "O e-mail cadastrado deste paciente parece inválido. Confira o endereço na ficha do paciente.",
        };
      }
      const email = emailFicha.toLowerCase();

      const contaAtual = await contasPaciente.findByPacienteId(pacienteId);
      // Já liberado: liberar de novo não reseta a senha de quem já
      // trocou — devolve o estado como está (a tela nem mostra o
      // botão neste estado).
      if (contaAtual && !contaAtual.revogadoEm) {
        return { success: true, data: await estado(pacienteId, paciente.email) };
      }

      // E-mail duplicado entre fichas liberadas: recusa sem dizer de
      // quem é a outra ficha (nem se é de outra nutricionista).
      const emUso = await contasPaciente.findAtivaByEmail(email);
      if (emUso && emUso.pacienteId !== pacienteId) {
        return {
          success: false,
          reason: "EMAIL_EM_USO_NO_APP",
          mensagem: MENSAGEM_EMAIL_EM_USO,
        };
      }

      const senhaPadrao = await configuracoesSistema.getSenhaPadrao();
      if (!senhaPadrao) {
        return {
          success: false,
          reason: "SENHA_PADRAO_NAO_CONFIGURADA",
          mensagem: MENSAGEM_SEM_SENHA_PADRAO,
        };
      }

      const agora = new Date();
      const dados = {
        email,
        senhaHash: await argon2.hash(senhaPadrao, { type: argon2.argon2id }),
        deveTrocarSenhaEm: agora,
        liberadoEm: agora,
        liberadoPorId: dono.auditId,
      };
      try {
        if (contaAtual) {
          await contasPaciente.reativar(contaAtual.id, dados);
        } else {
          await contasPaciente.create({ pacienteId, ...dados });
        }
      } catch (error) {
        // Corrida com outra liberação do mesmo e-mail: o índice único
        // parcial barra a segunda — mesma resposta genérica.
        if (isUniqueConstraintError(error)) {
          return {
            success: false,
            reason: "EMAIL_EM_USO_NO_APP",
            mensagem: MENSAGEM_EMAIL_EM_USO,
          };
        }
        throw error;
      }

      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PACIENTE_ACESSO_LIBERADO",
        entidade: "conta_paciente",
        entidadeId: pacienteId,
        detalhes: comDetalhesPersona(
          dono,
          `Acesso ao aplicativo liberado para ${paciente.nome}`,
        ),
      });
      return { success: true, data: await estado(pacienteId, paciente.email) };
    },

    async revogar(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<AcessoPacienteResult> {
      const ctx = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!ctx.success) return ctx;
      const { dono, paciente } = ctx;

      const conta = await contasPaciente.findByPacienteId(pacienteId);
      if (conta && !conta.revogadoEm) {
        const revogadas = await contasPaciente.revogarEEncerrarSessoes(
          conta.id,
          dono.auditId,
        );
        if (revogadas === 1) {
          await audit?.record({
            nutricionistaId: dono.auditId,
            acao: "PACIENTE_ACESSO_REVOGADO",
            entidade: "conta_paciente",
            entidadeId: pacienteId,
            detalhes: comDetalhesPersona(
              dono,
              `Acesso ao aplicativo revogado para ${paciente.nome}; sessões encerradas`,
            ),
          });
        }
      }
      return { success: true, data: await estado(pacienteId, paciente.email) };
    },

    async resetarSenha(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<AcessoPacienteResult> {
      const ctx = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!ctx.success) return ctx;
      const { dono, paciente } = ctx;

      const conta = await contasPaciente.findByPacienteId(pacienteId);
      if (!conta || conta.revogadoEm) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O acesso deste paciente não está liberado. Libere o acesso antes de resetar a senha.",
        };
      }
      const senhaPadrao = await configuracoesSistema.getSenhaPadrao();
      if (!senhaPadrao) {
        return {
          success: false,
          reason: "SENHA_PADRAO_NAO_CONFIGURADA",
          mensagem: MENSAGEM_SEM_SENHA_PADRAO,
        };
      }

      await contasPaciente.resetSenhaEEncerrarSessoes(
        conta.id,
        await argon2.hash(senhaPadrao, { type: argon2.argon2id }),
      );
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "PACIENTE_ACESSO_SENHA_RESETADA",
        entidade: "conta_paciente",
        entidadeId: pacienteId,
        detalhes: comDetalhesPersona(
          dono,
          `Senha do aplicativo de ${paciente.nome} redefinida para a senha padrão; troca obrigatória no próximo acesso e sessões encerradas`,
        ),
      });
      return { success: true, data: await estado(pacienteId, paciente.email) };
    },
  };
}

export type AcessoPacienteService = ReturnType<
  typeof createAcessoPacienteService
>;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}
