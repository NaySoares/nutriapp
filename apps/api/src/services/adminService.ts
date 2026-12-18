import {
  PLANOS_ASSINATURA,
  nomeComPrefixo,
  statusAssinaturaEfetivo,
  type AdminContaApagada,
  type AdminContaInativa,
  type AdminFinanceiroQuery,
  type AdminFinanceiroResponse,
  type AdminMetricasResponse,
  type AdminRelatorioPlataformaQuery,
  type AdminRelatorioPlataformaResponse,
  type AdminUsuario,
  type AdminUsuariosQuery,
  type AtualizarPapelInput,
  type BloquearUsuarioInput,
  type CancelarAssinaturaInput,
  type ConcederVipInput,
  type DesbloquearUsuarioInput,
  type EmailBroadcast,
  type EmailBroadcastCreateInput,
  type EmailBroadcastListResponse,
  type RevogarVipInput,
  type SenhaPadraoUpdate,
  type StatusAssinatura,
  type StatusCobrancaAssinatura,
} from "@salgaapp/shared";
import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { sendSimpleEmail, type SimpleEmail } from "../email.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type {
  AdminUserRow,
  NutritionistRepository,
} from "../repositories/nutritionistRepository.js";
import type { SubscriptionRepository, SubscriptionRow } from "../repositories/subscriptionRepository.js";
import type { ChargeRepository, ChargeRow } from "../repositories/chargeRepository.js";
import type {
  AdminPlatformRepository,
  PlataformaAgendamentoRow,
  PlataformaMedicaoRow,
  PlataformaPacienteRow,
  PlataformaPlanoRow,
} from "../repositories/adminPlatformRepository.js";
import type { SystemSettingsRepository } from "../repositories/systemSettingsRepository.js";
import type { EmailBroadcastRepository } from "../repositories/emailBroadcastRepository.js";
import type { AuditRecorder } from "./auditService.js";
import type { AsaasGateway } from "./asaasGateway.js";
import type { SubscriptionEmailService } from "./subscriptionEmailService.js";

export type AdminServiceResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason:
        | "UNAUTHORIZED"
        | "FORBIDDEN"
        | "NOT_FOUND"
        | "INVALID_INPUT"
        | "GATEWAY_ERRO";
      mensagem?: string;
    };

type AdminServiceDependencies = {
  sessions: SessionRepository;
  nutritionists: NutritionistRepository;
  subscriptions: SubscriptionRepository;
  cobrancas: ChargeRepository;
  plataforma: AdminPlatformRepository;
  configuracoesSistema: SystemSettingsRepository;
  broadcastsEmail: EmailBroadcastRepository;
  audit: AuditRecorder;
  /** Envio de e-mail injetável (testes usam um fake; produção usa o SES). */
  enviarEmail?: (email: SimpleEmail) => Promise<void>;
  /**
   * Gateway de pagamento: cancelar a assinatura e conceder VIP sobre
   * uma assinatura paga cancelam antes a assinatura no Asaas, para
   * a cobrança não continuar depois da ação do admin. Opcional por
   * compatibilidade com testes antigos; sem ele (ou sem chave), a
   * ação é só local e a auditoria registra esse porém.
   */
  gateway?: Pick<AsaasGateway, "configured" | "cancelSubscription">;
  /** E-mail de cancelamento/revogação de VIP ao usuário (opcional). */
  emailsAssinatura?: Pick<
    SubscriptionEmailService,
    "notificarAssinaturaCancelada"
  >;
};

/** SES configurado para envio: remetente + região (mesma regra do
 * `emailStatus`). */
function sesConfigurado(): boolean {
  return Boolean(
    process.env.SES_FROM &&
      (process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION)
  );
}

function planoPorId(planoId: string | null) {
  if (!planoId) return undefined;
  return PLANOS_ASSINATURA.find((plano) => plano.id === planoId);
}

/**
 * Nome de exibição nas respostas do admin (listas, métricas, persona):
 * prefixo Dr./Dra. composto na API, porque esses payloads são só de
 * exibição. Busca e ordenação continuam pelo nome puro (repositório e
 * sorts sobre `row.nome` antes do map). O perfil do próprio usuário
 * (GET /me, login) leva `prefixoNome` explícito — ver docs/decisoes.md.
 */
function nomeExibicao(row: Pick<AdminUserRow, "nome" | "prefixoNome">): string {
  return nomeComPrefixo(row.nome, row.prefixoNome);
}

function toAdminUsuario(row: AdminUserRow): AdminUsuario {
  const plano = planoPorId(row.assinatura?.planoId ?? null);
  return {
    id: row.id,
    nome: nomeExibicao(row),
    email: row.email,
    crn: row.crn,
    papel: row.papel,
    criadoEm: row.criadoEm.toISOString(),
    planoId: plano ? plano.id : null,
    planoNome: plano ? plano.nome : null,
    statusPagamento: statusEfetivoDaLinha(row),
    bloqueado: row.bloqueadoEm !== null,
    bloqueioMotivo: row.bloqueioMotivo,
    cancelamentoMotivo: row.assinatura?.cancelamentoMotivo ?? null,
    deveTrocarSenha: row.deveTrocarSenhaEm !== null,
  };
}

/**
 * Status de pagamento efetivo de um usuário: um teste expirado conta
 * como `sem_plano` (ver `statusAssinaturaEfetivo` em shared); sem
 * assinatura, também `sem_plano`.
 */
function statusEfetivoDaLinha(
  row: AdminUserRow,
  agora = new Date(),
): StatusAssinatura {
  if (!row.assinatura) return "sem_plano";
  return statusAssinaturaEfetivo(
    row.assinatura.status,
    row.assinatura.trialFimEm,
    agora,
  );
}

/** Dias inteiros entre uma data passada e agora (0 = hoje). */
export function diasDesde(data: Date, agora = new Date()): number {
  return Math.max(
    0,
    Math.floor((agora.getTime() - data.getTime()) / 86_400_000),
  );
}

/** Limite da lista de inativas: sem login há pelo menos 10 dias. */
export const DIAS_INATIVIDADE = 10;

function rotuloPapel(papel: "NUTRICIONISTA" | "ADMINISTRADOR"): string {
  return papel === "ADMINISTRADOR" ? "Administrador" : "Nutricionista";
}

/**
 * Agrega as métricas da área de admin a partir de todos os usuários com
 * assinatura. "Ativo" é quem tem assinatura ativa, VIP ou em teste
 * (teste expirado não conta); "novo no mês" usa o mês corrente em UTC;
 * cancelamentos recentes são os 5 com atualização mais recente.
 */
