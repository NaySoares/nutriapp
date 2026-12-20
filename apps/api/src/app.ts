import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import sensible from "@fastify/sensible";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { ASAAS_WEBHOOK_RATE_LIMIT, AUTH_RATE_LIMITS, MENSAGEM_RATE_LIMIT, PLANO_EMAIL_RATE_LIMIT, RECIBO_VERIFICACAO_RATE_LIMIT, rateLimitOptions } from "./rateLimit.js";
import { PrismaClient } from "@prisma/client";
import { apiErrorSchema, healthResponseSchema } from "@salgaapp/shared";
import { sendPasswordResetEmail, sendVerificationEmail, sendExistingAccountNoticeEmail, sendAccountRestoreEmail, sendAccountDeletedEmail, sendEmailChangeConfirmationEmail, sendEmailChangedNotificationEmail, type EmailChangeConfirmationEmail, type EmailChangedNotificationEmail } from "./email.js";
import { createAuthController } from "./controllers/authController.js";
import { validateSessionSecrets } from "./sessionSecret.js";
import { createAuthService, type AuthEmailSenders } from "./services/authService.js";
import { createEmailChangeController } from "./controllers/emailChangeController.js";
import { createEmailChangeService } from "./services/emailChangeService.js";
import { createAuditController } from "./controllers/auditController.js";
import { createAuditService } from "./services/auditService.js";
import { createRequireAdmin } from "./middleware/requireAdmin.js";
import { createProfileController } from "./controllers/profileController.js";
import { createS3LogoStorage, createProfileService } from "./services/profileService.js";
import { createPatientController } from "./controllers/patientController.js";
import { createPatientService } from "./services/patientService.js";
import { createMeasurementController } from "./controllers/measurementController.js";
import { createMeasurementService } from "./services/measurementService.js";
import { createAppointmentService } from "./services/appointmentService.js";
import { createAppointmentController } from "./controllers/appointmentController.js";
import { createFinanceService } from "./services/financeService.js";
import { createFinanceController } from "./controllers/financeController.js";
import { createReportService } from "./services/reportService.js";
import { createReportController } from "./controllers/reportController.js";
import { createFoodService } from "./services/foodService.js";
import { createAlergicoService } from "./services/alergicoService.js";
import { createFoodController } from "./controllers/foodController.js";
import { createAlergicoController } from "./controllers/alergicoController.js";
import { createMedidaCaseiraService } from "./services/medidaCaseiraService.js";
import { createMedidaCaseiraController } from "./controllers/medidaCaseiraController.js";
import { authenticate } from "./middleware/authenticate.js";
import { requireCsrf } from "./middleware/csrf.js";
import { createRepositories } from "./repositories/index.js";
import { createMealService } from "./services/mealService.js";
import { createMealController } from "./controllers/mealController.js";
import { createPlanService } from "./services/planService.js";
import { createPlanController } from "./controllers/planController.js";
import { createPatientPlanService } from "./services/patientPlanService.js";
import { createPatientPlanController } from "./controllers/patientPlanController.js";
import { createSubscriptionService } from "./services/subscriptionService.js";
import { createSubscriptionController } from "./controllers/subscriptionController.js";
import { createAsaasHttpGateway } from "./services/asaasGateway.js";
import { createAdminService } from "./services/adminService.js";
import { createAdminController } from "./controllers/adminController.js";
import { createNotificationService } from "./services/notificationService.js";
import { createNotificationEmailService } from "./services/notificationEmailService.js";
import { createNotificationController } from "./controllers/notificationController.js";
import { createNotificationScheduler } from "./services/notificationScheduler.js";
import { createProntuarioService } from "./services/prontuarioService.js";
import { createProntuarioController } from "./controllers/prontuarioController.js";
import { createLembreteService } from "./services/lembreteService.js";
import { createLembreteController } from "./controllers/lembreteController.js";
import { createAccountService } from "./services/accountService.js";
import { createAccountController } from "./controllers/accountController.js";
import { createContaSomenteLeituraGuard } from "./middleware/contaSomenteLeitura.js";
import { createLgpdService } from "./services/lgpdService.js";
import { createLgpdController } from "./controllers/lgpdController.js";
import { createConsentimentoGuard } from "./middleware/consentimento.js";
import { createTourService } from "./services/tourService.js";
import { createTourController } from "./controllers/tourController.js";
import { sendPedidoLgpdAdminEmail, sendPedidoLgpdRespostaEmail } from "./email.js";
import { createSubscriptionEmailService } from "./services/subscriptionEmailService.js";
import { createRetencaoService } from "./services/retencaoService.js";
import { createRetencaoScheduler } from "./services/retencaoScheduler.js";
import { createContaPacienteController } from "./controllers/contaPacienteController.js";
import { createAcessoPacienteService } from "./services/acessoPacienteService.js";
import { createPacienteAuthService } from "./services/pacienteAuthService.js";
import { createPacienteAuthGuard } from "./middleware/pacienteAuth.js";
import { createDiarioController } from "./controllers/diarioController.js";
import { createDiarioService } from "./services/diarioService.js";
import { createMetaPacienteController } from "./controllers/metaPacienteController.js";
import { createMetaPacienteService } from "./services/metaPacienteService.js";
import { createConsultaPacienteController } from "./controllers/consultaPacienteController.js";
import { createConsultaPacienteService } from "./services/consultaPacienteService.js";
import { createMensagemPacienteController } from "./controllers/mensagemPacienteController.js";
import { createMensagemPacienteService } from "./services/mensagemPacienteService.js";
import { createPacientePermissaoGuard } from "./middleware/pacientePermissao.js";
import { createNotificacaoPacienteController } from "./controllers/notificacaoPacienteController.js";
import { createNotificacaoPacienteService } from "./services/notificacaoPacienteService.js";
import { createSaudePacienteController } from "./controllers/saudePacienteController.js";
import { createSaudePacienteService } from "./services/saudePacienteService.js";
import { createS3DocumentoPacienteStorage } from "./services/documentoPacienteStorage.js";
import { createPacientePlanoController } from "./controllers/pacientePlanoController.js";
import { createPacientePlanoService } from "./services/pacientePlanoService.js";
import { createResumoAppPacienteController } from "./controllers/resumoAppPacienteController.js";
import { createResumoAppPacienteService } from "./services/resumoAppPacienteService.js";

