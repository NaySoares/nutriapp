import {
  FOTO_REFEICAO_MAX_BYTES,
  FOTO_REFEICAO_TIPOS_ACEITOS,
  type CategoriaDiario,
} from "@salgaapp/shared";
import { textosDiario } from "./textos";

/**
 * Regras puras do diário alimentar no aplicativo (pacote 5): datas do
 * dia do paciente (fuso do aparelho, nunca UTC), grade do calendário
 * do histórico, categoria sugerida pelo horário e leitura de
 * quantidades digitadas ("1,5" com vírgula). Sem tela aqui — a tela
 * consome e os testes conferem direto.
 */

const pad = (valor: number) => String(valor).padStart(2, "0");

/** Data local em AAAA-MM-DD (o dia de quem está com o celular). */
export function dataLocalISO(data: Date): string {
  return `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}`;
}

export function hojeISO(agora = new Date()): string {
  return dataLocalISO(agora);
}

/** Soma dias a uma data AAAA-MM-DD sem cair em fuso. */
export function somarDiasISO(data: string, dias: number): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const resultado = new Date(ano!, mes! - 1, dia! + dias);
  return dataLocalISO(resultado);
}

/** Mês AAAA-MM de uma data AAAA-MM-DD. */
export function mesDaDataISO(data: string): string {
  return data.slice(0, 7);
}

/** Soma meses a um AAAA-MM. */
export function somarMesesISO(mes: string, meses: number): string {
  const [ano, mesNumero] = mes.split("-").map(Number);
  const resultado = new Date(ano!, mesNumero! - 1 + meses, 1);
  return `${resultado.getFullYear()}-${pad(resultado.getMonth() + 1)}`;
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

const DIAS_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

/** "sábado, 19 de dezembro" — título do dia no diário. */
export function formatarDataExtenso(data: string): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const diaSemana = DIAS_SEMANA[new Date(ano!, mes! - 1, dia!).getDay()];
  return `${diaSemana}, ${dia} de ${MESES[mes! - 1]}`;
}

/** "dezembro de 2026" — título do calendário. */
export function formatarMesExtenso(mes: string): string {
  const [ano, mesNumero] = mes.split("-").map(Number);
  return `${MESES[mesNumero! - 1]} de ${ano}`;
}

export type CelulaCalendario = {
  /** AAAA-MM-DD, ou null no espaço vazio antes do dia 1. */
  data: string | null;
  dia: number | null;
  temRegistro: boolean;
  energiaKcal: number | null;
  futuro: boolean;
};

/**
 * Grade do mês (semana começando no domingo, como o calendário do
 * aparelho): espaços vazios até o dia 1, marca nos dias com registro
 * e futuro desabilitado — diário não registra o que ainda não comeu.
 */
export function gradeCalendario(
  mes: string,
  diasComRegistro: { data: string; energiaKcal: number }[],
  hoje: string,
): CelulaCalendario[] {
  const [ano, mesNumero] = mes.split("-").map(Number);
  const primeiro = new Date(ano!, mesNumero! - 1, 1);
  const diasNoMes = new Date(ano!, mesNumero!, 0).getDate();
  const porData = new Map(diasComRegistro.map((dia) => [dia.data, dia]));
  const celulas: CelulaCalendario[] = [];
  for (let i = 0; i < primeiro.getDay(); i += 1) {
    celulas.push({
      data: null,
      dia: null,
      temRegistro: false,
      energiaKcal: null,
      futuro: false,
    });
  }
  for (let dia = 1; dia <= diasNoMes; dia += 1) {
    const data = `${mes}-${pad(dia)}`;
    const registro = porData.get(data);
    celulas.push({
      data,
      dia,
      temRegistro: Boolean(registro),
      energiaKcal: registro?.energiaKcal ?? null,
      futuro: data > hoje,
    });
  }
  return celulas;
}

/** Categoria sugerida pelo horário de agora (o paciente pode trocar). */
export function categoriaPorHora(hora: number): CategoriaDiario {
  if (hora >= 5 && hora < 10) return "cafe_da_manha";
  if (hora >= 10 && hora < 11) return "lanche";
  if (hora >= 11 && hora < 15) return "almoco";
  if (hora >= 15 && hora < 18) return "lanche";
  if (hora >= 18 && hora < 22) return "jantar";
  return "ceia";
}

/** Horário de agora em HH:MM, para pré-preencher o registro de hoje. */
export function horarioAgora(agora = new Date()): string {
  return `${pad(agora.getHours())}:${pad(agora.getMinutes())}`;
}

/**
 * Quantidade digitada: aceita vírgula ou ponto ("1,5"), recusa vazio,
 * texto e zero/negativo. Null = não é uma quantidade válida.
 */
export function parseQuantidade(texto: string): number | null {
  const normalizado = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(normalizado)) return null;
  const valor = Number(normalizado);
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

/** Número em pt-BR sem zeros à toa: 156 → "156", 1.5 → "1,5". */
export function formatarNumero(valor: number, casas = 1): string {
  return valor.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  });
}

/** Porção do item para a lista: "2 × colher de servir (90 g)" ou "120 g". */
export function formatarPorcao(item: {
  gramas: number | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
}): string {
  if (item.medidaDescricao && item.quantidadeMedida !== null) {
    const base = `${formatarNumero(item.quantidadeMedida, 2)} × ${item.medidaDescricao}`;
    return item.gramas !== null
      ? `${base} (${formatarNumero(item.gramas, 0)} g)`
      : base;
  }
  return item.gramas !== null ? `${formatarNumero(item.gramas, 0)} g` : "";
}

/**
 * Conferência da foto escolhida antes do envio (a API revalida pelo
 * conteúdo): JPEG ou PNG até 5 MB, com o motivo em linguagem
 * acolhedora quando não dá.
 */
export function validarArquivoFoto(arquivo: {
  nome: string;
  mime: string | null;
  tamanhoBytes: number | null;
}): string | null {
  if (
    arquivo.tamanhoBytes !== null &&
    arquivo.tamanhoBytes > FOTO_REFEICAO_MAX_BYTES
  ) {
    return textosDiario.form.fotoGrande;
  }
  const extensao = arquivo.nome.split(".").pop()?.toLowerCase() ?? "";
  const extensaoAceita = ["jpg", "jpeg", "png"].includes(extensao);
  const mimeAceito =
    arquivo.mime === null ||
    (FOTO_REFEICAO_TIPOS_ACEITOS as readonly string[]).includes(arquivo.mime);
  if (!extensaoAceita || !mimeAceito) {
    return textosDiario.form.fotoTipo;
  }
  return null;
}
