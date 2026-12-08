import type { RelatorioPaciente } from "@salgaapp/shared";
import {
  ATENDIMENTOS_LABELS,
  SEX_LABELS,
  STATUS_AGENDAMENTO_LABELS,
  TIPOS_CONSULTA_LABELS,
} from "@salgaapp/shared";
import {
  cabecalhoConsultorio,
  type PerfilConsultorio,
} from "../../../lib/pdf-cabecalho";
import { formatarDataBr, rotuloPeriodo } from "./relatorios-utils";

const MARGEM = 20;
const LARGURA_UTIL = 210 - MARGEM * 2;

/**
 * Gera o PDF do relatório de um paciente no cliente (o web é export
 * estático, sem servidor para gerar documentos). Usa jspdf via import
 * dinâmico para não pesar o bundle inicial da página, e o cabeçalho do
 * consultório compartilhado com os recibos e extratos.
 *
 * O relatório inclui só o que existe em forma real: dados do paciente,
 * consultas do período e medições registradas (quando houver). Planos
 * alimentares não entram — não há API de planos.
 */
export async function gerarRelatorioPacientePdf(
  relatorio: RelatorioPaciente,
  perfil: PerfilConsultorio,
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF();
  const margem = MARGEM;
  const largura = LARGURA_UTIL;
  let y = cabecalhoConsultorio(doc, perfil, "Relatório do paciente");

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
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Período: ${rotuloPeriodo(relatorio.inicio, relatorio.fim)}`,
    margem,
    y,
  );
  y += 6;
  doc.text(`Gerado em ${hoje}`, margem, y);
  y += 10;

  const { paciente, consultas, medicoes } = relatorio;

  titulo("Paciente");
  linha(`Nome: ${paciente.nome}`);
  linha(`Data de nascimento: ${paciente.dataNascimento}`);
  linha(`Sexo: ${SEX_LABELS[paciente.sexo]}`);
  linha(`Contato: ${paciente.contato}`);
  if (paciente.email) linha(`E-mail: ${paciente.email}`);
  if (paciente.telefone) linha(`Telefone: ${paciente.telefone}`);
  y += 4;

  titulo("Consultas no período");
  if (consultas.length === 0) {
    linha("Nenhuma consulta no período.");
  }
  for (const consulta of consultas) {
    linha(
      `${formatarDataBr(consulta.data)} ${consulta.horario} — ${TIPOS_CONSULTA_LABELS[consulta.tipoConsulta]} — ${ATENDIMENTOS_LABELS[consulta.atendimento]} — ${STATUS_AGENDAMENTO_LABELS[consulta.status]}`,
    );
  }
  y += 4;

  titulo("Medições");
  if (medicoes.length === 0) {
    linha("Nenhuma medição registrada no período.");
  }
  for (const medicao of medicoes) {
    linha(
      `${formatarDataBr(medicao.data)} — ${medicao.pesoKg.toLocaleString("pt-BR")} kg — ${medicao.alturaCm.toLocaleString("pt-BR")} cm — IMC ${medicao.imc.toLocaleString("pt-BR")} — TMB ${medicao.tmbKcal.toLocaleString("pt-BR")} kcal — GET ${medicao.getKcal.toLocaleString("pt-BR")} kcal`,
    );
  }

  doc.setFontSize(9);
  doc.setTextColor(130, 130, 130);
  doc.text(`Relatório gerado pelo SalgaApp em ${hoje}.`, margem, 297 - 15);

  return doc.output("blob");
}