export function calcularMetricasAdmin(
  rows: AdminUserRow[],
  agora = new Date()
): AdminMetricasResponse["metricas"] {
  const inicioMes = new Date(
    Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1)
  );

  const porStatus = (
    ["sem_plano", "ativa", "inadimplente", "cancelada", "teste", "vip"] as const
  ).map((status) => ({
    status,
    total: rows.filter((row) => statusEfetivoDaLinha(row, agora) === status)
      .length,
  }));

  return {
    totalUsuarios: rows.length,
    usuariosAtivos: rows.filter((row) => {
      const status = statusEfetivoDaLinha(row, agora);
      return status === "ativa" || status === "teste" || status === "vip";
    }).length,
    novosNoMes: rows.filter((row) => row.criadoEm >= inicioMes).length,
    inadimplentes: {
      total: rows.filter((row) => row.assinatura?.status === "inadimplente")
        .length,
      usuarios: rows
        .filter((row) => row.assinatura?.status === "inadimplente")
        .map((row) => ({
          id: row.id,
          nome: nomeExibicao(row),
          email: row.email,
          planoNome: planoPorId(row.assinatura?.planoId ?? null)?.nome ?? null,
          renovacaoEm: row.assinatura?.currentPeriodEnd
            ? row.assinatura.currentPeriodEnd.toISOString()
            : null,
        })),
    },
    porPlano: PLANOS_ASSINATURA.map((plano) => ({
      planoId: plano.id,
      planoNome: plano.nome,
      total: rows.filter((row) => row.assinatura?.planoId === plano.id).length,
    })),
    porStatus,
    canceladosRecentes: rows
      .filter((row) => row.assinatura?.status === "cancelada")
      .sort(
        (a, b) => b.atualizadoEm.getTime() - a.atualizadoEm.getTime()
      )
      .slice(0, 5)
      .map((row) => ({
        id: row.id,
        nome: nomeExibicao(row),
        email: row.email,
        planoNome: planoPorId(row.assinatura?.planoId ?? null)?.nome ?? null,
        atualizadoEm: row.atualizadoEm.toISOString(),
      })),
  };
}

/** Mês corrente em UTC (AAAA-MM). O admin não tem fuso de Settings: o
 * financeiro e os relatórios do admin usam UTC, como as métricas
 * (`calcularMetricasAdmin`); o financeiro do nutricionista usa o fuso
 * dele (ver docs/decisoes.md). */
export function mesCorrenteUtc(agora = new Date()): string {
  return agora.toISOString().slice(0, 7);
}

