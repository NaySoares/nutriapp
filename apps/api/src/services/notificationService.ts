import { createHash, randomUUID } from "node:crypto";
import {
  calcularPacientesEmRisco,
  DEFAULT_SETTINGS,
  horaNoFuso,
  hojeNoFuso,
  nomeComPrefixo,
  TIPOS_CONSULTA_LABELS,
  type AdminBroadcast,
  type AdminBroadcastCreateInput,
  type ClearReadNotificationsResult,
  type CreateBroadcastResult,
  type DeleteBroadcastResult,
  type DeleteNotificationResult,
  type ListBroadcastsResult,
  type ListNotificationsResult,
  type MarkAllNotificationsReadResult,
  type MarkNotificationReadResult,
  type NotificationAction,
  type NotificationCreateInput,
  type NotificationListQuery,
} from "@salgaapp/shared";
import { formatarDataBR, formatarReais } from "./auditDetails.js";
import type { AppointmentRepository } from "../repositories/appointmentRepository.js";
import type { FinanceRepository } from "../repositories/financeRepository.js";
import type { MeasurementRepository } from "../repositories/measurementRepository.js";
import type { NotificationRepository } from "../repositories/notificationRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { ReportRepository } from "../repositories/reportRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { SettingsRepository } from "../repositories/settingsRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaOwner } from "./personaService.js";

export type NotificationServiceDependencies = {
  sessions: SessionRepository;
  notificacoes: NotificationRepository;
  appointments: AppointmentRepository;
  settings: SettingsRepository;
  patients: PatientRepository;
  measurements: MeasurementRepository;
  lancamentos: FinanceRepository;
  reports: ReportRepository;
  nutritionists: NutritionistRepository;
  audit: AuditRecorder;
  /** Envio por e-mail dos avisos (opcional: sem ele só o sino funciona). */
  emails?: NotificationEmailSender;
};

// Interface mínima usada por outros serviços (ex.: agendamentos) para
// criar notificações a partir de eventos. A criação é best-effort: uma
// falha ao notificar nunca pode quebrar a operação principal.
export type NotificationCreator = {
  criar(input: NotificationCreateInput): Promise<void>;
};

// Envio por e-mail dos avisos (ver notificationEmailService.ts).
export type NotificationEmailSender = {
  enviarPendentes(): Promise<{
    enviados: number;
    ignorados: number;
    falhas: number;
  }>;
};

/**
 * Intervalo mínimo entre execuções do motor de regras disparadas pela
 * leitura (`GET /notifications`), por nutricionista (achado M4): sem
 * isso, cada chamada da listagem varria pacientes, medições,
 * lançamentos e agenda — um cliente com defeito (ou abusivo) podia
 * sobrecarregar a API só recarregando o sino. A derivação na leitura
 * continua existindo como rede de segurança para janelas perdidas,
 * mas no máximo uma vez por minuto por nutricionista; um aviso
 * derivado novo pode levar até esse intervalo para aparecer na
 * leitura. O agendador de 5 minutos NÃO é afetado (roda sempre e
 * também atualiza o relógio do throttle, para a leitura logo depois
 * não repetir o trabalho), e os eventos imediatos (`criar`, ex.:
 * pagamento pendente ao concluir consulta) gravam na hora, sem
 * passar pelo motor.
 */
export const INTERVALO_MINIMO_REGRAS_LEITURA_MS = 60_000;

function somarDias(data: string, dias: number): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const proxima = new Date(Date.UTC(ano!, mes! - 1, dia! + dias));
  return proxima.toISOString().slice(0, 10);
}

function chaveDerivadaAmanha(
  tipo: "retorno" | "consulta",
  agendamentoId: string,
  data: string
): string {
  // A data faz parte da chave: se a consulta for reagendada, uma nova
  // notificação é gerada para a nova data; a antiga continua visível
  // (e pode ser descartada) como registro do que foi avisado.
  return `${tipo}-amanha:${agendamentoId}:${data}`;
}

