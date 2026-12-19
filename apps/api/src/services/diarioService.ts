import {
  converterMedidaParaGramas,
  nutrientesParaGramas,
  somarNutrientes,
  type AtalhosPlanoDiarioResponse,
  type BuscaAlimentosDiarioResponse,
  type DiarioCalendarioResponse,
  type DiarioDiaResponse,
  type ItemDiarioInput,
  type RegistroDiario,
  type RegistroDiarioInput,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  DiarioRepository,
  ItemDiarioGravado,
  RegistroDiarioRow,
} from "../repositories/diarioRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaOwner } from "./personaService.js";

/**
 * Diário alimentar do paciente (pacote 5 — ver docs/decisoes.md).
 *
 * Dois lados, mesma fonte:
 * - Paciente (aplicativo, Bearer): registra/edita/exclui os PRÓPRIOS
 *   registros, busca livre na base e usa os atalhos do plano vigente.
 *   Atendimento pausado NÃO bloqueia nada aqui (decisão de
 *   2026-12-19): este serviço não consulta a assinatura dela e as
 *   rotas não ligam o guard de permissão — só marcar consulta nova e
 *   enviar mensagem nova pausam. Encerrado/revogado/arquivado já são
 *   barrados pelo guard de sessão do paciente.
 * - Nutricionista (web): lê o dia e o calendário só dos PRÓPRIOS
 *   pacientes (persona segue o padrão da ficha); outra nutricionista
 *   recebe o mesmo 404 de paciente inexistente.
 *
 * Nutrientes são sempre calculados aqui, a partir da base ou do
 * snapshot do plano — o cliente nunca manda valor nutricional.
 * Observação e sintomas nunca vão para auditoria nem log.
 */

type Falha =
  | { success: false; reason: "UNAUTHORIZED" }
  | { success: false; reason: "PERSONA_INVALIDA" }
  | { success: false; reason: "PATIENT_NOT_FOUND" }
  | { success: false; reason: "NOT_FOUND" }
  | { success: false; reason: "INVALID_INPUT"; mensagem: string };

type Resultado<T> = { success: true; data: T } | Falha;

type DiarioServiceDependencies = {
  diario: DiarioRepository;
  contasPaciente: Pick<ContaPacienteRepository, "findSessaoValidaById">;
  sessions: SessionRepository;
  patients: PatientRepository;
  nutritionists?: NutritionistRepository;
  audit?: AuditRecorder;
  /** Relógio injetável para a regra da data futura (testes). */
  agora?: () => Date;
};

const LIMITE_BUSCA = 20;

