import { describe, expect, it } from "vitest";
import {
  PERSONA_HEADER,
  adminUsuarioResponseSchema,
  adminUsuarioSchema,
  bloquearUsuarioInputSchema,
  cancelarAssinaturaInputSchema,
  cancelarAssinaturaResponseSchema,
  desbloquearUsuarioInputSchema,
  personaInputSchema,
  personaResponseSchema,
  emailBroadcastCreateResponseSchema,
  emailBroadcastCreateSchema,
  emailBroadcastListResponseSchema,
  emailBroadcastSchema,
  resetarSenhaResponseSchema,
  senhaPadraoResponseSchema,
  senhaPadraoUpdateSchema,
} from "./schemas.js";
import { AUDIT_ACTIONS, AUDIT_ENTIDADES } from "../audit/constants.js";

const ALVO_ID = "00000000-0000-4000-8000-000000000010";

const usuarioBase = {
  id: ALVO_ID,
  nome: "Ana Souza",
  email: "ana@example.com",
  crn: "CRN-3 12345",
  papel: "NUTRICIONISTA",
  criadoEm: "2026-12-01T10:00:00.000Z",
  planoId: "unico",
  planoNome: "Único",
  statusPagamento: "ativa",
  bloqueado: false,
  bloqueioMotivo: null,
  cancelamentoMotivo: null,
  deveTrocarSenha: false,
};

describe("persona — schemas", () => {
  it("aceita um alvo válido", () => {
    expect(
      personaInputSchema.safeParse({ nutricionistaId: ALVO_ID }).success
    ).toBe(true);
  });

  it("rejeita alvo sem UUID", () => {
    expect(
      personaInputSchema.safeParse({ nutricionistaId: "nao-um-uuid" }).success
    ).toBe(false);
  });

  it("valida a resposta com o alvo", () => {
    expect(
      personaResponseSchema.safeParse({
        persona: {
          nutricionistaId: ALVO_ID,
          nome: "Ana Souza",
          email: "ana@example.com",
        },
      }).success
    ).toBe(true);
  });

  it("o header da persona é o nome esperado pela API", () => {
    expect(PERSONA_HEADER).toBe("x-persona-nutricionista");
  });
});

describe("persona — códigos de auditoria", () => {
  it("tem rótulos para entrada, saída e exclusão em persona", () => {
    expect(AUDIT_ACTIONS.PERSONA_INICIADA).toBe("Modo persona iniciado");
    expect(AUDIT_ACTIONS.PERSONA_ENCERRADA).toBe("Modo persona encerrado");
    expect(AUDIT_ACTIONS.CONSULTA_EXCLUIDA_EM_PERSONA).toBe(
      "Consulta excluída em modo persona"
    );
  });
});

describe("admin — usuário com bloqueio e motivo de cancelamento", () => {
  it("aceita um usuário sem bloqueio nem cancelamento", () => {
    expect(adminUsuarioSchema.safeParse(usuarioBase).success).toBe(true);
  });

  it("aceita um usuário bloqueado com motivo e assinatura cancelada com motivo", () => {
    const parsed = adminUsuarioSchema.safeParse({
      ...usuarioBase,
      statusPagamento: "cancelada",
      bloqueado: true,
      bloqueioMotivo: "Uso indevido da conta.",
      cancelamentoMotivo: "Inadimplência reiterada.",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.bloqueado).toBe(true);
      expect(parsed.data.bloqueioMotivo).toBe("Uso indevido da conta.");
      expect(parsed.data.cancelamentoMotivo).toBe("Inadimplência reiterada.");
    }
  });

  it("rejeita usuário sem os campos de bloqueio e cancelamento", () => {
    const semNovos: Record<string, unknown> = { ...usuarioBase };
    delete semNovos.bloqueado;
    delete semNovos.bloqueioMotivo;
    delete semNovos.cancelamentoMotivo;
    expect(adminUsuarioSchema.safeParse(semNovos).success).toBe(false);
  });
});

describe("admin — observações das ações (motivo obrigatório)", () => {
  it("aceita observações com motivo nas três ações", () => {
    const body = { observacoes: "Inadimplência reiterada." };
    expect(cancelarAssinaturaInputSchema.safeParse(body).success).toBe(true);
    expect(bloquearUsuarioInputSchema.safeParse(body).success).toBe(true);
    expect(desbloquearUsuarioInputSchema.safeParse(body).success).toBe(true);
  });

  it("rejeita observações vazias ou só com espaços", () => {
    for (const schema of [
      cancelarAssinaturaInputSchema,
      bloquearUsuarioInputSchema,
      desbloquearUsuarioInputSchema,
    ]) {
      expect(schema.safeParse({ observacoes: "" }).success).toBe(false);
      expect(schema.safeParse({ observacoes: "   " }).success).toBe(false);
      expect(schema.safeParse({}).success).toBe(false);
    }
  });

  it("rejeita observações com mais de 500 caracteres", () => {
    const body = { observacoes: "x".repeat(501) };
    expect(cancelarAssinaturaInputSchema.safeParse(body).success).toBe(false);
  });

  it("valida a resposta das três ações com o usuário atualizado", () => {
    const body = { usuario: { ...usuarioBase, bloqueado: true, bloqueioMotivo: "Motivo." } };
    expect(adminUsuarioResponseSchema.safeParse(body).success).toBe(true);
    expect(cancelarAssinaturaResponseSchema.safeParse(body).success).toBe(
      true
    );
  });
});

