import type { FastifyReply } from "fastify";

type ServiceError = {
  success: false;
  reason: string;
  mensagem?: string;
  uso?: unknown;
};

function unauthorized(reply: FastifyReply) {
  return reply.status(401).send({
    codigo: "NAO_AUTENTICADO",
    mensagem: "É necessário estar autenticado.",
  });
}

function notFound(reply: FastifyReply) {
  return reply.status(404).send({
    codigo: "NAO_ENCONTRADO",
    mensagem: "Registro não encontrado.",
  });
}

function invalidInput(reply: FastifyReply, detalhes: unknown, mensagem?: string) {
  return reply.status(400).send({
    codigo: "DADOS_INVALIDOS",
    // Quando o serviço explica o problema (ex.: CSV acima do teto de
    // linhas, merge de alimento consigo mesmo), a explicação chega ao
    // usuário em vez da mensagem genérica.
    mensagem: mensagem ?? "Os dados enviados são inválidos.",
    detalhes,
  });
}

function unknownError(reply: FastifyReply) {
  return reply.status(500).send({
    codigo: "ERRO_DESCONHECIDO",
    mensagem: "Ocorreu um erro desconhecido.",
  });
}

function customError(reply: FastifyReply, detalhes: unknown) {
  if (detalhes === undefined) return unknownError(reply);

  return reply.status(400).send({
    codigo: "ERRO_INTERNO",
    mensagem: "Ocorreu um erro verifque o campo 'detalhes'.",
    detalhes,
  });
}

function patientNotFound(reply: FastifyReply) {
  return reply.status(404).send({ codigo: "PACIENTE_NAO_ENCONTRADO", mensagem: "Paciente não encontrado ou não pertence a este nutricionista." });
}

function measurementNotFound(reply: FastifyReply) {
  return reply.status(404).send({ codigo: "MEDICAO_NAO_ENCONTRADA", mensagem: "Medição não encontrada ou não pertence a este nutricionista." });
}

function appointmentNotFound(reply: FastifyReply) {
  return reply.status(404).send({ codigo: "AGENDAMENTO_NAO_ENCONTRADO", mensagem: "Agendamento não encontrado ou não pertence a este nutricionista." });
}

function appointmentNotCanceled(reply: FastifyReply) {
  return reply.status(422).send({
    codigo: "CONSULTA_NAO_CANCELADA",
    mensagem:
      "Somente consultas canceladas podem ser excluídas. Cancele a consulta antes de excluí-la.",
  });
}

function personaInvalida(reply: FastifyReply) {
  return reply.status(422).send({
    codigo: "PERSONA_INVALIDA",
    mensagem:
      "Modo persona inválido: só um administrador pode agir em nome de um nutricionista existente, diferente dele mesmo.",
  });
}

function conflict(reply: FastifyReply) {
  return reply.status(409).send({ codigo: "CONFLITO_AGENDAMENTO", mensagem: "Já existe um agendamento para o mesmo horário." });
}

function forbidden(result: ServiceError, reply: FastifyReply) {
  return reply.status(403).send({
    codigo: "SEM_PERMISSAO",
    mensagem:
      result.mensagem ??
      "Somente quem criou este item ou um administrador pode alterá-lo.",
  });
}

function inUse(result: ServiceError, reply: FastifyReply) {
  return reply.status(409).send({
    codigo: "EM_USO",
    mensagem:
      result.mensagem ?? "Este item está em uso e não pode ser excluído.",
    detalhes: result.uso ?? undefined,
  });
}

function asaasNotConfigured(reply: FastifyReply) {
  return reply.status(400).send({
    codigo: "ASAAS_NAO_CONFIGURADO",
    mensagem:
      "A cobrança ainda não foi configurada. Fale com o administrador do sistema.",
  });
}

function gatewayError(result: ServiceError, reply: FastifyReply) {
  return reply.status(502).send({
    codigo: "GATEWAY_ERRO",
    mensagem:
      result.mensagem ??
      "Não foi possível falar com o gateway de pagamento. Tente novamente mais tarde.",
  });
}

function noSubscription(result: ServiceError, reply: FastifyReply) {
  return reply.status(404).send({
    codigo: "SEM_ASSINATURA",
    mensagem:
      result.mensagem ?? "Você ainda não tem uma assinatura para gerenciar.",
  });
}

function invalidWebhookSignature(reply: FastifyReply) {
  return reply.status(400).send({
    codigo: "WEBHOOK_INVALIDO",
    mensagem: "A assinatura do webhook é inválida.",
  });
}

