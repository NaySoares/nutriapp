import { describe, expect, it } from "vitest";
import { pdf } from "@react-pdf/renderer";
import { gerarRelatorioPacientePdf } from "./relatorio-paciente-pdf";
import { DocumentoRelatorioPaciente } from "../../../lib/pdf/relatorio-paciente";
import type { RelatorioPaciente } from "@salgaapp/shared";
import type { PerfilConsultorio } from "../../../lib/pdf-cabecalho";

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

/**
 * Extrai o texto dos streams de conteúdo do PDF. O @react-pdf/renderer
 * escreve os textos como hex (WinAnsi) dentro de operadores TJ, então o
 * `toString()` cru não contém as frases — é preciso decodificar os
 * grupos hex dos streams e juntá-los na ordem de renderização.
 */
async function textoDoDocumento(relatorio: RelatorioPaciente) {
  const pdfString = await pdf(
    <DocumentoRelatorioPaciente relatorio={relatorio} perfil={perfil} />,
  ).toString();
  const trechos = pdfString
    .split("\nstream\n")
    .slice(1)
    .map((parte) => parte.split("endstream")[0] ?? "");
  const hex = trechos.flatMap((trecho) =>
    [...trecho.matchAll(/<([0-9a-fA-F]+)>/g)].map((m) => m[1] ?? ""),
  );
  return hex
    .map((h) => Buffer.from(h, "hex").toString("latin1"))
    .join("")
    .replace(/\u0097/g, "—");
}

describe("gerarRelatorioPacientePdf", () => {
  it("gera um Blob de PDF válido", async () => {
    const blob = await gerarRelatorioPacientePdf(relatorioExemplo(), perfil);

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(0);
    const inicio = new Uint8Array(await blob.arrayBuffer()).slice(0, 5);
    expect(String.fromCharCode(...inicio)).toBe("%PDF-");
  });

  it("inclui os dados do paciente, o período e o cabeçalho", async () => {
    const texto = await textoDoDocumento(relatorioExemplo());

    expect(texto).toContain("Dra. Ana Nutri");
    expect(texto).toContain("Nutricionista — CRN 123456");
    expect(texto).toContain("Relatório do paciente");
    expect(texto).toContain("Período: 01/12/2026 a 31/12/2026");
    expect(texto).toContain("Maria Silva");
    expect(texto).toContain("15/03/1990");
    expect(texto).toContain("Feminino");
    expect(texto).toContain("maria@example.com");
  });

  it("lista as consultas do período em tabela", async () => {
    const texto = await textoDoDocumento(relatorioExemplo());

    expect(texto).toContain("Consultas no período");
    expect(texto).toContain("03/12/2026");
    expect(texto).toContain("09:00");
    expect(texto).toContain("Primeira consulta");
    expect(texto).toContain("Particular");
    expect(texto).toContain("Concluída");
  });

  it("lista as medições do período em tabela", async () => {
    const texto = await textoDoDocumento(relatorioExemplo());

    expect(texto).toContain("Medições");
    expect(texto).toContain("05/12/2026");
    expect(texto).toContain("80 kg");
    expect(texto).toContain("170 cm");
    expect(texto).toContain("27,7");
    expect(texto).toContain("1.500 kcal");
    expect(texto).toContain("1.800 kcal");
  });

  it("exibe a data de nascimento em dd/mm/yyyy mesmo quando vem em ISO", async () => {
    // Regressão: a seed grava AAAA-MM-DD e o PDF exibia o valor cru.
    const relatorio = relatorioExemplo();
    relatorio.paciente.dataNascimento = "1990-03-15";
    const texto = await textoDoDocumento(relatorio);
    expect(texto).toContain("15/03/1990");
  });

  it("informa quando não há consultas nem medições no período", async () => {
    const relatorio = relatorioExemplo();
    relatorio.consultas = [];
    relatorio.medicoes = [];
    const texto = await textoDoDocumento(relatorio);
    expect(texto).toContain("Nenhuma consulta no período.");
    expect(texto).toContain("Nenhuma medição registrada no período.");
  });

  it("omite e-mail e telefone quando não informados", async () => {
    const relatorio = relatorioExemplo();
    relatorio.paciente.email = null;
    const texto = await textoDoDocumento(relatorio);
    expect(texto).not.toContain("E-mail");
    expect(texto).not.toContain("Telefone");
  });

  it("inclui a evolução detalhada com duas medições", async () => {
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
    const texto = await textoDoDocumento(relatorio);

    expect(texto).toContain("Evolução no período");
    expect(texto).toContain("Jackson & Pollock 4 dobras");
    expect(texto).toContain("água 52,5%");
    expect(texto).toContain("gordura visceral 8");
    expect(texto).toContain("massa muscular 48,2 kg");
    expect(texto).toContain("Peso");
    expect(texto).toContain("80 kg");
    expect(texto).toContain("78,5 kg");
    expect(texto).toContain("-1,5 kg");
    expect(texto).toContain("IMC");
    expect(texto).toContain("27,2");
    expect(texto).toContain("-0,5");
    expect(texto).toContain("% de gordura");
    expect(texto).toContain("18,4 %");
    expect(texto).toContain("17,9 %");
    expect(texto).toContain("Massa magra");
    expect(texto).toContain("65,3 kg");
    expect(texto).toContain("64,9 kg");
    expect(texto).toContain(
      "Primeira medição em 05/12/2026; última em 20/12/2026.",
    );
  });

  it("avisa que faltam medições para a evolução com só uma medição", async () => {
    const texto = await textoDoDocumento(relatorioExemplo());
    expect(texto).toContain("Evolução no período");
    expect(texto).toContain(
      "Ao menos duas medições no período para calcular a evolução.",
    );
  });
});
