import {
  DOCUMENTO_PACIENTE_MAX_BYTES,
  DOCUMENTO_PACIENTE_TIPOS_ACEITOS,
  coordenadasGraficoPeso,
  type PontoEvolucaoPeso,
  type RegistroSaude,
  type RegistroSaudeInput,
} from "@salgaapp/shared";
import { textosSaude } from "./textos";

/**
 * Regras puras da tela de saúde (pacote 7), separadas da tela para
 * poderem ser testadas sem aparelho: leitura dos campos do
 * formulário, formatação pt-BR e as barras do gráfico a partir das
 * coordenadas do shared.
 */

/** Hoje no aparelho, em AAAA-MM-DD (dia do paciente, sem fuso). */
export function hojeLocal(agora = new Date()): string {
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, "0");
  const dia = String(agora.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

/** "2026-12-19" → "19/12/2026". */
export function formatarDataSaude(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

/** Número em pt-BR com até 2 casas, sem zeros à toa. */
export function formatarNumeroSaude(valor: number): string {
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/** Variação com sinal explícito ("+1,2" / "-2,25" / "0"). */
export function formatarVariacaoKg(variacao: number): string {
  if (variacao === 0) return "0";
  const sinal = variacao > 0 ? "+" : "-";
  return `${sinal}${formatarNumeroSaude(Math.abs(variacao))}`;
}

/** Tamanho do documento em linguagem simples. */
export function formatarTamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) {
    return `${formatarNumeroSaude(bytes / 1024)} KB`;
  }
  return `${formatarNumeroSaude(bytes / (1024 * 1024))} MB`;
}

export type FormularioSaude = {
  peso: string;
  cintura: string;
  quadril: string;
  braco: string;
  coxa: string;
  sonoHoras: string;
  qualidadeSono: number | null;
  disposicao: number | null;
  sintomas: string;
};

export const formularioSaudeVazio: FormularioSaude = {
  peso: "",
  cintura: "",
  quadril: "",
  braco: "",
  coxa: "",
  sonoHoras: "",
  qualidadeSono: null,
  disposicao: null,
  sintomas: "",
};

/** Preenche o formulário com a anotação de hoje, quando já existe. */
export function formularioDaAnotacao(
  registro: RegistroSaude | undefined,
): FormularioSaude {
  if (!registro) return formularioSaudeVazio;
  const texto = (valor: number | null): string =>
    valor === null ? "" : String(valor).replace(".", ",");
  return {
    peso: texto(registro.pesoKg),
    cintura: texto(registro.cinturaCm),
    quadril: texto(registro.quadrilCm),
    braco: texto(registro.bracoCm),
    coxa: texto(registro.coxaCm),
    sonoHoras: texto(registro.sonoHoras),
    qualidadeSono: registro.qualidadeSono,
    disposicao: registro.disposicao,
    sintomas: registro.sintomas ?? "",
  };
}

function numeroDoCampo(
  texto: string,
  rotulo: string,
): { valor: number | null; erro: string | null } {
  const limpo = texto.trim().replace(",", ".");
  if (limpo === "") return { valor: null, erro: null };
  const valor = Number(limpo);
  if (Number.isNaN(valor) || valor <= 0) {
    return { valor: null, erro: textosSaude.anotar.numeroInvalido(rotulo) };
  }
  return { valor, erro: null };
}

/**
 * Monta a anotação do dia a partir do formulário, validando antes de
 * qualquer envio: campo inválido aponta o campo, formulário vazio
 * orienta anotar pelo menos uma coisa.
 */
export function montarRegistroSaude(
  formulario: FormularioSaude,
  data: string,
): { input: RegistroSaudeInput } | { erro: string } {
  const peso = numeroDoCampo(formulario.peso, "Peso");
  if (peso.erro) return { erro: peso.erro };
  const cintura = numeroDoCampo(formulario.cintura, "Cintura");
  if (cintura.erro) return { erro: cintura.erro };
  const quadril = numeroDoCampo(formulario.quadril, "Quadril");
  if (quadril.erro) return { erro: quadril.erro };
  const braco = numeroDoCampo(formulario.braco, "Braço");
  if (braco.erro) return { erro: braco.erro };
  const coxa = numeroDoCampo(formulario.coxa, "Coxa");
  if (coxa.erro) return { erro: coxa.erro };
  const sono = numeroDoCampo(formulario.sonoHoras, "Horas de sono");
  if (sono.erro) return { erro: sono.erro };

  const sintomas = formulario.sintomas.trim() || null;
  if (
    peso.valor === null &&
    cintura.valor === null &&
    quadril.valor === null &&
    braco.valor === null &&
    coxa.valor === null &&
    sono.valor === null &&
    formulario.qualidadeSono === null &&
    formulario.disposicao === null &&
    sintomas === null
  ) {
    return { erro: textosSaude.anotar.vazio };
  }
  return {
    input: {
      data,
      pesoKg: peso.valor,
      cinturaCm: cintura.valor,
      quadrilCm: quadril.valor,
      bracoCm: braco.valor,
      coxaCm: coxa.valor,
      sonoHoras: sono.valor,
      qualidadeSono: formulario.qualidadeSono,
      disposicao: formulario.disposicao,
      sintomas,
      observacao: null,
    },
  };
}

/**
 * Barras do gráfico de evolução: altura relativa (0–1) de cada ponto
 * a partir das coordenadas do shared, com a origem para a cor. Um
 * ponto só fica em meia altura; sem pontos, nenhuma barra.
 */
export function barrasEvolucaoPeso(
  pontos: PontoEvolucaoPeso[],
): { alturaRelativa: number; ponto: PontoEvolucaoPeso }[] {
  const coordenadas = coordenadasGraficoPeso(pontos, 100, 100, 0);
  return coordenadas.map(({ y, ponto }) => ({
    alturaRelativa: Math.min(Math.max(1 - y / 100, 0.08), 1),
    ponto,
  }));
}

/**
 * Conferência do arquivo escolhido antes do envio (a API revalida
 * pelo conteúdo): tipo aceito e até 5 MB, com o motivo em linguagem
 * acolhedora quando não dá.
 */
export function validarArquivoDocumento(arquivo: {
  nome: string;
  mime: string | null;
  tamanhoBytes: number | null;
}): string | null {
  if (
    arquivo.tamanhoBytes !== null &&
    arquivo.tamanhoBytes > DOCUMENTO_PACIENTE_MAX_BYTES
  ) {
    return textosSaude.documentos.arquivoGrande;
  }
  const extensao = arquivo.nome.split(".").pop()?.toLowerCase() ?? "";
  const extensaoAceita = ["pdf", "jpg", "jpeg", "png"].includes(extensao);
  const mimeAceito =
    arquivo.mime === null ||
    (DOCUMENTO_PACIENTE_TIPOS_ACEITOS as readonly string[]).includes(
      arquivo.mime,
    );
  if (!extensaoAceita || !mimeAceito) {
    return textosSaude.documentos.arquivoTipo;
  }
  return null;
}
