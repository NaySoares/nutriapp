import type {
  MedicaoRelatorio,
  RelatorioPaciente,
} from "@salgaapp/shared";
import {
  ATENDIMENTOS_LABELS,
  SEX_LABELS,
  STATUS_AGENDAMENTO_LABELS,
  TIPOS_CONSULTA_LABELS,
} from "@salgaapp/shared";
import { Text } from "@react-pdf/renderer";
import type { PerfilConsultorio } from "../pdf-cabecalho";
import { formatarDataBr, rotuloPeriodo } from "../../app/app/relatorios/relatorios-utils";
import { formatarDataNascimento } from "../../utils/date";
import { estilosPdf } from "./estilos";
import {
  CartaoDados,
  PdfLayout,
  Secao,
  Tabela,
  TextoVazio,
  type LinhaTabela,
} from "./layout";

function rotuloFormulaGordura(
  formula: MedicaoRelatorio["formulaGordura"],
): string {
  if (formula === "faulkner") return "Faulkner";
  if (formula === "jackson_pollock_7") return "Jackson & Pollock 7 dobras";
  return "Jackson & Pollock 4 dobras";
}

function numero(valor: number): string {
  return valor.toLocaleString("pt-BR");
}

/** Linha de detalhe de uma medição: fórmula, massas e bioimpedância. */
function detalheMedicao(medicao: MedicaoRelatorio): string | null {
  const partes: string[] = [];
  if (medicao.percentualGordura !== null) {
    partes.push(
      `% gordura ${numero(medicao.percentualGordura)} (${rotuloFormulaGordura(medicao.formulaGordura)})`,
    );
  }
  if (medicao.massaMagraKg !== null) {
    partes.push(`massa magra ${numero(medicao.massaMagraKg)} kg`);
  }
  if (medicao.massaGordaKg !== null) {
    partes.push(`massa gorda ${numero(medicao.massaGordaKg)} kg`);
  }
  const bioimpedancia: string[] = [];
  if (medicao.aguaCorporalPct !== null) {
    bioimpedancia.push(`água ${numero(medicao.aguaCorporalPct)}%`);
  }
  if (medicao.gorduraVisceral !== null) {
    bioimpedancia.push(`gordura visceral ${numero(medicao.gorduraVisceral)}`);
  }
  if (medicao.massaMuscularKg !== null) {
    bioimpedancia.push(
      `massa muscular ${numero(medicao.massaMuscularKg)} kg`,
    );
  }
  if (bioimpedancia.length > 0) {
    partes.push(`bioimpedância: ${bioimpedancia.join(", ")}`);
  }
  return partes.length > 0 ? partes.join(" · ") : null;
}

type LinhaEvolucao = {
  indicador: string;
  primeira: string;
  ultima: string;
  variacao: string;
};

/** Uma linha da tabela de evolução (primeira → última medição). */
function linhaEvolucao(
  indicador: string,
  inicio: number | null,
  fim: number | null,
  unidade: string,
): LinhaEvolucao | null {
  if (inicio === null || fim === null) return null;
  const variacao = fim - inicio;
  const sinal = variacao > 0 ? "+" : "";
  const sufixo = unidade ? ` ${unidade}` : "";
  return {
    indicador,
    primeira: `${numero(inicio)}${sufixo}`,
    ultima: `${numero(fim)}${sufixo}`,
    variacao: `${sinal}${numero(variacao)}${sufixo}`,
  };
}

/**
 * Relatório do paciente no layout padrão dos PDFs: dados do paciente em
 * cartão, consultas e medições em tabelas e a evolução no período em
 * tabela de primeira → última medição.
 *
 * Planos alimentares não entram: o relatório da API
 * (`GET /reports/patients/:id`) não os inclui no contrato atual.
 */
