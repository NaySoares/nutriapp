import {
  ordenarPontosEvolucaoPeso,
  resumirEvolucaoPeso,
  type DocumentoPaciente,
  type DocumentoPacienteInput,
  type PontoEvolucaoPeso,
  type RegistroSaude,
  type RegistroSaudeInput,
  type SaudePacienteResponse,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type {
  DocumentoPacienteRow,
  RegistroSaudeRow,
  SaudePacienteRepository,
} from "../repositories/saudePacienteRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AuditRecorder } from "./auditService.js";
import {
  createS3DocumentoPacienteStorage,
  type DocumentoDownload,
  type DocumentoPacienteStorage,
  type DocumentoUpload,
} from "./documentoPacienteStorage.js";
import { comDetalhesPersona, resolvePersonaOwner } from "./personaService.js";

/**
 * Saúde e evolução do paciente (pacote 7 — ver docs/decisoes.md).
 *
 * Permissões próprias:
 * - Paciente (aplicativo, Bearer): anota/exclui a própria saúde e
 *   envia/lista/baixa/exclui os próprios documentos, atrás do guard
 *   de sessão do paciente. Atendimento PAUSADO não bloqueia saúde —
 *   como diário e metas, é do paciente; pausa só consulta nova e
 *   mensagem nova (decisão de 2026-12-19). Por isso este serviço não
 *   consulta o estado do atendimento nem usa o guard de permissão.
 * - Nutricionista (web): lê a saúde e baixa documentos só dos
 *   próprios pacientes (outra recebe "paciente não encontrado");
 *   admin em persona segue o padrão dos dados do paciente, com
 *   auditoria no download do documento.
 *
 * Auditoria: envio/exclusão de documento pelo paciente e download
 * pela nutricionista registram ação e título — sintomas e observação
 * nunca vão para auditoria nem log. Anotação de saúde do dia a dia
 * não gera auditoria (como diário e metas).
 */

export type SaudeResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "PERSONA_INVALIDA"
        | "PATIENT_NOT_FOUND"
        | "REGISTRO_NOT_FOUND"
        | "DOCUMENTO_NOT_FOUND"
        | "INVALID_INPUT";
      mensagem?: string;
    };

export type DownloadDocumento = DocumentoDownload & {
  nomeArquivo: string;
  titulo: string;
};

type Dependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  saude: SaudePacienteRepository;
  contasPaciente: ContaPacienteRepository;
  nutritionists?: NutritionistRepository;
  audit?: AuditRecorder;
  storage?: DocumentoPacienteStorage;
};

const dataIso = (data: Date): string => data.toISOString().slice(0, 10);

function toRegistro(row: RegistroSaudeRow): RegistroSaude {
  return {
    id: row.id,
    data: dataIso(row.data),
    pesoKg: row.pesoKg,
    cinturaCm: row.cinturaCm,
    quadrilCm: row.quadrilCm,
    bracoCm: row.bracoCm,
    coxaCm: row.coxaCm,
    sonoHoras: row.sonoHoras,
    qualidadeSono: row.qualidadeSono,
    disposicao: row.disposicao,
    sintomas: row.sintomas,
    observacao: row.observacao,
    atualizadoEm: row.atualizadoEm.toISOString(),
  };
}

function toDocumento(row: DocumentoPacienteRow): DocumentoPaciente {
  return {
    id: row.id,
    titulo: row.titulo,
    tipo: row.tipo,
    dataDocumento: row.dataDocumento ? dataIso(row.dataDocumento) : null,
    observacao: row.observacao,
    nomeArquivo: row.nomeArquivo,
    mime: row.mime,
    tamanhoBytes: row.tamanhoBytes,
    criadoEm: row.criadoEm.toISOString(),
  };
}

