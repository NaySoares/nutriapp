import type {
  MedidaCaseiraRecord,
  PlanoPacienteRecord,
} from "@salgaapp/shared";
import { apiRequest } from "./api";
import {
  alimentosSemMedidaNoPdf,
  aplicarOpcaoMedidasCaseirasPdf,
  type MedidaPadraoPdf,
} from "./pdf/medidas-caseiras-pdf";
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
 *
 * Gerar PDF pergunta se inclui medidas caseiras (mesma decisão): a
 * resposta chega em `opcoes.incluirMedidasCaseiras`. Incluindo, quem
 * tem medida na tela usa a da tela — item, substituto e composição
 * do especial — e quem não tem usa a medida padrão do sistema mais
 * próxima da quantidade, buscada pelo caminho existente
 * `GET /foods/:id/medidas` (só as `padrao`, sem arquivadas), uma
 * busca por alimento sem medida; sem padrão, só gramas. Não
 * incluindo, tudo sai só em gramas. Sem a opção (chamador antigo), o
 * documento sai como antes, sem busca e sem tirar medida da tela.
 */

export type OpcoesPdfPlanoAlimentar = {
  incluirMedidasCaseiras?: boolean;
};

/**
 * Medidas padrão cadastradas dos alimentos sem medida no documento
 * (item, substitutos e composição do especial).
 * Best-effort por alimento: se a busca de um falhar, aquele item sai
 * só em gramas em vez de derrubar a geração do PDF inteiro.
 */
async function buscarMedidasPadrao(
  dados: DadosPlanoAlimentarPdf,
): Promise<Map<string, MedidaPadraoPdf[]>> {
  const porAlimento = new Map<string, MedidaPadraoPdf[]>();
  await Promise.all(
    alimentosSemMedidaNoPdf(dados).map(async (alimentoId) => {
      try {
        const response = await apiRequest<{
          medidas: MedidaCaseiraRecord[];
        }>(`/foods/${alimentoId}/medidas`);
        porAlimento.set(
          alimentoId,
          response.medidas
            .filter((medida) => medida.padrao && !medida.arquivadoEm)
            .map((medida) => ({
              descricao: medida.descricao,
              gramas: medida.gramas,
            })),
        );
      } catch {
        porAlimento.set(alimentoId, []);
      }
    }),
  );
  return porAlimento;
}

async function dadosComOpcaoMedidas(
  dados: DadosPlanoAlimentarPdf,
  opcoes?: OpcoesPdfPlanoAlimentar,
): Promise<DadosPlanoAlimentarPdf> {
  if (opcoes?.incluirMedidasCaseiras === undefined) return dados;
  const incluir = opcoes.incluirMedidasCaseiras;
  return aplicarOpcaoMedidasCaseirasPdf(
    dados,
    incluir,
    incluir ? await buscarMedidasPadrao(dados) : new Map(),
  );
}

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
  opcoes?: OpcoesPdfPlanoAlimentar,
): Promise<{ blob: Blob; filename: string }> {
  const perfil = await carregarPerfilConsultorio();
  const { gerarPlanoAlimentarPdf, nomeArquivoPlanoAlimentarPdf } =
    await import("./pdf/plano-alimentar");
  const blob = await gerarPlanoAlimentarPdf(
    await dadosComOpcaoMedidas(dados, opcoes),
    perfil,
    tipo,
  );
  return {
    blob,
    filename: nomeArquivoPlanoAlimentarPdf(dados.pacienteNome, new Date(), tipo),
  };
}

/** Gera e baixa o PDF a partir dos dados já normalizados do plano. */
export async function baixarPlanoAlimentarPdf(
  dados: DadosPlanoAlimentarPdf,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
  opcoes?: OpcoesPdfPlanoAlimentar,
): Promise<void> {
  const { blob, filename } = await gerarPlanoAlimentarPdfBlob(
    dados,
    tipo,
    opcoes,
  );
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
  opcoes?: OpcoesPdfPlanoAlimentar,
): Promise<{ blob: Blob; filename: string }> {
  const { dadosPlanoAlimentarPdf } = await import("./pdf/plano-alimentar");
  return gerarPlanoAlimentarPdfBlob(
    dadosPlanoAlimentarPdf(plano, pacienteNome),
    tipo,
    opcoes,
  );
}

/** Gera e baixa o PDF do plano salvo (registro devolvido pela API). */
export async function baixarPlanoAlimentarDoRegistroPdf(
  plano: PlanoPacienteRecord,
  pacienteNome: string,
  tipo: TipoPdfPlanoAlimentar = "nutricionista",
  opcoes?: OpcoesPdfPlanoAlimentar,
): Promise<void> {
  const { blob, filename } = await gerarPlanoAlimentarDoRegistroPdfBlob(
    plano,
    pacienteNome,
    tipo,
    opcoes,
  );
  baixarBlob(blob, filename);
}
