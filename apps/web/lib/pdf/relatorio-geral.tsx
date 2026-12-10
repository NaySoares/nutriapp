import type { VisaoGeralRelatorio } from "@salgaapp/shared";
import { Text } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import {
  formatarDataBr,
  formatarMoeda,
  formatarTaxa,
  rotuloFormaPagamento,
  rotuloPeriodo,
} from "../../app/app/relatorios/relatorios-utils";
import { estilosPdf } from "./estilos";
import {
  CartaoDados,
  PdfLayout,
  Secao,
  Tabela,
  TextoVazio,
  type LinhaTabela,
} from "./layout";

/** "última consulta em 05/11/2026 (34 dias atrás)" ou "nunca atendido". */
function textoUltimaConsulta(paciente: {
  ultimaConsulta: string | null;
  diasSemConsulta: number | null;
}): string {
  if (paciente.ultimaConsulta === null) return "nunca atendido";
  return `última consulta em ${formatarDataBr(paciente.ultimaConsulta)} (${paciente.diasSemConsulta} dias atrás)`;
}

/**
 * Relatório da visão geral no layout padrão dos PDFs: consultório em
 * cartão, receita por mês e por forma de pagamento em tabelas,
 * financeiro em cartão e pacientes em risco em tabela. O conteúdo é o
 * mesmo do gerador antigo em jsPDF — só a apresentação mudou.
 */
export function DocumentoRelatorioGeral({
  relatorio,
  perfil,
}: {
  relatorio: VisaoGeralRelatorio;
  perfil: PerfilConsultorio;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const { consultorio, financeiro, receitaPorMes, pacientesEmRisco } =
    relatorio;

  return (
    <PdfLayout
      titulo="Relatório do consultório"
      perfil={perfil}
      geradoEm={hoje}
    >
      <Text style={estilosPdf.meta}>
        {`Período: ${rotuloPeriodo(relatorio.inicio, relatorio.fim)}`}
      </Text>
      <Text style={estilosPdf.meta}>{`Gerado em ${hoje}`}</Text>

      <Secao titulo="Consultório">
        <CartaoDados
          itens={[
            {
              rotulo: "Consultas realizadas",
              valor: String(consultorio.consultasRealizadas),
            },
            {
              rotulo: "Novos pacientes",
              valor: String(consultorio.novosPacientes),
            },
            { rotulo: "Retornos", valor: String(consultorio.retornos) },
            {
              rotulo: "Taxa de retorno",
              valor: formatarTaxa(consultorio.taxaRetorno),
            },
            {
              rotulo: "Taxa de ocupação",
              valor: formatarTaxa(consultorio.taxaOcupacao),
            },
            {
              rotulo: "Taxa de comparecimento",
              valor: formatarTaxa(consultorio.taxaComparecimento),
            },
            { rotulo: "Faltas", valor: String(consultorio.faltas) },
            {
              rotulo: "Cancelamentos",
              valor: String(consultorio.cancelamentos),
            },
          ]}
        />
      </Secao>

      <Secao titulo="Receita por mês">
        {receitaPorMes.length === 0 ? (
          <TextoVazio>Sem receita no período.</TextoVazio>
        ) : (
          <Tabela
            colunas={[
              { titulo: "Mês", flex: 1.5 },
              { titulo: "Receita", flex: 1 },
            ]}
            linhas={receitaPorMes.map((item) => ({
              celulas: [item.mes, formatarMoeda(item.receita)],
            }))}
          />
        )}
      </Secao>

      <Secao titulo="Financeiro">
        <CartaoDados
          itens={[
            {
              rotulo: "Receita paga",
              valor: formatarMoeda(financeiro.receitaPaga),
            },
            {
              rotulo: "Ticket médio por consulta",
              valor:
                financeiro.ticketMedioConsulta === null
                  ? "—"
                  : formatarMoeda(financeiro.ticketMedioConsulta),
            },
            {
              rotulo: "A receber",
              valor: `${formatarMoeda(financeiro.aReceber)} (${financeiro.aReceberQuantidade} ${financeiro.aReceberQuantidade === 1 ? "lançamento" : "lançamentos"})`,
            },
            {
              rotulo: "Vencido",
              valor: `${formatarMoeda(financeiro.vencido)} (${financeiro.vencidoQuantidade} ${financeiro.vencidoQuantidade === 1 ? "lançamento" : "lançamentos"})`,
            },
          ]}
        />
      </Secao>

      <Secao titulo="Receita por forma de pagamento">
        {financeiro.receitaPorFormaPagamento.length === 0 ? (
          <TextoVazio>Sem receita por forma de pagamento no período.</TextoVazio>
        ) : (
          <Tabela
            colunas={[
              { titulo: "Forma de pagamento", flex: 1.5 },
              { titulo: "Total", flex: 1 },
            ]}
            linhas={financeiro.receitaPorFormaPagamento.map((item) => ({
              celulas: [
                rotuloFormaPagamento(item.formaPagamento),
                formatarMoeda(item.total),
              ],
            }))}
          />
        )}
      </Secao>

      <Secao titulo="Pacientes em risco">
        {pacientesEmRisco.length === 0 ? (
          <TextoVazio>Nenhum paciente em risco no momento.</TextoVazio>
        ) : (
          <Tabela
            colunas={[
              { titulo: "Paciente", flex: 1.6 },
              { titulo: "Contato", flex: 1.6 },
              { titulo: "Última consulta", flex: 2 },
            ]}
            linhas={pacientesEmRisco.map(
              (paciente): LinhaTabela => ({
                celulas: [
                  paciente.nome,
                  paciente.contato,
                  textoUltimaConsulta(paciente),
                ],
              }),
            )}
          />
        )}
      </Secao>
    </PdfLayout>
  );
}
