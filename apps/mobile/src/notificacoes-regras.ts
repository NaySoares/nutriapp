/**
 * Regras puras da tela de avisos (pacote 10), sem módulo nativo —
 * testáveis fora do aparelho, como diario.ts e validacao.ts.
 */

export type EstadoAparelho =
  | "nao_ativado"
  | "permissao_negada"
  | "sem_projeto"
  | "registrado"
  | "indisponivel";

/**
 * Estado do aparelho a partir da permissão do sistema, do projeto
 * do EAS e do registro guardado: permissão negada manda; sem
 * projeto o registro de push não nasce (contas das lojas, pacotes
 * 12–14); registrado só com token guardado neste aparelho.
 */
export function decidirEstadoAparelho(input: {
  permissao: "granted" | "denied" | "undetermined";
  projectId: string | null;
  tokenGuardado: string | null;
}): EstadoAparelho {
  if (input.permissao === "denied") return "permissao_negada";
  if (input.permissao === "undetermined") return "nao_ativado";
  if (!input.projectId) return "sem_projeto";
  return input.tokenGuardado ? "registrado" : "nao_ativado";
}

/** Horário digitado válido em HH:MM (24h)? */
export function horarioValido(texto: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(texto.trim());
}

/**
 * Normaliza o que a pessoa digitou para HH:MM quando dá: "7h30",
 * "730" e "7:30" viram "07:30". Sem conserto possível, devolve o
 * texto como veio para a validação apontar o campo.
 */
export function normalizarHorario(texto: string): string {
  const limpo = texto.trim().toLowerCase().replace("h", ":");
  const comDoisPontos = limpo.match(/^(\d{1,2}):(\d{2})$/);
  if (comDoisPontos) {
    return `${comDoisPontos[1]!.padStart(2, "0")}:${comDoisPontos[2]}`;
  }
  const soNumeros = limpo.match(/^(\d{3,4})$/);
  if (soNumeros) {
    const digitos = soNumeros[1]!.padStart(4, "0");
    return `${digitos.slice(0, 2)}:${digitos.slice(2)}`;
  }
  return texto.trim();
}