export function sendErrorReply(
  result: ServiceError,
  reply: FastifyReply,
  detalhes?: unknown
) {
  switch (result.reason) {
    case "UNAUTHORIZED":
      return unauthorized(reply);

    case "NOT_FOUND":
      return notFound(reply);

    case "INVALID_INPUT":
      return invalidInput(
        reply,
        detalhes ?? { erro: "Dados inválidos" },
        result.mensagem
      );
    case "PATIENT_NOT_FOUND":
      return patientNotFound(reply);

    case "LEMBRETE_NOT_FOUND":
      return notFound(reply);

    case "CONSULTA_PACIENTE_NOT_FOUND":
      return reply.status(404).send({
        codigo: "CONSULTA_NAO_ENCONTRADA",
        mensagem: "Consulta não encontrada.",
      });

    case "META_NOT_FOUND":
      return reply.status(404).send({
        codigo: "META_NAO_ENCONTRADA",
        mensagem: "Meta não encontrada.",
      });

    case "REGISTRO_NOT_FOUND":
      return reply.status(404).send({
        codigo: "REGISTRO_NAO_ENCONTRADO",
        mensagem: "Anotação não encontrada.",
      });

    case "DOCUMENTO_NOT_FOUND":
      return reply.status(404).send({
        codigo: "DOCUMENTO_NAO_ENCONTRADO",
        mensagem: "Documento não encontrado.",
      });

    case "MEASUREMENT_NOT_FOUND":
      return measurementNotFound(reply);

    case "CONSULTA_NOT_FOUND":
      return appointmentNotFound(reply);

    case "CUSTOM_ERROR":
      return customError(reply, detalhes);

    case "SCHEDULE_CONFLICT":
      return conflict(reply);

    case "NAO_CANCELADA":
      return appointmentNotCanceled(reply);

    case "PERSONA_INVALIDA":
      return personaInvalida(reply);

    case "RECIBO_INDISPONIVEL":
      return reply.status(422).send({
        codigo: "RECIBO_INDISPONIVEL",
        mensagem: "Só receita paga tem recibo.",
      });

    case "FORBIDDEN":
      return forbidden(result, reply);

    case "EM_USO":
      return inUse(result, reply);

    case "ASAAS_NAO_CONFIGURADO":
      return asaasNotConfigured(reply);

    case "GATEWAY_ERRO":
      return gatewayError(result, reply);

    case "SEM_ASSINATURA":
      return noSubscription(result, reply);

    case "CPF_NAO_CADASTRADO":
      return reply.status(422).send({
        codigo: "CPF_NAO_CADASTRADO",
        mensagem:
          result.mensagem ??
          "Para assinar, cadastre seu CPF em Configurações > Conta, no bloco Dados de cadastro.",
      });

    case "INVALID_WEBHOOK_SIGNATURE":
      return invalidWebhookSignature(reply);

    case "PACIENTE_SEM_EMAIL":
      return reply.status(422).send({
        codigo: "PACIENTE_SEM_EMAIL",
        mensagem:
          result.mensagem ??
          "Este paciente não tem e-mail cadastrado. Cadastre um e-mail na ficha do paciente para enviar o plano.",
      });

    case "SENHA_PADRAO_NAO_CONFIGURADA":
      return reply.status(422).send({
        codigo: "SENHA_PADRAO_NAO_CONFIGURADA",
        mensagem:
          result.mensagem ??
          "A senha padrão do sistema ainda não foi definida. Peça ao administrador para defini-la em Administração, no bloco Senha padrão do reset, e tente de novo.",
      });

    case "EMAIL_EM_USO_NO_APP":
      return reply.status(409).send({
        codigo: "EMAIL_EM_USO_NO_APP",
        mensagem:
          result.mensagem ??
          "Não foi possível liberar: este e-mail já está em uso no aplicativo. Confira o e-mail cadastrado na ficha do paciente.",
      });

    case "EMAIL_PACIENTE_INVALIDO":
      return reply.status(422).send({
        codigo: "EMAIL_PACIENTE_INVALIDO",
        mensagem:
          result.mensagem ??
          "O e-mail cadastrado deste paciente parece inválido. Confira o endereço na ficha do paciente.",
      });

    case "FALHA_ENVIO_EMAIL":
      // Detalhe só no log do servidor (controller); cliente genérico.
      return reply.status(502).send({
        codigo: "FALHA_ENVIO_EMAIL",
        mensagem:
          "Não foi possível enviar o plano por e-mail agora. Tente novamente em alguns minutos.",
      });

    default:
      return unknownError(reply);
  }
}