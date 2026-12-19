import { describe, expect, it, vi } from "vitest";
import type { RegistroDiarioInput } from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  DiarioRepository,
  ItemDiarioGravado,
  RegistroDiarioRow,
} from "../repositories/diarioRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import { createDiarioService } from "./diarioService.js";
import type { FotoRefeicaoStorage } from "./fotoRefeicaoStorage.js";

// Diário alimentar (pacote 5): paciente só nos próprios registros,
// nutricionista só lê os dos próprios pacientes, nutrientes sempre
// calculados na API e atendimento pausado NÃO bloqueia o diário (o
// serviço nem consulta a assinatura — a conta pausada abaixo registra
// normalmente; quem barra encerrado/revogado é o guard de sessão).

const NUTRI_A = "nutri-a";
const NUTRI_B = "nutri-b";
const PACIENTE_A = "paciente-a";
const PACIENTE_B = "paciente-b";
const SESSAO_PACIENTE = "sessao-paciente";
const SESSAO_WEB_A = "sessao-web-a";
const SESSAO_WEB_B = "sessao-web-b";
const ALIMENTO = "alimento-arroz";
const MEDIDA = "medida-colher";
const ITEM_PLANO = "item-plano-1";
const REGISTRO_A = "registro-a";
const AGORA = new Date("2026-12-19T15:00:00.000Z");

function registroRow(
  overrides: Partial<RegistroDiarioRow> = {},
): RegistroDiarioRow {
  return {
    id: REGISTRO_A,
    pacienteId: PACIENTE_A,
    data: "2026-12-19",
    categoria: "almoco",
    horario: "12:30",
    observacao: null,
    sintomas: null,
    fotoChave: null,
    criadoEm: AGORA,
    atualizadoEm: AGORA,
    itens: [
      {
        id: "item-1",
        alimentoId: ALIMENTO,
        alimentoNome: "Arroz branco cozido",
        origem: "busca",
        gramas: 120,
        medidaId: null,
        medidaDescricao: null,
        quantidadeMedida: null,
        ordem: 0,
        energiaKcal: 156,
        proteinaG: 3,
        lipidiosG: 0.36,
        carboidratoG: 33.6,
        fibraG: 0.48,
        sodioMg: 1.2,
      },
    ],
    ...overrides,
  };
}

