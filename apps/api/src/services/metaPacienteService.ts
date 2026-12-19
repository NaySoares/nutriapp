import {
  CATALOGO_METAS,
  LIMITE_METAS_ATIVAS,
  calcularProgressoMetaPaciente,
  hojeNoFuso,
  inicioPeriodoMeta,
  metaDoCatalogo,
  sugerirAlvosDoPlano,
  validarAlvoMeta,
  validarRegistroMeta,
  type MetaPaciente,
  type MetasConjuntoInput,
  type MetasFichaResponse,
  type MetasPacienteResponse,
  type RegistroMeta,
  type RegistroMetaInput,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  MetaPacienteRepository,
  MetaPacienteRow,
  RegistroMetaRow,
} from "../repositories/metaPacienteRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { comDetalhesPersona, resolvePersonaOwner } from "./personaService.js";

/**
 * Metas do paciente (pacote 6 — ver docs/decisoes.md).
 *
 * Permissões próprias:
 * - Nutricionista (web): monta o conjunto só dos próprios pacientes
 *   (outra nutricionista recebe "paciente não encontrado"); admin em
 *   persona segue o padrão dos dados do paciente, com auditoria.
 *   Salvar o conjunto é mutação da ficha: com a conta somente-leitura
 *   o guard geral recusa, como as outras mutações.
 * - Paciente (aplicativo): vê e anota só as próprias metas, atrás do
 *   guard de sessão do paciente (pendências do primeiro acesso e
 *   atendimento encerrado já barrados lá).
 * - Atendimento PAUSADO não bloqueia metas: como o diário, as metas
 *   são do paciente — ele continua vendo o progresso e anotando o
 *   dia; pausa só marcar consulta nova e enviar mensagem nova
 *   (decisão de 2026-12-19). Por isso este serviço não consulta o
 *   estado do atendimento nem usa o guard de permissão.
 *
 * "Hoje" e o início da semana seguem o fuso e o primeiro dia da
 * semana das Configurações da nutricionista vinculada.
 *
 * Calorias e proteína são automáticas do diário (fechamento de
 * 2026-12-19): o progresso é a soma do dia registrado, anotação
 * manual nelas é recusada com explicação e anotação livre sem
 * valores nutricionais não entra na soma (a tela declara quantos
 * itens ficaram fora). Anotações manuais antigas dessas metas
 * ficam no histórico, mas não mandam mais no progresso.
 */

export type MetasResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "PERSONA_INVALIDA"
        | "PATIENT_NOT_FOUND"
        | "META_NOT_FOUND"
        | "INVALID_INPUT";
      mensagem?: string;
    };

type Dependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  metas: MetaPacienteRepository;
  contasPaciente: ContaPacienteRepository;
  nutritionists?: NutritionistRepository;
  audit?: AuditRecorder;
  agora?: () => Date;
};

