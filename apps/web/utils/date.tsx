import type { PrimeiroDiaSemana } from "@salgaapp/shared";

export const DAYS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
export const DAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/**
 * Nome do dia da semana de uma data YYYY-MM-DD, tirado da própria data.
 * Usar o índice da data dentro da semana (`DAYS_SHORT[i]`) está errado
 * quando a semana não começa no domingo: com o primeiro dia configurado
 * como segunda-feira, a primeira coluna é uma segunda, não um domingo,
 * e o rótulo ficava desalinhado da data (a grade parecia começar no
 * domingo). `T12:00:00` evita o dia anterior pelo UTC da meia-noite.
 */
export function diaSemanaCurto(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return "";
  return DAYS_SHORT[new Date(year, month - 1, day, 12).getDay()] ?? "";
}

/** Nome longo do dia da semana de uma data YYYY-MM-DD (ver `diaSemanaCurto`). */
export function diaSemanaLongo(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return "";
  return DAYS[new Date(year, month - 1, day, 12).getDay()] ?? "";
}
export const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function getWeekDates(
  referenceDate: string,
  primeiroDia: PrimeiroDiaSemana = "domingo",
): string[] {
  // devolve todas as datas das semana da data de referência, no formato YYYY-MM-DD
  // O primeiro dia vem das configurações do usuário (padrão histórico: domingo).
  const refDate = new Date(`${referenceDate}T12:00:00`);
  const deslocamento =
    primeiroDia === "domingo"
      ? refDate.getDay()
      : (refDate.getDay() + 6) % 7;
  const weekDates: string[] = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(refDate);
    date.setDate(refDate.getDate() - deslocamento + i);
    weekDates.push(date.toLocaleDateString('en-CA')); // YYYY-MM-DD
  }
  return weekDates;
}

/**
 * Devolve a grade do mês da data de referência, no formato YYYY-MM-DD:
 * uma lista de semanas (7 datas cada), começando na semana que contém o
 * dia 1 e terminando na semana que contém o último dia do mês. Dias fora
 * do mês entram na grade — a tela os mostra esmaecidos.
 * O primeiro dia da semana vem das configurações (padrão: domingo).
 * Usa UTC para somar dias, sem depender de fuso nem de horário de verão.
 */
export function getMonthDates(
  referenceDate: string,
  primeiroDia: PrimeiroDiaSemana = "domingo",
): string[][] {
  const [ano, mes] = referenceDate.split("-").map(Number);
  if (!ano || !mes) return [];

  const primeiroDiaDoMes = `${referenceDate.slice(0, 7)}-01`;
  const primeiroDiaDaGrade = getWeekDates(primeiroDiaDoMes, primeiroDia)[0]!;

  const ultimoDiaDoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const ultimoDia = `${referenceDate.slice(0, 7)}-${String(ultimoDiaDoMes).padStart(2, "0")}`;
  const ultimoDiaDaGrade = getWeekDates(ultimoDia, primeiroDia)[6]!;

  const semanas: string[][] = [];
  let cursor = new Date(`${primeiroDiaDaGrade}T00:00:00Z`);
  const fim = new Date(`${ultimoDiaDaGrade}T00:00:00Z`);
  while (cursor <= fim) {
    const semana: string[] = [];
    for (let i = 0; i < 7; i++) {
      semana.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    semanas.push(semana);
  }
  return semanas;
}



export function getCurrentDay() {
  // retorna no formato "Segunda-feira, 19 de outubro de 2026"
  const today = new Date();
  return `${DAYS[today.getDay()]}, ${today.getDate()} de ${MONTHS[today.getMonth()]} de ${today.getFullYear()}`;
}

export function getCurrentDayWithoutYear() {
  // retorna no formato "Segunda-feira, 19 de outubro"
  const today = new Date();
  return `${DAYS[today.getDay()]}, ${today.getDate()} de ${MONTHS[today.getMonth()]}`;
}

export function isDateInPast(dateString: string, time?: string): boolean {
  // A data decide primeiro: dia anterior é passado em qualquer horário e
  // dia futuro nunca é passado. Só no dia de hoje o horário decide.
  // (A versão anterior comparava o horário com AND e deixava passar, por
  // exemplo, ontem às 23:59.)
  const [year, month, day] = dateString.split("-").map(Number);
  if (!year || !month || !day) return false;

  const now = new Date();
  const inputDate = new Date(year, month - 1, day);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (inputDate.getTime() < today.getTime()) return true;
  if (inputDate.getTime() > today.getTime()) return false;

  if (time === undefined) return false; // hoje, sem horário, não é passado
  const currentTime = now.getHours() * 60 + now.getMinutes();
  const [hours, minutes] = time.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0) < currentTime;
}