function diarioMock(overrides: Partial<DiarioRepository> = {}) {
  const gravados: ItemDiarioGravado[][] = [];
  const diario = {
    listByPacienteData: vi.fn(async () => [registroRow()]),
    listByPacienteMes: vi.fn(async () => [registroRow()]),
    findOwned: vi.fn(async (pacienteId: string, registroId: string) =>
      pacienteId === PACIENTE_A && registroId === REGISTRO_A
        ? registroRow()
        : null,
    ),
    createRegistro: vi.fn(
      async (input: {
        data: string;
        categoria: RegistroDiarioRow["categoria"];
        horario: string | null;
        observacao: string | null;
        sintomas: string | null;
        itens: ItemDiarioGravado[];
      }) => {
      gravados.push(input.itens);
      return registroRow({
        data: input.data,
        categoria: input.categoria,
        horario: input.horario,
        observacao: input.observacao,
        sintomas: input.sintomas,
          itens: input.itens.map((item, indice) => ({
            ...item,
            id: `item-${indice}`,
          })),
        });
      },
    ),
    updateRegistro: vi.fn(
      async (
        _id: string,
        input: {
          data: string;
          categoria: RegistroDiarioRow["categoria"];
          itens: ItemDiarioGravado[];
        },
      ) => {
        gravados.push(input.itens);
        return registroRow({ data: input.data, categoria: input.categoria });
      },
    ),
    deleteRegistro: vi.fn(async () => undefined),
    atualizarFotoChave: vi.fn(
      async (_id: string, fotoChave: string | null) =>
        registroRow({ fotoChave }),
    ),
    buscarAlimentos: vi.fn(async () => [
      {
        id: ALIMENTO,
        nome: "Arroz branco cozido",
        grupo: "Cereais",
        porcaoReferencia: 100,
        energiaKcal: 130,
        proteinaG: 2.5,
        lipidiosG: 0.3,
        carboidratoG: 28,
        fibraG: null,
        sodioMg: 1,
        arquivadoEm: null,
      },
    ]),
    findAlimento: vi.fn(async (id: string) =>
      id === ALIMENTO
        ? {
            id: ALIMENTO,
            nome: "Arroz branco cozido",
            grupo: "Cereais",
            porcaoReferencia: 100,
            energiaKcal: 130,
            proteinaG: 2.5,
            lipidiosG: 0.3,
            carboidratoG: 28,
            fibraG: null,
            sodioMg: 1,
            arquivadoEm: null,
          }
        : null,
    ),
    listMedidasVisiveis: vi.fn(
      async () =>
        new Map([
          [
            ALIMENTO,
            [
              {
                id: MEDIDA,
                alimentoId: ALIMENTO,
                descricao: "colher de servir",
                gramas: 45,
                padrao: true,
              },
            ],
          ],
        ]),
    ),
    findMedidaVisivel: vi.fn(async (id: string, nutricionistaId: string) =>
      id === MEDIDA && nutricionistaId === NUTRI_A
        ? {
            id: MEDIDA,
            alimentoId: ALIMENTO,
            descricao: "colher de servir",
            gramas: 45,
            padrao: true,
          }
        : null,
    ),
    findItemPlanoDoPaciente: vi.fn(
      async (pacienteId: string, itemPlanoId: string) =>
        pacienteId === PACIENTE_A && itemPlanoId === ITEM_PLANO
          ? {
              id: ITEM_PLANO,
              alimentoId: ALIMENTO,
              alimentoNome: "Arroz branco cozido",
              gramas: 90,
              medidaId: MEDIDA,
              medidaDescricao: "colher de servir",
              quantidadeMedida: 2,
              energiaKcal: 117,
              proteinaG: 2.25,
              lipidiosG: 0.27,
              carboidratoG: 25.2,
              fibraG: 0.36,
              sodioMg: 0.9,
            }
          : null,
    ),
    findPlanoVigenteAtalhos: vi.fn(async (pacienteId: string) =>
      pacienteId === PACIENTE_A
        ? {
            id: "plano-1",
            nome: "Plano de dezembro",
            atualizadoEm: AGORA,
            refeicoes: [
              {
                id: "refeicao-1",
                nome: "Almoço",
                categoria: "almoco" as const,
                horario: "12h30",
                itens: [
                  {
                    itemPlanoId: ITEM_PLANO,
                    alimentoId: ALIMENTO,
                    alimentoNome: "Arroz branco cozido",
                    gramas: 90,
                    medidaDescricao: "colher de servir",
                    quantidadeMedida: 2,
                    energiaKcal: 117,
                    proteinaG: 2.25,
                    lipidiosG: 0.27,
                    carboidratoG: 25.2,
                    fibraG: 0.36,
                    sodioMg: 0.9,
                  },
                ],
              },
            ],
          }
        : null,
    ),
    ...overrides,
  } as unknown as DiarioRepository;
  return { diario, gravados };
}

function fotoStorageMock() {
  const objetos = new Map<string, Buffer>();
  let seq = 0;
  const storage: FotoRefeicaoStorage = {
    upload: async (input) => {
      seq += 1;
      const fotoChave = `fotos-diario/${input.pacienteId}/foto-${seq}.jpg`;
      objetos.set(fotoChave, input.body);
      return { fotoChave, mime: input.mimetype };
    },
    download: async (fotoChave) => {
      const body = objetos.get(fotoChave);
      return body ? { body, contentType: "image/jpeg" } : null;
    },
    remove: async (fotoChave) => {
      objetos.delete(fotoChave);
    },
  };
  return { storage, objetos };
}

function servico(
  overrides: Partial<DiarioRepository> = {},
  fotoStorage: FotoRefeicaoStorage = fotoStorageMock().storage,
) {
  const { diario, gravados } = diarioMock(overrides);
  const auditoria: Array<Record<string, unknown>> = [];
  const service = createDiarioService({
    diario,
    contasPaciente: {
      findSessaoValidaById: async (sessionId: string) =>
        sessionId === SESSAO_PACIENTE
          ? ({
              id: SESSAO_PACIENTE,
              contaPaciente: {
                pacienteId: PACIENTE_A,
                paciente: {
                  nutricionistaId: NUTRI_A,
                  // Nutricionista somente-leitura (atendimento pausado):
                  // o diário continua liberado para o paciente.
                  nutricionista: {
                    assinatura: { status: "cancelada" },
                  },
                },
              },
            } as never)
          : null,
    } as Pick<ContaPacienteRepository, "findSessaoValidaById">,
    sessions: {
      findSessionOwner: async (sessionId: string) =>
        sessionId === SESSAO_WEB_A
          ? NUTRI_A
          : sessionId === SESSAO_WEB_B
            ? NUTRI_B
            : null,
    } as unknown as SessionRepository,
    patients: {
      findPatientOwner: async (ownerId: string, pacienteId: string) =>
        ownerId === NUTRI_A && pacienteId === PACIENTE_A
          ? ({ id: PACIENTE_A, nome: "Maria" } as never)
          : null,
    } as unknown as PatientRepository,
    nutritionists: undefined as unknown as NutritionistRepository,
    audit: {
      record: async (input: Record<string, unknown>) => {
        auditoria.push(input);
      },
    },
    fotoStorage,
    agora: () => AGORA,
  });
  return { service, diario, gravados, auditoria };
}