export function createDiarioService({
  diario,
  contasPaciente,
  sessions,
  patients,
  nutritionists,
  audit,
  agora = () => new Date(),
}: DiarioServiceDependencies) {
  /** Paciente e nutricionista vinculada a partir da sessão do aplicativo. */
  async function vinculoDoPaciente(sessionId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessionId);
    if (!sessao) return null;
    return {
      pacienteId: sessao.contaPaciente.pacienteId,
      nutricionistaId: sessao.contaPaciente.paciente.nutricionistaId,
    };
  }

  /**
   * Data do registro não pode ser futura. Tolerância de um dia: o
   * "hoje" do paciente pode estar um dia à frente do UTC do servidor
   * (fuso), e recusar o registro de hoje seria o erro visível.
   */
  function dataFutura(data: string): boolean {
    const limite = new Date(agora());
    limite.setUTCDate(limite.getUTCDate() + 1);
    return data > limite.toISOString().slice(0, 10);
  }

  async function resolverItens(
    pacienteId: string,
    nutricionistaId: string,
    itens: ItemDiarioInput[],
    existente?: RegistroDiarioRow,
  ): Promise<{ success: true; data: ItemDiarioGravado[] } | Falha> {
    const gravados: ItemDiarioGravado[] = [];
    for (const [ordem, item] of itens.entries()) {
      const resolvido = await resolverItem(
        pacienteId,
        nutricionistaId,
        item,
        ordem,
        existente,
      );
      if (!resolvido.success) return resolvido;
      gravados.push(resolvido.data);
    }
    return { success: true, data: gravados };
  }

  async function resolverItem(
    pacienteId: string,
    nutricionistaId: string,
    item: ItemDiarioInput,
    ordem: number,
    existente?: RegistroDiarioRow,
  ): Promise<{ success: true; data: ItemDiarioGravado } | Falha> {
    if (item.itemDiarioId !== undefined) {
      // Edição mantendo o item: o snapshot fica intacto (item do
      // plano não vira busca, alimento arquivado não quebra a
      // edição); só a porção pode escalar.
      const atual = existente?.itens.find(
        (candidato) => candidato.id === item.itemDiarioId,
      );
      if (!atual) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Um item deste registro não está mais disponível. Atualize o aplicativo e tente de novo.",
        };
      }
      let gramas = atual.gramas;
      let quantidadeMedida = atual.quantidadeMedida;
      if (item.gramas !== undefined) {
        gramas = item.gramas;
        quantidadeMedida = null;
      } else if (item.quantidadeMedida !== undefined) {
        if (
          !atual.quantidadeMedida ||
          atual.quantidadeMedida <= 0 ||
          atual.gramas === null
        ) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Este item não tem medida caseira: ajuste a quantidade em gramas.",
          };
        }
        gramas = converterMedidaParaGramas(
          item.quantidadeMedida,
          atual.gramas / atual.quantidadeMedida,
        );
        quantidadeMedida = item.quantidadeMedida;
      }
      const nutrientes =
        atual.gramas !== null && gramas !== null && atual.gramas > 0
          ? nutrientesParaGramas(atual, atual.gramas, gramas)
          : {
              energiaKcal: atual.energiaKcal,
              proteinaG: atual.proteinaG,
              lipidiosG: atual.lipidiosG,
              carboidratoG: atual.carboidratoG,
              fibraG: atual.fibraG,
              sodioMg: atual.sodioMg,
            };
      return {
        success: true,
        data: {
          alimentoId: atual.alimentoId,
          alimentoNome: atual.alimentoNome,
          origem: atual.origem,
          gramas,
          medidaId: quantidadeMedida === null ? null : atual.medidaId,
          medidaDescricao:
            quantidadeMedida === null ? null : atual.medidaDescricao,
          quantidadeMedida,
          ordem,
          ...nutrientes,
        },
      };
    }
    if (item.nomeLivre !== undefined) {
      return {
        success: true,
        data: {
          alimentoId: null,
          alimentoNome: item.nomeLivre,
          origem: "livre",
          gramas: item.gramas ?? null,
          medidaId: null,
          medidaDescricao: null,
          quantidadeMedida: null,
          ordem,
          energiaKcal: null,
          proteinaG: null,
          lipidiosG: null,
          carboidratoG: null,
          fibraG: null,
          sodioMg: null,
        },
      };
    }

    if (item.itemPlanoId !== undefined) {
      const itemPlano = await diario.findItemPlanoDoPaciente(
        pacienteId,
        item.itemPlanoId,
      );
      if (!itemPlano) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Este alimento do plano não está mais disponível. Atualize o aplicativo e tente de novo.",
        };
      }
      // Porção: como prescrito, ou ajuste em gramas/quantidade da
      // medida do plano, escalando os nutrientes do snapshot.
      let gramas = itemPlano.gramas;
      let quantidadeMedida = itemPlano.quantidadeMedida;
      if (item.gramas !== undefined) {
        gramas = item.gramas;
        quantidadeMedida = null;
      } else if (item.quantidadeMedida !== undefined) {
        if (!itemPlano.quantidadeMedida || itemPlano.quantidadeMedida <= 0) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Este alimento do plano não tem medida caseira: ajuste a quantidade em gramas.",
          };
        }
        gramas = converterMedidaParaGramas(
          item.quantidadeMedida,
          itemPlano.gramas / itemPlano.quantidadeMedida,
        );
        quantidadeMedida = item.quantidadeMedida;
      }
      const nutrientes = nutrientesParaGramas(
        itemPlano,
        itemPlano.gramas,
        gramas,
      );
      return {
        success: true,
        data: {
          alimentoId: itemPlano.alimentoId,
          alimentoNome: itemPlano.alimentoNome,
          origem: "plano",
          gramas,
          medidaId: quantidadeMedida === null ? null : itemPlano.medidaId,
          medidaDescricao:
            quantidadeMedida === null ? null : itemPlano.medidaDescricao,
          quantidadeMedida,
          ordem,
          ...nutrientes,
        },
      };
    }

    // Busca livre na base.
    const alimento = await diario.findAlimento(item.alimentoId!);
    if (!alimento || alimento.arquivadoEm) {
      return {
        success: false,
        reason: "INVALID_INPUT",
        mensagem:
          "Este alimento não está mais disponível na base. Busque outro alimento para registrar.",
      };
    }
    let gramas = item.gramas ?? null;
    let medidaId: string | null = null;
    let medidaDescricao: string | null = null;
    let quantidadeMedida: number | null = null;
    if (item.medidaId !== undefined) {
      const medida = await diario.findMedidaVisivel(
        item.medidaId,
        nutricionistaId,
      );
      if (!medida || medida.alimentoId !== alimento.id) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Esta medida caseira não está disponível para este alimento. Escolha outra medida ou informe os gramas.",
        };
      }
      gramas = converterMedidaParaGramas(item.quantidadeMedida!, medida.gramas);
      medidaId = medida.id;
      medidaDescricao = medida.descricao;
      quantidadeMedida = item.quantidadeMedida!;
    }
    const nutrientes = nutrientesParaGramas(
      alimento,
      alimento.porcaoReferencia,
      gramas!,
    );
    return {
      success: true,
      data: {
        alimentoId: alimento.id,
        alimentoNome: alimento.nome,
        origem: "busca",
        gramas,
        medidaId,
        medidaDescricao,
        quantidadeMedida,
        ordem,
        ...nutrientes,
      },
    };
  }

  async function gravar(
    pacienteId: string,
    nutricionistaId: string,
    input: RegistroDiarioInput,
    registroId?: string,
    existente?: RegistroDiarioRow,
  ): Promise<Resultado<RegistroDiario>> {
    if (dataFutura(input.data)) {
      return {
        success: false,
        reason: "INVALID_INPUT",
        mensagem: "A data do registro não pode ser no futuro.",
      };
    }
    const itens = await resolverItens(
      pacienteId,
      nutricionistaId,
      input.itens,
      existente,
    );
    if (!itens.success) return itens;
    const dados = {
      data: input.data,
      categoria: input.categoria,
      horario: input.horario ?? null,
      observacao: input.observacao ?? null,
      sintomas: input.sintomas ?? null,
      itens: itens.data,
    };
    const row = registroId
      ? await diario.updateRegistro(registroId, dados)
      : await diario.createRegistro({ pacienteId, ...dados });
    await audit?.record({
      nutricionistaId,
      acao: registroId ? "DIARIO_REGISTRO_ATUALIZADO" : "DIARIO_REGISTRO_CRIADO",
      entidade: "registro_diario",
      entidadeId: row.id,
      // Sem observação/sintomas: conteúdo do paciente não vai para a
      // auditoria — só categoria e data do registro.
      detalhes: `${row.categoria} em ${row.data}`,
    });
    return { success: true, data: toRegistro(row) };
  }

  function dia(data: string, rows: RegistroDiarioRow[]): DiarioDiaResponse {
    const itens = rows.flatMap((row) => row.itens);
    return {
      data,
      registros: rows.map(toRegistro),
      totais: {
        ...somarNutrientes(itens),
        itensSemNutrientes: itens.filter(
          (item) => item.energiaKcal === null,
        ).length,
      },
    };
  }

  function calendario(
    mes: string,
    rows: RegistroDiarioRow[],
  ): DiarioCalendarioResponse {
    const porDia = new Map<string, { registros: number; energiaKcal: number }>();
    for (const row of rows) {
      const atual = porDia.get(row.data) ?? { registros: 0, energiaKcal: 0 };
      atual.registros += 1;
      atual.energiaKcal =
        Math.round(
          (atual.energiaKcal +
            somarNutrientes(row.itens).energiaKcal) *
            100,
        ) / 100;
      porDia.set(row.data, atual);
    }
    return {
      mes,
      dias: [...porDia.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([data, valores]) => ({ data, ...valores })),
    };
  }

  /** Posse da ficha para a leitura da nutricionista (persona inclusa). */
  async function pacienteDaNutricionista(
    sessionId: string,
    pacienteId: string,
    personaAlvoId?: string | null,
  ): Promise<{ success: true; ownerId: string } | Falha> {
    const dono = await resolvePersonaOwner(
      { sessions, nutritionists },
      sessionId,
      personaAlvoId,
    );
    if (!dono.success) return dono;
    const paciente = await patients.findPatientOwner(dono.ownerId, pacienteId);
    if (!paciente) return { success: false, reason: "PATIENT_NOT_FOUND" };
    return { success: true, ownerId: dono.ownerId };
  }

  return {
    // --- Paciente no aplicativo ---

    async diaDoPaciente(
      sessionId: string,
      data: string,
    ): Promise<Resultado<DiarioDiaResponse>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      const rows = await diario.listByPacienteData(vinculo.pacienteId, data);
      return { success: true, data: dia(data, rows) };
    },

    async calendarioDoPaciente(
      sessionId: string,
      mes: string,
    ): Promise<Resultado<DiarioCalendarioResponse>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      const rows = await diario.listByPacienteMes(vinculo.pacienteId, mes);
      return { success: true, data: calendario(mes, rows) };
    },

    async criarRegistro(
      sessionId: string,
      input: RegistroDiarioInput,
    ): Promise<Resultado<RegistroDiario>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      return gravar(vinculo.pacienteId, vinculo.nutricionistaId, input);
    },

    async atualizarRegistro(
      sessionId: string,
      registroId: string,
      input: RegistroDiarioInput,
    ): Promise<Resultado<RegistroDiario>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      const existente = await diario.findOwned(vinculo.pacienteId, registroId);
      if (!existente) return { success: false, reason: "NOT_FOUND" };
      return gravar(
        vinculo.pacienteId,
        vinculo.nutricionistaId,
        input,
        registroId,
        existente,
      );
    },

    async excluirRegistro(
      sessionId: string,
      registroId: string,
    ): Promise<Resultado<{ status: "ok" }>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      const existente = await diario.findOwned(vinculo.pacienteId, registroId);
      if (!existente) return { success: false, reason: "NOT_FOUND" };
      await diario.deleteRegistro(registroId);
      await audit?.record({
        nutricionistaId: vinculo.nutricionistaId,
        acao: "DIARIO_REGISTRO_EXCLUIDO",
        entidade: "registro_diario",
        entidadeId: registroId,
        detalhes: `${existente.categoria} em ${existente.data}`,
      });
      return { success: true, data: { status: "ok" } };
    },

    async buscarAlimentos(
      sessionId: string,
      q: string,
    ): Promise<Resultado<BuscaAlimentosDiarioResponse>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      const alimentos = await diario.buscarAlimentos(q, LIMITE_BUSCA);
      const medidas = await diario.listMedidasVisiveis(
        alimentos.map((alimento) => alimento.id),
        vinculo.nutricionistaId,
      );
      return {
        success: true,
        data: {
          alimentos: alimentos.map((alimento) => ({
            id: alimento.id,
            nome: alimento.nome,
            grupo: alimento.grupo,
            porcaoReferencia: alimento.porcaoReferencia,
            energiaKcal: alimento.energiaKcal,
            proteinaG: alimento.proteinaG,
            lipidiosG: alimento.lipidiosG,
            carboidratoG: alimento.carboidratoG,
            fibraG: alimento.fibraG,
            sodioMg: alimento.sodioMg,
            medidas: (medidas.get(alimento.id) ?? []).map((medida) => ({
              id: medida.id,
              descricao: medida.descricao,
              gramas: medida.gramas,
              padrao: medida.padrao,
            })),
          })),
        },
      };
    },

    async atalhosDoPlano(
      sessionId: string,
    ): Promise<Resultado<AtalhosPlanoDiarioResponse>> {
      const vinculo = await vinculoDoPaciente(sessionId);
      if (!vinculo) return { success: false, reason: "UNAUTHORIZED" };
      const plano = await diario.findPlanoVigenteAtalhos(vinculo.pacienteId);
      if (!plano) {
        return { success: true, data: { plano: null, refeicoes: [] } };
      }
      return {
        success: true,
        data: {
          plano: {
            id: plano.id,
            nome: plano.nome,
            atualizadoEm: plano.atualizadoEm.toISOString(),
          },
          refeicoes: plano.refeicoes.map((refeicao) => ({
            ...refeicao,
            // Horário do plano é texto livre na ficha: só o HH:MM
            // válido atravessa o contrato; o resto vira sem horário.
            horario:
              refeicao.horario &&
              /^([01]\d|2[0-3]):[0-5]\d$/.test(refeicao.horario)
                ? refeicao.horario
                : null,
          })),
        },
      };
    },

    // --- Nutricionista na web (somente leitura) ---

    async diaNaFicha(
      sessionId: string,
      pacienteId: string,
      data: string,
      personaAlvoId?: string | null,
    ): Promise<Resultado<DiarioDiaResponse>> {
      const posse = await pacienteDaNutricionista(
        sessionId,
        pacienteId,
        personaAlvoId,
      );
      if (!posse.success) return posse;
      const rows = await diario.listByPacienteData(pacienteId, data);
      return { success: true, data: dia(data, rows) };
    },

    async calendarioNaFicha(
      sessionId: string,
      pacienteId: string,
      mes: string,
      personaAlvoId?: string | null,
    ): Promise<Resultado<DiarioCalendarioResponse>> {
      const posse = await pacienteDaNutricionista(
        sessionId,
        pacienteId,
        personaAlvoId,
      );
      if (!posse.success) return posse;
      const rows = await diario.listByPacienteMes(pacienteId, mes);
      return { success: true, data: calendario(mes, rows) };
    },
  };
}

export type DiarioService = ReturnType<typeof createDiarioService>;

function toRegistro(row: RegistroDiarioRow): RegistroDiario {
  return {
    id: row.id,
    data: row.data,
    categoria: row.categoria,
    horario: row.horario,
    observacao: row.observacao,
    sintomas: row.sintomas,
    // Gancho da foto: sempre nulo até a infraestrutura de upload
    // existir (a chave gravada nunca sai da API).
    fotoUrl: null,
    itens: row.itens.map((item) => ({
      id: item.id,
      alimentoId: item.alimentoId,
      alimentoNome: item.alimentoNome,
      origem: item.origem,
      gramas: item.gramas,
      medidaDescricao: item.medidaDescricao,
      quantidadeMedida: item.quantidadeMedida,
      ordem: item.ordem,
      energiaKcal: item.energiaKcal,
      proteinaG: item.proteinaG,
      lipidiosG: item.lipidiosG,
      carboidratoG: item.carboidratoG,
      fibraG: item.fibraG,
      sodioMg: item.sodioMg,
    })),
    criadoEm: row.criadoEm.toISOString(),
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}