/** Link de WhatsApp a partir de telefone/contato, ou null sem número. */
function linkWhatsApp(contato: string | null | undefined): string | null {
  if (!contato) return null;
  const digitos = contato.replace(/\D/g, "");
  if (digitos.length < 10 || digitos.length > 13) return null;
  const numero = digitos.length <= 11 ? `55${digitos}` : digitos;
  return `https://wa.me/${numero}`;
}

export function createNotificationService({
  sessions,
  notificacoes,
  appointments,
  settings,
  patients,
  measurements,
  lancamentos,
  reports,
  nutritionists,
  audit,
  emails,
}: NotificationServiceDependencies) {
  /**
   * Defesa em profundidade (M9): a central de avisos revalida o papel
   * ADMINISTRADOR dentro do serviço, não só no middleware de rota.
   * Sessão inexistente continua UNAUTHORIZED; sessão válida sem papel
   * de admin vira FORBIDDEN (403 no formato único de erro).
   */
  async function requireAdmin(
    sessionId: string
  ): Promise<
    | { success: true; adminId: string }
    | { success: false; reason: "UNAUTHORIZED" }
    | { success: false; reason: "FORBIDDEN"; mensagem: string }
  > {
    const adminId = await sessions.findSessionOwner(sessionId);
    if (!adminId) return { success: false, reason: "UNAUTHORIZED" };
    const profile = await nutritionists.findProfile(adminId);
    if (profile?.papel !== "ADMINISTRADOR") {
      return {
        success: false,
        reason: "FORBIDDEN",
        mensagem: "Acesso restrito a administradores.",
      };
    }
    return { success: true, adminId };
  }

  type ConfigConsultorio = {
    timezone: string;
    intervaloRetornoDias: number;
  };

  async function carregarConfig(
    nutricionistaId: string
  ): Promise<ConfigConsultorio> {
    const config = await settings
      .findSettings(nutricionistaId)
      .catch(() => null);
    return {
      timezone: config?.timezone ?? DEFAULT_SETTINGS.timezone,
      intervaloRetornoDias:
        config?.intervaloRetornoPadraoDias ??
        DEFAULT_SETTINGS.intervaloRetornoPadraoDias,
    };
  }

  // "Consulta amanhã" e "retorno vencendo": geradas na leitura, a cada
  // GET /notifications, a partir dos agendamentos do dia seguinte (no
  // fuso das Configurações). O upsert pela `chave` garante que a mesma
  // consulta não gera duas linhas.
  async function garantirAmanha(
    nutricionistaId: string,
    hoje: string
  ): Promise<void> {
    const amanha = somarDias(hoje, 1);
    const lista = await appointments.listAppointments(nutricionistaId, {
      from: amanha,
      to: amanha,
    });
    for (const agendamento of lista) {
      if (
        agendamento.status !== "confirmada" &&
        agendamento.status !== "aguardando_confirmacao"
      )
        continue;
      const retorno = agendamento.tipoConsulta === "consulta_de_retorno";
      const tipo = retorno ? "retorno" : "consulta";
      await criarDerivadaSeNaoDispensada({
        nutricionistaId,
        tipo,
        titulo: retorno
          ? `Consulta de retorno amanhã com ${agendamento.pacienteNome}`
          : `Consulta amanhã com ${agendamento.pacienteNome}`,
        mensagem: retorno
          ? `Consulta de retorno amanhã, às ${agendamento.horario}.`
          : `Amanhã, às ${agendamento.horario} — ${TIPOS_CONSULTA_LABELS[agendamento.tipoConsulta]}.`,
        link: "/app/agenda",
        agendamentoId: agendamento.id,
        pacienteId: agendamento.pacienteId,
        chave: chaveDerivadaAmanha(tipo, agendamento.id, agendamento.data),
      });
    }
  }

  // Consulta vencida sem desfecho: consulta de hoje, horário já passado,
  // status ainda `confirmada` ou `aguardando_confirmacao`. A notificação
  // carrega as ações (contato, concluir, remarcar, falta).
  async function garantirConsultaVencida(
    nutricionistaId: string,
    hoje: string,
    horaAtual: string
  ): Promise<void> {
    const lista = await appointments.listAppointments(nutricionistaId, {
      from: hoje,
      to: hoje,
    });
    for (const agendamento of lista) {
      if (
        agendamento.status !== "confirmada" &&
        agendamento.status !== "aguardando_confirmacao"
      )
        continue;
      if (agendamento.horario >= horaAtual) continue;
      const paciente = agendamento.pacienteId
        ? await patients
            .findPatient(nutricionistaId, agendamento.pacienteId)
            .catch(() => null)
        : null;
      const contato = linkWhatsApp(
        paciente?.telefone ?? paciente?.contato ?? null
      );
      const acoes: NotificationAction[] = [];
      if (contato) {
        acoes.push({
          id: "contato",
          rotulo: "Entrar em contato",
          tipo: "link",
          url: contato,
        });
      }
      acoes.push(
        { id: "concluir", rotulo: "Concluir", tipo: "concluir_consulta" },
        { id: "remarcar", rotulo: "Remarcar", tipo: "link", url: "/app/agenda" },
        { id: "falta", rotulo: "Marcar falta", tipo: "marcar_falta" }
      );
      await criarDerivadaSeNaoDispensada({
        nutricionistaId,
        tipo: "consulta_vencida",
        titulo: `Consulta com ${agendamento.pacienteNome} vencida`,
        mensagem: `Consulta de hoje às ${agendamento.horario} ainda sem desfecho.`,
        link: "/app/agenda",
        agendamentoId: agendamento.id,
        pacienteId: agendamento.pacienteId,
        acoes,
        chave: `consulta-vencida:${agendamento.id}:${agendamento.data}`,
      });
    }
  }

  // Pacientes com dados faltando: sem telefone, sem e-mail, sem CPF ou
  // sem nenhuma medição registrada. Uma notificação por paciente, com a
  // lista atual do que falta; quando tudo é preenchido, a notificação é
  // removida (é um estado, não um evento).
  async function garantirDadosFaltando(
    nutricionistaId: string
  ): Promise<void> {
    const pageSize = 100;
    let page = 1;
    for (;;) {
      const { items, total } = await patients.listPatients(
        nutricionistaId,
        false,
        { page, pageSize }
      );
      for (const paciente of items) {
        const faltas: string[] = [];
        if (!paciente.telefone) faltas.push("telefone");
        if (!paciente.email) faltas.push("e-mail");
        if (!paciente.cpf) faltas.push("CPF");
        const temMedicoes = await measurements
          .hasMeasurements(nutricionistaId, paciente.id)
          .catch(() => true);
        if (!temMedicoes) faltas.push("medições");
        const chave = `dados-faltando:${paciente.id}`;
        if (faltas.length === 0) {
          await notificacoes.removerPorChave(nutricionistaId, chave).catch(() => undefined);
          continue;
        }
        await sincronizarDerivadaSeNaoDispensada({
          nutricionistaId,
          tipo: "dados_faltando",
          titulo: `Dados incompletos de ${paciente.nome}`,
          mensagem: `Faltam: ${faltas.join(", ")}.`,
          link: `/app/paciente?id=${paciente.id}`,
          pacienteId: paciente.id,
          chave,
        });
      }
      if (page * pageSize >= total) break;
      page += 1;
    }
  }

  // Pagamento vencido: lançamento de receita pendente com vencimento
  // passado (o "vencido" é derivado na leitura, como no Financeiro).
  async function garantirPagamentoVencido(
    nutricionistaId: string,
    hoje: string
  ): Promise<void> {
    const vencidos = await lancamentos.listLancamentos(
      nutricionistaId,
      { status: "vencido" },
      hoje
    );
    for (const lancamento of vencidos) {
      if (lancamento.tipo !== "receita") continue;
      await criarDerivadaSeNaoDispensada({
        nutricionistaId,
        tipo: "pagamento_vencido",
        titulo: lancamento.pacienteNome
          ? `Pagamento vencido de ${lancamento.pacienteNome}`
          : "Pagamento vencido",
        mensagem: `${lancamento.descricao} — ${formatarReais(lancamento.valor)}, vencido em ${formatarDataBR(lancamento.dataVencimento)}.`,
        link: "/app/financeiro",
        pacienteId: lancamento.pacienteId,
        agendamentoId: lancamento.agendamentoId,
        chave: `pagamento-vencido:${lancamento.id}`,
      });
    }
  }

  // Retorno vencido: reaproveita a regra de "pacientes em risco" dos
  // Relatórios (shared `calcularPacientesEmRisco`).
  async function garantirRetornoVencido(
    nutricionistaId: string,
    hoje: string,
    intervaloRetornoDias: number
  ): Promise<void> {
    const [ativos, atividade] = await Promise.all([
      reports.listActivePatients(nutricionistaId),
      reports.findPatientActivity(nutricionistaId, hoje),
    ]);
    const emRisco = calcularPacientesEmRisco(
      ativos,
      atividade,
      intervaloRetornoDias,
      hoje
    );
    for (const paciente of emRisco) {
      await criarDerivadaSeNaoDispensada({
        nutricionistaId,
        tipo: "retorno_vencido",
        titulo: `Retorno vencido de ${paciente.nome}`,
        mensagem:
          paciente.motivo === "nunca_atendido"
            ? "Paciente sem nenhuma consulta registrada e sem retorno agendado."
            : `Sem retorno agendado há ${paciente.diasSemConsulta} dias (última consulta em ${formatarDataBR(paciente.ultimaConsulta ?? hoje)}).`,
        link: `/app/paciente?id=${paciente.id}`,
        pacienteId: paciente.id,
        chave: `retorno-vencido:${paciente.id}`,
      });
    }
  }

  // Dispensa de derivada: o dono já leu e apagou (ou excluiu) esta
  // notificação com este conteúdo exato. Sem ela, o derive-on-read
  // recriaria a linha como não lida na leitura seguinte e o sino
  // "voltaria" logo após limpar — a causa do retorno instantâneo (a
  // #62 documentava a recriação como esperada; o usuário relatou o
  // retorno como bug). O hash é do conteúdo: se a condição mudar (ex.:
  // "dados faltando" passa a listar outros campos, ou a consulta é
  // reagendada para outra data — nova `chave`), a notificação é
  // recriada normalmente. A consulta à dispensa é best-effort: se o
  // registro falhar, a derivação segue (cria) para a listagem nunca
  // quebrar por causa dela.
  function hashConteudo(titulo: string, mensagem: string): string {
    return createHash("sha256")
      .update(`${titulo}\n${mensagem}`)
      .digest("hex");
  }

  async function criarDerivadaSeNaoDispensada(
    input: NotificationCreateInput
  ): Promise<void> {
    const hash = hashConteudo(input.titulo, input.mensagem);
    const dispensa = await notificacoes
      .buscarDispensa(input.nutricionistaId, input.chave)
      .catch(() => null);
    if (dispensa) {
      if (dispensa.conteudoHash === hash) return;
      // Conteúdo mudou desde a dispensa: a condição é nova — libera a
      // recriação e descarta a dispensa antiga.
      await notificacoes
        .removerDispensa(input.nutricionistaId, input.chave)
        .catch(() => undefined);
    }
    await notificacoes.criarSeNaoExiste(input);
  }

  // Como `criarDerivadaSeNaoDispensada`, mas atualiza título/mensagem
  // quando a linha já existe (regras de estado, ex.: dados faltando).
  async function sincronizarDerivadaSeNaoDispensada(
    input: NotificationCreateInput
  ): Promise<void> {
    const hash = hashConteudo(input.titulo, input.mensagem);
    const dispensa = await notificacoes
      .buscarDispensa(input.nutricionistaId, input.chave)
      .catch(() => null);
    if (dispensa) {
      if (dispensa.conteudoHash === hash) return;
      await notificacoes
        .removerDispensa(input.nutricionistaId, input.chave)
        .catch(() => undefined);
    }
    await notificacoes.sincronizar(input);
  }

  // Última execução do motor por nutricionista (throttle da leitura,
  // ver INTERVALO_MINIMO_REGRAS_LEITURA_MS). Em memória: reiniciar a
  // API só faz a próxima leitura rodar o motor uma vez.
  const ultimaExecucaoRegras = new Map<string, number>();

  // Motor de regras para um nutricionista: roda todas as regras na ordem
  // e nunca deixa uma regra falhar as outras (cada uma tem seu try/catch).
  // Usado pelo agendador e pela listagem (rede de segurança para janelas
  // perdidas enquanto o sistema estava desligado).
  async function executarRegras(
    nutricionistaId: string,
    agora: Date = new Date()
  ): Promise<void> {
    // Marca ANTES de rodar: leituras concorrentes do mesmo
    // nutricionista não duplicam a execução, e o agendador também
    // alimenta o throttle da leitura.
    ultimaExecucaoRegras.set(nutricionistaId, agora.getTime());
    const config = await carregarConfig(nutricionistaId);
    const hoje = hojeNoFuso(config.timezone, agora);
    const horaAtual = horaNoFuso(config.timezone, agora);
    const regras: Array<() => Promise<void>> = [
      () => garantirAmanha(nutricionistaId, hoje),
      () => garantirConsultaVencida(nutricionistaId, hoje, horaAtual),
      () => garantirDadosFaltando(nutricionistaId),
      () => garantirPagamentoVencido(nutricionistaId, hoje),
      () =>
        garantirRetornoVencido(
          nutricionistaId,
          hoje,
          config.intervaloRetornoDias
        ),
    ];
    for (const regra of regras) {
      try {
        await regra();
      } catch {
        // Uma regra falhar não pode impedir as demais.
      }
    }
  }

  return {
    async list(
      sessionId: string,
      query: NotificationListQuery,
      personaAlvoId?: string | null
    ): Promise<ListNotificationsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      // Rede de segurança com throttle (ver
      // INTERVALO_MINIMO_REGRAS_LEITURA_MS): gera os avisos de janelas
      // perdidas enquanto o sistema estava desligado, no máximo uma
      // vez por minuto por nutricionista. Se falhar, a listagem segue
      // com as notificações já gravadas.
      const ultima = ultimaExecucaoRegras.get(ownerId);
      if (
        ultima === undefined ||
        Date.now() - ultima >= INTERVALO_MINIMO_REGRAS_LEITURA_MS
      ) {
        try {
          await executarRegras(ownerId);
        } catch {
          // A derivação é um complemento: se falhar, a listagem segue.
        }
      }
      const { items, total } = await notificacoes.list(ownerId, query);
      const naoLidas = await notificacoes.countUnread(ownerId);
      return {
        success: true,
        data: { items, page: query.page, pageSize: query.pageSize, total, naoLidas },
      };
    },

    async markAsRead(
      sessionId: string,
      id: string,
      personaAlvoId?: string | null
    ): Promise<MarkNotificationReadResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const record = await notificacoes.markAsRead(ownerId, id);
      if (!record) return { success: false, reason: "NOT_FOUND" };
      return { success: true, data: record };
    },

    async markAllAsRead(
      sessionId: string,
      personaAlvoId?: string | null
    ): Promise<MarkAllNotificationsReadResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const atualizadas = await notificacoes.markAllAsRead(ownerId);
      return { success: true, data: { atualizadas } };
    },

    // Excluir uma notificação do próprio sino registra a dispensa
    // ANTES de apagar: sem ela, uma notificação derivada seria
    // recriada como não lida na próxima leitura (derive-on-read) e a
    // exclusão pareceria não ter funcionado. Registrar primeiro também
    // evita o estado inconsistente (apagada sem dispensa) se o registro
    // falhar — nesse caso nada é apagado e o usuário vê o erro.
    async remove(
      sessionId: string,
      id: string,
      personaAlvoId?: string | null
    ): Promise<DeleteNotificationResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const alvo = await notificacoes.buscarParaDispensa(ownerId, id);
      if (!alvo) return { success: false, reason: "NOT_FOUND" };
      await notificacoes.registrarDispensa({
        nutricionistaId: ownerId,
        chave: alvo.chave,
        conteudoHash: hashConteudo(alvo.titulo, alvo.mensagem),
        titulo: alvo.titulo,
        mensagem: alvo.mensagem,
        criadoEm: alvo.criadoEm,
        remetenteId: alvo.remetenteId,
        loteId: alvo.loteId,
      });
      const removida = await notificacoes.remove(ownerId, id);
      if (!removida) return { success: false, reason: "NOT_FOUND" };
      return { success: true };
    },

    // "Limpar lidas" do sino: apaga só as notificações já lidas do dono,
    // em lote (a lista do sino carrega só a primeira página — apagar por
    // item deixaria as lidas das outras páginas para trás). As não lidas
    // nunca são apagadas: são trabalho pendente. Cada lida apagada
    // registra uma dispensa ANTES da exclusão — sem ela, as derivadas
    // cuja condição persiste seriam recriadas como não lidas na próxima
    // leitura e o sino "voltaria" logo após limpar (era o bug relatado:
    // a #62 documentava a recriação como esperada). A dispensa vale
    // para o conteúdo exato: se a condição mudar, a notificação é
    // recriada normalmente.
    async limparLidas(
      sessionId: string,
      personaAlvoId?: string | null
    ): Promise<ClearReadNotificationsResult> {
      const dono = await resolvePersonaOwner({ sessions, nutritionists }, sessionId, personaAlvoId);
      if (!dono.success) return dono;
      const ownerId = dono.ownerId;
      const lidas = await notificacoes.listarLidasParaDispensa(ownerId);
      for (const item of lidas) {
        await notificacoes.registrarDispensa({
          nutricionistaId: ownerId,
          chave: item.chave,
          conteudoHash: hashConteudo(item.titulo, item.mensagem),
          titulo: item.titulo,
          mensagem: item.mensagem,
          criadoEm: item.criadoEm,
          remetenteId: item.remetenteId,
          loteId: item.loteId,
        });
      }
      const removidas = await notificacoes.removerLidas(ownerId);
      return { success: true, data: { removidas } };
    },

    // Criação a partir de eventos reais (pagamento pendente ao concluir).
    // Best-effort: nunca lança, para não quebrar a operação que a gerou.
    async criar(input: NotificationCreateInput): Promise<void> {
      try {
        await notificacoes.criarSeNaoExiste(input);
      } catch {
        // Notificação é informativa; o evento já aconteceu.
      }
    },

    // Motor de regras para todos os nutricionistas (usado pelo
    // agendador). Um nutricionista falhar não impede os demais.
    async rodarRegrasParaTodos(agora: Date = new Date()): Promise<void> {
      const todos = await nutritionists.findAllWithSubscription();
      for (const nutricionista of todos) {
        try {
          await executarRegras(nutricionista.id, agora);
        } catch {
          // Segue para o próximo nutricionista.
        }
      }
    },

    // Envio por e-mail dos avisos pendentes (usado pelo agendador, logo
    // após o motor de regras). Sem o serviço de e-mail, não faz nada.
    async enviarEmailsPendentes(): Promise<{
      enviados: number;
      ignorados: number;
      falhas: number;
    }> {
      if (!emails) return { enviados: 0, ignorados: 0, falhas: 0 };
      return emails.enviarPendentes();
    },

    // Aviso do admin: uma linha por destinatário, mesmo lote. O remetente
    // não recebe o próprio aviso.
    async criarAviso(
      sessionId: string,
      input: AdminBroadcastCreateInput
    ): Promise<CreateBroadcastResult> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const adminId = admin.adminId;
      let destinatarios: { id: string; nome: string }[];
      if (input.destino.tipo === "todos") {
        const todos = await nutritionists.findAllWithSubscription();
        destinatarios = todos
          .filter((nutricionista) => nutricionista.id !== adminId)
          .map((nutricionista) => ({
            id: nutricionista.id,
            nome: nutricionista.nome,
          }));
      } else {
        const alvo = await nutritionists.findWithSubscription(
          input.destino.nutricionistaId
        );
        if (!alvo || alvo.deletadoEm) return { success: false, reason: "NOT_FOUND" };
        destinatarios = [{ id: alvo.id, nome: alvo.nome }];
      }
      const loteId = randomUUID();
      for (const destinatario of destinatarios) {
        await notificacoes.criarSeNaoExiste({
          nutricionistaId: destinatario.id,
          tipo: "aviso",
          titulo: input.titulo,
          mensagem: input.mensagem,
          link: null,
          remetenteId: adminId,
          loteId,
          chave: `aviso:${loteId}:${destinatario.id}`,
        });
      }
      return {
        success: true,
        data: {
          loteId,
          titulo: input.titulo,
          mensagem: input.mensagem,
          total: destinatarios.length,
        },
      };
    },

    // Avisos enviados pelo admin, agrupados por lote (envio). O
    // destinatário original é a união das cópias sobreviventes com as
    // dispensas (quem leu e apagou a cópia do próprio sino): sem as
    // dispensas, o `total` encolheria a cada limpeza e o lote sumiria
    // da lista quando todos apagassem — justamente quando a tag "Todos
    // receberam" deveria aparecer. `lidas` conta quem consumiu o aviso
    // (leu a cópia ou a apagou depois de ler); `todosReceberam` é
    // `total > 0 && lidas === total`.
    async listarAvisos(
      sessionId: string,
      page: number,
      pageSize: number
    ): Promise<ListBroadcastsResult> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const adminId = admin.adminId;
      const rows = await notificacoes.listByRemetente(adminId);
      const nomes = new Map(
        (await nutritionists.findAllWithSubscription()).map((nutricionista) => [
          nutricionista.id,
          nomeComPrefixo(nutricionista.nome, nutricionista.prefixoNome),
        ])
      );
      type DestinatarioInterno = {
        nome: string;
        lida: boolean;
        dispensada: boolean;
      };
      type GrupoInterno = {
        loteId: string;
        titulo: string;
        mensagem: string;
        criadoEm: string;
        destinatarios: Map<string, DestinatarioInterno>;
      };
      const grupos = new Map<string, GrupoInterno>();
      for (const row of rows) {
        const loteId = row.loteId ?? row.id;
        let grupo = grupos.get(loteId);
        if (!grupo) {
          grupo = {
            loteId,
            titulo: row.titulo,
            mensagem: row.mensagem,
            criadoEm: row.criadoEm,
            destinatarios: new Map(),
          };
          grupos.set(loteId, grupo);
        }
        grupo.destinatarios.set(row.nutricionistaId, {
          nome: nomes.get(row.nutricionistaId) ?? "Nutricionista",
          lida: row.lida,
          dispensada: false,
        });
      }
      // Cópias apagadas pelos destinatários: entram como dispensadas
      // (receberam o aviso) e recriam o lote quando nenhuma cópia
      // sobreviveu — é o que mantém o lote visível como "Todos
      // receberam" depois que todos limparam o sino.
      const dispensas = await notificacoes
        .listarDispensasPorRemetente(adminId)
        .catch(() => []);
      for (const dispensa of dispensas) {
        if (!dispensa.loteId) continue;
        let grupo = grupos.get(dispensa.loteId);
        if (!grupo) {
          grupo = {
            loteId: dispensa.loteId,
            titulo: dispensa.titulo,
            mensagem: dispensa.mensagem,
            criadoEm: dispensa.criadoEm.toISOString(),
            destinatarios: new Map(),
          };
          grupos.set(dispensa.loteId, grupo);
        }
        if (grupo.destinatarios.has(dispensa.nutricionistaId)) continue;
        grupo.destinatarios.set(dispensa.nutricionistaId, {
          nome: nomes.get(dispensa.nutricionistaId) ?? "Nutricionista",
          lida: false,
          dispensada: true,
        });
      }
      const items: AdminBroadcast[] = [...grupos.values()]
        .map((grupo) => {
          const destinatarios = [...grupo.destinatarios.entries()].map(
            ([nutricionistaId, info]) => ({
              nutricionistaId,
              nome: info.nome,
              lida: info.lida,
            })
          );
          const lidas = [...grupo.destinatarios.values()].filter(
            (info) => info.lida || info.dispensada
          ).length;
          const total = destinatarios.length;
          return {
            loteId: grupo.loteId,
            titulo: grupo.titulo,
            mensagem: grupo.mensagem,
            criadoEm: grupo.criadoEm,
            total,
            lidas,
            todosReceberam: total > 0 && lidas === total,
            destinatarios,
          };
        })
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
      const total = items.length;
      const inicio = (page - 1) * pageSize;
      return {
        success: true,
        data: {
          items: items.slice(inicio, inicio + pageSize),
          page,
          pageSize,
          total,
        },
      };
    },

    // Exclusão de um aviso enviado pelo admin: apaga o lote inteiro
    // (todas as cópias, uma por destinatário). Só avisos deste admin
    // podem ser apagados por aqui — o `removerPorLote` trava pelo
    // remetente e pelo tipo "aviso", então notificações automáticas do
    // motor de eventos nunca entram. O `DELETE /notifications/:id` não
    // serve para isso: ele só apaga notificações do próprio dono, e as
    // cópias do aviso pertencem aos destinatários.
    async removerAviso(
      sessionId: string,
      loteId: string
    ): Promise<DeleteBroadcastResult> {
      const admin = await requireAdmin(sessionId);
      if (!admin.success) return admin;
      const adminId = admin.adminId;
      const rows = await notificacoes.listByRemetente(adminId);
      const doLote = rows.filter((row) => row.loteId === loteId);
      let titulo: string;
      let removidas = 0;
      if (doLote.length > 0) {
        titulo = doLote[0]!.titulo;
        removidas = await notificacoes.removerPorLote(adminId, loteId);
        if (removidas === 0) return { success: false, reason: "NOT_FOUND" };
      } else {
        // Lote sem cópias sobreviventes: todos os destinatários já
        // leram e apagaram — o lote só existe nas dispensas. Ainda pode
        // ser excluído da central (some da lista); não há cópias para
        // remover dos sinos, então `removidas` fica 0.
        const dispensas =
          await notificacoes.listarDispensasPorRemetente(adminId);
        const doLoteDispensas = dispensas.filter(
          (dispensa) => dispensa.loteId === loteId
        );
        if (doLoteDispensas.length === 0)
          return { success: false, reason: "NOT_FOUND" };
        titulo = doLoteDispensas[0]!.titulo;
      }
      // As dispensas das cópias somem junto — senão o lote reapareceria
      // na central como "Todos receberam" logo após ser excluído.
      await notificacoes.removerDispensasPorLote(adminId, loteId);
      await audit.record({
        nutricionistaId: adminId,
        acao: "AVISO_EXCLUIDO",
        entidade: "notificacao",
        entidadeId: loteId,
        detalhes: `Aviso "${titulo}" excluído — ${removidas} ${removidas === 1 ? "cópia removida" : "cópias removidas"} dos sinos.`,
      });
      return {
        success: true,
        data: { loteId, titulo, removidas },
      };
    },
  };
}

// Notificação de pagamento pendente: criada ao concluir uma consulta
// particular cujo lançamento nasce com status pendente.
export function pagamentoPendenteNotificationInput(
  nutricionistaId: string,
  agendamento: {
    id: string;
    pacienteId: string | null;
    pacienteNome: string;
    data: string;
  },
  valor: number
): NotificationCreateInput {
  return {
    nutricionistaId,
    tipo: "pagamento",
    titulo: `Pagamento pendente de ${agendamento.pacienteNome}`,
    mensagem: `Consulta de ${formatarDataBR(agendamento.data)} — ${formatarReais(valor)} ainda não foi paga.`,
    link: "/app/financeiro",
    agendamentoId: agendamento.id,
    pacienteId: agendamento.pacienteId,
    chave: `pagamento:${agendamento.id}`,
  };
}