describe("admin — códigos de auditoria de assinatura e bloqueio", () => {
  it("tem rótulos para cancelar, bloquear e desbloquear", () => {
    expect(AUDIT_ACTIONS.ASSINATURA_CANCELADA).toBe("Assinatura cancelada");
    expect(AUDIT_ACTIONS.USUARIO_BLOQUEADO).toBe("Usuário bloqueado");
    expect(AUDIT_ACTIONS.USUARIO_DESBLOQUEADO).toBe("Usuário desbloqueado");
  });
});

describe("admin — código de auditoria de exclusão de aviso", () => {
  it("tem rótulo para o aviso excluído e entidade de notificação", () => {
    expect(AUDIT_ACTIONS.AVISO_EXCLUIDO).toBe("Aviso excluído");
    expect(AUDIT_ENTIDADES.notificacao).toBe("Notificação");
  });
});

describe("admin — senha padrão do reset", () => {
  it("aceita senha padrão que atende à política (8+ caracteres, número e símbolo)", () => {
    expect(
      senhaPadraoUpdateSchema.safeParse({ senhaPadrao: "senha-padrao-123" })
        .success
    ).toBe(true);
    expect(
      senhaPadraoResponseSchema.safeParse({ senhaPadrao: "senha-padrao-123" })
        .success
    ).toBe(true);
  });

  it("aceita resposta sem senha padrão definida (null)", () => {
    expect(
      senhaPadraoResponseSchema.safeParse({ senhaPadrao: null }).success
    ).toBe(true);
  });

  it("rejeita senha padrão curta", () => {
    expect(
      senhaPadraoUpdateSchema.safeParse({ senhaPadrao: "curta" }).success
    ).toBe(false);
  });

  it("a resposta do reset é a do usuário, sem a senha", () => {
    expect(
      resetarSenhaResponseSchema.safeParse({
        usuario: { ...usuarioBase, deveTrocarSenha: true },
      }).success
    ).toBe(true);
  });
});

describe("admin — broadcast de e-mail", () => {
  const broadcastBase = {
    id: "00000000-0000-4000-8000-000000000201",
    assunto: "Manutenção no sábado",
    texto: "O sistema ficará fora do ar.",
    remetenteId: "00000000-0000-4000-8000-000000000001",
    remetenteNome: "Admin",
    totalDestinatarios: 2,
    enviados: 2,
    falhas: 0,
    status: "enviado",
    destinatarios: [
      {
        nutricionistaId: "00000000-0000-4000-8000-000000000301",
        nome: "Ana Souza",
        email: "ana@example.com",
      },
      {
        nutricionistaId: "00000000-0000-4000-8000-000000000302",
        nome: "Bruno Lima",
        email: "bruno@example.com",
      },
    ],
    criadoEm: "2026-12-13T10:00:00.000Z",
  };

  it("aceita assunto e texto válidos, com destino todos por padrão", () => {
    const parsed = emailBroadcastCreateSchema.safeParse({
      assunto: "Manutenção no sábado",
      texto: "O sistema ficará fora do ar.",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.destino).toEqual({ tipo: "todos" });
    }
  });

  it("aceita o destino individual, igual ao aviso, e rejeita alvo sem UUID", () => {
    expect(
      emailBroadcastCreateSchema.safeParse({
        assunto: "Assunto",
        texto: "Texto.",
        destino: { tipo: "nutricionista", nutricionistaId: ALVO_ID },
      }).success
    ).toBe(true);
    expect(
      emailBroadcastCreateSchema.safeParse({
        assunto: "Assunto",
        texto: "Texto.",
        destino: { tipo: "nutricionista", nutricionistaId: "ana" },
      }).success
    ).toBe(false);
    expect(
      emailBroadcastCreateSchema.safeParse({
        assunto: "Assunto",
        texto: "Texto.",
        destino: { tipo: "grupo" },
      }).success
    ).toBe(false);
  });

  it("tem rótulos de auditoria para o e-mail do admin", () => {
    expect(AUDIT_ACTIONS.EMAIL_BROADCAST_ENVIADO).toBe(
      "E-mail enviado para todos os nutricionistas"
    );
    expect(AUDIT_ACTIONS.EMAIL_INDIVIDUAL_ENVIADO).toBe(
      "E-mail individual enviado"
    );
    expect(AUDIT_ENTIDADES.broadcast_email).toBe(
      "E-mail do administrador"
    );
  });

  it("rejeita assunto ou texto vazio e assunto longo demais", () => {
    expect(
      emailBroadcastCreateSchema.safeParse({ assunto: " ", texto: "x" })
        .success
    ).toBe(false);
    expect(
      emailBroadcastCreateSchema.safeParse({ assunto: "x", texto: " " })
        .success
    ).toBe(false);
    expect(
      emailBroadcastCreateSchema.safeParse({
        assunto: "a".repeat(201),
        texto: "x",
      }).success
    ).toBe(false);
  });

  it("valida o registro do broadcast e a lista paginada", () => {
    expect(emailBroadcastSchema.safeParse(broadcastBase).success).toBe(true);
    expect(
      emailBroadcastSchema.safeParse({ ...broadcastBase, status: "parcial" })
        .success
    ).toBe(true);
    expect(
      emailBroadcastSchema.safeParse({ ...broadcastBase, status: "rascunho" })
        .success
    ).toBe(false);
    expect(
      emailBroadcastListResponseSchema.safeParse({
        broadcasts: {
          items: [broadcastBase],
          page: 1,
          pageSize: 20,
          total: 1,
        },
      }).success
    ).toBe(true);
    expect(
      emailBroadcastCreateResponseSchema.safeParse({
        broadcast: broadcastBase,
      }).success
    ).toBe(true);
  });
});
