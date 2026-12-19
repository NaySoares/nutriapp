import { describe, expect, it } from "vitest";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type {
  DocumentoPacienteRow,
  RegistroSaudeRow,
  SaudePacienteRepository,
} from "../repositories/saudePacienteRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import {
  detectDocumentoType,
  DocumentoUploadError,
  type DocumentoPacienteStorage,
} from "./documentoPacienteStorage.js";
import { createSaudePacienteService } from "./saudePacienteService.js";

const NUTRI = "nutri-1";
const PACIENTE = "paciente-1";
const OUTRO_PACIENTE = "paciente-2";
const SESSAO_WEB = "sessao-web";
const SESSAO_PACIENTE = "sessao-paciente";
const AGORA = new Date("2026-12-19T15:00:00.000Z");

const PDF = Buffer.from("%PDF-1.7 exame de sangue");

function registroRow(
  overrides: Partial<RegistroSaudeRow> = {},
): RegistroSaudeRow {
  return {
    id: "registro-1",
    pacienteId: PACIENTE,
    data: new Date("2026-12-18T00:00:00.000Z"),
    pesoKg: 74.6,
    cinturaCm: 84,
    quadrilCm: null,
    bracoCm: null,
    coxaCm: null,
    sonoHoras: 7.5,
    qualidadeSono: 4,
    disposicao: 3,
    sintomas: "azia leve",
    observacao: null,
    atualizadoEm: AGORA,
    ...overrides,
  };
}

function documentoRow(
  overrides: Partial<DocumentoPacienteRow> = {},
): DocumentoPacienteRow {
  return {
    id: "documento-1",
    pacienteId: PACIENTE,
    titulo: "Exame de sangue",
    tipo: "exame",
    dataDocumento: new Date("2026-12-10T00:00:00.000Z"),
    observacao: null,
    arquivoChave: `documentos-paciente/${PACIENTE}/arquivo.pdf`,
    nomeArquivo: "exame.pdf",
    mime: "application/pdf",
    tamanhoBytes: PDF.byteLength,
    criadoEm: AGORA,
    ...overrides,
  };
}

function montarServico(overrides: { removerFalha?: boolean } = {}) {
  const registros: RegistroSaudeRow[] = [registroRow()];
  const documentos: DocumentoPacienteRow[] = [documentoRow()];
  const objetos = new Map<string, Buffer>([
    [`documentos-paciente/${PACIENTE}/arquivo.pdf`, PDF],
  ]);
  const auditoria: Array<Record<string, unknown>> = [];
  let seq = 0;

  const saude = {
    listRegistros: async (pacienteId: string) =>
      registros.filter((registro) => registro.pacienteId === pacienteId),
    upsertRegistro: async (
      pacienteId: string,
      input: Record<string, unknown> & { data: string },
    ) => {
      const existente = registros.find(
        (registro) =>
          registro.pacienteId === pacienteId &&
          registro.data.toISOString().slice(0, 10) === input.data,
      );
      if (existente) {
        Object.assign(existente, input, {
          data: new Date(`${input.data}T00:00:00.000Z`),
          atualizadoEm: AGORA,
        });
        return existente;
      }
      const row = registroRow({
        id: `registro-novo-${++seq}`,
        pacienteId,
        pesoKg: (input.pesoKg as number | null) ?? null,
        cinturaCm: (input.cinturaCm as number | null) ?? null,
        quadrilCm: (input.quadrilCm as number | null) ?? null,
        bracoCm: (input.bracoCm as number | null) ?? null,
        coxaCm: (input.coxaCm as number | null) ?? null,
        sonoHoras: (input.sonoHoras as number | null) ?? null,
        qualidadeSono: (input.qualidadeSono as number | null) ?? null,
        disposicao: (input.disposicao as number | null) ?? null,
        sintomas: (input.sintomas as string | null) ?? null,
        observacao: (input.observacao as string | null) ?? null,
        data: new Date(`${input.data}T00:00:00.000Z`),
      });
      registros.push(row);
      return row;
    },
    deleteRegistro: async (registroId: string, pacienteId: string) => {
      const indice = registros.findIndex(
        (registro) =>
          registro.id === registroId && registro.pacienteId === pacienteId,
      );
      if (indice < 0) return 0;
      registros.splice(indice, 1);
      return 1;
    },
    listDocumentos: async (pacienteId: string) =>
      documentos.filter((documento) => documento.pacienteId === pacienteId),
    findDocumentoDoPaciente: async (
      documentoId: string,
      pacienteId: string,
    ) =>
      documentos.find(
        (documento) =>
          documento.id === documentoId &&
          documento.pacienteId === pacienteId,
      ) ?? null,
    createDocumento: async (
      pacienteId: string,
      input: { titulo: string; tipo: "exame"; dataDocumento: string | null; observacao: string | null },
      arquivo: {
        arquivoChave: string;
        nomeArquivo: string;
        mime: string;
        tamanhoBytes: number;
      },
    ) => {
      const row = documentoRow({
        id: `documento-novo-${++seq}`,
        pacienteId,
        titulo: input.titulo,
        tipo: input.tipo,
        dataDocumento: input.dataDocumento
          ? new Date(`${input.dataDocumento}T00:00:00.000Z`)
          : null,
        observacao: input.observacao,
        ...arquivo,
      });
      documentos.push(row);
      return row;
    },
    deleteDocumento: async (documentoId: string, pacienteId: string) => {
      const indice = documentos.findIndex(
        (documento) =>
          documento.id === documentoId &&
          documento.pacienteId === pacienteId,
      );
      if (indice < 0) return 0;
      documentos.splice(indice, 1);
      return 1;
    },
    pesosDasMedicoes: async (pacienteId: string) =>
      pacienteId === PACIENTE
        ? [
            { data: new Date("2026-11-20T00:00:00.000Z"), pesoKg: 76.25 },
            { data: new Date("2026-12-18T00:00:00.000Z"), pesoKg: 74 },
          ]
        : [],
    metaPesoDoPaciente: async (pacienteId: string) =>
      pacienteId === PACIENTE ? 70 : null,
  } as unknown as SaudePacienteRepository;

  const storage: DocumentoPacienteStorage = {
    upload: async (input) => {
      const detectado = detectDocumentoType(input.body);
      if (!detectado || detectado.mimetype !== input.mimetype) {
        throw new DocumentoUploadError(
          "Envie o exame em PDF ou uma foto em JPEG ou PNG.",
        );
      }
      const arquivoChave = `documentos-paciente/${input.pacienteId}/novo-${++seq}.${detectado.extension}`;
      objetos.set(arquivoChave, input.body);
      return { arquivoChave, mime: detectado.mimetype };
    },
    download: async (arquivoChave) => {
      const body = objetos.get(arquivoChave);
      if (!body) return null;
      return { body, contentType: detectDocumentoType(body)!.mimetype };
    },
    remove: async (arquivoChave) => {
      if (overrides.removerFalha) throw new Error("bucket fora do ar");
      objetos.delete(arquivoChave);
    },
  };

  const sessions = {
    findSessionOwner: async (id: string) =>
      id === SESSAO_WEB ? NUTRI : null,
  } as unknown as SessionRepository;

  const patients = {
    findPatientOwner: async (nutricionistaId: string, pacienteId: string) =>
      nutricionistaId === NUTRI && pacienteId === PACIENTE
        ? { id: PACIENTE, nome: "Maria Silva" }
        : null,
  } as unknown as PatientRepository;

  const contasPaciente = {
    findSessaoValidaById: async (id: string) =>
      id === SESSAO_PACIENTE
        ? { contaPaciente: { paciente: { id: PACIENTE } } }
        : null,
  } as unknown as ContaPacienteRepository;

  const service = createSaudePacienteService({
    sessions,
    patients,
    saude,
    contasPaciente,
    audit: {
      record: async (input: Record<string, unknown>) => {
        auditoria.push(input);
      },
    },
    storage,
  });

  return { service, registros, documentos, objetos, auditoria };
}