export type BuildAppOptions = {
  /**
   * Agendador de notificações (laço de 5 min que roda o motor de regras).
   * Desligado por padrão: os testes não passam a opção, então nenhum
   * timer existe neles. O `server.ts` (entrada real) liga.
   */
  notificationScheduler?: { enabled?: boolean; intervalMs?: number };
  /**
   * Armazenamento dos documentos do paciente (pacote 7). Sem a
   * opção, vale o bucket privado de arquivos de paciente
   * (`S3_BUCKET_PACIENTES`); os testes injetam um falso em memória
   * para exercitar upload/download sem bucket real.
   */
  documentoPacienteStorage?: import("./services/documentoPacienteStorage.js").DocumentoPacienteStorage;
  /**
   * Armazenamento da foto da refeição (fechamento do aplicativo).
   * Sem a opção, vale o bucket privado de arquivos de paciente
   * (`S3_BUCKET_PACIENTES`); os testes injetam um falso em memória.
   */
  fotoRefeicaoStorage?: import("./services/fotoRefeicaoStorage.js").FotoRefeicaoStorage;
};

const defaultAuthEmailSenders: AuthEmailSenders = {
  sendResetEmail: sendPasswordResetEmail,
  sendVerificationEmail,
  sendExistingAccountEmail: sendExistingAccountNoticeEmail,
  sendAccountRestoreEmail,
};

