import { describe, expect, it } from "vitest";
import {
  adminBroadcastCreateSchema,
  adminBroadcastDeleteResponseSchema,
  adminBroadcastListQuerySchema,
  adminBroadcastSchema,
  clearReadNotificationsResponseSchema,
  notificationActionSchema,
  notificationListQuerySchema,
  notificationRecordSchema,
} from "./schemas.js";

describe("notificationActionSchema", () => {
  it("aceita os três tipos de ação", () => {
    expect(
      notificationActionSchema.parse({
        id: "contato",
        rotulo: "Entrar em contato",
        tipo: "link",
        url: "https://wa.me/5591999999999",
      })
    ).toEqual({
      id: "contato",
      rotulo: "Entrar em contato",
      tipo: "link",
      url: "https://wa.me/5591999999999",
    });
    expect(
      notificationActionSchema.parse({
        id: "concluir",
        rotulo: "Marcar como concluída",
        tipo: "concluir_consulta",
      })
    ).toEqual({
      id: "concluir",
      rotulo: "Marcar como concluída",
      tipo: "concluir_consulta",
    });
    expect(
      notificationActionSchema.parse({
        id: "falta",
        rotulo: "Marcar como falta",
        tipo: "marcar_falta",
      })
    ).toEqual({
      id: "falta",
      rotulo: "Marcar como falta",
      tipo: "marcar_falta",
    });
  });

  it("rejeita tipo desconhecido e rótulo vazio", () => {
    expect(() =>
      notificationActionSchema.parse({
        id: "x",
        rotulo: "X",
        tipo: "enviar_email",
      })
    ).toThrow();
    expect(() =>
      notificationActionSchema.parse({ id: "x", rotulo: "", tipo: "link" })
    ).toThrow();
  });
});

describe("notificationRecordSchema", () => {
  const base = {
    id: "550e8400-e29b-41d4-a716-446655440000",
    nutricionistaId: "550e8400-e29b-41d4-a716-446655440002",
    tipo: "consulta_vencida",
    titulo: "Consulta vencida",
    mensagem: "Consulta de hoje passou do horário.",
    lida: false,
    link: "/app/agenda",
    agendamentoId: "550e8400-e29b-41d4-a716-446655440001",
    pacienteId: null,
    remetenteId: null,
    loteId: null,
    criadoEm: "2026-12-09T15:00:00.000Z",
    atualizadoEm: "2026-12-09T15:00:00.000Z",
  } as const;

  it("aceita um registro com ações e sem remetente", () => {
    expect(
      notificationRecordSchema.parse({
        ...base,
        acoes: [
          { id: "concluir", rotulo: "Concluir", tipo: "concluir_consulta" },
        ],
      })
    ).toMatchObject({ tipo: "consulta_vencida", lida: false });
  });

  it("aceita um registro sem ações (lista vazia)", () => {
    const parsed = notificationRecordSchema.parse({
      ...base,
      tipo: "aviso",
      titulo: "Aviso",
      mensagem: "Mensagem.",
      lida: true,
      link: null,
      agendamentoId: null,
      acoes: [],
    });
    expect(parsed.acoes).toEqual([]);
  });

  it("rejeita ação inválida e tipo desconhecido", () => {
    expect(() =>
      notificationRecordSchema.parse({
        ...base,
        acoes: [{ id: "x", rotulo: "", tipo: "link" }],
      })
    ).toThrow();
    expect(() =>
      notificationRecordSchema.parse({ ...base, tipo: "push", acoes: [] })
    ).toThrow();
  });
});

describe("notificationListQuerySchema", () => {
  it("usa página 1 e 20 por página por padrão", () => {
    expect(notificationListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
    });
  });

  it("converte strings de query para número e rejeita tamanho acima de 100", () => {
    expect(
      notificationListQuerySchema.parse({ page: "2", pageSize: "100" })
    ).toEqual({ page: 2, pageSize: 100 });
    expect(() =>
      notificationListQuerySchema.parse({ page: "1", pageSize: "200" })
    ).toThrow();
  });
});

describe("adminBroadcastCreateSchema", () => {
  it("aceita destino todos ou um nutricionista", () => {
    expect(
      adminBroadcastCreateSchema.parse({
        titulo: "Aviso",
        mensagem: "Mensagem do admin.",
        destino: { tipo: "todos" },
      })
    ).toEqual({
      titulo: "Aviso",
      mensagem: "Mensagem do admin.",
      destino: { tipo: "todos" },
    });
    expect(
      adminBroadcastCreateSchema.parse({
        titulo: "Aviso",
        mensagem: "Mensagem do admin.",
        destino: {
          tipo: "nutricionista",
          nutricionistaId: "550e8400-e29b-41d4-a716-446655440000",
        },
      })
    ).toEqual({
      titulo: "Aviso",
      mensagem: "Mensagem do admin.",
      destino: {
        tipo: "nutricionista",
        nutricionistaId: "550e8400-e29b-41d4-a716-446655440000",
      },
    });
  });

  it("rejeita título vazio, mensagem vazia e destino inválido", () => {
    expect(() =>
      adminBroadcastCreateSchema.parse({
        titulo: "",
        mensagem: "M",
        destino: { tipo: "todos" },
      })
    ).toThrow();
    expect(() =>
      adminBroadcastCreateSchema.parse({
        titulo: "T",
        mensagem: "",
        destino: { tipo: "todos" },
      })
    ).toThrow();
    expect(() =>
      adminBroadcastCreateSchema.parse({
        titulo: "T",
        mensagem: "M",
        destino: "todos",
      })
    ).toThrow();
  });
});

describe("adminBroadcastSchema", () => {
  it("aceita a tag todosReceberam e exige o campo", () => {
    const base = {
      loteId: "lote-1",
      titulo: "Manutenção programada",
      mensagem: "Sistema fora do ar no sábado.",
      criadoEm: "2026-12-09T12:00:00.000Z",
      total: 2,
      lidas: 2,
      todosReceberam: true,
      destinatarios: [
        {
          nutricionistaId: "10000000-0000-4000-8000-000000000001",
          nome: "Ana Souza",
          lida: true,
        },
      ],
    };
    expect(adminBroadcastSchema.parse(base)).toEqual(base);
    expect(() =>
      adminBroadcastSchema.parse({ ...base, todosReceberam: undefined })
    ).toThrow();
  });
});

describe("adminBroadcastListQuerySchema", () => {
  it("usa página 1 e 20 por página por padrão", () => {
    expect(adminBroadcastListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
    });
  });
});

describe("adminBroadcastDeleteResponseSchema", () => {
  it("aceita o lote excluído com título e cópias removidas", () => {
    expect(
      adminBroadcastDeleteResponseSchema.parse({
        aviso: {
          loteId: "10000000-0000-4000-8000-000000000001",
          titulo: "Manutenção programada",
          removidas: 2,
        },
      })
    ).toEqual({
      aviso: {
        loteId: "10000000-0000-4000-8000-000000000001",
        titulo: "Manutenção programada",
        removidas: 2,
      },
    });
  });
});

describe("clearReadNotificationsResponseSchema", () => {
  it("aceita a contagem de lidas removidas, inclusive zero", () => {
    expect(clearReadNotificationsResponseSchema.parse({ removidas: 3 })).toEqual({
      removidas: 3,
    });
    expect(clearReadNotificationsResponseSchema.parse({ removidas: 0 })).toEqual({
      removidas: 0,
    });
  });

  it("rejeita contagem negativa", () => {
    expect(() =>
      clearReadNotificationsResponseSchema.parse({ removidas: -1 })
    ).toThrow();
  });
});