const inputRegistro = {
  data: "2026-12-19",
  pesoKg: 73.9,
  cinturaCm: null,
  quadrilCm: null,
  bracoCm: null,
  coxaCm: null,
  sonoHoras: 8,
  qualidadeSono: 5,
  disposicao: 4,
  sintomas: null,
  observacao: null,
};

describe("saúde do paciente — serviço", () => {
  it("monta a evolução juntando anotação do paciente e pesagem da consulta", async () => {
    const { service } = montarServico();
    const resultado = await service.listarDoPaciente(SESSAO_PACIENTE);
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.evolucaoPeso).toEqual([
      { data: "2026-11-20", pesoKg: 76.25, origem: "consulta" },
      { data: "2026-12-18", pesoKg: 74.6, origem: "paciente" },
      { data: "2026-12-18", pesoKg: 74, origem: "consulta" },
    ]);
    expect(resultado.data.resumo).toMatchObject({
      ultimoPesoKg: 74,
      variacaoKg: -2.25,
    });
    expect(resultado.data.metaPesoKg).toBe(70);
    expect(resultado.data.documentos).toHaveLength(1);
    // A chave do objeto nunca sai na resposta.
    expect(JSON.stringify(resultado.data)).not.toContain("arquivoChave");
  });

  it("paciente anota o dia e salvar de novo atualiza a mesma anotação", async () => {
    const { service, registros } = montarServico();
    const criado = await service.registrar(SESSAO_PACIENTE, inputRegistro);
    expect(criado.success).toBe(true);
    const corrigido = await service.registrar(SESSAO_PACIENTE, {
      ...inputRegistro,
      pesoKg: 73.5,
    });
    expect(corrigido.success).toBe(true);
    if (corrigido.success) expect(corrigido.data.pesoKg).toBe(73.5);
    expect(
      registros.filter(
        (registro) => registro.data.toISOString().slice(0, 10) === "2026-12-19",
      ),
    ).toHaveLength(1);
  });

  it("paciente não exclui anotação nem documento de outro paciente", async () => {
    const { service, registros, documentos } = montarServico();
    registros.push(
      registroRow({ id: "registro-outro", pacienteId: OUTRO_PACIENTE }),
    );
    documentos.push(
      documentoRow({ id: "documento-outro", pacienteId: OUTRO_PACIENTE }),
    );
    expect(
      await service.excluirRegistro(SESSAO_PACIENTE, "registro-outro"),
    ).toMatchObject({ success: false, reason: "REGISTRO_NOT_FOUND" });
    expect(
      await service.baixarDocumentoDoPaciente(SESSAO_PACIENTE, "documento-outro"),
    ).toMatchObject({ success: false, reason: "DOCUMENTO_NOT_FOUND" });
    expect(
      await service.excluirDocumento(SESSAO_PACIENTE, "documento-outro"),
    ).toMatchObject({ success: false, reason: "DOCUMENTO_NOT_FOUND" });
  });

  it("envia documento, audita sem conteúdo e exclui removendo o objeto", async () => {
    const { service, objetos, auditoria } = montarServico();
    const enviado = await service.enviarDocumento(
      SESSAO_PACIENTE,
      {
        titulo: "Exame de vitamina D",
        tipo: "exame",
        dataDocumento: "2026-12-15",
        observacao: "feito em jejum",
      },
      { filename: "vitamina-d.pdf", mimetype: "application/pdf", body: PDF },
    );
    expect(enviado.success).toBe(true);
    if (!enviado.success) return;
    expect(enviado.data.mime).toBe("application/pdf");
    expect(auditoria).toContainEqual(
      expect.objectContaining({
        acao: "DOCUMENTO_PACIENTE_ENVIADO",
        detalhes: "Exame de vitamina D",
      }),
    );
    expect(JSON.stringify(auditoria)).not.toContain("jejum");

    const baixado = await service.baixarDocumentoDoPaciente(
      SESSAO_PACIENTE,
      enviado.data.id,
    );
    expect(baixado.success).toBe(true);
    if (baixado.success) expect(baixado.data.body.equals(PDF)).toBe(true);

    const objetosAntes = objetos.size;
    expect(
      await service.excluirDocumento(SESSAO_PACIENTE, enviado.data.id),
    ).toMatchObject({ success: true });
    expect(objetos.size).toBe(objetosAntes - 1);
  });

  it("excluir documento com bucket fora do ar mantém a linha para tentar de novo", async () => {
    const { service, documentos, objetos } = montarServico({
      removerFalha: true,
    });
    await expect(
      service.excluirDocumento(SESSAO_PACIENTE, "documento-1"),
    ).rejects.toThrow("bucket fora do ar");
    // Nem a linha nem o objeto saíram: nada órfão, nada perdido.
    expect(documentos).toHaveLength(1);
    expect(objetos.size).toBe(1);
  });

  it("arquivo que não é PDF/JPEG/PNG é recusado e nada é gravado", async () => {
    const { service, documentos } = montarServico();
    await expect(
      service.enviarDocumento(
        SESSAO_PACIENTE,
        {
          titulo: "Documento",
          tipo: "documento",
          dataDocumento: null,
          observacao: null,
        },
        {
          filename: "documento.pdf",
          mimetype: "application/pdf",
          body: Buffer.from("<html>script</html>"),
        },
      ),
    ).rejects.toBeInstanceOf(DocumentoUploadError);
    expect(documentos).toHaveLength(1);
  });

  it("nutricionista lê e baixa só dos próprios pacientes, com auditoria", async () => {
    const { service, auditoria } = montarServico();
    expect(
      await service.getFicha(SESSAO_WEB, OUTRO_PACIENTE),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });
    expect(
      await service.baixarDocumentoNaFicha(
        SESSAO_WEB,
        OUTRO_PACIENTE,
        "documento-1",
      ),
    ).toMatchObject({ success: false, reason: "PATIENT_NOT_FOUND" });

    const ficha = await service.getFicha(SESSAO_WEB, PACIENTE);
    expect(ficha.success).toBe(true);
    const download = await service.baixarDocumentoNaFicha(
      SESSAO_WEB,
      PACIENTE,
      "documento-1",
    );
    expect(download.success).toBe(true);
    expect(auditoria).toContainEqual(
      expect.objectContaining({
        acao: "DOCUMENTO_PACIENTE_BAIXADO",
        nutricionistaId: NUTRI,
      }),
    );
  });

  it("sessão do paciente inválida não acessa a saúde", async () => {
    const { service } = montarServico();
    expect(await service.listarDoPaciente("sessao-inexistente")).toMatchObject(
      { success: false, reason: "UNAUTHORIZED" },
    );
    expect(
      await service.registrar("sessao-inexistente", inputRegistro),
    ).toMatchObject({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("detecção do tipo do documento pelo conteúdo", () => {
  it("reconhece PDF, JPEG e PNG e recusa o resto", () => {
    expect(detectDocumentoType(PDF)?.mimetype).toBe("application/pdf");
    expect(
      detectDocumentoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mimetype,
    ).toBe("image/jpeg");
    expect(
      detectDocumentoType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      )?.mimetype,
    ).toBe("image/png");
    expect(detectDocumentoType(Buffer.from("texto puro"))).toBeNull();
  });
});