export function createMetaPacienteService({
  sessions,
  patients,
  metas,
  contasPaciente,
  nutritionists,
  audit,
  agora = () => new Date(),
}: Dependencies) {
  async function periodo(nutricionistaId: string) {
    const config = await metas.configuracaoDaNutricionista(nutricionistaId);
    const hoje = hojeNoFuso(config.timezone, agora());
    return { hoje, primeiroDiaSemana: config.primeiroDiaSemana };
  }

  async function montarMetas(
    pacienteId: string,
    nutricionistaId: string,
  ): Promise<{ metas: MetaPaciente[]; dataReferencia: string }> {
    const { hoje, primeiroDiaSemana } = await periodo(nutricionistaId);
    const inicioSemana = inicioPeriodoMeta("semanal", hoje, primeiroDiaSemana);
    const conjunto = (await metas.listByPacienteId(pacienteId)).filter(
      (meta) => !meta.arquivadaEm && metaDoCatalogo(meta.codigo),
    );
    const registros = await metas.listRegistros(
      conjunto.map((meta) => meta.id),
      [hoje, inicioSemana],
    );
    const registroPorMeta = new Map<string, RegistroMeta>();
    for (const meta of conjunto) {
      const catalogo = metaDoCatalogo(meta.codigo)!;
      const dataPeriodo =
        catalogo.frequencia === "semanal" ? inicioSemana : hoje;
      const registro = registros.find(
        (item) =>
          item.metaId === meta.id &&
          item.data.toISOString().slice(0, 10) === dataPeriodo,
      );
      if (registro) registroPorMeta.set(meta.id, toRegistro(registro));
    }
    const temAutomatica = conjunto.some(
      (meta) => metaDoCatalogo(meta.codigo)?.tipo === "automatica",
    );
    const consulta = temAutomatica
      ? await metas.consultasDoPaciente(pacienteId, hoje)
      : null;
    const temDoDiario = conjunto.some(
      (meta) => metaDoCatalogo(meta.codigo)?.fonte === "diario",
    );
    const totaisDiario = temDoDiario
      ? await metas.totaisDiarioDoDia(pacienteId, hoje)
      : null;

    return {
      dataReferencia: hoje,
      metas: conjunto.map((meta) => {
        const catalogo = metaDoCatalogo(meta.codigo)!;
        return {
          id: meta.id,
          codigo: meta.codigo,
          categoria: catalogo.categoria,
          titulo: catalogo.titulo,
          descricao: catalogo.descricao,
          tipo: catalogo.tipo,
          frequencia: catalogo.frequencia,
          fonte: catalogo.fonte,
          unidade: catalogo.unidade,
          alvoValor: meta.alvoValor,
          alvoMin: meta.alvoMin,
          alvoMax: meta.alvoMax,
          observacao: meta.observacao,
          ordem: meta.ordem,
          pedeValor: catalogo.pedeValor,
          permiteNota: catalogo.permiteNota,
          rotuloMarcar: catalogo.rotuloMarcar,
          progresso: calcularProgressoMetaPaciente(
            {
              tipo: catalogo.tipo,
              fonte: catalogo.fonte,
              alvoValor: meta.alvoValor,
              alvoMin: meta.alvoMin,
              alvoMax: meta.alvoMax,
            },
            registroPorMeta.get(meta.id) ?? null,
            catalogo.tipo === "automatica" ? consulta : null,
            catalogo.fonte === "diario" && totaisDiario
              ? {
                  valor:
                    meta.codigo === "proteina_minima"
                      ? totaisDiario.proteinaG
                      : totaisDiario.energiaKcal,
                  registros: totaisDiario.registros,
                  itensSemDados:
                    meta.codigo === "proteina_minima"
                      ? totaisDiario.itensSemProteina
                      : totaisDiario.itensSemEnergia,
                }
              : null,
          ),
        };
      }),
    };
  }

  async function ficha(
    pacienteId: string,
    nutricionistaId: string,
  ): Promise<MetasFichaResponse> {
    const [planoBase, montadas] = await Promise.all([
      metas.planoBaseDoPaciente(pacienteId),
      montarMetas(pacienteId, nutricionistaId),
    ]);
    const sugestoes = sugerirAlvosDoPlano(planoBase);
    return {
      catalogo: CATALOGO_METAS.map((item) => ({
        codigo: item.codigo,
        categoria: item.categoria,
        titulo: item.titulo,
        descricao: item.descricao,
        orientacao: item.orientacao,
        tipo: item.tipo,
        frequencia: item.frequencia,
        fonte: item.fonte,
        unidade: item.unidade,
        alvoPadrao: item.alvoPadrao,
        faixaPadrao: item.faixaPadrao,
        sugestao:
          item.codigo === "calorias_faixa" && sugestoes.caloriasFaixa
            ? {
                alvoValor: null,
                alvoMin: sugestoes.caloriasFaixa.min,
                alvoMax: sugestoes.caloriasFaixa.max,
              }
            : item.codigo === "proteina_minima" &&
                sugestoes.proteinaMinimaG != null
              ? {
                  alvoValor: sugestoes.proteinaMinimaG,
                  alvoMin: null,
                  alvoMax: null,
                }
              : null,
      })),
      metas: montadas.metas,
      limite: LIMITE_METAS_ATIVAS,
      dataReferencia: montadas.dataReferencia,
      planoBase: planoBase
        ? { nome: planoBase.nome, metaKcal: planoBase.metaKcal }
        : null,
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
    const paciente = await patients.findPatientOwner(dono.ownerId, pacienteId);
    if (!paciente) {
      return { success: false, reason: "PATIENT_NOT_FOUND" } as const;
    }
    return { success: true, dono, paciente } as const;
  }

  /** Paciente da sessão do aplicativo (guard já validou a sessão). */
  async function pacienteDaSessao(sessaoPacienteId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessaoPacienteId);
    if (!sessao) return null;
    return {
      pacienteId: sessao.contaPaciente.paciente.id,
      nutricionistaId: sessao.contaPaciente.paciente.nutricionistaId,
    };
  }

  async function respostaPaciente(
    pacienteId: string,
    nutricionistaId: string,
  ): Promise<MetasPacienteResponse> {
    const montadas = await montarMetas(pacienteId, nutricionistaId);
    return {
      dataReferencia: montadas.dataReferencia,
      metas: montadas.metas,
      resumo: {
        total: montadas.metas.length,
        alcancadas: montadas.metas.filter(
          (meta) =>
            meta.progresso.estado === "alcancada" ||
            meta.progresso.estado === "consulta_mantida",
        ).length,
      },
    };
  }

  return {
    /** Ficha (web): catálogo com sugestões + conjunto com progresso. */
    async getFicha(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<MetasResult<MetasFichaResponse>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      return {
        success: true,
        data: await ficha(pacienteId, dono.dono.ownerId),
      };
    },

    /**
     * Salva o conjunto inteiro montado na ficha: o que saiu é
     * arquivado (histórico preservado), o que voltou reativa a linha
     * antiga e o que ficou tem alvo/recado/ordem atualizados.
     */
    async salvarConjunto(
      sessionId: string,
      pacienteId: string,
      input: MetasConjuntoInput,
      personaAlvoId?: string | null,
    ): Promise<MetasResult<MetasFichaResponse>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      for (const item of input.metas) {
        const erro = validarAlvoMeta(item);
        if (erro) {
          return { success: false, reason: "INVALID_INPUT", mensagem: erro };
        }
      }

      const existentes = await metas.listByPacienteId(pacienteId);
      const porCodigo = new Map<string, MetaPacienteRow>();
      for (const meta of existentes) {
        // Ativa tem preferência sobre arquivada do mesmo código.
        const atual = porCodigo.get(meta.codigo);
        if (!atual || (atual.arquivadaEm && !meta.arquivadaEm)) {
          porCodigo.set(meta.codigo, meta);
        }
      }
      const codigosNovos = new Set(input.metas.map((item) => item.codigo));
      const arquivarIds = existentes
        .filter((meta) => !meta.arquivadaEm && !codigosNovos.has(meta.codigo))
        .map((meta) => meta.id);
      const atualizar: Array<{
        id: string;
        dados: Parameters<MetaPacienteRepository["aplicarConjunto"]>[1]["atualizar"][number]["dados"];
      }> = [];
      const criar: typeof atualizar[number]["dados"][] = [];
      input.metas.forEach((item, ordem) => {
        const dados = {
          codigo: item.codigo,
          alvoValor: item.alvoValor ?? null,
          alvoMin: item.alvoMin ?? null,
          alvoMax: item.alvoMax ?? null,
          observacao: item.observacao?.trim() ? item.observacao.trim() : null,
          ordem,
          atualizadoPorId: dono.dono.auditId,
        };
        const existente = porCodigo.get(item.codigo);
        if (existente) atualizar.push({ id: existente.id, dados });
        else criar.push(dados);
      });
      await metas.aplicarConjunto(pacienteId, {
        arquivarIds,
        atualizar,
        criar,
      });
      await audit?.record({
        nutricionistaId: dono.dono.auditId,
        acao: "METAS_CONJUNTO_ATUALIZADO",
        entidade: "meta_paciente",
        entidadeId: pacienteId,
        detalhes: comDetalhesPersona(
          dono.dono,
          `${dono.paciente.nome} — ${
            input.metas.length === 0
              ? "conjunto esvaziado"
              : input.metas
                  .map((item) => metaDoCatalogo(item.codigo)?.titulo ?? item.codigo)
                  .join(", ")
          }`,
        ),
      });
      return {
        success: true,
        data: await ficha(pacienteId, dono.dono.ownerId),
      };
    },

    /** Aplicativo: metas do próprio paciente com o progresso do dia. */
    async listarDoPaciente(
      sessaoPacienteId: string,
    ): Promise<MetasResult<MetasPacienteResponse>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      return {
        success: true,
        data: await respostaPaciente(
          paciente.pacienteId,
          paciente.nutricionistaId,
        ),
      };
    },

    /**
     * Anota o período (hoje ou a semana) numa meta própria. Vale
     * também com o atendimento pausado — as metas são do paciente.
     */
    async registrar(
      sessaoPacienteId: string,
      metaId: string,
      input: RegistroMetaInput,
    ): Promise<MetasResult<MetasPacienteResponse>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const meta = await metas.findAtivaDoPaciente(
        metaId,
        paciente.pacienteId,
      );
      if (!meta) return { success: false, reason: "META_NOT_FOUND" };
      const erro = validarRegistroMeta(meta.codigo, input);
      if (erro) {
        return { success: false, reason: "INVALID_INPUT", mensagem: erro };
      }
      const catalogo = metaDoCatalogo(meta.codigo)!;
      const { hoje, primeiroDiaSemana } = await periodo(
        paciente.nutricionistaId,
      );
      await metas.upsertRegistro({
        metaId: meta.id,
        pacienteId: paciente.pacienteId,
        data: inicioPeriodoMeta(catalogo.frequencia, hoje, primeiroDiaSemana),
        valor: catalogo.pedeValor ? (input.valor ?? null) : null,
        feito: catalogo.pedeValor
          ? null
          : catalogo.permiteNota
            ? true
            : (input.feito ?? null),
        nota: catalogo.permiteNota ? (input.nota?.trim() ?? null) : null,
      });
      return {
        success: true,
        data: await respostaPaciente(
          paciente.pacienteId,
          paciente.nutricionistaId,
        ),
      };
    },

    /** Desfaz a anotação do período (volta a "ainda não anotado"). */
    async desfazerRegistro(
      sessaoPacienteId: string,
      metaId: string,
    ): Promise<MetasResult<MetasPacienteResponse>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const meta = await metas.findAtivaDoPaciente(
        metaId,
        paciente.pacienteId,
      );
      if (!meta) return { success: false, reason: "META_NOT_FOUND" };
      const catalogo = metaDoCatalogo(meta.codigo)!;
      if (catalogo.fonte === "diario") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Esta meta vem do seu diário automaticamente — para ajustar, edite o registro da refeição no diário.",
        };
      }
      if (catalogo.tipo === "automatica") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Esta meta acompanha sua agenda sozinha — não há anotação para desfazer.",
        };
      }
      const { hoje, primeiroDiaSemana } = await periodo(
        paciente.nutricionistaId,
      );
      await metas.deleteRegistro(
        meta.id,
        inicioPeriodoMeta(catalogo.frequencia, hoje, primeiroDiaSemana),
      );
      return {
        success: true,
        data: await respostaPaciente(
          paciente.pacienteId,
          paciente.nutricionistaId,
        ),
      };
    },
  };
}

export type MetaPacienteService = ReturnType<typeof createMetaPacienteService>;

function toRegistro(row: RegistroMetaRow): RegistroMeta {
  return {
    data: row.data.toISOString().slice(0, 10),
    valor: row.valor,
    feito: row.feito,
    nota: row.nota,
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}
