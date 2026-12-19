import type { FastifyReply, FastifyRequest } from "fastify";
import { emailSuporte } from "../email.js";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import { cobrancaAsaasConfigurada } from "../services/acessoAssinatura.js";
import {
  atendimentoDaContaPaciente,
  MENSAGEM_ATENDIMENTO_ENCERRADO,
  MENSAGEM_ATENDIMENTO_PAUSADO,
  pacientePode,
  type PermissaoPacienteApp,
} from "../services/atendimentoPaciente.js";

/**
 * Permissões do paciente conforme o estado do atendimento (fundação
 * mobile, pacote 3 — ver services/atendimentoPaciente.ts e
 * docs/decisoes.md).
 *
 * As rotas de marcar consulta nova e de enviar mensagem nova ainda
 * não existem no aplicativo: quando os pacotes de consultas e de
 * mensagens nascerem, elas ligam este guard como preHandler depois
 * do guard de sessão do paciente (middleware/pacienteAuth.ts):
 *
 *   pacienteApp.post("/paciente/consultas", {
 *     preHandler: createPacientePermissaoGuard({ contasPaciente, permissao: "marcarConsulta" }),
 *   }, handler);
 *
 * Diário, plano, histórico e consultas já marcadas não passam por
 * aqui: continuam liberados na pausa. A recusa é 403 com código e
 * mensagem acolhedora, sem expor motivo financeiro.
 */
export function createPacientePermissaoGuard({
  contasPaciente,
  permissao,
  cobrancaConfigurada = cobrancaAsaasConfigurada(),
  suporteEmail = emailSuporte(),
}: {
  contasPaciente: Pick<ContaPacienteRepository, "findSessaoValidaById">;
  permissao: PermissaoPacienteApp;
  cobrancaConfigurada?: boolean;
  suporteEmail?: string;
}) {
  return async function pacientePermissaoGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    if (!request.pacienteSession) {
      return reply.status(401).send({
        codigo: "NAO_AUTENTICADO",
        mensagem: "É necessário estar autenticado.",
      });
    }
    const sessao = await contasPaciente.findSessaoValidaById(
      request.pacienteSession,
    );
    if (!sessao) {
      return reply.status(401).send({
        codigo: "NAO_AUTENTICADO",
        mensagem: "É necessário estar autenticado.",
      });
    }
    const atendimento = atendimentoDaContaPaciente(sessao.contaPaciente, {
      cobrancaConfigurada,
      suporteEmail,
    });
    if (pacientePode(atendimento, permissao)) return;
    if (atendimento.estado === "encerrado") {
      return reply.status(403).send({
        codigo: "ATENDIMENTO_ENCERRADO",
        mensagem: MENSAGEM_ATENDIMENTO_ENCERRADO,
      });
    }
    return reply.status(403).send({
      codigo: "ATENDIMENTO_PAUSADO",
      mensagem: MENSAGEM_ATENDIMENTO_PAUSADO,
    });
  };
}
