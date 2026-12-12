import type { AdminRelatorioPlataformaResponse } from '@salgaapp/shared';

type Relatorio = AdminRelatorioPlataformaResponse['relatorio'];

function linhaCsv(celulas: (string | number)[]): string {
  return celulas
    .map((celula) => `"${String(celula).replaceAll('"', '""')}"`)
    .join(';');
}

const STATUS_LABELS: Record<string, string> = {
  sem_plano: 'Sem plano ativo',
  ativa: 'Ativa',
  inadimplente: 'Inadimplente',
  cancelada: 'Cancelada',
  teste: 'Em teste',
  vip: 'VIP',
};

/** CSV da tabela por nutricionista (mesmo formato dos relatórios). */
export function construirCsvPorNutricionista(relatorio: Relatorio): string {
  const linhas: (string | number)[][] = [
    ['Relatório da plataforma', `${relatorio.inicio} a ${relatorio.fim}`],
    [],
    ['Plataforma', 'Valor'],
    ['Nutricionistas', relatorio.nutricionistas.total],
    ['Nutricionistas ativos', relatorio.nutricionistas.ativos],
    ['Novos nutricionistas no período', relatorio.nutricionistas.novosNoPeriodo],
    ['Pacientes', relatorio.pacientes.total],
    ['Pacientes ativos', relatorio.pacientes.ativos],
    ['Novos pacientes no período', relatorio.pacientes.novosNoPeriodo],
    ['Consultas concluídas', relatorio.atendimentos.concluidos],
    ['Faltas', relatorio.atendimentos.faltas],
    ['Cancelamentos', relatorio.atendimentos.cancelamentos],
    ['Medições registradas', relatorio.medicoes.total],
    ['Pacientes com medição', relatorio.medicoes.pacientesComMedicao],
    ['Planos alimentares', relatorio.planos.total],
    ['Planos criados no período', relatorio.planos.criadosNoPeriodo],
    ['Modelos de plano', relatorio.planos.modelos],
    ['Receita de assinaturas (R$)', relatorio.assinaturas.receitaRecebida],
    ['A receber de assinaturas (R$)', relatorio.assinaturas.aReceber],
    ['Vencido de assinaturas (R$)', relatorio.assinaturas.vencido],
    [],
    [
      'Nutricionista',
      'E-mail',
      'Plano',
      'Pacientes ativos',
      'Consultas concluídas',
      'Faltas',
      'Planos',
      'Medições',
      'Receita recebida (R$)',
    ],
    ...relatorio.porNutricionista.map((item) => [
      item.nome,
      item.email,
      STATUS_LABELS[item.statusPagamento] ?? item.statusPagamento,
      item.pacientesAtivos,
      item.consultasConcluidas,
      item.faltas,
      item.planos,
      item.medicoes,
      item.receitaRecebida,
    ]),
  ];

  return (
    '\uFEFF' +
    linhas.map((linha) => (linha.length === 0 ? '' : linhaCsv(linha))).join('\n')
  );
}

export function nomeArquivoCsvAdmin(relatorio: Relatorio): string {
  return `relatorio-plataforma-${relatorio.inicio}_a_${relatorio.fim}.csv`;
}