/** Nome de arquivo seguro para o download (sem caminho nem aspas). */
function nomeArquivoSeguro(filename: string): string {
  const base = filename.split(/[\\/]/).pop()?.trim() ?? "";
  const limpo = base.replace(/["\r\n]/g, "").slice(0, 160);
  return limpo || "documento";
}

export function createSaudePacienteService({
  sessions,
  patients,
  saude,
  contasPaciente,
  nutritionists,
  audit,
  storage = createS3DocumentoPacienteStorage(),
}: Dependencies) {
  async function montarSaude(
    pacienteId: string,
  ): Promise<SaudePacienteResponse> {
    const [registros, documentos, pesosConsulta, metaPesoKg] =
      await Promise.all([
        saude.listRegistros(pacienteId),
        saude.listDocumentos(pacienteId),
        saude.pesosDasMedicoes(pacienteId),
        saude.metaPesoDoPaciente(pacienteId),
      ]);
    const pontos: PontoEvolucaoPeso[] = [
      ...registros
        .filter((registro) => registro.pesoKg !== null)
        .map((registro) => ({
          data: dataIso(registro.data),
          pesoKg: registro.pesoKg!,
          origem: "paciente" as const,
        })),
      ...pesosConsulta.map((peso) => ({
        data: dataIso(peso.data),
        pesoKg: peso.pesoKg,
        origem: "consulta" as const,
      })),
    ];
    const evolucaoPeso = ordenarPontosEvolucaoPeso(pontos);
    return {
      registros: registros.map(toRegistro),
      evolucaoPeso,
      resumo: resumirEvolucaoPeso(evolucaoPeso),
      documentos: documentos.map(toDocumento),
      metaPesoKg,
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
    return { pacienteId: sessao.contaPaciente.paciente.id };
  }

  return {
    /** Ficha (web): saúde completa do paciente da nutricionista. */
    async getFicha(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<SaudeResult<SaudePacienteResponse>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      return { success: true, data: await montarSaude(pacienteId) };
    },

    /** Aplicativo: a própria saúde, com gráfico e documentos. */
    async listarDoPaciente(
      sessaoPacienteId: string,
    ): Promise<SaudeResult<SaudePacienteResponse>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      return { success: true, data: await montarSaude(paciente.pacienteId) };
    },

    /**
     * Anota (ou corrige) o dia. Vale também com o atendimento
     * pausado — a saúde é do paciente.
     */
    async registrar(
      sessaoPacienteId: string,
      input: RegistroSaudeInput,
    ): Promise<SaudeResult<RegistroSaude>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const row = await saude.upsertRegistro(paciente.pacienteId, input);
      return { success: true, data: toRegistro(row) };
    },

    async excluirRegistro(
      sessaoPacienteId: string,
      registroId: string,
    ): Promise<SaudeResult<{ excluido: true }>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const excluidos = await saude.deleteRegistro(
        registroId,
        paciente.pacienteId,
      );
      if (excluidos === 0) {
        return { success: false, reason: "REGISTRO_NOT_FOUND" };
      }
      return { success: true, data: { excluido: true } };
    },

    /**
     * Envia um exame/documento: o arquivo sobe primeiro para o
     * armazenamento privado e só então a linha é gravada — se o
     * armazenamento falhar, nada fica gravado e o paciente recebe a
     * mensagem amigável do controller. Se a gravação falhar depois
     * do upload, o objeto órfão é removido (best-effort).
     */
    async enviarDocumento(
      sessaoPacienteId: string,
      input: DocumentoPacienteInput,
      arquivo: DocumentoUpload,
    ): Promise<SaudeResult<DocumentoPaciente>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const enviado = await storage.upload({
        pacienteId: paciente.pacienteId,
        ...arquivo,
      });
      try {
        const row = await saude.createDocumento(paciente.pacienteId, input, {
          arquivoChave: enviado.arquivoChave,
          nomeArquivo: nomeArquivoSeguro(arquivo.filename),
          mime: enviado.mime,
          tamanhoBytes: arquivo.body.byteLength,
        });
        await audit?.record({
          nutricionistaId: null,
          acao: "DOCUMENTO_PACIENTE_ENVIADO",
          entidade: "documento_paciente",
          entidadeId: row.id,
          detalhes: input.titulo,
        });
        return { success: true, data: toDocumento(row) };
      } catch (error) {
        // Best-effort: o erro original é o que importa; se a limpeza
        // também falhar, o objeto fica órfão sem linha.
        try {
          await storage.remove(enviado.arquivoChave);
        } catch {
          // Nada gravado no banco; só o objeto pode ter sobrado.
        }
        throw error;
      }
    },

    async excluirDocumento(
      sessaoPacienteId: string,
      documentoId: string,
    ): Promise<SaudeResult<{ excluido: true }>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const documento = await saude.findDocumentoDoPaciente(
        documentoId,
        paciente.pacienteId,
      );
      if (!documento) {
        return { success: false, reason: "DOCUMENTO_NOT_FOUND" };
      }
      // Objeto primeiro, linha depois: se o bucket falhar, a linha
      // fica e o paciente tenta de novo — nunca sobra objeto órfão
      // sem registro. Apagar objeto já ausente é sucesso no S3,
      // então repetir a exclusão é seguro.
      await storage.remove(documento.arquivoChave);
      await saude.deleteDocumento(documentoId, paciente.pacienteId);
      await audit?.record({
        nutricionistaId: null,
        acao: "DOCUMENTO_PACIENTE_EXCLUIDO",
        entidade: "documento_paciente",
        entidadeId: documento.id,
        detalhes: documento.titulo,
      });
      return { success: true, data: { excluido: true } };
    },

    /** Download pelo próprio paciente (só os documentos dele). */
    async baixarDocumentoDoPaciente(
      sessaoPacienteId: string,
      documentoId: string,
    ): Promise<SaudeResult<DownloadDocumento>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const documento = await saude.findDocumentoDoPaciente(
        documentoId,
        paciente.pacienteId,
      );
      if (!documento) {
        return { success: false, reason: "DOCUMENTO_NOT_FOUND" };
      }
      const download = await storage.download(documento.arquivoChave);
      if (!download) {
        return { success: false, reason: "DOCUMENTO_NOT_FOUND" };
      }
      return {
        success: true,
        data: {
          ...download,
          nomeArquivo: documento.nomeArquivo,
          titulo: documento.titulo,
        },
      };
    },

    /**
     * Download pela nutricionista na ficha (só dos próprios
     * pacientes; persona no padrão da ficha, com auditoria).
     */
    async baixarDocumentoNaFicha(
      sessionId: string,
      pacienteId: string,
      documentoId: string,
      personaAlvoId?: string | null,
    ): Promise<SaudeResult<DownloadDocumento>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      const documento = await saude.findDocumentoDoPaciente(
        documentoId,
        pacienteId,
      );
      if (!documento) {
        return { success: false, reason: "DOCUMENTO_NOT_FOUND" };
      }
      const download = await storage.download(documento.arquivoChave);
      if (!download) {
        return { success: false, reason: "DOCUMENTO_NOT_FOUND" };
      }
      await audit?.record({
        nutricionistaId: dono.dono.auditId,
        acao: "DOCUMENTO_PACIENTE_BAIXADO",
        entidade: "documento_paciente",
        entidadeId: documento.id,
        detalhes: comDetalhesPersona(
          dono.dono,
          `${dono.paciente.nome} — ${documento.titulo}`,
        ),
      });
      return {
        success: true,
        data: {
          ...download,
          nomeArquivo: documento.nomeArquivo,
          titulo: documento.titulo,
        },
      };
    },
  };
}

export type SaudePacienteService = ReturnType<
  typeof createSaudePacienteService
>;
