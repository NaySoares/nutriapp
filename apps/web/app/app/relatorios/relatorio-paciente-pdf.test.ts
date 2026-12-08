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
});
