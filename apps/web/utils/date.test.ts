import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  diaSemanaCurto,
  diaSemanaLongo,
  getWeekDates,
  getMonthDates,
  getCurrentDay,
  getCurrentDayWithoutYear,
  isDateInPast,
  isDateInFuture,
  convertDateFromApi,
  convertDateToString,
  formatarDataNascimento,
  parseDataPaciente,
  toISODate,
  toExtensiveDate,
  calculateAge,
  calculateAgeByDate,
} from "./date";

// "Hoje" fixo para os testes que dependem da data atual:
// 06/12/2026 (domingo), às 15h30 no fuso local.
const FIXED_NOW = new Date(2026, 11, 6, 15, 30, 0);

function withFixedToday() {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

describe("diaSemanaCurto/diaSemanaLongo", () => {
  it("devolve o dia da semana da própria data, não da posição na grade", () => {
    // Segunda-feira, 07/12/2026: é a primeira coluna quando a semana
    // começa na segunda — o rótulo tem que ser "Seg", não "Dom".
    expect(diaSemanaCurto("2026-12-07")).toBe("Seg");
    expect(diaSemanaLongo("2026-12-07")).toBe("Segunda-feira");
    expect(diaSemanaCurto("2026-12-13")).toBe("Dom");
    expect(diaSemanaLongo("2026-12-06")).toBe("Domingo");
    expect(diaSemanaCurto("2026-12-09")).toBe("Qua");
    expect(diaSemanaLongo("2026-12-09")).toBe("Quarta-feira");
  });

  it("devolve vazio para data inválida", () => {
    expect(diaSemanaCurto("")).toBe("");
    expect(diaSemanaLongo("")).toBe("");
    expect(diaSemanaCurto("invalida")).toBe("");
    expect(diaSemanaLongo("invalida")).toBe("");
  });
});

describe("getWeekDates", () => {
  it("devolve os 7 dias da semana (domingo a sábado) da data de referência", () => {
    expect(getWeekDates("2026-12-06")).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
  });

  it("usa a semana da data de referência mesmo quando ela não é domingo", () => {
    expect(getWeekDates("2026-12-09")).toEqual([
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
  });

  it("começa na segunda quando o primeiro dia é segunda-feira", () => {
    expect(getWeekDates("2026-12-06", "segunda")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("usa segunda como primeiro dia mesmo quando a referência é domingo", () => {
    expect(getWeekDates("2026-12-09", "segunda")).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13",
    ]);
  });

  it("atravessa a virada de mês", () => {
    expect(getWeekDates("2026-01-31")).toEqual([
      "2026-01-25",
      "2026-01-26",
      "2026-01-27",
      "2026-01-28",
      "2026-01-29",
      "2026-01-30",
      "2026-01-31",
    ]);
  });

  it("atravessa a virada de ano", () => {
    expect(getWeekDates("2026-01-01")).toEqual([
      "2025-12-28",
      "2025-12-29",
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
    ]);
  });
});

describe("getMonthDates", () => {
  it("devolve a grade de dezembro de 2026 (domingo a sábado), com dias dos meses vizinhos", () => {
    expect(getMonthDates("2026-12-01")).toEqual([
      [
        "2026-11-29",
        "2026-11-30",
        "2026-12-01",
        "2026-12-02",
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
      ],
      [
        "2026-12-06",
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
        "2026-12-12",
      ],
      [
        "2026-12-13",
        "2026-12-14",
        "2026-12-15",
        "2026-12-16",
        "2026-12-17",
        "2026-12-18",
        "2026-12-19",
      ],
      [
        "2026-12-20",
        "2026-12-21",
        "2026-12-22",
        "2026-12-23",
        "2026-12-24",
        "2026-12-25",
        "2026-12-26",
      ],
      [
        "2026-12-27",
        "2026-12-28",
        "2026-12-29",
        "2026-12-30",
        "2026-12-31",
        "2027-01-01",
        "2027-01-02",
      ],
    ]);
  });

  it("começa na segunda quando o primeiro dia é segunda-feira", () => {
    const grade = getMonthDates("2026-12-01", "segunda");
    expect(grade).toHaveLength(5);
    expect(grade[0]).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(grade[4]).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("devolve exatamente 4 semanas quando o mês começa no primeiro dia e tem 28 dias", () => {
    const grade = getMonthDates("2026-02-01");
    expect(grade).toHaveLength(4);
    expect(grade[0]![0]).toBe("2026-02-01");
    expect(grade[3]![6]).toBe("2026-02-28");
  });

  it("inclui 29 de fevereiro em ano bissexto", () => {
    const grade = getMonthDates("2024-02-01");
    expect(grade).toHaveLength(5);
    expect(grade.flat()).toContain("2024-02-29");
    expect(grade[0]![0]).toBe("2024-01-28");
    expect(grade[4]![6]).toBe("2024-03-02");
  });

  it("usa o mês da data de referência, não o dia", () => {
    expect(getMonthDates("2026-12-15")).toEqual(getMonthDates("2026-12-01"));
  });

  it("devolve grade vazia para data inválida", () => {
    expect(getMonthDates("")).toEqual([]);
  });
});

describe("getCurrentDay", () => {
  withFixedToday();

  it('formata como "Domingo, 6 de dezembro de 2026"', () => {
    expect(getCurrentDay()).toBe("Domingo, 6 de dezembro de 2026");
  });
});

describe("getCurrentDayWithoutYear", () => {
  withFixedToday();

  it('formata como "Domingo, 6 de dezembro"', () => {
    expect(getCurrentDayWithoutYear()).toBe("Domingo, 6 de dezembro");
  });
});

describe("isDateInPast", () => {
  withFixedToday();

  it("retorna true para data bem no passado", () => {
    expect(isDateInPast("2000-01-01")).toBe(true);
  });

  it("retorna false para data no futuro", () => {
    expect(isDateInPast("2999-01-01")).toBe(false);
  });

  it("retorna false para amanhã, mesmo com horário 00:00", () => {
    expect(isDateInPast("2026-12-07", "00:00")).toBe(false);
  });

  it("retorna true para ontem com horário já passado", () => {
    expect(isDateInPast("2026-12-05", "00:00")).toBe(true);
  });

  it("retorna true para ontem mesmo com horário ainda futuro no dia (23:59)", () => {
    expect(isDateInPast("2026-12-05", "23:59")).toBe(true);
  });

  it("retorna true para hoje com horário já passado", () => {
    expect(isDateInPast("2026-12-06", "10:00")).toBe(true);
  });

  it("retorna false para hoje com horário ainda futuro", () => {
    expect(isDateInPast("2026-12-06", "16:00")).toBe(false);
  });

  it("retorna false para hoje sem horário", () => {
    expect(isDateInPast("2026-12-06")).toBe(false);
  });
});

describe("isDateInFuture", () => {
  withFixedToday();

  it("retorna true para data futura", () => {
    expect(isDateInFuture(new Date(2999, 0, 1))).toBe(true);
  });

  it("retorna false para data passada", () => {
    expect(isDateInFuture(new Date(2000, 0, 1))).toBe(false);
  });

  it("retorna false para hoje à meia-noite (já passou)", () => {
    expect(isDateInFuture(new Date(2026, 11, 6, 0, 0, 0))).toBe(false);
  });

  it("retorna true para amanhã", () => {
    expect(isDateInFuture(new Date(2026, 11, 7))).toBe(true);
  });
});

describe("convertDateFromApi", () => {
  it("converte Date para dd/mm/aaaa", () => {
    expect(convertDateFromApi(new Date(2026, 9, 22, 12))).toBe("22/10/2026");
  });

  it("devolve string vazia para undefined", () => {
    expect(convertDateFromApi(undefined)).toBe("");
  });
});

describe("convertDateToString", () => {
  it("converte Date para dd/mm/aaaa", () => {
    expect(convertDateToString(new Date(2026, 9, 22, 12))).toBe("22/10/2026");
  });

  it("devolve string vazia para undefined", () => {
    expect(convertDateToString(undefined)).toBe("");
  });
});

describe("toISODate", () => {
  it('converte "20/04/2026" em "2026-04-20"', () => {
    expect(toISODate("20/04/2026")).toBe("2026-04-20");
  });

  it("preenche dia e mês com zero à esquerda", () => {
    expect(toISODate("5/4/2026")).toBe("2026-04-05");
  });

  it("aceita 29/02 em ano bissexto", () => {
    expect(toISODate("29/02/2024")).toBe("2024-02-29");
  });

  it("rejeita 29/02 em ano não bissexto", () => {
    expect(toISODate("29/02/2025")).toBeNull();
  });

  it("rejeita dia inexistente (31/02)", () => {
    expect(toISODate("31/02/2026")).toBeNull();
  });

  it("rejeita mês inexistente (13)", () => {
    expect(toISODate("20/13/2026")).toBeNull();
  });

  it("rejeita dia 32", () => {
    expect(toISODate("32/01/2026")).toBeNull();
  });

  it("rejeita dia ou mês zero", () => {
    expect(toISODate("00/04/2026")).toBeNull();
    expect(toISODate("20/00/2026")).toBeNull();
  });

  it("rejeita formato incompleto ou inválido", () => {
    expect(toISODate("")).toBeNull();
    expect(toISODate("20/04")).toBeNull();
    expect(toISODate("abc")).toBeNull();
  });
});

describe("toExtensiveDate", () => {
  it('formata "2026-03-03" como "Terça-feira, 03 de março"', () => {
    expect(toExtensiveDate("2026-03-03")).toBe("Terça-feira, 03 de março");
  });

  it('formata "2026-01-05" como "Segunda-feira, 05 de janeiro"', () => {
    expect(toExtensiveDate("2026-01-05")).toBe("Segunda-feira, 05 de janeiro");
  });

  it("lança erro para string vazia", () => {
    expect(() => toExtensiveDate("")).toThrow("Data inválida.");
  });

  it("lança erro para formato inválido", () => {
    expect(() => toExtensiveDate("abc")).toThrow("Data inválida.");
    expect(() => toExtensiveDate("2026-03")).toThrow("Data inválida.");
  });
});

describe("calculateAge", () => {
  withFixedToday();

  it("calcula a idade quando o aniversário já passou no ano", () => {
    expect(calculateAge("05/12/1990")).toBe(36);
  });

  it("calcula a idade no dia do aniversário", () => {
    expect(calculateAge("06/12/1990")).toBe(36);
  });

  it("desconta um ano quando o aniversário ainda não chegou", () => {
    expect(calculateAge("07/12/1990")).toBe(35);
  });

  it("retorna 0 para quem nasceu hoje", () => {
    expect(calculateAge("06/12/2026")).toBe(0);
  });

  it("lança erro quando falta componente da data", () => {
    expect(() => calculateAge("15/06")).toThrow("Data de nascimento inválida");
    expect(() => calculateAge("abc")).toThrow("Data de nascimento inválida");
  });

  it("retorna NaN para dia não numérico (sem validação)", () => {
    expect(calculateAge("xx/06/1990")).toBeNaN();
  });
});

describe("parseDataPaciente", () => {
  it("aceita AAAA-MM-DD e DD/MM/AAAA", () => {
    expect(parseDataPaciente("1990-03-15")).toEqual(new Date(1990, 2, 15));
    expect(parseDataPaciente("15/03/1990")).toEqual(new Date(1990, 2, 15));
  });

  it("devolve null para vazio ou data inválida", () => {
    expect(parseDataPaciente(undefined)).toBeNull();
    expect(parseDataPaciente(null)).toBeNull();
    expect(parseDataPaciente("")).toBeNull();
    expect(parseDataPaciente("invalida")).toBeNull();
    expect(parseDataPaciente("32/13/1990")).toBeNull();
    expect(parseDataPaciente("1990-02-30")).toBeNull();
  });
});

describe("formatarDataNascimento", () => {
  it("formata ISO e BR como dd/mm/yyyy", () => {
    expect(formatarDataNascimento("1990-03-15")).toBe("15/03/1990");
    expect(formatarDataNascimento("15/03/1990")).toBe("15/03/1990");
  });

  it("devolve vazio sem valor", () => {
    expect(formatarDataNascimento(undefined)).toBe("");
    expect(formatarDataNascimento(null)).toBe("");
  });
});

describe("calculateAgeByDate", () => {
  withFixedToday();

  it("calcula a idade quando o aniversário já passou no ano", () => {
    expect(calculateAgeByDate(new Date(1990, 11, 5))).toBe(36);
  });

  it("calcula a idade no dia do aniversário", () => {
    expect(calculateAgeByDate(new Date(1990, 11, 6))).toBe(36);
  });

  it("desconta um ano quando o aniversário ainda não chegou", () => {
    expect(calculateAgeByDate(new Date(1990, 11, 7))).toBe(35);
  });

  it("retorna 0 para quem nasceu hoje", () => {
    expect(calculateAgeByDate(new Date(2026, 11, 6))).toBe(0);
  });
});
