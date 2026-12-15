import type { PlanoPacienteRecord } from "@salgaapp/shared";
import { apiRequest } from "./api";
import {
  carregarLogoConsultorio,
  type PerfilConsultorio,
} from "./pdf-cabecalho";
import type {
  DadosPlanoAlimentarPdf,
  TipoPdfPlanoAlimentar,
} from "./pdf/plano-alimentar";

export type { TipoPdfPlanoAlimentar };

/**
 * Baixa o PDF do plano alimentar (documento próprio em
 * `lib/pdf/plano-alimentar.tsx`, layout P2) — substitui a impressão da
 * tela de edição (`window.print()`). O documento e o renderer entram
 * por import dinâmico, como nos outros PDFs, para não pesar o bundle
 * inicial da ficha do paciente.
 *
 * Dois documentos (decisão do usuário, 2026-12-15): o PDF do
 * nutricionista (completo, com macros) e o PDF do paciente
 * (simplificado, sem macros). O envio por e-mail ao paciente usa o
 * PDF do paciente: `gerarPlanoAlimentarPdfBlob(dados, "paciente")`
 * devolve o blob para o front mandar à API em multipart.
 */

/** Perfil do consultório (nome com prefixo, CRN, logo) para o cabeçalho. */
async function carregarPerfilConsultorio(): Promise<PerfilConsultorio> {
  const response = await apiRequest<{
    nutricionista: {
      nome: string;
      prefixoNome?: "dr" | "dra" | null;
      crn: string | null;
    };
  }>("/me");
  // Best-effort: sem logo, o cabeçalho segue só com nome e CRN.
  const logo = await carregarLogoConsultorio();
  return {
    nome: response.nutricionista.nome,
    prefixoNome: response.nutricionista.prefixoNome ?? null,
    crn: response.nutricionista.crn,
    ...(logo ? { logo } : {}),
  };
}

function baixarBlob(blob: Blob, nome: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  URL.revokeObjectURL(url);
}

/** Gera o PDF do plano (blob + nome do arquivo), sem baixar. */
export async function gerarPlanoAlimentarPdfBlob(
  dados: DadosPlanoAlimentarPdf,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
): Promise<{ blob: Blob; filename: string }> {
  const perfil = await carregarPerfilConsultorio();
  const { gerarPlanoAlimentarPdf, nomeArquivoPlanoAlimentarPdf } =
    await import("./pdf/plano-alimentar");
  const blob = await gerarPlanoAlimentarPdf(dados, perfil, tipo);
  return {
    blob,
    filename: nomeArquivoPlanoAlimentarPdf(dados.pacienteNome, new Date(), tipo),
  };
}

/** Gera e baixa o PDF a partir dos dados já normalizados do plano. */
export async function baixarPlanoAlimentarPdf(
  dados: DadosPlanoAlimentarPdf,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
): Promise<void> {
  const { blob, filename } = await gerarPlanoAlimentarPdfBlob(dados, tipo);
  baixarBlob(blob, filename);
}

/**
 * Gera o PDF do plano salvo (registro devolvido pela API) como blob,
 * sem baixar — é o anexo do envio por e-mail a partir do resumo da
 * ficha, onde não há editor aberto.
 */
export async function gerarPlanoAlimentarDoRegistroPdfBlob(
  plano: PlanoPacienteRecord,
  pacienteNome: string,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
): Promise<{ blob: Blob; filename: string }> {
  const { dadosPlanoAlimentarPdf } = await import("./pdf/plano-alimentar");
  return gerarPlanoAlimentarPdfBlob(
    dadosPlanoAlimentarPdf(plano, pacienteNome),
    tipo,
  );
}

/** Gera e baixa o PDF do plano salvo (registro devolvido pela API). */
export async function baixarPlanoAlimentarDoRegistroPdf(
  plano: PlanoPacienteRecord,
  pacienteNome: string,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
): Promise<void> {
  const { blob, filename } = await gerarPlanoAlimentarDoRegistroPdfBlob(
    plano,
    pacienteNome,
    tipo,
  );
  baixarBlob(blob, filename);
}
