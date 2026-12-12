import { describe, expect, it } from "vitest";
import type { AdminRelatorioPlataformaResponse } from "@salgaapp/shared";
import {
  construirCsvPorNutricionista,
  nomeArquivoCsvAdmin,
} from "./relatorios-admin-utils";

const relatorio: AdminRelatorioPlataformaResponse["relatorio"] = {
  inicio: "2026-12-01",
  fim: "2026-12-31",
  nutricionistas: { total: 6, ativos: 3, novosNoPeriodo: 2 },
  pacientes: { total: 10, ativos: 8, novosNoPeriodo: 3 },
  atendimentos: {
    concluidos: 5,
    faltas: 1,
    cancelamentos: 0,
    agendados: 7,
  },
  medicoes: { total: 4, pacientesComMedicao: 3 },
  planos: { total: 6, criadosNoPeriodo: 2, modelos: 1 },
  assinaturas: { receitaRecebida: 35, aReceber: 0, vencido: 35 },
  porNutricionista: [
    {
      id: "00000000-0000-4000-8000-000000000201",
      nome: "Ana Souza",
      email: "ana@example.com",
      statusPagamento: "ativa",
      pacientesAtivos: 5,
      consultasConcluidas: 3,
      faltas: 1,
      planos: 2,
      medicoes: 2,
      receitaRecebida: 35,
    },
  ],
};

describe("relatorios-admin-utils", () => {
  it("constrói o CSV com os totais e a tabela por nutricionista", () => {
    const csv = construirCsvPorNutricionista(relatorio);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Relatório da plataforma";"2026-12-01 a 2026-12-31"');
    expect(csv).toContain('"Consultas concluídas";"5"');
    expect(csv).toContain('"Receita de assinaturas (R$)";"35"');
    expect(csv).toContain(
      '"Nutricionista";"E-mail";"Plano";"Pacientes ativos";"Consultas concluídas";"Faltas";"Planos";"Medições";"Receita recebida (R$)"'
    );
    expect(csv).toContain(
      '"Ana Souza";"ana@example.com";"Ativa";"5";"3";"1";"2";"2";"35"'
    );
  });

  it("nomeia o arquivo com o período", () => {
    expect(nomeArquivoCsvAdmin(relatorio)).toBe(
      "relatorio-plataforma-2026-12-01_a_2026-12-31.csv"
    );
  });
});
