import type {
  PontoEvolucaoPeso,
  ResumoEvolucaoPeso,
} from "./schemas.js";

/**
 * Cálculo da evolução de peso (pacote 7): junta os pontos anotados
 * pelo paciente com os pesos das medições da nutricionista, em ordem
 * cronológica, e resume o caminho (último peso e variação desde o
 * primeiro ponto). Regra única no shared para aplicativo e ficha
 * mostrarem o mesmo gráfico e o mesmo resumo.
 *
 * No mesmo dia com as duas origens, os dois pontos ficam (a
 * anotação de casa e a pesagem da consulta são leituras distintas);
 * a ordenação põe a consulta depois, como leitura mais recente do
 * dia para o resumo.
 */

const arredondar2 = (valor: number): number =>
  Math.round(valor * 100) / 100;

export function ordenarPontosEvolucaoPeso(
  pontos: PontoEvolucaoPeso[],
): PontoEvolucaoPeso[] {
  return [...pontos].sort((a, b) => {
    if (a.data !== b.data) return a.data < b.data ? -1 : 1;
    if (a.origem === b.origem) return 0;
    return a.origem === "consulta" ? 1 : -1;
  });
}

export function resumirEvolucaoPeso(
  pontos: PontoEvolucaoPeso[],
): ResumoEvolucaoPeso {
  const ordenados = ordenarPontosEvolucaoPeso(pontos);
  const primeiro = ordenados[0];
  const ultimo = ordenados[ordenados.length - 1];
  if (!primeiro || !ultimo) {
    return {
      ultimoPesoKg: null,
      ultimaData: null,
      variacaoKg: null,
      desdeData: null,
      totalPontos: 0,
    };
  }
  return {
    ultimoPesoKg: ultimo.pesoKg,
    ultimaData: ultimo.data,
    variacaoKg:
      ordenados.length > 1
        ? arredondar2(ultimo.pesoKg - primeiro.pesoKg)
        : null,
    desdeData: ordenados.length > 1 ? primeiro.data : null,
    totalPontos: ordenados.length,
  };
}

/**
 * Coordenadas do gráfico de linha (SVG no web, barras/linha no
 * aplicativo a partir dos mesmos números): x pela posição no
 * período, y pelo peso com folga em cima e embaixo para a linha não
 * encostar nas bordas. Um ponto só fica no meio. Sem pontos, vazio.
 */
export function coordenadasGraficoPeso(
  pontos: PontoEvolucaoPeso[],
  largura: number,
  altura: number,
  margem = 8,
): Array<{ x: number; y: number; ponto: PontoEvolucaoPeso }> {
  const ordenados = ordenarPontosEvolucaoPeso(pontos);
  if (ordenados.length === 0) return [];
  const pesos = ordenados.map((ponto) => ponto.pesoKg);
  const minimo = Math.min(...pesos);
  const maximo = Math.max(...pesos);
  const folga = Math.max((maximo - minimo) * 0.15, 0.5);
  const base = minimo - folga;
  const topo = maximo + folga;
  const utilLargura = Math.max(largura - margem * 2, 1);
  const utilAltura = Math.max(altura - margem * 2, 1);
  return ordenados.map((ponto, indice) => ({
    x:
      ordenados.length === 1
        ? largura / 2
        : margem + (indice / (ordenados.length - 1)) * utilLargura,
    y: margem + (1 - (ponto.pesoKg - base) / (topo - base)) * utilAltura,
    ponto,
  }));
}