/** Primeiro e último dia de um mês (AAAA-MM-DD). */
export function mesInicioFim(mes: string): { inicio: string; fim: string } {
  const partes = mes.split("-");
  const ano = Number(partes[0]);
  const mesNumero = Number(partes[1]);
  const ultimoDia = new Date(Date.UTC(ano, mesNumero, 0)).getUTCDate();
  return {
    inicio: `${mes}-01`,
    fim: `${mes}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

/** Os 12 meses até `mes` (inclusive), do mais antigo ao mais recente. */
export function ultimos12Meses(mes: string): string[] {
  const partes = mes.split("-");
  const ano = Number(partes[0]);
  const mesNumero = Number(partes[1]);
  const lista: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const data = new Date(Date.UTC(ano, mesNumero - 1 - i, 1));
    lista.push(data.toISOString().slice(0, 7));
  }
  return lista;
}

/**
 * Status efetivo de uma cobrança: pendente com vencimento passado é
 * "vencida" — derivado na leitura, nunca gravado (mesma regra do
 * "vencido" dos lançamentos do financeiro, ver docs/decisoes.md). O
 * webhook grava "vencida" quando o gateway avisa (OVERDUE); a
 * derivação cobre a cobrança que venceu sem evento do gateway.
 */
export function statusCobrancaEfetivo(
  status: StatusCobrancaAssinatura,
  vencimento: Date,
  hoje: string
): StatusCobrancaAssinatura {
  if (
    status === "pendente" &&
    vencimento.toISOString().slice(0, 10) < hoje
  ) {
    return "vencida";
  }
  return status;
}

/** Data que conta o recebimento: o pagamento, ou o vencimento sem ele. */
function dataRecebida(cobranca: ChargeRow): string {
  return (cobranca.pagoEm ?? cobranca.vencimento)
    .toISOString()
    .slice(0, 10);
}

function dentroDoMes(data: string, mes: string): boolean {
  return data.startsWith(mes);
}

function dentroDoPeriodo(data: string, inicio: string, fim: string): boolean {
  return data >= inicio && data <= fim;
}

/** Dias entre hoje (AAAA-MM-DD) e uma data futura (0 = termina hoje). */
function diasRestantes(fim: Date, hoje: string): number {
  const fimMs = new Date(
    `${fim.toISOString().slice(0, 10)}T00:00:00.000Z`
  ).getTime();
  const hojeMs = new Date(`${hoje}T00:00:00.000Z`).getTime();
  return Math.round((fimMs - hojeMs) / 86_400_000);
}

function valorPlanoMensal(planoId: string): number {
  return (
    PLANOS_ASSINATURA.find((plano) => plano.id === planoId)?.valorMensal ?? 0
  );
}

export type FinanceiroAdminInput = {
  usuarios: AdminUserRow[];
  assinaturas: SubscriptionRow[];
  cobrancas: ChargeRow[];
};

/**
 * Agrega o financeiro da plataforma a partir das assinaturas e
 * cobranças de todos os nutricionistas. "Recebido no mês" conta a
 * cobrança paga pela data do pagamento; "a receber" são as pendentes
 * com vencimento no mês; "vencido" é o total efetivamente vencido
 * (qualquer vencimento); a receita mensal recorrente é a estimativa
 * das assinaturas pagas ativas × valor do plano (testes e VIPs não
 * pagam). Lançamentos financeiros de consultório não entram aqui.
 */
export type FinanceiroAdminFiltrosCobrancas = Pick<
  AdminFinanceiroQuery,
  "cobrancaStatus" | "busca"
>;

/** Busca sem acento/caixa, para casar nome e e-mail do nutricionista. */
function normalizarBusca(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function calcularFinanceiroAdmin(
  input: FinanceiroAdminInput,
  mes: string,
  agora = new Date(),
  filtros: FinanceiroAdminFiltrosCobrancas = {}
): AdminFinanceiroResponse["financeiro"] {
  const hoje = agora.toISOString().slice(0, 10);
  const usuarioPorId = new Map(input.usuarios.map((row) => [row.id, row]));
  const assinaturaPorUsuario = new Map(
    input.assinaturas.map((row) => [row.nutricionistaId, row])
  );
  const nutricionistaPorAssinatura = new Map(
    input.assinaturas.map((row) => [row.id, row.nutricionistaId])
  );

  const cobrancas = input.cobrancas.map((row) => ({
    ...row,
    statusEfetivo: statusCobrancaEfetivo(row.status, row.vencimento, hoje),
  }));

  const recebidasNoMes = cobrancas.filter(
    (row) => row.status === "paga" && dentroDoMes(dataRecebida(row), mes)
  );
  const aReceberNoMes = cobrancas.filter(
    (row) =>
      row.statusEfetivo === "pendente" &&
      dentroDoMes(row.vencimento.toISOString().slice(0, 10), mes)
  );
  const vencidas = cobrancas.filter(
    (row) => row.statusEfetivo === "vencida"
  );

  // Contagens e listas são de nutricionistas: administradores não são
  // clientes da plataforma e inflariam "sem plano" com a própria conta.
  const nutricionistas = input.usuarios.filter(
    (row) => row.papel === "NUTRICIONISTA"
  );

  const porStatus = (
    ["sem_plano", "ativa", "inadimplente", "cancelada", "teste", "vip"] as const
  ).map((status) => ({
    status,
    total: nutricionistas.filter(
      (row) => statusEfetivoDaLinha(row, agora) === status
    ).length,
  }));

  const testesExpirando = nutricionistas
    .filter((row) => statusEfetivoDaLinha(row, agora) === "teste")
    .map((row) => ({ usuario: row, assinatura: row.assinatura }))
    .filter(
      (item): item is { usuario: AdminUserRow; assinatura: NonNullable<AdminUserRow["assinatura"]> } =>
        item.assinatura?.trialFimEm !== null &&
        item.assinatura?.trialFimEm !== undefined
    )
    .map((item) => ({
      id: item.usuario.id,
      nome: nomeExibicao(item.usuario),
      email: item.usuario.email,
      trialFimEm: item.assinatura.trialFimEm as Date,
      diasRestantes: diasRestantes(
        item.assinatura.trialFimEm as Date,
        hoje
      ),
    }))
    .filter((item) => item.diasRestantes >= 0 && item.diasRestantes <= 7)
    .sort((a, b) => a.diasRestantes - b.diasRestantes)
    .map((item) => ({
      ...item,
      trialFimEm: item.trialFimEm.toISOString(),
    }));

  const vips = nutricionistas
    .filter((row) => statusEfetivoDaLinha(row, agora) === "vip")
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .map((row) => {
      const assinatura = assinaturaPorUsuario.get(row.id);
      return {
        id: row.id,
        nome: nomeExibicao(row),
        email: row.email,
        concedidoEm: (assinatura?.atualizadoEm ?? row.criadoEm).toISOString(),
      };
    });

  const cobrancasPorUsuario = new Map<string, typeof cobrancas>();
  for (const row of cobrancas) {
    const nutricionistaId = nutricionistaPorAssinatura.get(row.assinaturaId);
    if (!nutricionistaId) continue;
    const lista = cobrancasPorUsuario.get(nutricionistaId) ?? [];
    lista.push(row);
    cobrancasPorUsuario.set(nutricionistaId, lista);
  }

  // Inadimplente é quem o gateway marcou assim OU quem tem cobrança
  // vencida registrada: enquanto o webhook não roda (só no deploy), um
  // dos dois lados pode existir sem o outro, e nenhum pode sumir da
  // lista. Sem cobrança vencida registrada, o vencimento é null — a
  // tela diz isso em vez de mostrar uma data inventada.
  const inadimplentes = nutricionistas
    .map((row) => {
      const vencidasDoUsuario = (cobrancasPorUsuario.get(row.id) ?? [])
        .filter((cobranca) => cobranca.statusEfetivo === "vencida")
        .sort((a, b) => a.vencimento.getTime() - b.vencimento.getTime());
      return {
        id: row.id,
        nome: nomeExibicao(row),
        email: row.email,
        valorVencido: vencidasDoUsuario.reduce(
          (total, cobranca) => total + cobranca.valor,
          0
        ),
        vencimentoMaisAntigo:
          vencidasDoUsuario[0]?.vencimento.toISOString().slice(0, 10) ?? null,
        marcadoInadimplente: row.assinatura?.status === "inadimplente",
      };
    })
    .filter((item) => item.marcadoInadimplente || item.valorVencido > 0)
    .sort((a, b) =>
      (a.vencimentoMaisAntigo ?? "9999-12-31").localeCompare(
        b.vencimentoMaisAntigo ?? "9999-12-31"
      )
    )
    .map((item) => ({
      id: item.id,
      nome: item.nome,
      email: item.email,
      valorVencido: item.valorVencido,
      vencimentoMaisAntigo: item.vencimentoMaisAntigo,
    }));

  const porNutricionista = nutricionistas
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .map((row) => {
      const lista = cobrancasPorUsuario.get(row.id) ?? [];
      const recebidoNoMes = lista
        .filter(
          (cobranca) =>
            cobranca.status === "paga" &&
            dentroDoMes(dataRecebida(cobranca), mes)
        )
        .reduce((total, cobranca) => total + cobranca.valor, 0);
      const aReceber = lista
        .filter(
          (cobranca) =>
            cobranca.statusEfetivo === "pendente" &&
            dentroDoMes(cobranca.vencimento.toISOString().slice(0, 10), mes)
        )
        .reduce((total, cobranca) => total + cobranca.valor, 0);
      const vencido = lista
        .filter((cobranca) => cobranca.statusEfetivo === "vencida")
        .reduce((total, cobranca) => total + cobranca.valor, 0);
      const proxima = lista
        .filter(
          (cobranca) =>
            cobranca.statusEfetivo === "pendente" &&
            cobranca.vencimento.toISOString().slice(0, 10) >= hoje
        )
        .sort((a, b) => a.vencimento.getTime() - b.vencimento.getTime())[0];
      return {
        id: row.id,
        nome: nomeExibicao(row),
        email: row.email,
        statusPagamento: statusEfetivoDaLinha(row, agora),
        recebidoNoMes,
        aReceber,
        vencido,
        proximaCobranca: proxima
          ? {
              vencimento: proxima.vencimento.toISOString().slice(0, 10),
              valor: proxima.valor,
              formaPagamento: proxima.formaPagamento,
            }
          : null,
      };
    });

  const cobrancasConhecidas = cobrancas.filter((row) =>
    nutricionistaPorAssinatura.has(row.assinaturaId)
  );
  const buscaNormalizada = filtros.busca
    ? normalizarBusca(filtros.busca)
    : null;
  const cobrancasFiltradas = cobrancasConhecidas
    .filter(
      (row) =>
        filtros.cobrancaStatus === undefined ||
        row.statusEfetivo === filtros.cobrancaStatus
    )
    .filter((row) => {
      if (!buscaNormalizada) return true;
      const dono = usuarioPorId.get(
        nutricionistaPorAssinatura.get(row.assinaturaId) as string
      );
      if (!dono) return false;
      return (
        normalizarBusca(dono.nome).includes(buscaNormalizada) ||
        normalizarBusca(dono.email).includes(buscaNormalizada)
      );
    })
    .sort((a, b) => b.vencimento.getTime() - a.vencimento.getTime());
  const filtrandoCobrancas =
    filtros.cobrancaStatus !== undefined || buscaNormalizada !== null;
  const cobrancasRecentes = cobrancasFiltradas
    .slice(0, filtrandoCobrancas ? 50 : 10)
    .map((row) => {
      const nutricionistaId = nutricionistaPorAssinatura.get(
        row.assinaturaId
      ) as string;
      const dono = usuarioPorId.get(nutricionistaId);
      return {
        id: row.id,
        nutricionistaId,
        nutricionistaNome: dono ? nomeExibicao(dono) : "",
        nutricionistaEmail: dono?.email ?? "",
        valor: row.valor,
        vencimento: row.vencimento.toISOString().slice(0, 10),
        formaPagamento: row.formaPagamento,
        status: row.statusEfetivo,
        pagoEm: row.pagoEm ? row.pagoEm.toISOString() : null,
      };
    });

  const idsNutricionistas = new Set(nutricionistas.map((row) => row.id));
  const assinaturasPagasAtivas = input.assinaturas.filter(
    (row) => row.status === "ativa" && idsNutricionistas.has(row.nutricionistaId)
  ).length;
  const receitaMensalRecorrente = input.assinaturas
    .filter(
      (row) =>
        row.status === "ativa" && idsNutricionistas.has(row.nutricionistaId)
    )
    .reduce((total, row) => total + valorPlanoMensal(row.planoId), 0);

  return {
    mes,
    receitaRecebida: recebidasNoMes.reduce(
      (total, row) => total + row.valor,
      0
    ),
    receitaRecebidaQuantidade: recebidasNoMes.length,
    aReceber: aReceberNoMes.reduce((total, row) => total + row.valor, 0),
    aReceberQuantidade: aReceberNoMes.length,
    vencido: vencidas.reduce((total, row) => total + row.valor, 0),
    vencidoQuantidade: vencidas.length,
    receitaMensalRecorrente,
    assinaturasPagasAtivas,
    evolucao: ultimos12Meses(mes).map((mesEvolucao) => {
      const recebidas = cobrancas.filter(
        (row) =>
          row.status === "paga" &&
          dentroDoMes(dataRecebida(row), mesEvolucao)
      );
      return {
        mes: mesEvolucao,
        recebido: recebidas.reduce((total, row) => total + row.valor, 0),
        quantidade: recebidas.length,
      };
    }),
    porStatus,
    testesAtivos: nutricionistas.filter(
      (row) => statusEfetivoDaLinha(row, agora) === "teste"
    ).length,
    testesExpirando,
    vips,
    inadimplentes,
    porNutricionista,
    cobrancasRecentes,
    cobrancasFiltradasTotal: cobrancasFiltradas.length,
    totalCobrancasRegistradas: cobrancasConhecidas.length,
  };
}

export type RelatorioPlataformaInput = {
  usuarios: AdminUserRow[];
  assinaturas: SubscriptionRow[];
  cobrancas: ChargeRow[];
  pacientes: PlataformaPacienteRow[];
  agendamentos: PlataformaAgendamentoRow[];
  medicoes: PlataformaMedicaoRow[];
  planos: PlataformaPlanoRow[];
};

/**
 * Agrega o relatório da plataforma no período a partir de todos os
 * nutricionistas: cadastros, atendimentos, medições, planos e receita
 * de assinaturas. Agendamentos e medições já chegam filtrados pelo
 * período; pacientes e planos são filtrados aqui pela data de criação.
 */
export function calcularRelatorioPlataforma(
  input: RelatorioPlataformaInput,
  inicio: string,
  fim: string,
  agora = new Date()
): AdminRelatorioPlataformaResponse["relatorio"] {
  const hoje = agora.toISOString().slice(0, 10);
  const nutricionistas = input.usuarios.filter(
    (row) => row.papel === "NUTRICIONISTA"
  );

  const cobrancas = input.cobrancas.map((row) => ({
    ...row,
    statusEfetivo: statusCobrancaEfetivo(row.status, row.vencimento, hoje),
  }));

  const pacientesAtivosPorNutricionista = new Map<string, number>();
  for (const paciente of input.pacientes) {
    if (paciente.arquivadoEm !== null) continue;
    pacientesAtivosPorNutricionista.set(
      paciente.nutricionistaId,
      (pacientesAtivosPorNutricionista.get(paciente.nutricionistaId) ?? 0) + 1
    );
  }

  const agendamentosPorNutricionista = new Map<
    string,
    { concluidos: number; faltas: number }
  >();
  for (const agendamento of input.agendamentos) {
    const atual = agendamentosPorNutricionista.get(
      agendamento.nutricionistaId
    ) ?? { concluidos: 0, faltas: 0 };
    if (agendamento.status === "concluida") atual.concluidos += 1;
    if (agendamento.status === "falta") atual.faltas += 1;
    agendamentosPorNutricionista.set(agendamento.nutricionistaId, atual);
  }

  const medicoesPorNutricionista = new Map<string, number>();
  for (const medicao of input.medicoes) {
    medicoesPorNutricionista.set(
      medicao.nutricionistaId,
      (medicoesPorNutricionista.get(medicao.nutricionistaId) ?? 0) + 1
    );
  }

  const planosPorNutricionista = new Map<string, number>();
  for (const plano of input.planos) {
    if (!plano.nutricionistaId) continue;
    planosPorNutricionista.set(
      plano.nutricionistaId,
      (planosPorNutricionista.get(plano.nutricionistaId) ?? 0) + 1
    );
  }

  // Receita de assinaturas por nutricionista: a cobrança pertence à
  // assinatura; sem a assinatura na lista, o dono é desconhecido e a
  // cobrança não entra no "por nutricionista" (entra no total).
  const nutricionistaPorAssinatura = new Map(
    input.assinaturas.map((row) => [row.id, row.nutricionistaId])
  );
  const receitaPorNutricionista = new Map<string, number>();
  for (const cobranca of cobrancas) {
    if (
      cobranca.status !== "paga" ||
      !dentroDoPeriodo(dataRecebida(cobranca), inicio, fim)
    ) {
      continue;
    }
    const nutricionistaId = nutricionistaPorAssinatura.get(
      cobranca.assinaturaId
    );
    if (!nutricionistaId) continue;
    receitaPorNutricionista.set(
      nutricionistaId,
      (receitaPorNutricionista.get(nutricionistaId) ?? 0) + cobranca.valor
    );
  }

  return {
    inicio,
    fim,
    nutricionistas: {
      total: nutricionistas.length,
      ativos: nutricionistas.filter((row) => {
        const status = statusEfetivoDaLinha(row, agora);
        return status === "ativa" || status === "teste" || status === "vip";
      }).length,
      novosNoPeriodo: nutricionistas.filter((row) =>
        dentroDoPeriodo(row.criadoEm.toISOString().slice(0, 10), inicio, fim)
      ).length,
    },
    pacientes: {
      total: input.pacientes.length,
      ativos: input.pacientes.filter((row) => row.arquivadoEm === null)
        .length,
      novosNoPeriodo: input.pacientes.filter((row) =>
        dentroDoPeriodo(row.criadoEm.toISOString().slice(0, 10), inicio, fim)
      ).length,
    },
    atendimentos: {
      concluidos: input.agendamentos.filter(
        (row) => row.status === "concluida"
      ).length,
      faltas: input.agendamentos.filter((row) => row.status === "falta")
        .length,
      cancelamentos: input.agendamentos.filter(
        (row) => row.status === "cancelada"
      ).length,
      agendados: input.agendamentos.length,
    },
    medicoes: {
      total: input.medicoes.length,
      pacientesComMedicao: new Set(input.medicoes.map((row) => row.pacienteId))
        .size,
    },
    planos: {
      total: input.planos.length,
      criadosNoPeriodo: input.planos.filter((row) =>
        dentroDoPeriodo(row.criadoEm.toISOString().slice(0, 10), inicio, fim)
      ).length,
      modelos: input.planos.filter((row) => row.modelo).length,
    },
    assinaturas: {
      receitaRecebida: cobrancas
        .filter(
          (row) =>
            row.status === "paga" &&
            dentroDoPeriodo(dataRecebida(row), inicio, fim)
        )
        .reduce((total, row) => total + row.valor, 0),
      aReceber: cobrancas
        .filter(
          (row) =>
            row.statusEfetivo === "pendente" &&
            dentroDoPeriodo(
              row.vencimento.toISOString().slice(0, 10),
              inicio,
              fim
            )
        )
        .reduce((total, row) => total + row.valor, 0),
      vencido: cobrancas
        .filter((row) => row.statusEfetivo === "vencida")
        .reduce((total, row) => total + row.valor, 0),
    },
    porNutricionista: nutricionistas
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      .map((row) => ({
        id: row.id,
        nome: nomeExibicao(row),
        email: row.email,
        statusPagamento: statusEfetivoDaLinha(row, agora),
        pacientesAtivos:
          pacientesAtivosPorNutricionista.get(row.id) ?? 0,
        consultasConcluidas:
          agendamentosPorNutricionista.get(row.id)?.concluidos ?? 0,
        faltas: agendamentosPorNutricionista.get(row.id)?.faltas ?? 0,
        planos: planosPorNutricionista.get(row.id) ?? 0,
        medicoes: medicoesPorNutricionista.get(row.id) ?? 0,
        receitaRecebida: receitaPorNutricionista.get(row.id) ?? 0,
      })),
  };
}

export function createAdminService({
  sessions,
  nutritionists,
  subscriptions,
  cobrancas,
  plataforma,
  configuracoesSistema,
  broadcastsEmail,
  audit,
  enviarEmail: enviarEmailInjetado,
  gateway,
  emailsAssinatura,
}: AdminServiceDependencies) {
  const enviarEmail = enviarEmailInjetado ?? sendSimpleEmail;

  /**
   * Cancela no gateway a assinatura paga do usuário, antes de uma
   * ação do admin que encerra a cobrança (cancelar a assinatura ou
   * conceder VIP no lugar dela). Sem isso, o registro local mudaria
   * mas o Asaas continuaria cobrando todo mês — inclusive a
   * cobrança já aberta, que a remoção da assinatura exclui.
   * Devolve:
   * - `cancelada`: não havia assinatura no gateway ou ela foi
   *   cancelada lá (o vínculo local pode ser desfeito);
   * - `somente_local`: há assinatura no gateway, mas ele não está
   *   configurado aqui — a ação segue só local, com o porém na
   *   auditoria e o vínculo mantido como pista da cobrança;
   * - `falha`: o gateway recusou/não respondeu — a ação NÃO
   *   acontece, para o admin não achar que parou uma cobrança que
   *   continua ativa.
   */
  const cancelarAssinaturaNoGateway = async (
    targetId: string
  ): Promise<"cancelada" | "somente_local" | "falha"> => {
    const row = await subscriptions.findByNutritionistId(targetId);
    if (!row?.asaasSubscriptionId) return "cancelada";
    if (!gateway?.configured) {
      console.error(
        "Ação do admin sobre assinatura com vínculo no Asaas, mas sem gateway configurado: cancelamento registrado só localmente."
      );
      return "somente_local";
    }
    try {
      await gateway.cancelSubscription({
        subscriptionId: row.asaasSubscriptionId,
      });
      return "cancelada";
    } catch (error) {
      console.error(
        "Falha ao cancelar a assinatura no Asaas numa ação do admin:",
        error
      );
      return "falha";
    }
  };

  /**
   * Avisa o usuário do cancelamento/revogação por e-mail. Nunca
   * derruba a ação do admin: o serviço de e-mail já não lança, e a
   * proteção aqui cobre qualquer falha inesperada. O motivo interno
   * (observações) não vai no e-mail.
   */
  async function avisarCancelamento(dados: {
    nutricionistaId: string;
    periodoPagoAte: Date | null;
    vip: boolean;
  }): Promise<void> {
    try {
      await emailsAssinatura?.notificarAssinaturaCancelada({
        nutricionistaId: dados.nutricionistaId,
        chave: `assinatura-cancelada:admin:${randomUUID()}`,
        periodoPagoAte: dados.periodoPagoAte,
        vip: dados.vip,
      });
    } catch {
      // A ação do admin já concluiu; o aviso é best-effort aqui
      // (o reenvio de pendentes é da varredura do agendador).
    }
  }

  /**
   * Defesa em profundidade (M9): o papel ADMINISTRADOR é revalidado
   * dentro do serviço, não só no middleware de rota — se uma rota admin
   * for registrada fora do grupo protegido, o serviço recusa mesmo
   * assim. Sessão inexistente continua UNAUTHORIZED; sessão válida sem
   * papel de admin vira FORBIDDEN (403 no formato único de erro).
   */
  const requireAdmin = async (
    sessionId: string
  ): Promise<
    | { success: true; ownerId: string }
    | { success: false; reason: "UNAUTHORIZED" }
    | { success: false; reason: "FORBIDDEN"; mensagem: string }
  > => {
    const ownerId = await sessions.findSessionOwner(sessionId);
    if (!ownerId) return { success: false, reason: "UNAUTHORIZED" };
    const profile = await nutritionists.findProfile(ownerId);
    if (profile?.papel !== "ADMINISTRADOR") {
      return {
        success: false,
        reason: "FORBIDDEN",
        mensagem: "Acesso restrito a administradores.",
      };
    }
    return { success: true, ownerId };
  };

  return {
    async listUsers(
      sessionId: string,
      query: AdminUsuariosQuery
    ): Promise<
      AdminServiceResult<{
        usuarios: {
          items: AdminUsuario[];
          page: number;
          pageSize: number;
          total: number;
        };
      }>
    > {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;

      const { page, pageSize, ...filters } = query;
      const [rows, total] = await Promise.all([
        nutritionists.listAllWithSubscription(
          filters,
          (page - 1) * pageSize,
          pageSize
        ),
        nutritionists.countAllWithSubscription(filters),
      ]);

      return {
        success: true,
        data: {
          usuarios: {
            items: rows.map(toAdminUsuario),
            page,
            pageSize,
            total,
          },
        },
      };
    },

    /**
     * Contas apagadas (soft-delete pelo usuário), com os dias desde a
     * exclusão. Só conferência: não há exclusão permanente nesta
     * versão, e a volta é pelo próprio usuário (restaurar ou começar
     * do zero ao se cadastrar com o mesmo e-mail).
     */
    async listarContasApagadas(
      sessionId: string
    ): Promise<AdminServiceResult<{ contas: AdminContaApagada[] }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const agora = new Date();
      const rows = await nutritionists.listContasApagadas();
      return {
        success: true,
        data: {
          contas: rows
            .filter((row) => row.deletadoEm !== null)
            .map((row) => ({
              id: row.id,
              nome: nomeExibicao(row),
              email: row.email,
              criadoEm: row.criadoEm.toISOString(),
              deletadoEm: (row.deletadoEm as Date).toISOString(),
              diasDesdeExclusao: diasDesde(row.deletadoEm as Date, agora),
              statusPagamento: statusEfetivoDaLinha(row, agora),
            })),
        },
      };
    },

    /**
     * Contas inativas: nutricionistas sem login há pelo menos 10
     * dias, contando os dias. Sem login registrado (contas de antes
     * da coluna `ultimo_login_em`), a contagem parte do cadastro e
     * `nuncaLogou` avisa a tela. Contas apagadas ficam fora.
     */
    async listarContasInativas(
      sessionId: string
    ): Promise<AdminServiceResult<{ contas: AdminContaInativa[] }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const agora = new Date();
      const limite = new Date(
        agora.getTime() - DIAS_INATIVIDADE * 86_400_000
      );
      const rows = await nutritionists.listContasInativas(limite);
      const contas = rows
        .filter((row) => row.deletadoEm === null)
        .sort(
          (a, b) =>
            (a.ultimoLoginEm ?? a.criadoEm).getTime() -
            (b.ultimoLoginEm ?? b.criadoEm).getTime()
        )
        .map((row) => ({
          id: row.id,
          nome: nomeExibicao(row),
          email: row.email,
          criadoEm: row.criadoEm.toISOString(),
          ultimoLoginEm: row.ultimoLoginEm
            ? row.ultimoLoginEm.toISOString()
            : null,
          nuncaLogou: row.ultimoLoginEm === null,
          diasSemLogin: diasDesde(row.ultimoLoginEm ?? row.criadoEm, agora),
          statusPagamento: statusEfetivoDaLinha(row, agora),
        }))
        .filter((conta) => conta.diasSemLogin >= DIAS_INATIVIDADE);
      return { success: true, data: { contas } };
    },

    async updateRole(
      sessionId: string,
      targetId: string,
      input: AtualizarPapelInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode alterar o próprio papel.",
        };
      }
      if (target.papel === input.papel) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Este usuário já é ${rotuloPapel(input.papel).toLowerCase()}.`,
        };
      }
      // Trava do último admin: remover o único administrador deixaria o
      // sistema sem ninguém para gerenciar usuários.
      if (
        target.papel === "ADMINISTRADOR" &&
        input.papel === "NUTRICIONISTA"
      ) {
        const admins = await nutritionists.countAdmins();
        if (admins <= 1) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Não é possível remover o último administrador do sistema.",
          };
        }
      }

      const updated = await nutritionists.updatePapel(targetId, input.papel);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "PAPEL_ALTERADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `${target.nome}: ${rotuloPapel(target.papel)} → ${rotuloPapel(input.papel)}`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Cancelar assinatura (ver docs/decisoes.md): cancela antes no
    // Asaas quando há assinatura lá — a remoção encerra a
    // recorrência e exclui a cobrança pendente/vencida, que não
    // continua cobrável — e só então marca cancelada no sistema.
    // Se o gateway falhar, nada muda e o admin tenta de novo.
    // Independente do bloqueio: um usuário pode ter a assinatura
    // cancelada sem estar bloqueado, e vice-versa.
    async cancelarAssinatura(
      sessionId: string,
      targetId: string,
      input: CancelarAssinaturaInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode cancelar a própria assinatura.",
        };
      }
      if (!target.assinatura) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário não possui assinatura para cancelar.",
        };
      }
      if (target.assinatura.status === "cancelada") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "A assinatura deste usuário já está cancelada.",
        };
      }

      const gatewayResultado = await cancelarAssinaturaNoGateway(targetId);
      if (gatewayResultado === "falha") {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            "Não foi possível cancelar a assinatura no gateway de pagamento, então nada foi alterado e a cobrança pode continuar. Tente novamente em alguns minutos.",
        };
      }

      await subscriptions.cancelar(targetId, input.observacoes);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "ASSINATURA_CANCELADA",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Assinatura cancelada. Motivo: ${input.observacoes}${gatewayResultado === "somente_local" ? " (cancelamento registrado só localmente: gateway não configurado, a cobrança no Asaas pode continuar)" : ""}`,
      });
      // Cancelamento pelo admin é imediato (item 6): o e-mail não
      // promete o restante do período pago.
      await avisarCancelamento({
        nutricionistaId: targetId,
        periodoPagoAte: null,
        vip: target.assinatura.status === "vip",
      });

      const updated = await nutritionists.findWithSubscription(targetId);
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Conceder VIP (ver docs/decisoes.md): o usuário passa a ter acesso
    // como plano pago, sem cobrança. O VIP substitui a assinatura
    // anterior: se havia uma paga no Asaas, ela é cancelada antes
    // (senão continuaria cobrando de quem virou VIP) e o vínculo é
    // desfeito; se o gateway falhar, o VIP não é concedido. A
    // sincronização nunca sobrescreve um VIP. Independente do
    // bloqueio; não pode ser aplicado a si mesmo.
    async concederVip(
      sessionId: string,
      targetId: string,
      input: ConcederVipInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode conceder VIP a si mesmo.",
        };
      }
      if (target.assinatura?.status === "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário já tem assinatura VIP.",
        };
      }

      const gatewayResultado = await cancelarAssinaturaNoGateway(targetId);
      if (gatewayResultado === "falha") {
        return {
          success: false,
          reason: "GATEWAY_ERRO",
          mensagem:
            "Não foi possível cancelar a assinatura paga no gateway de pagamento, então o VIP não foi concedido e a cobrança atual continua. Tente novamente em alguns minutos.",
        };
      }

      await subscriptions.concederVip(
        targetId,
        gatewayResultado === "cancelada"
      );
      await audit.record({
        nutricionistaId: ownerId,
        acao: "VIP_CONCEDIDO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Assinatura VIP concedida a ${target.nome}. Motivo: ${input.observacoes}${gatewayResultado === "somente_local" ? " (assinatura paga anterior não cancelada no Asaas: gateway não configurado, a cobrança pode continuar)" : ""}`,
      });

      const updated = await nutritionists.findWithSubscription(targetId);
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Revogar VIP (ver docs/decisoes.md): o acesso VIP termina e a
    // assinatura fica cancelada — o usuário pode assinar o plano pago
    // na aba Plano. Reusa o cancelamento do admin (mesmo status e
    // motivo guardado). Não reativa cobrança nenhuma: a assinatura
    // paga anterior já foi cancelada no gateway ao conceder o VIP,
    // e voltar a pagar exige assinar de novo.
    async revogarVip(
      sessionId: string,
      targetId: string,
      input: RevogarVipInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode revogar o próprio VIP.",
        };
      }
      if (target.assinatura?.status !== "vip") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário não tem assinatura VIP para revogar.",
        };
      }

      await subscriptions.cancelar(targetId, input.observacoes);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "VIP_REVOGADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Assinatura VIP revogada de ${target.nome}. Motivo: ${input.observacoes}`,
      });
      await avisarCancelamento({
        nutricionistaId: targetId,
        periodoPagoAte: null,
        vip: true,
      });

      const updated = await nutritionists.findWithSubscription(targetId);
      if (!updated) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Bloquear usuário (ver docs/decisoes.md): o usuário não consegue
    // mais usar o sistema enquanto bloqueado. As sessões dele são
    // revogadas na hora, então uma sessão válida não sobrevive ao
    // bloqueio; o login e o GET /me recusam o acesso depois disso.
    // Independente do cancelamento de assinatura.
    async bloquearUsuario(
      sessionId: string,
      targetId: string,
      input: BloquearUsuarioInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode bloquear a si mesmo.",
        };
      }
      if (target.bloqueadoEm !== null) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário já está bloqueado.",
        };
      }
      // Trava do último admin: bloquear o único administrador deixaria
      // o sistema sem ninguém para desbloquear quem quer que seja.
      if (target.papel === "ADMINISTRADOR") {
        const admins = await nutritionists.countAdmins();
        if (admins <= 1) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Não é possível bloquear o último administrador do sistema.",
          };
        }
      }

      const updated = await nutritionists.bloquear(
        targetId,
        input.observacoes
      );
      await sessions.revokeSessions(targetId);
      // O detalhe da auditoria identifica quem foi bloqueado pelo
      // nome, além do motivo (ver docs/decisoes.md): antes aparecia
      // só o motivo e o admin não sabia de quem era o registro sem
      // cruzar o entidade_id.
      await audit.record({
        nutricionistaId: ownerId,
        acao: "USUARIO_BLOQUEADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Usuário bloqueado: ${target.nome}. Motivo: ${input.observacoes}`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Desbloquear usuário: reverte o bloqueio (as sessões revogadas não
    // voltam — o usuário entra novamente com e-mail e senha).
    async desbloquearUsuario(
      sessionId: string,
      targetId: string,
      input: DesbloquearUsuarioInput
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.bloqueadoEm === null) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Este usuário não está bloqueado.",
        };
      }

      const updated = await nutritionists.desbloquear(targetId);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "USUARIO_DESBLOQUEADO",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Usuário desbloqueado. Motivo: ${input.observacoes}`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    // Senha padrão do sistema (ver docs/decisoes.md): configuração
    // persistida em `configuracoes_sistema`, legível e alterável só
    // pelo admin. Null sem nenhuma definida — nesse caso o reset é
    // recusado até o admin definir uma (não há senha fixa em código).
    async getSenhaPadrao(
      sessionId: string
    ): Promise<AdminServiceResult<{ senhaPadrao: string | null }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      return {
        success: true,
        data: { senhaPadrao: await configuracoesSistema.getSenhaPadrao() },
      };
    },

    async atualizarSenhaPadrao(
      sessionId: string,
      input: SenhaPadraoUpdate
    ): Promise<AdminServiceResult<{ senhaPadrao: string }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;
      const senhaPadrao = await configuracoesSistema.updateSenhaPadrao(
        input.senhaPadrao,
        ownerId
      );
      await audit.record({
        nutricionistaId: ownerId,
        acao: "SENHA_PADRAO_ALTERADA",
        entidade: "configuracoes",
        entidadeId: null,
        detalhes: "Senha padrão do reset alterada.",
      });
      return { success: true, data: { senhaPadrao } };
    },

    // Reset de senha pelo admin (ver docs/decisoes.md): volta a senha
    // do nutricionista para a senha padrão atual e marca a troca
    // obrigatória no próximo login. As sessões dele são revogadas na
    // hora — um login antigo não sobrevive ao reset. O admin não reseta
    // a própria senha (usa a troca na aba Conta); a senha do alvo nunca
    // viaja na resposta, só a flag de troca pendente.
    async resetarSenha(
      sessionId: string,
      targetId: string
    ): Promise<AdminServiceResult<{ usuario: AdminUsuario }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const target = await nutritionists.findWithSubscription(targetId);
      // Conta deletada não recebe ação do admin (papel, assinatura,
      // bloqueio, reset): ela só aparece na lista de contas apagadas.
      if (!target || target.deletadoEm) return { success: false, reason: "NOT_FOUND" };

      if (target.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Você não pode resetar a própria senha. Troque-a na aba Conta, em Configurações.",
        };
      }

      const senhaPadrao = await configuracoesSistema.getSenhaPadrao();
      if (!senhaPadrao) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Defina a senha padrão antes de resetar a senha de um usuário.",
        };
      }

      const senhaHash = await argon2.hash(senhaPadrao, {
        type: argon2.argon2id,
      });
      const updated = await nutritionists.resetPasswordToDefault(
        targetId,
        senhaHash
      );
      await sessions.revokeSessions(targetId);
      await audit.record({
        nutricionistaId: ownerId,
        acao: "SENHA_RESETADA_PELO_ADMIN",
        entidade: "nutricionista",
        entidadeId: targetId,
        detalhes: `Senha de ${target.nome} redefinida para a senha padrão. Troca obrigatória no próximo login.`,
      });

      return { success: true, data: { usuario: toAdminUsuario(updated) } };
    },

    async metrics(
      sessionId: string
    ): Promise<AdminServiceResult<AdminMetricasResponse>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;

      const rows = await nutritionists.findAllWithSubscription();
      return {
        success: true,
        data: { metricas: calcularMetricasAdmin(rows) },
      };
    },

    // Financeiro da plataforma (ver docs/decisoes.md): receita de
    // assinaturas e cobranças de todos os nutricionistas no mês.
    async financeiroAdmin(
      sessionId: string,
      query: AdminFinanceiroQuery
    ): Promise<AdminServiceResult<AdminFinanceiroResponse>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;

      const agora = new Date();
      const mes = query.mes ?? mesCorrenteUtc(agora);
      const [usuarios, assinaturas, cobrancasTodas] = await Promise.all([
        nutritionists.findAllWithSubscription(),
        subscriptions.findAll(),
        cobrancas.findAll(),
      ]);
      return {
        success: true,
        data: {
          financeiro: calcularFinanceiroAdmin(
            { usuarios, assinaturas, cobrancas: cobrancasTodas },
            mes,
            agora,
            { cobrancaStatus: query.cobrancaStatus, busca: query.busca }
          ),
        },
      };
    },

    // Relatórios da plataforma (ver docs/decisoes.md): cadastros,
    // atendimentos, medições, planos e receita de assinaturas no período.
    async relatorioPlataforma(
      sessionId: string,
      query: AdminRelatorioPlataformaQuery
    ): Promise<AdminServiceResult<AdminRelatorioPlataformaResponse>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;

      const agora = new Date();
      const { inicio, fim } =
        query.inicio !== undefined && query.fim !== undefined
          ? { inicio: query.inicio, fim: query.fim }
          : mesInicioFim(mesCorrenteUtc(agora));
      const [
        usuarios,
        assinaturas,
        cobrancasTodas,
        pacientes,
        agendamentos,
        medicoes,
        planos,
      ] = await Promise.all([
        nutritionists.findAllWithSubscription(),
        subscriptions.findAll(),
        cobrancas.findAll(),
        plataforma.listPacientes(),
        plataforma.listAgendamentos(inicio, fim),
        plataforma.listMedicoes(inicio, fim),
        plataforma.listPlanos(),
      ]);
      return {
        success: true,
        data: {
          relatorio: calcularRelatorioPlataforma(
            {
              usuarios,
              assinaturas,
              cobrancas: cobrancasTodas,
              pacientes,
              agendamentos,
              medicoes,
              planos,
            },
            inicio,
            fim,
            agora
          ),
        },
      };
    },

    // Status do envio de e-mail do admin: só diz se o SES está
    // configurado (remetente + região).
    async emailStatus(
      sessionId: string
    ): Promise<AdminServiceResult<{ configurado: boolean }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      return { success: true, data: { configurado: sesConfigurado() } };
    },

    // E-mail do admin: assunto + texto via SES, com o mesmo destino do
    // aviso da central de notificações — `todos` (broadcast para os
    // nutricionistas ativos: papel NUTRICIONISTA, não bloqueados,
    // exceto o próprio admin) ou `nutricionista` (individual, só para
    // o escolhido). O individual segue as regras do broadcast: alvo
    // precisa existir, ser nutricionista, não ser o próprio admin e
    // não estar bloqueado — bloqueado não recebe nem no broadcast nem
    // no individual (o status da assinatura não entra: "ativo" aqui é
    // não bloqueado, igual ao `findAtivos`). Persiste o registro do
    // envio — quem enviou, assunto, destinatários/quantidade, data e
    // status. Uma falha de envio para um destinatário não cancela os
    // demais: o status final é "enviado" (todos), "parcial" (alguns)
    // ou "falha" (nenhum), e o erro de cada destinatário fica no
    // detalhe do registro.
    async criarBroadcastEmail(
      sessionId: string,
      input: EmailBroadcastCreateInput
    ): Promise<AdminServiceResult<{ broadcast: EmailBroadcast }>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;
      if (!sesConfigurado()) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O envio de e-mail ainda não está configurado (SES).",
        };
      }
      let destinatarios: { id: string; nome: string; email: string }[];
      if (input.destino.tipo === "nutricionista") {
        const alvo = await nutritionists.findWithSubscription(
          input.destino.nutricionistaId
        );
        if (!alvo || alvo.deletadoEm) return { success: false, reason: "NOT_FOUND" };
        if (alvo.id === ownerId) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem: "Você não pode enviar e-mail para você mesmo.",
          };
        }
        if (alvo.papel !== "NUTRICIONISTA") {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "O e-mail individual só pode ser enviado para um nutricionista.",
          };
        }
        if (alvo.bloqueadoEm !== null) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem:
              "Este nutricionista está bloqueado e não recebe e-mails do administrador.",
          };
        }
        destinatarios = [
          { id: alvo.id, nome: alvo.nome, email: alvo.email },
        ];
      } else {
        destinatarios = (await nutritionists.findAtivos()).filter(
          (nutricionista) => nutricionista.id !== ownerId
        );
        if (destinatarios.length === 0) {
          return {
            success: false,
            reason: "INVALID_INPUT",
            mensagem: "Nenhum nutricionista ativo para receber o e-mail.",
          };
        }
      }
      const resultados: {
        nutricionistaId: string;
        email: string;
        enviado: boolean;
        erro: string | null;
        enviadoEm: Date | null;
      }[] = [];
      for (const destinatario of destinatarios) {
        try {
          await enviarEmail({
            to: destinatario.email,
            subject: input.assunto,
            text: input.texto,
          });
          resultados.push({
            nutricionistaId: destinatario.id,
            email: destinatario.email,
            enviado: true,
            erro: null,
            enviadoEm: new Date(),
          });
        } catch (error) {
          resultados.push({
            nutricionistaId: destinatario.id,
            email: destinatario.email,
            enviado: false,
            erro:
              error instanceof Error ? error.message : "Falha no envio.",
            enviadoEm: null,
          });
        }
      }
      const enviados = resultados.filter((item) => item.enviado).length;
      const falhas = resultados.length - enviados;
      const broadcast = await broadcastsEmail.criar({
        remetenteId: ownerId,
        assunto: input.assunto,
        texto: input.texto,
        totalDestinatarios: resultados.length,
        enviados,
        falhas,
        status:
          falhas === 0 ? "enviado" : enviados === 0 ? "falha" : "parcial",
        destinatarios: resultados,
      });
      const individual = input.destino.tipo === "nutricionista";
      await audit.record({
        nutricionistaId: ownerId,
        acao: individual
          ? "EMAIL_INDIVIDUAL_ENVIADO"
          : "EMAIL_BROADCAST_ENVIADO",
        entidade: "broadcast_email",
        entidadeId: broadcast.id,
        detalhes: individual
          ? `E-mail individual enviado para ${destinatarios[0]!.nome} (${destinatarios[0]!.email}): "${input.assunto}" — ${enviados}/${resultados.length} entregues.`
          : `Broadcast de e-mail enviado: "${input.assunto}" — ${enviados}/${resultados.length} entregues.`,
      });
      return { success: true, data: { broadcast } };
    },

    // Broadcasts de e-mail enviados pelo admin, mais recentes primeiro.
    async listarBroadcastsEmail(
      sessionId: string,
      page: number,
      pageSize: number
    ): Promise<AdminServiceResult<EmailBroadcastListResponse>> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const { items, total } = await broadcastsEmail.listar(
        (page - 1) * pageSize,
        pageSize
      );
      return {
        success: true,
        data: { broadcasts: { items, page, pageSize, total } },
      };
    },

    // Modo persona (ver docs/decisoes.md): o admin passa a agir em nome
    // de um nutricionista. Estas rotas só validam o alvo e registram a
    // auditoria de entrada/saída — não criam estado no servidor: o modo
    // vive no cliente e cada requisição de agenda revalida o header
    // (ver personaService.ts). O alvo precisa ser um nutricionista
    // existente, diferente de quem chama; agir como outro admin não
    // faz sentido e é rejeitado.
    async iniciarPersona(
      sessionId: string,
      nutricionistaId: string
    ): Promise<
      AdminServiceResult<{
        persona: { nutricionistaId: string; nome: string; email: string };
      }>
    > {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const alvo = await nutritionists.findWithSubscription(nutricionistaId);
      if (!alvo || alvo.deletadoEm) return { success: false, reason: "NOT_FOUND" };
      if (alvo.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode entrar no modo persona como você mesmo.",
        };
      }
      if (alvo.papel !== "NUTRICIONISTA") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O modo persona só pode ser usado em nome de um nutricionista.",
        };
      }

      await audit.record({
        nutricionistaId: ownerId,
        acao: "PERSONA_INICIADA",
        entidade: "nutricionista",
        entidadeId: alvo.id,
        detalhes: `Modo persona iniciado em nome de ${alvo.nome} (${alvo.email})`,
      });
      return {
        success: true,
        data: {
          persona: {
            nutricionistaId: alvo.id,
            nome: nomeExibicao(alvo),
            email: alvo.email,
          },
        },
      };
    },

    async encerrarPersona(
      sessionId: string,
      nutricionistaId: string
    ): Promise<
      AdminServiceResult<{
        persona: { nutricionistaId: string; nome: string; email: string };
      }>
    > {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const ownerId = admin.ownerId;

      const alvo = await nutritionists.findWithSubscription(nutricionistaId);
      if (!alvo) return { success: false, reason: "NOT_FOUND" };
      if (alvo.id === ownerId) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Você não pode entrar no modo persona como você mesmo.",
        };
      }
      if (alvo.papel !== "NUTRICIONISTA") {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O modo persona só pode ser usado em nome de um nutricionista.",
        };
      }

      await audit.record({
        nutricionistaId: ownerId,
        acao: "PERSONA_ENCERRADA",
        entidade: "nutricionista",
        entidadeId: alvo.id,
        detalhes: `Modo persona encerrado (em nome de ${alvo.nome}, ${alvo.email})`,
      });
      return {
        success: true,
        data: {
          persona: {
            nutricionistaId: alvo.id,
            nome: nomeExibicao(alvo),
            email: alvo.email,
          },
        },
      };
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