export async function buildApp(
  prisma = new PrismaClient(),
  emails: AuthEmailSenders = defaultAuthEmailSenders,
  options: BuildAppOptions = {},
  sendChangeConfirmationEmail: (email: EmailChangeConfirmationEmail) => Promise<void> = sendEmailChangeConfirmationEmail,
  sendChangedNotificationEmail: (email: EmailChangedNotificationEmail) => Promise<void> = sendEmailChangedNotificationEmail,
): Promise<FastifyInstance> {
  // Segredo de sessão validado na inicialização (segurança item 5 —
  // B2): em produção, ausente/fraco derruba a subida aqui, em vez de
  // responder 500 em toda rota autenticada. O `server.ts` valida
  // sempre, em qualquer ambiente.
  if (process.env.NODE_ENV === "production") validateSessionSecrets();
  const app = Fastify({
    logger: {
      transport: process.env.NODE_ENV === "development"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined
    },
    // A API roda atrás de um único reverse proxy (Caddy), que preenche
    // X-Forwarded-For. Sem confiar no proxy, `request.ip` seria sempre o
    // endereço do Caddy e o rate limit viraria um balde único para todos
    // os usuários. Confia-se só em endereços de rede privada/loopback
    // (o Caddy no Compose e o `localhost` em dev): um cliente direto com
    // IP público não é confiável como proxy, então um X-Forwarded-For
    // forjado por ele é ignorado e `request.ip` é o socket.
    trustProxy: ["loopback", "uniquelocal"]
  });
  app.decorateRequest("authSession", null);
  app.decorateRequest("pacienteSession", null);

  // Cabeçalhos de segurança em toda resposta da API (achado A4).
  // Em produção o Caddy (docker/Caddyfile.prod) aplica os mesmos
  // cabeçalhos na borda — inclusive nas respostas de /api —, mas a
  // API não depende disso: acesso direto (dev, diagnóstico) também
  // responde com eles. A CSP da API é a mais fechada possível
  // (`default-src 'none'`): a API só devolve JSON/imagem/download,
  // nunca HTML para renderizar. O HSTS só vai quando a requisição
  // chegou por HTTPS (atrás do Caddy, via X-Forwarded-Proto com o
  // trustProxy acima) ou em produção — em dev HTTP ele fixaria
  // HTTPS no localhost e quebraria o ambiente local.
  app.addHook("onRequest", async (request, reply) => {
    reply.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (request.protocol === "https" || process.env.NODE_ENV === "production") {
      reply.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
  });

  void app.register(sensible);
  void app.register(cookie);
  void app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  // O `await` é obrigatório: o plugin instala um hook `onRoute` que lê o
  // `config.rateLimit` de cada rota no momento em que ela é declarada.
  // NÃO REMOVER, risto do rate limit ser ignorado silenciosamente.
  await app.register(rateLimit, rateLimitOptions);

  const repositories = createRepositories(prisma);

  // O logger do Fastify (pino) recebe a falha de gravação da
  // auditoria como erro estruturado (B3) — ver auditService.
  const auditService = createAuditService({ audit: repositories.auditoria, logger: app.log });

  const auth = createAuthController(createAuthService({
    nutritionists: repositories.nutritionists,
    sessions: repositories.sessions,
    passwordResets: repositories.passwordResets,
    emailVerifications: repositories.emailVerifications,
    audit: auditService,
    subscriptions: repositories.subscriptions,
    conta: repositories.conta,
    cobrancaConfigurada: createAsaasHttpGateway().configured,
  }, emails));

  const audit = createAuditController(auditService);

  const emailChange = createEmailChangeController(createEmailChangeService({
    sessions: repositories.sessions,
    nutritionists: repositories.nutritionists,
    emailChanges: repositories.emailChanges,
    audit: auditService,
  }, sendChangeConfirmationEmail, sendChangedNotificationEmail));

  const requireAdmin = createRequireAdmin({
    sessions: repositories.sessions,
    nutritionists: repositories.nutritionists,
  });

  const profile = createProfileController(createProfileService({
    sessions: repositories.sessions,
    nutritionists: repositories.nutritionists,
    settings: repositories.settings,
    storage: createS3LogoStorage(),
    audit: auditService,
    cobrancaConfigurada: createAsaasHttpGateway().configured,
  }));

  const patients = createPatientController(createPatientService({
    sessions: repositories.sessions,
    patients: repositories.patients,
    appointments: repositories.appointments,
    settings: repositories.settings,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    contasPaciente: repositories.contasPaciente,
  }));

  const measurements = createMeasurementController(createMeasurementService({
    sessions: repositories.sessions,
    measurements: repositories.measurements,
    patients: repositories.patients,
    settings: repositories.settings,
    appointments: repositories.appointments,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  }));

  const notificationService = createNotificationService({
    sessions: repositories.sessions,
    notificacoes: repositories.notificacoes,
    appointments: repositories.appointments,
    settings: repositories.settings,
    patients: repositories.patients,
    measurements: repositories.measurements,
    lancamentos: repositories.lancamentos,
    reports: repositories.reports,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    emails: createNotificationEmailService({
      notificacoes: repositories.notificacoes,
      settings: repositories.settings,
      nutritionists: repositories.nutritionists,
      log: app.log,
    }),
  });
  const notifications = createNotificationController(notificationService);

  const prontuario = createProntuarioController(createProntuarioService({
    sessions: repositories.sessions,
    patients: repositories.patients,
    prontuarios: repositories.prontuarios,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  }));

  const lembretes = createLembreteController(createLembreteService({
    sessions: repositories.sessions,
    patients: repositories.patients,
    lembretes: repositories.lembretes,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  }));

  const appointments = createAppointmentController(createAppointmentService({
    sessions: repositories.sessions,
    appointments: repositories.appointments,
    patients: repositories.patients,
    lancamentos: repositories.lancamentos,
    settings: repositories.settings,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    notificacoes: notificationService,
  }));

  const finance = createFinanceController(createFinanceService({
    sessions: repositories.sessions,
    lancamentos: repositories.lancamentos,
    patients: repositories.patients,
    settings: repositories.settings,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  }));

  const reports = createReportController(createReportService({
    sessions: repositories.sessions,
    appointments: repositories.appointments,
    lancamentos: repositories.lancamentos,
    settings: repositories.settings,
    reports: repositories.reports,
    patients: repositories.patients,
    nutritionists: repositories.nutritionists,
  }));

  const foods = createFoodController(createFoodService({
    sessions: repositories.sessions,
    foods: repositories.foods,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  }));

  const alergicos = createAlergicoController(createAlergicoService({
    sessions: repositories.sessions,
    alergicos: repositories.alergicos,
    audit: auditService,
  }));

  const medidasCaseiras = createMedidaCaseiraController(createMedidaCaseiraService({
    sessions: repositories.sessions,
    medidas: repositories.medidasCaseiras,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  }));

  const meals = createMealController(createMealService({
    sessions: repositories.sessions,
    meals: repositories.meals,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    medidas: repositories.medidasCaseiras,
  }));

  const plans = createPlanController(createPlanService({
    sessions: repositories.sessions,
    plans: repositories.plans,
    nutritionists: repositories.nutritionists,
    patients: repositories.patients,
    audit: auditService,
    medidas: repositories.medidasCaseiras,
  }));

  const patientPlans = createPatientPlanController(createPatientPlanService({
    sessions: repositories.sessions,
    patientPlans: repositories.patientPlans,
    patients: repositories.patients,
    measurements: repositories.measurements,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    medidas: repositories.medidasCaseiras,
  }));

  // Uma instância do gateway para assinatura, conta e admin (o admin
  // cancela no Asaas ao cancelar a assinatura/conceder VIP).
  const asaasGateway = createAsaasHttpGateway();
  // E-mails transacionais da assinatura (cobrança gerada, pagamento
  // confirmado, vencida, cancelamento, fim de teste/tolerância):
  // disparados pelo webhook e pelo admin, com fim de teste/tolerância
  // e reenvio de pendentes na varredura do agendador abaixo.
  const subscriptionEmails = createSubscriptionEmailService({
    emails: repositories.emailsAssinatura,
    nutritionists: repositories.nutritionists,
    subscriptions: repositories.subscriptions,
    cobrancas: repositories.cobrancas,
    log: app.log,
  });

  const subscriptions = createSubscriptionController(createSubscriptionService({
    sessions: repositories.sessions,
    subscriptions: repositories.subscriptions,
    gateway: asaasGateway,
    nutritionists: repositories.nutritionists,
    cobrancas: repositories.cobrancas,
    audit: auditService,
    emailsAssinatura: subscriptionEmails,
  }));

  const logoStorage = createS3LogoStorage();
  const accountService = createAccountService({
    sessions: repositories.sessions,
    nutritionists: repositories.nutritionists,
    subscriptions: repositories.subscriptions,
    conta: repositories.conta,
    gateway: asaasGateway,
    audit: auditService,
    sendAccountDeletedEmail,
  });
  const account = createAccountController(accountService);

  // LGPD: consentimento obrigatório (modal no primeiro login e a
  // cada versão nova do termo) e pedidos de direitos avaliados pelo
  // admin (ver docs/decisoes.md).
  const lgpd = createLgpdController(createLgpdService({
    sessions: repositories.sessions,
    nutritionists: repositories.nutritionists,
    lgpd: repositories.lgpd,
    account: accountService,
    audit: auditService,
    sendPedidoAdminEmail: sendPedidoLgpdAdminEmail,
    sendPedidoRespostaEmail: sendPedidoLgpdRespostaEmail,
  }));
  // Tour de boas-vindas (onboarding): estado "já vi" por usuário,
  // lido/gravado pelo dono da sessão (bloqueado em persona). As
  // rotas ficam atrás do guard de consentimento: sem aceitar os
  // termos, o tour nem é consultado com sucesso.
  const tour = createTourController(createTourService({
    sessions: repositories.sessions,
    tour: repositories.tour,
  }));
  const consentimento = createConsentimentoGuard({
    sessions: repositories.sessions,
    lgpd: repositories.lgpd,
  });

  // Contas do paciente no aplicativo (fundação mobile, pacote 2):
  // liberação pela nutricionista na ficha e autenticação do paciente
  // com tokens Bearer e sessão limitada até trocar a senha padrão e
  // consentir o termo vigente (ver docs/decisoes.md).
  const contaPaciente = createContaPacienteController({
    acesso: createAcessoPacienteService({
      sessions: repositories.sessions,
      patients: repositories.patients,
      contasPaciente: repositories.contasPaciente,
      configuracoesSistema: repositories.configuracoesSistema,
      nutritionists: repositories.nutritionists,
      audit: auditService,
    }),
    pacienteAuth: createPacienteAuthService({
      contasPaciente: repositories.contasPaciente,
      configuracoesSistema: repositories.configuracoesSistema,
      audit: auditService,
    }),
  });
  const pacienteAuth = createPacienteAuthGuard({
    contasPaciente: repositories.contasPaciente,
  });
  // Metas do paciente (pacote 6): conjunto montado na ficha e
  // progresso/anotação no aplicativo. Atendimento pausado não
  // bloqueia metas (são do paciente, como o diário).
  const metasPacienteService = createMetaPacienteService({
    sessions: repositories.sessions,
    patients: repositories.patients,
    metas: repositories.metasPaciente,
    contasPaciente: repositories.contasPaciente,
    nutritionists: repositories.nutritionists,
    audit: auditService,
  });
  const metasPaciente = createMetaPacienteController(metasPacienteService);

  // Saúde e evolução do paciente (pacote 7): anotação de
  // peso/medidas/bem-estar e exames/documentos no aplicativo,
  // leitura e download na ficha. Atendimento pausado não bloqueia a
  // saúde (é do paciente, como diário e metas).
  const documentoPacienteStorage =
    options.documentoPacienteStorage ?? createS3DocumentoPacienteStorage();
  const saudePacienteService = createSaudePacienteService({
    sessions: repositories.sessions,
    patients: repositories.patients,
    saude: repositories.saudePaciente,
    contasPaciente: repositories.contasPaciente,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    storage: documentoPacienteStorage,
  });
  const saudePaciente = createSaudePacienteController(saudePacienteService);

  // Diário alimentar do paciente (pacote 5): registro no aplicativo e
  // leitura da nutricionista na ficha. O atendimento pausado não
  // bloqueia o diário — as rotas do paciente não ligam o guard de
  // permissão (só consulta nova e mensagem nova pausam).
  const diarioService = createDiarioService({
    diario: repositories.diario,
    contasPaciente: repositories.contasPaciente,
    sessions: repositories.sessions,
    patients: repositories.patients,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    ...(options.fotoRefeicaoStorage
      ? { fotoStorage: options.fotoRefeicaoStorage }
      : {}),
  });
  const diario = createDiarioController(diarioService);

  // Consultas do paciente (pacote 8): histórico, horários livres do
  // expediente dela, marcar/remarcar/cancelar com prazo, reaproveitando
  // a agenda existente. Marcar nova e remarcar ligam o guard de
  // permissão nas rotas (atendimento pausado pausa as duas); listar,
  // horários e cancelar não — as já marcadas e o histórico continuam
  // e cancelar continua permitido na pausa.
  const consultasPaciente = createConsultaPacienteController(
    createConsultaPacienteService({
      contasPaciente: repositories.contasPaciente,
      appointments: repositories.appointments,
      settings: repositories.settings,
      audit: auditService,
      notificacoes: notificationService,
    }),
  );
  const podeMarcarConsulta = createPacientePermissaoGuard({
    contasPaciente: repositories.contasPaciente,
    permissao: "marcarConsulta",
  });
  // Início e plano alimentar do paciente (pacote 4): resumo do dia,
  // plano atual/anteriores em leitura e lista de compras marcável.
  // Atendimento pausado não bloqueia (só consulta nova/mensagem nova).
  const pacientePlano = createPacientePlanoController(
    createPacientePlanoService({
      contasPaciente: repositories.contasPaciente,
      planosPaciente: repositories.planosPacienteApp,
      settings: repositories.settings,
    }),
  );

  // Notificações do paciente (pacote 10): preferências por tipo,
  // horário de silêncio, registro do aparelho para push e lembretes
  // derivados (consulta/refeição/metas) no agendador abaixo. O
  // gancho `notificarPaciente` já está ligado às mensagens (pacote
  // 9, resposta da nutricionista avisa o paciente logo abaixo);
  // remarcar/cancelar pelo próprio paciente (pacote 8) não avisa a
  // si mesmo — o gancho fica declarado para a remarcação feita pela
  // nutricionista na agenda da web.
  const notificacaoPacienteService = createNotificacaoPacienteService({
    notificacoes: repositories.notificacoesPaciente,
    contasPaciente: repositories.contasPaciente,
    log: app.log,
  });
  const notificacoesPaciente = createNotificacaoPacienteController(
    notificacaoPacienteService,
  );
  // Mensagens paciente–nutricionista (pacote 9): caixa de correios
  // na ficha e no aplicativo. Enviar mensagem nova do paciente liga
  // o guard de permissão do pacote 3 — com o atendimento pausado o
  // envio pausa com aviso acolhedor, e o histórico continua legível.
  const mensagensPacienteService = createMensagemPacienteService({
    sessions: repositories.sessions,
    patients: repositories.patients,
    mensagens: repositories.mensagensPaciente,
    contasPaciente: repositories.contasPaciente,
    nutritionists: repositories.nutritionists,
    audit: auditService,
    notificacoes: notificationService,
    avisarPaciente: notificacaoPacienteService.notificarPaciente,
  });
  const mensagensPaciente = createMensagemPacienteController(
    mensagensPacienteService,
  );
  // Resumo rápido do aplicativo para o modal da listagem: compõe as
  // leituras das abas (diário/metas/saúde/mensagens), somente leitura
  // e sem marcar mensagem como lida.
  const resumoAppPaciente = createResumoAppPacienteController(
    createResumoAppPacienteService({
      diario: diarioService,
      metas: metasPacienteService,
      saude: saudePacienteService,
      mensagens: mensagensPacienteService,
    }),
  );
  const pacientePodeEnviarMensagem = createPacientePermissaoGuard({
    contasPaciente: repositories.contasPaciente,
    permissao: "enviarMensagem",
  });

  // Somente-leitura por assinatura (bloqueio sem pagar, decisão de
  // 2026-12-18): recusa mutações nas rotas privadas, libera leituras
  // e a allowlist (assinar, senha, deletar de novo). O bloqueio geral
  // só vale com o Asaas configurado.
  const contaSomenteLeitura = createContaSomenteLeituraGuard({
    sessions: repositories.sessions,
    nutritionists: repositories.nutritionists,
    cobrancaConfigurada: createAsaasHttpGateway().configured,
  });

  const admin = createAdminController({
    admin: createAdminService({
      sessions: repositories.sessions,
      nutritionists: repositories.nutritionists,
      subscriptions: repositories.subscriptions,
      cobrancas: repositories.cobrancas,
      plataforma: repositories.plataforma,
      configuracoesSistema: repositories.configuracoesSistema,
      broadcastsEmail: repositories.broadcastsEmail,
      audit: auditService,
      gateway: asaasGateway,
      emailsAssinatura: subscriptionEmails,
    }),
    notificacoes: notificationService,
  });

  // Agendador de notificações (ver notificationScheduler.ts): só quando
  // a opção é passada (o server.ts liga; os testes não). O agendador
  // diário da retenção de dados (ver retencaoScheduler.ts) liga junto,
  // no mesmo interruptor: quem roda a API de verdade roda os dois.
  if (options.notificationScheduler?.enabled) {
    const scheduler = createNotificationScheduler(
      {
        rodarRegrasParaTodos: async () => {
          const resultado =
            await notificationService.rodarRegrasParaTodos();
          // Lembretes do paciente no aplicativo (pacote 10) no mesmo
          // tick de 5 min: dedupe por chave única, silêncio e
          // preferências decidem dentro do serviço.
          await notificacaoPacienteService.rodarLembretesPaciente();
          return resultado;
        },
        // No mesmo tick: lembretes por e-mail e a varredura dos
        // e-mails de assinatura (fim de teste/tolerância e reenvio
        // de pendentes). A varredura nunca lança.
        enviarEmailsPendentes: async () => {
          const resultado =
            await notificationService.enviarEmailsPendentes();
          await subscriptionEmails.varrerPrazos();
          return resultado;
        },
      },
      {
        intervalMs: options.notificationScheduler.intervalMs,
        log: app.log,
      },
    );
    scheduler.start();
    const retencaoScheduler = createRetencaoScheduler(
      createRetencaoService({
        retencao: repositories.retencao,
        // Drenagem da fila de exclusão de arquivos por origem:
        // logo sai do bucket de logos, exame/foto do bucket de
        // arquivos de paciente.
        storages: { logo: logoStorage, paciente: documentoPacienteStorage },
        logger: app.log,
      }),
      { log: app.log },
    );
    retencaoScheduler.start();
    app.addHook("onClose", async () => {
      scheduler.stop();
      retencaoScheduler.stop();
    });
  }

  // O parser de JSON é substituído para devolver erro amigável (400)
  // quando o corpo é inválido, em vez do erro padrão do Fastify. O
  // webhook do Asaas não precisa do corpo bruto: a autenticação é o
  // token do header `asaas-access-token`, não um HMAC do corpo.
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (request, body, done) => {
      // Com `parseAs: "string"` o corpo chega como string; o tipo do
      // Fastify admite Buffer, então normaliza para string aqui.
      const text = typeof body === "string" ? body : body.toString("utf8");
      if (text.trim() === "") {
        done(null, {});
        return;
      }
      try {
        done(null, JSON.parse(text));
      } catch {
        // Sem statusCode, o error handler trataria como 500; JSON
        // inválido é erro do cliente (400, como o parser padrão).
        done(
          Object.assign(new Error("Corpo JSON inválido."), {
            statusCode: 400,
          }),
          undefined,
        );
      }
    },
  );

  // Rotas Públicas
  app.get("/health", async () => healthResponseSchema.parse({ status: "ok", service: "api" }));

  // Webhook do Asaas: rota pública (sem sessão), com verificação do
  // token `asaas-access-token` no serviço. O Caddy faz proxy de /api para cá.
  // Rate limit generoso por IP (ver ASAAS_WEBHOOK_RATE_LIMIT): só contra
  // inundação da rota, nunca a ponto de rejeitar retry legítimo do gateway.
  app.post("/webhooks/asaas", { config: { rateLimit: ASAAS_WEBHOOK_RATE_LIMIT } }, subscriptions.webhook);

  app.post("/auth/register", { config: { rateLimit: AUTH_RATE_LIMITS.register } }, auth.register);
  app.post("/auth/login", { config: { rateLimit: AUTH_RATE_LIMITS.login } }, auth.login);
  app.post("/auth/verify-email", { config: { rateLimit: AUTH_RATE_LIMITS.verifyEmail } }, auth.verifyEmail);
  app.post("/auth/resend-verification", { config: { rateLimit: AUTH_RATE_LIMITS.resendVerification } }, auth.resendVerification);
  app.post("/auth/forgot-password", { config: { rateLimit: AUTH_RATE_LIMITS.forgotPassword } }, auth.forgotPassword);
  app.post("/auth/reset-password", { config: { rateLimit: AUTH_RATE_LIMITS.resetPassword } }, auth.resetPassword);
  // Refresh e logout autenticam por cookie de sessão, então exigem o
  // token anti-CSRF (double-submit) como as rotas privadas. As demais
  // rotas públicas acima não usam cookie de sessão (a credencial é a
  // senha ou o token do corpo) e o webhook tem token próprio — ficam
  // fora da exigência (ver middleware/csrf.ts).
  app.post("/auth/refresh", { config: { rateLimit: AUTH_RATE_LIMITS.refresh }, preHandler: requireCsrf }, auth.refresh);
  app.post("/auth/logout", { preHandler: requireCsrf }, auth.logout);
  // Confirmação da troca de e-mail: pública, como o reset de senha — o
  // token do link é a credencial (ver emailChangeService).
  app.post("/me/email/confirm", { config: { rateLimit: AUTH_RATE_LIMITS.emailChangeConfirm } }, emailChange.confirm);
  // Cancelamento da troca ("Não fui eu", modelo 2): público, mesmo
  // padrão do confirm — o token do link enviado ao endereço antigo é a
  // credencial e vale por 24h a partir da confirmação.
  app.post("/me/email/cancel", { config: { rateLimit: AUTH_RATE_LIMITS.emailChangeCancel } }, emailChange.cancel);
  // Restauração de conta deletada: pública, como o reset de senha — o
  // token do link enviado ao e-mail da conta encerrada é a
  // credencial e prova a posse do endereço (ver accountService).
  app.post("/auth/restaurar-conta/consulta", { config: { rateLimit: AUTH_RATE_LIMITS.restaurarConta } }, account.consultarRestauracao);
  app.post("/auth/restaurar-conta", { config: { rateLimit: AUTH_RATE_LIMITS.restaurarConta } }, account.confirmarRestauracao);
  // Conferência pública do recibo (layout R1): sem login — o código
  // verificador aleatório longo impresso no recibo é a credencial.
  // Rate limit por IP contra varredura; resposta mínima (LGPD) e
  // genérica para código inválido (ver financeService).
  app.post("/public/recibos/verificar", { config: { rateLimit: RECIBO_VERIFICACAO_RATE_LIMIT } }, finance.verificarReciboPublico);

  // Aplicativo do paciente: login/refresh públicos (a credencial é a
  // senha ou o refresh token do corpo; rate limit por IP aqui e por
  // conta no serviço) e logout idempotente (access Bearer e/ou
  // refresh). Sem cookie, sem CSRF — o aplicativo não é navegador.
  app.post("/paciente/auth/login", { config: { rateLimit: AUTH_RATE_LIMITS.pacienteLogin } }, contaPaciente.login);
  app.post("/paciente/auth/refresh", { config: { rateLimit: AUTH_RATE_LIMITS.pacienteRefresh } }, contaPaciente.refresh);
  app.post("/paciente/auth/logout", contaPaciente.logout);

  // Rotas Privadas
  app.register(async (privateApp) => {
    privateApp.addHook("preHandler", authenticate);
    privateApp.addHook("preHandler", requireCsrf);
    privateApp.addHook("preHandler", consentimento);
    privateApp.addHook("preHandler", contaSomenteLeitura);

    privateApp.get("/me", profile.get);
    privateApp.patch("/me", profile.update);
    privateApp.post("/me/password", profile.changePassword);
    privateApp.post("/me/deletar-conta", { config: { rateLimit: AUTH_RATE_LIMITS.deletarConta } }, account.deletarConta);
    privateApp.get("/me/termos", lgpd.statusTermos);
    privateApp.post("/me/consentimento", lgpd.consentir);
    privateApp.get("/me/pedidos-lgpd", lgpd.meusPedidos);
    privateApp.get("/me/tour", tour.status);
    privateApp.post("/me/tour/visto", tour.marcarVisto);
    privateApp.post("/me/pedidos-lgpd", lgpd.criarPedido);
    privateApp.post("/me/sessions/revoke-others", auth.revokeOtherSessions);
    privateApp.post("/me/email/change-request", emailChange.request);
    privateApp.post("/me/logo", profile.uploadLogo);
    privateApp.get("/me/logo", profile.getLogo);
    privateApp.delete("/me/logo", profile.removeLogo);
    privateApp.get("/me/cadastro", profile.getCadastro);
    privateApp.patch("/me/cadastro", profile.updateCadastro);
    privateApp.get("/me/settings", profile.getSettings);
    privateApp.patch("/me/settings", profile.updateSettings);
    privateApp.get("/me/subscription", subscriptions.get);
    privateApp.post("/me/subscription/checkout", subscriptions.checkout);
    privateApp.post("/me/subscription/portal", subscriptions.portal);
    privateApp.post(
      "/me/subscription/metodo-pagamento",
      subscriptions.metodoPagamento,
    );
    privateApp.post("/me/subscription/cancelar", subscriptions.cancelar);

    privateApp.get("/patients", patients.list);
    privateApp.post("/patients", patients.create);
    privateApp.get("/patients/:id", patients.get);
    privateApp.patch("/patients/:id", patients.update);
    privateApp.post("/patients/:id/archive", patients.archive);
    // Acesso do paciente ao aplicativo, gerido na ficha: estado,
    // liberar, revogar e resetar para a senha padrão.
    privateApp.get("/patients/:id/acesso-app", contaPaciente.getEstado);
    privateApp.get("/patients/:id/resumo-app", resumoAppPaciente.getResumo);
    privateApp.post("/patients/:id/acesso-app/liberar", contaPaciente.liberar);
    privateApp.post("/patients/:id/acesso-app/revogar", contaPaciente.revogar);
    privateApp.post("/patients/:id/acesso-app/resetar-senha", contaPaciente.resetarSenha);
    // Diário alimentar do paciente, lido na ficha (somente leitura).
    privateApp.get("/patients/:id/diario", diario.diaNaFicha);
    privateApp.get("/patients/:id/diario/calendario", diario.calendarioNaFicha);
    privateApp.get(
      "/patients/:id/diario/:registroId/foto",
      diario.baixarFotoNaFicha,
    );
    // Metas do paciente (pacote 6): catálogo + conjunto na ficha.
    privateApp.get("/patients/:id/metas", metasPaciente.getFicha);
    privateApp.put("/patients/:id/metas", metasPaciente.salvarConjunto);
    // Mensagens do paciente (pacote 9): caixa de correios na ficha.
    // Responder é mutação da ficha (somente-leitura recusa); ler o
    // histórico continua liberado.
    privateApp.get("/patients/:id/mensagens", mensagensPaciente.listarNaFicha);
    privateApp.post("/patients/:id/mensagens", { config: { rateLimit: MENSAGEM_RATE_LIMIT } }, mensagensPaciente.responderNaFicha);
    // Saúde e evolução do paciente (pacote 7): leitura na ficha e
    // download do exame/documento enviado por ele.
    privateApp.get("/patients/:id/saude", saudePaciente.getFicha);
    privateApp.get(
      "/patients/:id/saude/documentos/:documentoId",
      saudePaciente.baixarDocumentoNaFicha,
    );
    privateApp.post("/patients/:id/restore", patients.restore);
    privateApp.get("/patients/:id/measurements", measurements.list);
    privateApp.post("/patients/:id/measurements", measurements.create);
    privateApp.get("/patients/:id/prontuario", prontuario.get);
    privateApp.put("/patients/:id/prontuario", prontuario.upsert);
    privateApp.get("/patients/:id/lembretes", lembretes.list);
    privateApp.post("/patients/:id/lembretes", lembretes.create);
    privateApp.patch("/lembretes/:id", lembretes.update);
    privateApp.delete("/lembretes/:id", lembretes.remove);

    privateApp.patch("/measurements/:id", measurements.update);
    privateApp.delete("/measurements/:id", measurements.remove);

    privateApp.get("/appointments", appointments.list);
    privateApp.get("/appointments/paciente/:pacienteId/proximos", appointments.upcomingByPatient);
    privateApp.post("/appointments", appointments.create);
    privateApp.patch("/appointments/:id", appointments.update);
    privateApp.delete("/appointments/:id", appointments.remove);

    privateApp.get("/notifications", notifications.list);
    privateApp.patch("/notifications/:id/read", notifications.markAsRead);
    privateApp.post("/notifications/read-all", notifications.markAllAsRead);
    privateApp.post("/notifications/clear-read", notifications.clearRead);
    privateApp.delete("/notifications/:id", notifications.remove);

    privateApp.get("/finance/entries", finance.list);
    privateApp.post("/finance/entries", finance.create);
    privateApp.get("/finance/summary", finance.summary);
    privateApp.get("/finance/evolution", finance.evolution);
    privateApp.patch("/finance/entries/:id", finance.update);
    privateApp.post("/finance/entries/:id/recibo", finance.emitirRecibo);
    privateApp.delete("/finance/entries/:id", finance.remove);
    privateApp.get("/finance/recurring", finance.listRecurring);
    privateApp.post("/finance/recurring", finance.createRecurring);
    privateApp.patch("/finance/recurring/:id", finance.updateRecurring);
    privateApp.delete("/finance/recurring/:id", finance.removeRecurring);

    privateApp.get("/reports/overview", reports.overview);
    privateApp.get("/reports/clinical-profile", reports.clinicalProfile);
    privateApp.get("/reports/patients/:id", reports.patientReport);

    privateApp.get("/foods/grupos", foods.listGrupos);
    privateApp.get("/foods", foods.list);
    privateApp.post("/foods", foods.create);
    privateApp.patch("/foods/:id", foods.update);
    privateApp.delete("/foods/:id", foods.remove);
    privateApp.post("/foods/:id/archive", foods.archive);
    privateApp.post("/foods/:id/restore", foods.restore);

    // Medidas caseiras do alimento: padrão do sistema + pessoais da
    // dona; cadastro pessoal para qualquer alimento (inclusive TACO).
    privateApp.get("/foods/:id/medidas", medidasCaseiras.list);
    privateApp.post("/foods/:id/medidas", medidasCaseiras.create);
    privateApp.patch("/medidas/:id", medidasCaseiras.update);
    privateApp.post("/medidas/:id/archive", medidasCaseiras.archive);
    privateApp.post("/medidas/:id/restore", medidasCaseiras.restore);

    privateApp.get("/alergicos", alergicos.list);
    privateApp.post("/alergicos", alergicos.create);

    privateApp.get("/meals", meals.list);
    privateApp.post("/meals", meals.create);
    privateApp.patch("/meals/:id", meals.update);
    privateApp.delete("/meals/:id", meals.remove);
    privateApp.post("/meals/:id/archive", meals.archive);
    privateApp.post("/meals/:id/restore", meals.restore);
    privateApp.post("/meals/:id/duplicate", meals.duplicate);

    // Planos modelo (biblioteca compartilhada). Os planos de paciente
    // (criados a partir de um modelo) são o item 3 do roadmap.
    privateApp.get("/plan-templates", plans.list);
    privateApp.post("/plan-templates", plans.create);
    privateApp.get("/plan-templates/:id", plans.get);
    privateApp.patch("/plan-templates/:id", plans.update);
    privateApp.delete("/plan-templates/:id", plans.remove);
    privateApp.post("/plan-templates/:id/duplicate", plans.duplicate);
    privateApp.post("/plan-templates/:id/aplicar", plans.aplicar);

    // Planos do paciente (item 3 do roadmap): privados de quem criou,
    // visíveis só na ficha do paciente. As refeições guardam snapshot do
    // conteúdo de receitas e alimentos (ver planService).
    privateApp.get("/patients/:id/plans", patientPlans.list);
    privateApp.post("/patients/:id/plans", patientPlans.create);
    privateApp.get("/plans/:id", patientPlans.get);
    privateApp.patch("/plans/:id", patientPlans.update);
    privateApp.delete("/plans/:id", patientPlans.remove);
    privateApp.post("/plans/:id/duplicate", patientPlans.duplicate);
    privateApp.put("/plans/:id/meals", patientPlans.replaceMeals);
    privateApp.get("/plans/:id/summary", patientPlans.summary);
    privateApp.post("/plans/:id/enviar-email", { config: { rateLimit: PLANO_EMAIL_RATE_LIMIT } }, patientPlans.enviarEmail);
  });

  // Rotas do paciente no aplicativo: Bearer próprio, sessão limitada
  // até trocar a senha padrão e consentir o termo vigente (guard).
  // As funcionalidades futuras (plano, diário, metas) entram aqui.
  app.register(async (pacienteApp) => {
    pacienteApp.addHook("preHandler", pacienteAuth);

    pacienteApp.get("/paciente/me", contaPaciente.perfil);
    // Conta e direitos (pacote 11): sem guard de permissão —
    // atendimento pausado não bloqueia conta, senha nem direitos.
    pacienteApp.get("/paciente/conta", contaPaciente.conta);
    pacienteApp.post(
      "/paciente/senha",
      { config: { rateLimit: AUTH_RATE_LIMITS.pacienteSenha } },
      contaPaciente.trocarSenha,
    );
    pacienteApp.post("/paciente/consentimento", contaPaciente.consentir);
    // Diário alimentar (pacote 5): sem o guard de permissão de
    // propósito — atendimento pausado não bloqueia o diário.
    pacienteApp.get("/paciente/diario", diario.diaDoPaciente);
    pacienteApp.get("/paciente/diario/calendario", diario.calendarioDoPaciente);
    pacienteApp.post("/paciente/diario", diario.criarRegistro);
    pacienteApp.patch("/paciente/diario/:id", diario.atualizarRegistro);
    pacienteApp.delete("/paciente/diario/:id", diario.excluirRegistro);
    // Foto da refeição: enviar/trocar, remover e baixar (autenticado).
    pacienteApp.post("/paciente/diario/:id/foto", diario.enviarFoto);
    pacienteApp.delete("/paciente/diario/:id/foto", diario.removerFoto);
    pacienteApp.get("/paciente/diario/:id/foto", diario.baixarFotoDoPaciente);
    pacienteApp.get("/paciente/diario/alimentos", diario.buscarAlimentos);
    pacienteApp.get("/paciente/diario/atalhos-plano", diario.atalhosDoPlano);
    // Metas do dia (pacote 6): sem guard de permissão — atendimento
    // pausado não bloqueia metas, só consulta nova/mensagem nova.
    pacienteApp.get("/paciente/metas", metasPaciente.listarDoPaciente);
    pacienteApp.put("/paciente/metas/:id/registro", metasPaciente.registrar);
    pacienteApp.delete(
      "/paciente/metas/:id/registro",
      metasPaciente.desfazerRegistro,
    );
    // Consultas (pacote 8): histórico e horários livres sem o guard
    // de permissão (continuam na pausa); marcar nova e remarcar com
    // o guard `marcarConsulta` (pausam na pausa); cancelar sem o
    // guard, porque cancelar continua permitido na pausa.
    pacienteApp.get("/paciente/consultas", consultasPaciente.listar);
    pacienteApp.get(
      "/paciente/consultas/horarios",
      consultasPaciente.horarios,
    );
    pacienteApp.post(
      "/paciente/consultas",
      { preHandler: podeMarcarConsulta },
      consultasPaciente.marcar,
    );
    pacienteApp.post(
      "/paciente/consultas/:id/remarcar",
      { preHandler: podeMarcarConsulta },
      consultasPaciente.remarcar,
    );
    pacienteApp.post(
      "/paciente/consultas/:id/cancelar",
      consultasPaciente.cancelar,
    );
    // Mensagens (pacote 9): ler o histórico continua na pausa;
    // enviar mensagem nova liga o guard de permissão do pacote 3.
    pacienteApp.get("/paciente/mensagens", mensagensPaciente.listarDoPaciente);
    pacienteApp.post(
      "/paciente/mensagens",
      {
        config: { rateLimit: MENSAGEM_RATE_LIMIT },
        preHandler: pacientePodeEnviarMensagem,
      },
      mensagensPaciente.enviarDoPaciente,
    );
    // Notificações (pacote 10): preferências + aparelho para push.
    // Sem guard de permissão — atendimento pausado não bloqueia os
    // avisos do paciente (consulta já marcada, refeição, metas).
    pacienteApp.get(
      "/paciente/notificacoes",
      notificacoesPaciente.getPreferencias,
    );
    pacienteApp.put(
      "/paciente/notificacoes/preferencias",
      notificacoesPaciente.salvarPreferencias,
    );
    pacienteApp.post(
      "/paciente/notificacoes/dispositivo",
      notificacoesPaciente.registrarDispositivo,
    );
    pacienteApp.delete(
      "/paciente/notificacoes/dispositivo",
      notificacoesPaciente.removerDispositivo,
    );
    // Saúde e evolução (pacote 7): sem guard de permissão —
    // atendimento pausado não bloqueia anotar peso/bem-estar nem
    // enviar exame, só consulta nova/mensagem nova.
    pacienteApp.get("/paciente/saude", saudePaciente.listarDoPaciente);
    pacienteApp.put("/paciente/saude/registro", saudePaciente.registrar);
    pacienteApp.delete(
      "/paciente/saude/registro/:id",
      saudePaciente.excluirRegistro,
    );
    pacienteApp.post(
      "/paciente/saude/documentos",
      saudePaciente.enviarDocumento,
    );
    pacienteApp.get(
      "/paciente/saude/documentos/:id",
      saudePaciente.baixarDocumento,
    );
    pacienteApp.delete(
      "/paciente/saude/documentos/:id",
      saudePaciente.excluirDocumento,
    );
    // Início e plano alimentar (pacote 4), só dos próprios dados e
    // liberados com o atendimento pausado.
    pacienteApp.get("/paciente/inicio", pacientePlano.inicio);
    pacienteApp.get("/paciente/plano", pacientePlano.plano);
    pacienteApp.get("/paciente/planos/:id", pacientePlano.planoDetalhe);
    pacienteApp.get("/paciente/plano/lista-compras", pacientePlano.listaCompras);
    pacienteApp.post(
      "/paciente/plano/lista-compras/marcacao",
      pacientePlano.marcarItemListaCompras,
    );
    pacienteApp.post(
      "/paciente/plano/lista-compras/limpar",
      pacientePlano.limparListaCompras,
    );
  });

  // Rotas de administração: autenticadas E com papel ADMINISTRADOR.
  app.register(async (adminApp) => {
    adminApp.addHook("preHandler", authenticate);
    adminApp.addHook("preHandler", requireAdmin);
    adminApp.addHook("preHandler", requireCsrf);
    adminApp.addHook("preHandler", consentimento);

    adminApp.get("/admin/auditoria", audit.list);
    adminApp.post("/admin/foods/import", foods.importFoods);
    adminApp.post("/admin/foods/:id/merge", foods.merge);
    // Curadoria de medidas caseiras: todos os cadastros e "Tornar
    // padrão" por cópia (a original continua pessoal).
    adminApp.get("/admin/medidas", medidasCaseiras.listTodas);
    adminApp.post("/admin/medidas/:id/tornar-padrao", medidasCaseiras.promover);
    adminApp.get("/admin/usuarios", admin.listUsers);
    adminApp.get("/admin/contas/apagadas", admin.listarContasApagadas);
    adminApp.get("/admin/contas/inativas", admin.listarContasInativas);
    adminApp.patch("/admin/usuarios/:id/papel", admin.updateRole);
    adminApp.post("/admin/usuarios/:id/assinatura/cancelar", admin.cancelarAssinatura);
    adminApp.post("/admin/usuarios/:id/assinatura/vip", admin.concederVip);
    adminApp.post("/admin/usuarios/:id/assinatura/vip/revogar", admin.revogarVip);
    adminApp.post("/admin/usuarios/:id/bloquear", admin.bloquearUsuario);
    adminApp.post("/admin/usuarios/:id/desbloquear", admin.desbloquearUsuario);
    adminApp.post("/admin/usuarios/:id/senha/reset", admin.resetarSenha);
    adminApp.get("/admin/configuracoes/senha-padrao", admin.getSenhaPadrao);
    adminApp.patch("/admin/configuracoes/senha-padrao", admin.atualizarSenhaPadrao);
    adminApp.post("/admin/persona", admin.iniciarPersona);
    adminApp.delete("/admin/persona", admin.encerrarPersona);
    adminApp.get("/admin/metricas", admin.metrics);
    adminApp.get("/admin/financeiro", admin.financeiroAdmin);
    adminApp.get("/admin/relatorios", admin.relatorioPlataforma);
    adminApp.post("/admin/notificacoes", admin.criarAviso);
    adminApp.get("/admin/notificacoes", admin.listarAvisos);
    adminApp.delete("/admin/notificacoes/:id", admin.removerAviso);
    adminApp.get("/admin/email/status", admin.emailStatus);
    adminApp.post("/admin/email/broadcasts", admin.criarBroadcastEmail);
    adminApp.get("/admin/email/broadcasts", admin.listarBroadcastsEmail);
    adminApp.get("/admin/pedidos-lgpd", lgpd.listarPedidosAdmin);
    adminApp.post("/admin/pedidos-lgpd/:id/avaliar", lgpd.avaliarPedido);
  });


  // Rotas desconhecidas devolvem o mesmo envelope `{ codigo, mensagem }`
  // das demais: sem isto o Fastify responde o corpo padrão
  // `{ statusCode, error, message }`, que o front não reconhece e vira o
  // genérico "Não foi possível carregar os dados." — foi o que o usuário
  // viu ao excluir uma consulta com a API desatualizada (sem o DELETE da
  // PR #58): a rota não existia, a exclusão falhava e nada explicava o
  // porquê. Com o envelope, a tela mostra a mensagem real.
  app.setNotFoundHandler((request, reply) => {
    request.log.warn({ url: request.url }, "Rota não encontrada");
    return reply.status(404).send(
      apiErrorSchema.parse({
        codigo: "NAO_ENCONTRADO",
        mensagem: "Rota não encontrada.",
      })
    );
  });

  app.setErrorHandler((error, request, reply) => {
    const details = error as { validation?: unknown; statusCode?: number; message?: string; codigo?: string };

    request.log.error(error);

    // Erros que já carregam um `codigo` (ex.: rate limit) mantêm o código
    // próprio; os demais seguem o mapeamento padrão.
    const codigo = details.codigo
      ?? (details.validation
        ? "VALIDACAO_INVALIDA"
        : details.statusCode
        ? "REQUISICAO_INVALIDA"
        : "ERRO_INTERNO");

    return (
      reply.status(details.validation
        ? 400
        : details.statusCode ?? 500)
        .send(apiErrorSchema.parse({
          codigo,
          mensagem: details.validation
            ? "Os dados enviados são inválidos."
            : details.statusCode
            ? details.message
            ?? "Requisição inválida."
            : "Ocorreu um erro interno.",
          ...(details.validation ? { detalhes: details.validation } : {})
      }))
    );
  });

  return app;
}
