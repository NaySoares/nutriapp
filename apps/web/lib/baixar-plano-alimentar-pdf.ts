import type { PlanoPacienteRecord } from "@salgaapp/shared";
import { apiRequest } from "./api";
import {
  carregarLogoConsultorio,
  type PerfilConsultorio,
} from "./pdf-cabecalho";
import type { DadosPlanoAlimentarPdf } from "./pdf/plano-alimentar";

/**
 * Baixa o PDF do plano alimentar (documento próprio em
 * `lib/pdf/plano-alimentar.tsx`, layout P2) — substitui a impressão da
 * tela de edição (`window.print()`). O documento e o renderer entram
 * por import dinâmico, como nos outros PDFs, para não pesar o bundle
 * inicial da ficha do paciente.
 *
 * Enviar o plano por e-mail ao paciente continua fora: o botão de
 * e-mail segue sendo o aviso de prévia (stub), sem envio.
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

/** Gera e baixa o PDF a partir dos dados já normalizados do plano. */
export async function baixarPlanoAlimentarPdf(
  dados: DadosPlanoAlimentarPdf,
): Promise<void> {
  const perfil = await carregarPerfilConsultorio();
  const { gerarPlanoAlimentarPdf, nomeArquivoPlanoAlimentarPdf } =
    await import("./pdf/plano-alimentar");
  const blob = await gerarPlanoAlimentarPdf(dados, perfil);
  baixarBlob(blob, nomeArquivoPlanoAlimentarPdf(dados.pacienteNome));
}

/** Gera e baixa o PDF do plano salvo (registro devolvido pela API). */
export async function baixarPlanoAlimentarDoRegistroPdf(
  plano: PlanoPacienteRecord,
  pacienteNome: string,
): Promise<void> {
  const { dadosPlanoAlimentarPdf } = await import("./pdf/plano-alimentar");
  await baixarPlanoAlimentarPdf(dadosPlanoAlimentarPdf(plano, pacienteNome));
}
