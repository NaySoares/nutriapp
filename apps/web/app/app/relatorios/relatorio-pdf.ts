import type { VisaoGeralRelatorio } from "@salgaapp/shared";
import {
  formatarDataBr,
  formatarMoeda,
  formatarTaxa,
  rotuloFormaPagamento,
  rotuloPeriodo,
} from "./relatorios-utils";

/**
 * Gera o PDF do relatório no cliente (o web é export estático, sem
 * servidor para gerar documentos). Usa jspdf via import dinâmico para
 * não pesar o bundle inicial da página.
 */
export async function gerarRelatorioPdf(
  relatorio: VisaoGeralRelatorio,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const margem = 15;
  const largura = 210 - margem * 2;
  let y = 20;

  const novaPaginaSePreciso = (alturaNecessaria: number) => {
    if (y + alturaNecessaria > 280) {
      doc.addPage();
      y = 20;
    }
  };

  const titulo = (texto: string) => {
    novaPaginaSePreciso(14);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text(texto, margem, y);
    y += 8;
  };

  const linha = (texto: string, negrito = false) => {
    const partes = doc.splitTextToSize(texto, largura);
    novaPaginaSePreciso(partes.length * 6 + 2);
    doc.setFontSize(10);
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.text(partes, margem, y);
    y += partes.length * 6 + 2;
  };

  const hoje = new Date().toLocaleDateString("pt-BR");
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("Relatório do consultório", margem, y);
  y += 8;
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Período: ${rotuloPeriodo(relatorio.inicio, relatorio.fim)}`, margem, y);
  y += 6;
  doc.text(`Gerado em ${hoje}`, margem, y);
  y += 10;

  const { consultorio, financeiro, receitaPorMes, pacientesEmRisco } =
    relatorio;

  titulo("Consultório");
  linha(`Consultas realizadas: ${consultorio.consultasRealizadas}`);
  linha(`Novos pacientes: ${consultorio.novosPacientes}`);
  linha(`Retornos: ${consultorio.retornos}`);
  linha(`Taxa de retorno: ${formatarTaxa(consultorio.taxaRetorno)}`);
  linha(`Taxa de ocupação: ${formatarTaxa(consultorio.taxaOcupacao)}`);
  linha(
    `Taxa de comparecimento: ${formatarTaxa(consultorio.taxaComparecimento)}`,
  );
  linha(`Faltas: ${consultorio.faltas}`);
  linha(`Cancelamentos: ${consultorio.cancelamentos}`);
  y += 4;

  titulo("Receita por mês");
  for (const item of receitaPorMes) {
    linha(`${item.mes}: ${formatarMoeda(item.receita)}`);
  }
  y += 4;

  titulo("Financeiro");
  linha(`Receita paga: ${formatarMoeda(financeiro.receitaPaga)}`);
  linha(
    `Ticket médio por consulta: ${financeiro.ticketMedioConsulta === null ? "—" : formatarMoeda(financeiro.ticketMedioConsulta)}`,
  );
  linha(
    `A receber: ${formatarMoeda(financeiro.aReceber)} (${financeiro.aReceberQuantidade} lançamentos)`,
  );
  linha(
    `Vencido: ${formatarMoeda(financeiro.vencido)} (${financeiro.vencidoQuantidade} lançamentos)`,
  );
  for (const item of financeiro.receitaPorFormaPagamento) {
    linha(
      `Receita via ${rotuloFormaPagamento(item.formaPagamento)}: ${formatarMoeda(item.total)}`,
    );
  }
  y += 4;

  titulo("Pacientes em risco");
  if (pacientesEmRisco.length === 0) {
    linha("Nenhum paciente em risco no momento.");
  }
  for (const paciente of pacientesEmRisco) {
    const ultima =
      paciente.ultimaConsulta === null
        ? "nunca atendido"
        : `última consulta em ${formatarDataBr(paciente.ultimaConsulta)} (${paciente.diasSemConsulta} dias atrás)`;
    linha(
      `${paciente.nome} — ${paciente.contato} — ${ultima}`,
    );
  }

  return doc.output("blob");
}