export function DocumentoRelatorioPaciente({
  relatorio,
  perfil,
}: {
  relatorio: RelatorioPaciente;
  perfil: PerfilConsultorio;
}) {
  const hoje = new Date().toLocaleDateString("pt-BR");
  const { paciente, consultas, medicoes } = relatorio;

  const dadosPaciente: { rotulo: string; valor: string }[] = [
    { rotulo: "Nome", valor: paciente.nome },
    {
      rotulo: "Data de nascimento",
      valor: formatarDataNascimento(paciente.dataNascimento),
    },
    { rotulo: "Sexo", valor: SEX_LABELS[paciente.sexo] },
    { rotulo: "Contato", valor: paciente.contato },
  ];
  if (paciente.email) {
    dadosPaciente.push({ rotulo: "E-mail", valor: paciente.email });
  }
  if (paciente.telefone) {
    dadosPaciente.push({ rotulo: "Telefone", valor: paciente.telefone });
  }

  const linhasConsultas: LinhaTabela[] = consultas.map((consulta) => ({
    celulas: [
      formatarDataBr(consulta.data),
      consulta.horario,
      TIPOS_CONSULTA_LABELS[consulta.tipoConsulta],
      ATENDIMENTOS_LABELS[consulta.atendimento],
      STATUS_AGENDAMENTO_LABELS[consulta.status],
    ],
  }));

  const linhasMedicoes: LinhaTabela[] = medicoes.map((medicao) => ({
    celulas: [
      formatarDataBr(medicao.data),
      `${numero(medicao.pesoKg)} kg`,
      `${numero(medicao.alturaCm)} cm`,
      numero(medicao.imc),
      medicao.percentualGordura !== null
        ? `${numero(medicao.percentualGordura)}%`
        : "—",
      medicao.rcq !== null ? numero(medicao.rcq) : "—",
      `${numero(medicao.tmbKcal)} kcal`,
      `${numero(medicao.getKcal)} kcal`,
    ],
    detalhe: detalheMedicao(medicao),
  }));

  const primeira = medicoes[0];
  const ultima = medicoes[medicoes.length - 1];
  const linhasEvolucao: LinhaEvolucao[] = [];
  if (primeira && ultima) {
    const candidatos = [
      linhaEvolucao("Peso", primeira.pesoKg, ultima.pesoKg, "kg"),
      linhaEvolucao("IMC", primeira.imc, ultima.imc, ""),
      linhaEvolucao(
        "% de gordura",
        primeira.percentualGordura,
        ultima.percentualGordura,
        "%",
      ),
      linhaEvolucao("RCQ", primeira.rcq, ultima.rcq, ""),
      linhaEvolucao(
        "Massa magra",
        primeira.massaMagraKg,
        ultima.massaMagraKg,
        "kg",
      ),
      linhaEvolucao(
        "Massa gorda",
        primeira.massaGordaKg,
        ultima.massaGordaKg,
        "kg",
      ),
    ];
    for (const linha of candidatos) {
      if (linha) linhasEvolucao.push(linha);
    }
  }

  return (
    <PdfLayout
      titulo="Relatório do paciente"
      perfil={perfil}
      geradoEm={hoje}
    >
      <Text style={estilosPdf.meta}>
        {`Período: ${rotuloPeriodo(relatorio.inicio, relatorio.fim)}`}
      </Text>
      {/* Data de geração só no rodapé (sem duplicar no topo). */}

      <Secao titulo="Paciente">
        <CartaoDados itens={dadosPaciente} />
      </Secao>

      <Secao titulo="Consultas no período">
        {consultas.length === 0 ? (
          <TextoVazio>Nenhuma consulta no período.</TextoVazio>
        ) : (
          <Tabela
            colunas={[
              { titulo: "Data", flex: 1.1 },
              { titulo: "Horário", flex: 0.8, alinhamento: "centro" },
              { titulo: "Tipo", flex: 1.7 },
              { titulo: "Atendimento", flex: 1.1 },
              { titulo: "Status", flex: 1.1 },
            ]}
            linhas={linhasConsultas}
          />
        )}
      </Secao>

      <Secao titulo="Medições">
        {medicoes.length === 0 ? (
          <TextoVazio>Nenhuma medição registrada no período.</TextoVazio>
        ) : (
          <Tabela
            colunas={[
              { titulo: "Data", flex: 1.1 },
              { titulo: "Peso", flex: 0.9, alinhamento: "direita" },
              { titulo: "Altura", flex: 0.9, alinhamento: "direita" },
              { titulo: "IMC", flex: 0.7, alinhamento: "direita" },
              { titulo: "% gordura", flex: 0.9, alinhamento: "direita" },
              { titulo: "RCQ", flex: 0.7, alinhamento: "direita" },
              { titulo: "TMB", flex: 1, alinhamento: "direita" },
              { titulo: "GET", flex: 1, alinhamento: "direita" },
            ]}
            linhas={linhasMedicoes}
          />
        )}
      </Secao>

      <Secao titulo="Evolução no período">
        {medicoes.length < 2 ? (
          <TextoVazio>
            Ao menos duas medições no período para calcular a evolução.
          </TextoVazio>
        ) : linhasEvolucao.length === 0 ? (
          <TextoVazio>
            Sem valores comparáveis entre a primeira e a última medição.
          </TextoVazio>
        ) : (
          <>
            <Tabela
              colunas={[
                { titulo: "Indicador", flex: 1.6 },
                { titulo: "Primeira", flex: 1.2, alinhamento: "direita" },
                { titulo: "Última", flex: 1.2, alinhamento: "direita" },
                { titulo: "Variação", flex: 1.4, alinhamento: "direita" },
              ]}
              linhas={linhasEvolucao.map((linha) => ({
                celulas: [
                  linha.indicador,
                  linha.primeira,
                  linha.ultima,
                  linha.variacao,
                ],
              }))}
            />
            {primeira && ultima ? (
              <Text style={estilosPdf.nota}>
                {`Primeira medição em ${formatarDataBr(primeira.data)}; última em ${formatarDataBr(ultima.data)}.`}
              </Text>
            ) : null}
          </>
        )}
      </Secao>
    </PdfLayout>
  );
}
