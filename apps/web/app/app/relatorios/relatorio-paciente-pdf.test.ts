// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { gerarRelatorioPacientePdf } from "./relatorio-paciente-pdf";
import type { RelatorioPaciente } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";

const textos: string[] = [];

class JsPDFMock {
  setFontSize = vi.fn();
  setFont = vi.fn();
  setDrawColor = vi.fn();
  setTextColor = vi.fn();
  line = vi.fn();
  addPage = vi.fn();
  splitTextToSize = vi.fn((texto: string) => [texto]);
  text = vi.fn((texto: string | string[]) => {
    textos.push(...(Array.isArray(texto) ? texto : [texto]));
  });
  output = vi.fn(() => new Blob(["pdf"], { type: "application/pdf" }));
}

vi.mock("jspdf", () => ({ jsPDF: JsPDFMock }));

const perfil: PerfilConsultorio = {
  nome: "Dra. Ana Nutri",
  crn: "123456",
};

function relatorioExemplo(): RelatorioPaciente {
  return {
    inicio: "2026-12-01",
    fim: "2026-12-31",
    paciente: {
      id: "11111111-1111-4111-8111-111111111111",
      nome: "Maria Silva",
      dataNascimento: "15/03/1990",
      sexo: "F",
      contato: "maria@example.com",
      email: "maria@example.com",
      telefone: null,
    },
    consultas: [
      {
        data: "2026-12-03",
        horario: "09:00",
        tipoConsulta: "primeira_consulta",
        atendimento: "particular",
        status: "concluida",
      },
    ],
    medicoes: [
      {
        data: "2026-12-05",
        pesoKg: 80,
        alturaCm: 170,
        imc: 27.7,
        tmbKcal: 1500,
        getKcal: 1800,
        circunferencias: null,
        rcq: null,
        percentualGordura: null,
        massaMagraKg: null,
        massaGordaKg: null,
        formulaGordura: "jackson_pollock_4",
        aguaCorporalPct: null,
        gorduraVisceral: null,
        massaMuscularKg: null,
      },
    ],
  };
}

describe("gerarRelatorioPacientePdf", () => {
  it("gera um Blob de PDF com os dados do paciente", async () => {
    textos.length = 0;
    const blob = await gerarRelatorioPacientePdf(relatorioExemplo(), perfil);

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(textos).toContain("Dra. Ana Nutri");
    expect(textos).toContain("Nutricionista — CRN 123456");
    expect(textos).toContain("Relatório do paciente");
    expect(textos).toContain("Período: 01/12/2026 a 31/12/2026");
    expect(textos).toContain("Nome: Maria Silva");
    expect(textos).toContain("Data de nascimento: 15/03/1990");
    expect(textos).toContain("Sexo: Feminino");
    expect(textos).toContain("Contato: maria@example.com");
    expect(textos).toContain("E-mail: maria@example.com");
    expect(textos).toContain(
      "03/12/2026 09:00 — Primeira consulta — Particular — Concluída",
    );
    expect(textos).toContain(
      "05/12/2026 — 80 kg — 170 cm — IMC 27,7 — TMB 1.500 kcal — GET 1.800 kcal",
    );
  });

  it("exibe a data de nascimento em dd/mm/yyyy mesmo quando vem em ISO", async () => {
    // Regressão: a seed grava AAAA-MM-DD e o PDF exibia o valor cru.
    textos.length = 0;
    const relatorio = relatorioExemplo();
    relatorio.paciente.dataNascimento = "1990-03-15";
    await gerarRelatorioPacientePdf(relatorio, perfil);
    expect(textos).toContain("Data de nascimento: 15/03/1990");
  });

  it("informa quando não há consultas nem medições no período", async () => {
    textos.length = 0;
    const relatorio = relatorioExemplo();
    relatorio.consultas = [];
    relatorio.medicoes = [];
    await gerarRelatorioPacientePdf(relatorio, perfil);
    expect(textos).toContain("Nenhuma consulta no período.");
    expect(textos).toContain("Nenhuma medição registrada no período.");
  });

  it("omite e-mail e telefone quando não informados", async () => {
    textos.length = 0;
    const relatorio = relatorioExemplo();
    relatorio.paciente.email = null;
    await gerarRelatorioPacientePdf(relatorio, perfil);
    expect(textos).not.toContain("E-mail: maria@example.com");
    expect(textos).not.toContain("Telefone:");
  });

  it("inclui a evolução detalhada com duas medições", async () => {
    textos.length = 0;
    const relatorio = relatorioExemplo();
    relatorio.medicoes = [
      {
        data: "2026-12-05",
        pesoKg: 80,
        alturaCm: 170,
        imc: 27.7,
        tmbKcal: 1500,
        getKcal: 1800,
        circunferencias: { cintura: 78, quadril: 102 },
        rcq: 0.76,
        percentualGordura: 18.4,
        massaMagraKg: 65.3,
        massaGordaKg: 14.7,
        formulaGordura: "jackson_pollock_4",
        aguaCorporalPct: 52.5,
        gorduraVisceral: 8,
        massaMuscularKg: 48.2,
      },
      {
        data: "2026-12-20",
        pesoKg: 78.5,
        alturaCm: 170,
        imc: 27.2,
        tmbKcal: 1480,
        getKcal: 1770,
        circunferencias: { cintura: 76, quadril: 101 },
        rcq: 0.75,
        percentualGordura: 17.9,
        massaMagraKg: 64.9,
        massaGordaKg: 13.6,
        formulaGordura: "jackson_pollock_4",
        aguaCorporalPct: 53.1,
        gorduraVisceral: 7,
        massaMuscularKg: 48.4,
      },
    ];
    await gerarRelatorioPacientePdf(relatorio, perfil);

    expect(textos).toContain("Evolução no período");
    expect(textos).toContain(
      "05/12/2026 — 80 kg — 170 cm — IMC 27,7 — % gordura 18,4 (Jackson & Pollock 4 dobras) — RCQ 0,76 — massa magra 65,3 kg — bioimpedância: água 52,5%, gordura visceral 8, massa muscular 48,2 kg — TMB 1.500 kcal — GET 1.800 kcal",
    );
    expect(textos).toContain("Peso: 80 → 78,5 kg (-1,5 kg)");
    expect(textos).toContain("IMC: 27,7 → 27,2 (-0,5)");
    expect(textos).toContain("% de gordura: 18,4 → 17,9 % (-0,5 %)");
    expect(textos).toContain("Massa magra: 65,3 → 64,9 kg (-0,4 kg)");
    expect(textos).toContain(
      "Primeira medição em 05/12/2026; última em 20/12/2026.",
    );
  });

  it("avisa que faltam medições para a evolução com só uma medição", async () => {
    textos.length = 0;
    await gerarRelatorioPacientePdf(relatorioExemplo(), perfil);
    expect(textos).toContain("Evolução no período");
    expect(textos).toContain(
      "Ao menos duas medições no período para calcular a evolução.",
    );
  });
});