export function isDateInFuture(dateString: Date): boolean {
  // esse método não considera o horário
  const today = new Date();
  const inputDate = new Date(dateString);
  return inputDate > today;
}

export function convertDateFromApi(date: Date | undefined): string {
  // Recebe 2026-10-22T00:00:00.000Z e devolve 22/10/2026
  // legado
  if (!date) return "";
  const newDate = new Date(date);
  // return newDate.toISOString().slice(0, 10); -> devolve 2026-10-22
  return newDate.toLocaleDateString("pt-BR");
}

export function convertDateToString(date: Date | undefined): string {
  // Recebe 2026-10-22T00:00:00.000Z e devolve 22/10/2026
  if (!date) return "";
  const newDate = new Date(date);
  return newDate.toLocaleDateString("pt-BR");
}

/**
 * Data de nascimento do paciente: a API valida DD/MM/AAAA, mas a seed e
 * registros antigos gravam AAAA-MM-DD (o campo é texto no banco). Aceita
 * os dois formatos e devolve um Date local, ou null quando inválida —
 * evita o `new Date("15/03/1990")` inválido, que derrubava o cálculo da
 * idade do cabeçalho da ficha com NaN.
 */
export function parseDataPaciente(
  value: string | undefined | null,
): Date | null {
  if (!value) return null;
  // "15/03/1990" → ["1990", "03", "15"]; "1990-03-15" → ["1990", "03", "15"].
  const partes = value.includes("/")
    ? value.split("/").reverse()
    : value.split("-");
  const [ano, mes, dia] = partes.map(Number);
  if (!ano || !mes || !dia) return null;
  const date = new Date(ano, mes - 1, dia);
  if (
    date.getFullYear() !== ano ||
    date.getMonth() !== mes - 1 ||
    date.getDate() !== dia
  ) {
    return null;
  }
  return date;
}

/** "1990-03-15" ou "15/03/1990" → "15/03/1990" (padrão brasileiro). */
export function formatarDataNascimento(
  value: string | undefined | null,
): string {
  const date = parseDataPaciente(value);
  if (!date) return value ?? "";
  return date.toLocaleDateString("pt-BR");
}

export function toISODate(value: string): string | null {
  // recebe 20/04/2026 devove 2026-04-20
  const [day, month, year] = value.split("/").map(Number);

  if (!year || !month || !day) {
    return null;
  }

  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month! - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// recebe 2026-03-03 devolve "Terça-feira, 03 de março"
export function toExtensiveDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);

  if (!year || !month || !day) {
    throw new Error("Data inválida.");
  }

  const value = new Date(year, month - 1, day, 12);

  const formatted = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(value);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function calculateAge(birthDateString: string): number {
  const [day, month, year] = birthDateString.split("/").map(Number);

  if (day === undefined || month === undefined || year === undefined) {
    throw new Error("Data de nascimento inválida");
  }

  const birthDate = new Date(year, month - 1, day);
  const today = new Date();

  let age = today.getFullYear() - birthDate.getFullYear();

  const monthDifference = today.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && today.getDate() < birthDate.getDate())
  ) {
    age--;
  }

  return age;
}

export function calculateAgeByDate(birthDate: Date): number {
  const today = new Date();

  let age = today.getFullYear() - birthDate.getFullYear();

  const monthDifference = today.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && today.getDate() < birthDate.getDate())
  ) {
    age--;
  }

  return age;
}