const entrada = (
  overrides: Partial<RegistroDiarioInput> = {},
): RegistroDiarioInput => ({
  data: "2026-12-19",
  categoria: "almoco",
  horario: "12:30",
  observacao: null,
  sintomas: null,
  itens: [{ alimentoId: ALIMENTO, gramas: 120 }],
  ...overrides,
});

describe("diário do paciente", () => {
  it("registra com busca livre calculando nutrientes na API (ausente continua nulo)", async () => {
    const { service, gravados } = servico();
    const result = await service.criarRegistro(SESSAO_PACIENTE, entrada());
    expect(result.success).toBe(true);
    expect(gravados[0]?.[0]).toMatchObject({
      origem: "busca",
      alimentoNome: "Arroz branco cozido",
      gramas: 120,
      energiaKcal: 156,
      fibraG: null,
    });
    if (result.success) expect(result.data.fotoUrl).toBeNull();
  });

  it("atendimento pausado não bloqueia registrar, ler nem excluir", async () => {
    const { service } = servico();
    expect(
      (await service.criarRegistro(SESSAO_PACIENTE, entrada())).success,
    ).toBe(true);
    expect(
      (await service.diaDoPaciente(SESSAO_PACIENTE, "2026-12-19")).success,
    ).toBe(true);
    expect(
      (await service.excluirRegistro(SESSAO_PACIENTE, REGISTRO_A)).success,
    ).toBe(true);
  });

  it("porção em medida caseira converte para gramas e guarda o snapshot", async () => {
    const { service, gravados } = servico();
    const result = await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({
        itens: [{ alimentoId: ALIMENTO, medidaId: MEDIDA, quantidadeMedida: 2 }],
      }),
    );
    expect(result.success).toBe(true);
    expect(gravados[0]?.[0]).toMatchObject({
      gramas: 90,
      medidaDescricao: "colher de servir",
      quantidadeMedida: 2,
      energiaKcal: 117,
    });
  });

  it("medida de outra nutricionista (não visível) é recusada com mensagem amigável", async () => {
    const { service } = servico({
      findMedidaVisivel: vi.fn(async () => null) as never,
    });
    const result = await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({
        itens: [{ alimentoId: ALIMENTO, medidaId: MEDIDA, quantidadeMedida: 2 }],
      }),
    );
    expect(result).toMatchObject({
      success: false,
      reason: "INVALID_INPUT",
      mensagem: expect.stringContaining("medida caseira"),
    });
  });

  it("atalho do plano entra como prescrito e escala ao ajustar a quantidade", async () => {
    const { service, gravados } = servico();
    await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({ itens: [{ itemPlanoId: ITEM_PLANO }] }),
    );
    expect(gravados[0]?.[0]).toMatchObject({
      origem: "plano",
      gramas: 90,
      quantidadeMedida: 2,
      energiaKcal: 117,
    });

    await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({ itens: [{ itemPlanoId: ITEM_PLANO, quantidadeMedida: 3 }] }),
    );
    expect(gravados[1]?.[0]).toMatchObject({
      origem: "plano",
      gramas: 135,
      quantidadeMedida: 3,
      energiaKcal: 175.5,
    });
  });

  it("item de plano de outro paciente não existe para o atalho", async () => {
    const { service } = servico({
      findItemPlanoDoPaciente: vi.fn(async () => null) as never,
    });
    const result = await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({ itens: [{ itemPlanoId: ITEM_PLANO }] }),
    );
    expect(result).toMatchObject({ success: false, reason: "INVALID_INPUT" });
  });

  it("anotação livre grava sem nutrientes inventados", async () => {
    const { service, gravados } = servico();
    const result = await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({ itens: [{ nomeLivre: "Bolo da vizinha" }] }),
    );
    expect(result.success).toBe(true);
    expect(gravados[0]?.[0]).toMatchObject({
      origem: "livre",
      gramas: null,
      energiaKcal: null,
    });
  });

  it("data futura é recusada (tolerância de um dia pelo fuso)", async () => {
    const { service } = servico();
    expect(
      await service.criarRegistro(
        SESSAO_PACIENTE,
        entrada({ data: "2026-12-25" }),
      ),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });
    expect(
      (await service.criarRegistro(SESSAO_PACIENTE, entrada({ data: "2026-12-20" })))
        .success,
    ).toBe(true);
  });

  it("editar/excluir registro de outro paciente responde não encontrado", async () => {
    const { service } = servico();
    expect(
      await service.atualizarRegistro(SESSAO_PACIENTE, "registro-de-outro", entrada()),
    ).toMatchObject({ success: false, reason: "NOT_FOUND" });
    expect(
      await service.excluirRegistro(SESSAO_PACIENTE, "registro-de-outro"),
    ).toMatchObject({ success: false, reason: "NOT_FOUND" });
  });

  it("edição mantém o item gravado pelo snapshot, escalando só a porção", async () => {
    const { service, gravados } = servico();
    const result = await service.atualizarRegistro(
      SESSAO_PACIENTE,
      REGISTRO_A,
      entrada({ itens: [{ itemDiarioId: "item-1", gramas: 60 }] }),
    );
    expect(result.success).toBe(true);
    expect(gravados[0]?.[0]).toMatchObject({
      origem: "busca",
      gramas: 60,
      energiaKcal: 78,
    });
    // Item de outro registro não é mantido.
    expect(
      await service.atualizarRegistro(
        SESSAO_PACIENTE,
        REGISTRO_A,
        entrada({ itens: [{ itemDiarioId: "item-de-outro" }] }),
      ),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });
    // Na criação, itemDiarioId não vale.
    expect(
      await service.criarRegistro(
        SESSAO_PACIENTE,
        entrada({ itens: [{ itemDiarioId: "item-1" }] }),
      ),
    ).toMatchObject({ success: false, reason: "INVALID_INPUT" });
  });

  it("sessão inválida não acessa o diário", async () => {
    const { service } = servico();
    expect(await service.diaDoPaciente("sessao-x", "2026-12-19")).toMatchObject({
      success: false,
      reason: "UNAUTHORIZED",
    });
  });

  it("auditoria registra categoria/data, nunca observação ou sintomas", async () => {
    const { service, auditoria } = servico();
    await service.criarRegistro(
      SESSAO_PACIENTE,
      entrada({ observacao: "segredo", sintomas: "azia forte" }),
    );
    expect(auditoria[0]).toMatchObject({
      acao: "DIARIO_REGISTRO_CRIADO",
      entidade: "registro_diario",
    });
    expect(JSON.stringify(auditoria)).not.toContain("segredo");
    expect(JSON.stringify(auditoria)).not.toContain("azia");
  });

  it("busca livre devolve medidas visíveis e preserva nutriente ausente", async () => {
    const { service } = servico();
    const result = await service.buscarAlimentos(SESSAO_PACIENTE, "arroz");
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.alimentos[0]?.fibraG).toBeNull();
      expect(result.data.alimentos[0]?.medidas[0]).toMatchObject({
        descricao: "colher de servir",
        padrao: true,
      });
    }
  });

  it("atalhos do plano normalizam horário livre da ficha", async () => {
    const { service } = servico();
    const result = await service.atalhosDoPlano(SESSAO_PACIENTE);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.plano?.nome).toBe("Plano de dezembro");
      expect(result.data.refeicoes[0]?.horario).toBeNull();
    }
  });

  it("calendário resume dias com registro e energia do dia", async () => {
    const { service } = servico();
    const result = await service.calendarioDoPaciente(SESSAO_PACIENTE, "2026-12");
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.dias).toEqual([
        { data: "2026-12-19", registros: 1, energiaKcal: 156 },
      ]);
    }
  });
});

