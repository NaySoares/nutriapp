import type { FonteMeta, FrequenciaMeta, TipoMeta } from "./catalogo.js";
import type { ProgressoMeta, RegistroMeta } from "./schemas.js";

/**
 * Progresso da meta no período (regra de cálculo no shared, mesma
 * para API, web e aplicativo — ver catalogo.ts).
 *
 * Linguagem de caminho, sem punição: sem anotação é
 * `ainda_nao_anotado` (não "falhou"), acima da faixa de calorias é
 * `acima_da_faixa` (neutro) e a barra nunca passa de 100%.
 */

export type MetaParaProgresso = {
  tipo: TipoMeta;
  /** Sem fonte (chamadas antigas), vale a anotação manual. */
  fonte?: FonteMeta;
  alvoValor: number | null;
  alvoMin: number | null;
  alvoMax: number | null;
};

/**
 * Soma do diário do dia para a meta automática: `valor` é a soma do
 * nutriente da meta (kcal ou proteína) dos itens com dado;
 * `itensSemDados` conta os itens sem esse valor (anotação livre sem
 * dados não entra na soma — a tela declara, nunca inventa).
 */
export type DiarioParaProgresso = {
  valor: number;
  registros: number;
  itensSemDados: number;
} | null;

export type ConsultaParaProgresso = {
  proximaData: string | null;
  proximaHorario: string | null;
  ultimaData: string | null;
  ultimaStatus:
    | "confirmada"
    | "aguardando_confirmacao"
    | "concluida"
    | "falta"
    | "cancelada"
    | null;
} | null;

function percentual(valor: number, alvo: number): number {
  if (alvo <= 0) return 100;
  return Math.min(100, Math.max(0, Math.round((valor / alvo) * 100)));
}

export function calcularProgressoMetaPaciente(
  meta: MetaParaProgresso,
  registro: RegistroMeta | null,
  consulta: ConsultaParaProgresso = null,
  diario: DiarioParaProgresso = null,
): ProgressoMeta {
  if (meta.fonte === "diario") {
    // Automática do diário: anotação manual antiga (se houver) não
    // vale mais — quem manda é a soma do dia registrado.
    const info = diario
      ? { registros: diario.registros, itensSemDados: diario.itensSemDados }
      : { registros: 0, itensSemDados: 0 };
    if (!diario || diario.registros === 0) {
      return {
        estado: "ainda_nao_anotado",
        valorAtual: null,
        percentual: 0,
        registro: null,
        diario: info,
        consulta: null,
      };
    }
    const valor = diario.valor;
    if (meta.tipo === "faixa" && meta.alvoMin != null && meta.alvoMax != null) {
      return {
        estado:
          valor > meta.alvoMax
            ? "acima_da_faixa"
            : valor >= meta.alvoMin
              ? "alcancada"
              : "em_andamento",
        valorAtual: valor,
        percentual: valor >= meta.alvoMin ? 100 : percentual(valor, meta.alvoMin),
        registro: null,
        diario: info,
        consulta: null,
      };
    }
    if (meta.alvoValor != null) {
      return {
        estado: valor >= meta.alvoValor ? "alcancada" : "em_andamento",
        valorAtual: valor,
        percentual: percentual(valor, meta.alvoValor),
        registro: null,
        diario: info,
        consulta: null,
      };
    }
    return {
      estado: "em_andamento",
      valorAtual: valor,
      percentual: 0,
      registro: null,
      diario: info,
      consulta: null,
    };
  }
  if (meta.tipo === "automatica") {
    const estado =
      consulta?.ultimaStatus === "falta"
        ? "consulta_faltou"
        : consulta?.proximaData || consulta?.ultimaStatus === "concluida"
          ? "consulta_mantida"
          : "sem_consulta";
    return {
      estado,
      valorAtual: null,
      percentual: null,
      registro: null,
      diario: null,
      consulta,
    };
  }

  if (!registro) {
    return {
      estado: "ainda_nao_anotado",
      valorAtual: null,
      percentual: meta.tipo === "sim_nao" || meta.tipo === "registro" ? null : 0,
      registro: null,
      diario: null,
      consulta: null,
    };
  }

  const valor = registro.valor;
  switch (meta.tipo) {
    case "faixa": {
      if (valor == null || meta.alvoMin == null || meta.alvoMax == null) break;
      if (valor > meta.alvoMax) {
        return {
          estado: "acima_da_faixa",
          valorAtual: valor,
          percentual: 100,
          registro,
          diario: null,
          consulta: null,
        };
      }
      if (valor >= meta.alvoMin) {
        return {
          estado: "alcancada",
          valorAtual: valor,
          percentual: 100,
          registro,
          diario: null,
          consulta: null,
        };
      }
      return {
        estado: "em_andamento",
        valorAtual: valor,
        percentual: percentual(valor, meta.alvoMin),
        registro,
        diario: null,
        consulta: null,
      };
    }
    case "minimo":
    case "quantidade": {
      if (valor == null || meta.alvoValor == null) break;
      return {
        estado: valor >= meta.alvoValor ? "alcancada" : "em_andamento",
        valorAtual: valor,
        percentual: percentual(valor, meta.alvoValor),
        registro,
        diario: null,
        consulta: null,
      };
    }
    case "sim_nao":
      return {
        estado: registro.feito ? "alcancada" : "ainda_nao_anotado",
        valorAtual: null,
        percentual: null,
        registro: registro.feito ? registro : null,
        diario: null,
        consulta: null,
      };
    case "registro":
      return {
        estado: "alcancada",
        valorAtual: valor,
        percentual: null,
        registro,
        diario: null,
        consulta: null,
      };
  }

  // Registro sem o número esperado (dado antigo/incompleto): trata
  // como ainda não anotado em vez de inventar progresso.
  return {
    estado: "ainda_nao_anotado",
    valorAtual: valor,
    percentual: 0,
    registro,
    diario: null,
    consulta: null,
  };
}

/**
 * Primeiro dia do período da meta em AAAA-MM-DD: a diária usa o
 * próprio dia; a semanal, o primeiro dia da semana das
 * Configurações da nutricionista (segunda por padrão). É esta data
 * que identifica o registro (um por meta e período).
 */
export function inicioPeriodoMeta(
  frequencia: FrequenciaMeta,
  hoje: string,
  primeiroDiaSemana: "domingo" | "segunda" = "segunda",
): string {
  if (frequencia !== "semanal") return hoje;
  const data = new Date(`${hoje}T00:00:00.000Z`);
  const diaSemana = data.getUTCDay(); // 0 domingo ... 6 sábado
  const recuo =
    primeiroDiaSemana === "segunda" ? (diaSemana + 6) % 7 : diaSemana;
  data.setUTCDate(data.getUTCDate() - recuo);
  return data.toISOString().slice(0, 10);
}
