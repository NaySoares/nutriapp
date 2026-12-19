import type { FastifyReply, FastifyRequest } from "fastify";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import { readPacienteAccessToken } from "../sessionSecret.js";
import { MENSAGEM_ATENDIMENTO_ENCERRADO } from "../services/atendimentoPaciente.js";

/**
 * Autenticação do paciente no aplicativo (ver docs/decisoes.md):
 * access token Bearer (sem cookie, sem CSRF) de uma sessão própria do
 * paciente. Além de autenticar, o guard limita a sessão enquanto
 * houver pendência do primeiro acesso — troca de senha obrigatória
 * e/ou consentimento do termo vigente: só perfil mínimo, troca de
 * senha, consentimento e logout passam; qualquer outra rota do
 * paciente responde 403 com o código da pendência. As rotas futuras
 * do aplicativo (plano, diário, metas...) nascem atrás deste guard.
 *
 * Acesso revogado, paciente arquivado ou nutricionista bloqueada
 * derrubam a sessão na leitura (401), mesmo que algum access token
 * ainda não tenha vencido — revogar/arquivar já encerra as sessões,
 * isto é a segunda linha.
 *
 * Conta da nutricionista deletada é diferente (pacote 3): o
 * atendimento encerra, mas a sessão vira limitada ao perfil mínimo
 * e ao logout, para o aplicativo mostrar o aviso de encerramento e
 * o caminho de resgate dos dados (LGPD) em vez de um erro genérico.
 * Qualquer outra rota responde 403 `ATENDIMENTO_ENCERRADO`. Se a
 * conta dela for restaurada, o atendimento volta a valer na leitura,
 * sem perda.
 */
const ROTAS_LIBERADAS_COM_PENDENCIA = [
  "/paciente/me",
  "/paciente/senha",
  "/paciente/consentimento",
  "/paciente/auth/logout",
];

/** Com o atendimento encerrado, só o perfil mínimo e o logout passam. */
const ROTAS_LIBERADAS_ENCERRADO = ["/paciente/me", "/paciente/auth/logout"];

export function bearerToken(request: FastifyRequest): string | undefined {
  const header = request.headers.authorization;
  if (!header) return undefined;
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : undefined;
}

function naoAutenticado(reply: FastifyReply) {
  return reply.status(401).send({
    codigo: "NAO_AUTENTICADO",
    mensagem: "É necessário estar autenticado.",
  });
}

export function createPacienteAuthGuard({
  contasPaciente,
}: {
  contasPaciente: Pick<
    ContaPacienteRepository,
    "findSessaoValidaById" | "findConsentimento"
  >;
}) {
  return async function pacienteAuthGuard(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const sessionId = readPacienteAccessToken(bearerToken(request));
    if (!sessionId) return naoAutenticado(reply);

    const sessao = await contasPaciente.findSessaoValidaById(sessionId);
    const conta = sessao?.contaPaciente;
    if (
      !sessao ||
      !conta ||
      conta.revogadoEm ||
      conta.paciente.arquivadoEm ||
      conta.paciente.nutricionista.bloqueadoEm
    ) {
      return naoAutenticado(reply);
    }
    request.pacienteSession = sessao.id;

    const path = (request.url.split("?")[0] ?? "").replace(
      /^\/api(?=\/)/,
      "",
    );
    if (conta.paciente.nutricionista.deletadoEm) {
      if (ROTAS_LIBERADAS_ENCERRADO.includes(path)) return;
      return reply.status(403).send({
        codigo: "ATENDIMENTO_ENCERRADO",
        mensagem: MENSAGEM_ATENDIMENTO_ENCERRADO,
      });
    }
    if (ROTAS_LIBERADAS_COM_PENDENCIA.includes(path)) return;

    if (conta.deveTrocarSenhaEm) {
      return reply.status(403).send({
        codigo: "TROCA_SENHA_PENDENTE",
        mensagem:
          "Troque a senha padrão por uma senha só sua para continuar.",
      });
    }
    const consentimento = await contasPaciente.findConsentimento(
      conta.id,
      TERMO_VERSAO_ATUAL,
    );
    if (!consentimento) {
      return reply.status(403).send({
        codigo: "CONSENTIMENTO_PENDENTE",
        mensagem:
          "Para usar o aplicativo, leia e aceite os termos de uso e privacidade exibidos ao entrar.",
      });
    }
  };
}

export function requirePacienteSession(request: FastifyRequest): string {
  if (!request.pacienteSession) {
    throw Object.assign(new Error("É necessário estar autenticado."), {
      statusCode: 401,
    });
  }
  return request.pacienteSession;
}