describe("foto da refeição", () => {
  const arquivo = {
    filename: "almoco.jpg",
    mimetype: "image/jpeg",
    body: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
  };

  it("envia foto do próprio registro e devolve só a rota autenticada", async () => {
    const { storage, objetos } = fotoStorageMock();
    const { service, auditoria } = servico({}, storage);
    const result = await service.enviarFoto(SESSAO_PACIENTE, REGISTRO_A, arquivo);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.fotoUrl).toBe(`/paciente/diario/${REGISTRO_A}/foto`);
    expect(JSON.stringify(result.data)).not.toContain("fotos-diario/");
    expect([...objetos.keys()]).toEqual([
      `fotos-diario/${PACIENTE_A}/foto-1.jpg`,
    ]);
    expect(auditoria[0]).toMatchObject({ acao: "DIARIO_FOTO_ENVIADA" });
  });

  it("trocar remove a foto antiga; remover limpa objeto e chave", async () => {
    const { storage, objetos } = fotoStorageMock();
    objetos.set("fotos-diario/paciente-a/antiga.jpg", Buffer.from("antiga"));
    const comFoto = {
      findOwned: vi.fn(async () =>
        registroRow({ fotoChave: "fotos-diario/paciente-a/antiga.jpg" }),
      ) as never,
    };
    const { service } = servico(comFoto, storage);
    const trocada = await service.enviarFoto(SESSAO_PACIENTE, REGISTRO_A, arquivo);
    expect(trocada.success).toBe(true);
    expect(objetos.has("fotos-diario/paciente-a/antiga.jpg")).toBe(false);
    expect(objetos.size).toBe(1);

    const removida = await service.removerFoto(SESSAO_PACIENTE, REGISTRO_A);
    expect(removida.success).toBe(true);
    if (removida.success) expect(removida.data.fotoUrl).toBeNull();
  });

  it("foto de registro de outro paciente não existe; ficha usa a rota da ficha", async () => {
    const { storage, objetos } = fotoStorageMock();
    objetos.set("chave-foto", arquivo.body);
    const comFoto = {
      findOwned: vi.fn(async (pacienteId: string, registroId: string) =>
        pacienteId === PACIENTE_A && registroId === REGISTRO_A
          ? registroRow({ fotoChave: "chave-foto" })
          : null,
      ) as never,
      listByPacienteData: vi.fn(async () => [
        registroRow({ fotoChave: "chave-foto" }),
      ]) as never,
    };
    const { service } = servico(comFoto, storage);
    expect(
      await service.enviarFoto(SESSAO_PACIENTE, "registro-alheio", arquivo),
    ).toMatchObject({ success: false, reason: "NOT_FOUND" });
    const dia = await service.diaNaFicha(SESSAO_WEB_A, PACIENTE_A, "2026-12-19");
    expect(dia.success).toBe(true);
    if (dia.success) {
      expect(dia.data.registros[0]?.fotoUrl).toBe(
        `/patients/${PACIENTE_A}/diario/${REGISTRO_A}/foto`,
      );
    }
    const baixar = await service.baixarFotoNaFicha(
      SESSAO_WEB_A,
      PACIENTE_A,
      REGISTRO_A,
    );
    expect(baixar.success).toBe(true);
    expect(
      await service.baixarFotoNaFicha(SESSAO_WEB_B, PACIENTE_A, REGISTRO_A),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
    const baixarPaciente = await service.baixarFotoDoPaciente(
      SESSAO_PACIENTE,
      REGISTRO_A,
    );
    expect(baixarPaciente.success).toBe(true);
  });

  it("excluir registro remove a foto antes; falha do bucket mantém o registro", async () => {
    const { storage, objetos } = fotoStorageMock();
    objetos.set("chave-foto", arquivo.body);
    const comFoto = {
      findOwned: vi.fn(async () =>
        registroRow({ fotoChave: "chave-foto" }),
      ) as never,
    };
    const { service, diario } = servico(comFoto, storage);
    expect(
      (await service.excluirRegistro(SESSAO_PACIENTE, REGISTRO_A)).success,
    ).toBe(true);
    expect(objetos.size).toBe(0);
    expect(diario.deleteRegistro).toHaveBeenCalled();

    const falho: FotoRefeicaoStorage = {
      ...storage,
      remove: async () => {
        throw new Error("bucket fora");
      },
    };
    const outro = servico(comFoto, falho);
    await expect(
      outro.service.excluirRegistro(SESSAO_PACIENTE, REGISTRO_A),
    ).rejects.toThrow("bucket fora");
    expect(outro.diario.deleteRegistro).not.toHaveBeenCalled();
  });
});

describe("diário na ficha da nutricionista", () => {
  it("dona lê o dia e o calendário do próprio paciente", async () => {
    const { service } = servico();
    const dia = await service.diaNaFicha(SESSAO_WEB_A, PACIENTE_A, "2026-12-19");
    expect(dia.success).toBe(true);
    if (dia.success) expect(dia.data.totais.energiaKcal).toBe(156);
    expect(
      (await service.calendarioNaFicha(SESSAO_WEB_A, PACIENTE_A, "2026-12"))
        .success,
    ).toBe(true);
  });

  it("outra nutricionista recebe paciente não encontrado", async () => {
    const { service } = servico();
    expect(
      await service.diaNaFicha(SESSAO_WEB_B, PACIENTE_A, "2026-12-19"),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
    expect(
      await service.calendarioNaFicha(SESSAO_WEB_B, PACIENTE_A, "2026-12"),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
    expect(
      await service.diaNaFicha(SESSAO_WEB_A, PACIENTE_B, "2026-12-19"),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
  });
});
