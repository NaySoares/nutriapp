/**
 * Leitura e validação de CSV de alimentos para importação.
 *
 * Formato esperado: cabeçalhos para nome, kcal, proteína, carboidrato e
 * gordura (obrigatórios); categoria, porção e fibra são opcionais.
 * Separadores aceitos: vírgula, ponto e vírgula ou tabulação.
 * Extraído da tela de configurações (antes, código comentado só no web) para
 * ser usado pela API e pela prévia no navegador.
 */

export interface CsvImportRow {
  name: string;
  category: string;
  portion: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  valid: boolean;
  error?: string;
}

/** Nome sem acento, minúsculo, para busca e comparação (mesma regra do import da TACO). */
export function normalizeSearchName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function parseLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"' && quoted) {
      current += '"';
      i++;
    } else if (ch === '"') {
      quoted = !quoted;
    } else if (ch === delimiter && !quoted) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Detecta o separador pela primeira linha: arquivos em pt-BR usam `;` com
 * vírgula decimal — nesse caso a vírgula NÃO pode separar colunas.
 */
function detectDelimiter(firstLine: string): string {
  if (firstLine.includes(";")) return ";";
  if (firstLine.includes("\t")) return "\t";
  return ",";
}

function normalizeHeader(header: string): string {
  return header
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const ALIASES: Record<string, string[]> = {
  name: ["nome", "alimento", "name", "food"],
  category: ["categoria", "category", "grupo"],
  portion: ["porcao", "porcaoreferencia", "medida", "serving"],
  kcal: ["kcal", "energia", "calorias", "energy"],
  protein: ["proteina", "proteinas", "protein"],
  carbs: ["carboidrato", "carboidratos", "carbs", "carbohydrate"],
  fat: ["gordura", "gorduras", "fat", "lipidios"],
  fiber: ["fibra", "fibras", "fiber"],
};

export function parseFoodCsv(text: string): CsvImportRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  if (lines.length < 2) return [];

  const delimiter = detectDelimiter(lines[0]!);
  const headers = parseLine(lines[0]!, delimiter).map(normalizeHeader);
  const index: Record<string, number> = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    index[field] = headers.findIndex((h) => names.includes(h));
  }

  return lines.slice(1).map((line) => {
    const cells = parseLine(line, delimiter);
    const get = (field: string) =>
      index[field]! >= 0 ? (cells[index[field]!] ?? "") : "";
    const num = (field: string) =>
      Number((get(field) || "0").replace(",", "."));
    const name = get("name");
    const missing: string[] = [];
    if (!name) missing.push("nome ausente");
    if (index.kcal! < 0) missing.push("coluna kcal ausente");
    if (index.protein! < 0) missing.push("coluna proteína ausente");
    if (index.carbs! < 0) missing.push("coluna carboidrato ausente");
    if (index.fat! < 0) missing.push("coluna gordura ausente");
    const numbers = [num("kcal"), num("protein"), num("carbs"), num("fat")];
    return {
      name,
      category: get("category") || "Outros",
      portion: get("portion") || "100 g",
      kcal: num("kcal"),
      protein: num("protein"),
      carbs: num("carbs"),
      fat: num("fat"),
      fiber: num("fiber"),
      valid:
        missing.length === 0 &&
        numbers.every((n) => Number.isFinite(n) && n >= 0),
      error: missing.length ? missing.join(", ") : undefined,
    };
  });
}
