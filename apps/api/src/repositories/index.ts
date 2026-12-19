
import type { PrismaClient } from "@prisma/client";

import { createNutritionistRepository } from "./nutritionistRepository";
import { createSessionRepository } from "./sessionRepository";
import { createPasswordResetRepository } from "./passwordResetRepository";
import { createEmailVerificationRepository } from "./emailVerificationRepository";
import { createEmailChangeRepository } from "./emailChangeRepository";
import { createPatientRepository } from "./patientRepository";
import { createMeasurementRepository } from "./measurementRepository";
import { createNutritionistSettingsRepository } from "./settingsRepository";
import { createAppointmentRepository } from "./appointmentRepository";
import { createFoodRepository } from "./foodRepository";
import { createAlergicoRepository } from "./alergicoRepository";
import { createMedidaCaseiraRepository } from "./medidaCaseiraRepository";
import { createMealRepository } from "./mealRepository";
import { createPlanRepository } from "./planRepository";
import { createPatientPlanRepository } from "./patientPlanRepository";
import { createAuditRepository } from "./auditRepository";
import { createFinanceRepository } from "./financeRepository";
import { createReportRepository } from "./reportRepository";
import { createSubscriptionRepository } from "./subscriptionRepository";
import { createChargeRepository } from "./chargeRepository";
import { createNotificationRepository } from "./notificationRepository";
import { createProntuarioRepository } from "./prontuarioRepository";
import { createLembreteRepository } from "./lembreteRepository";
import { createSystemSettingsRepository } from "./systemSettingsRepository";
import { createAdminPlatformRepository } from "./adminPlatformRepository";
import { createEmailBroadcastRepository } from "./emailBroadcastRepository";
import { createContaRepository } from "./contaRepository";
import { createLgpdRepository } from "./lgpdRepository";
import { createSubscriptionEmailRepository } from "./subscriptionEmailRepository";
import { createRetencaoRepository } from "./retencaoRepository";
import { createTourRepository } from "./tourRepository";
import { createContaPacienteRepository } from "./contaPacienteRepository";
import { createDiarioRepository } from "./diarioRepository";
import { createMetaPacienteRepository } from "./metaPacienteRepository";
import { createMensagemPacienteRepository } from "./mensagemPacienteRepository";
import { createNotificacaoPacienteRepository } from "./notificacaoPacienteRepository";
import { createSaudePacienteRepository } from "./saudePacienteRepository";
import { createPacientePlanoRepository } from "./pacientePlanoRepository";

export function createRepositories(prisma: PrismaClient) {
  return {
    nutritionists: createNutritionistRepository(prisma),
    sessions: createSessionRepository(prisma),
    passwordResets: createPasswordResetRepository(prisma),
    emailVerifications: createEmailVerificationRepository(prisma),
    emailChanges: createEmailChangeRepository(prisma),
    patients: createPatientRepository(prisma),
    measurements: createMeasurementRepository(prisma),
    settings: createNutritionistSettingsRepository(prisma),
    appointments: createAppointmentRepository(prisma),
    foods: createFoodRepository(prisma),
    alergicos: createAlergicoRepository(prisma),
    medidasCaseiras: createMedidaCaseiraRepository(prisma),
    meals: createMealRepository(prisma),
    plans: createPlanRepository(prisma),
    patientPlans: createPatientPlanRepository(prisma),
    auditoria: createAuditRepository(prisma),
    lancamentos: createFinanceRepository(prisma),
    reports: createReportRepository(prisma),
    subscriptions: createSubscriptionRepository(prisma),
    cobrancas: createChargeRepository(prisma),
    notificacoes: createNotificationRepository(prisma),
    prontuarios: createProntuarioRepository(prisma),
    lembretes: createLembreteRepository(prisma),
    configuracoesSistema: createSystemSettingsRepository(prisma),
    plataforma: createAdminPlatformRepository(prisma),
    broadcastsEmail: createEmailBroadcastRepository(prisma),
    conta: createContaRepository(prisma),
    lgpd: createLgpdRepository(prisma),
    emailsAssinatura: createSubscriptionEmailRepository(prisma),
    retencao: createRetencaoRepository(prisma),
    tour: createTourRepository(prisma),
    contasPaciente: createContaPacienteRepository(prisma),
    diario: createDiarioRepository(prisma),
    metasPaciente: createMetaPacienteRepository(prisma),
    mensagensPaciente: createMensagemPacienteRepository(prisma),
    notificacoesPaciente: createNotificacaoPacienteRepository(prisma),
    saudePaciente: createSaudePacienteRepository(prisma),
    planosPacienteApp: createPacientePlanoRepository(prisma),
  };
}
