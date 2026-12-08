
import type { PrismaClient } from "@prisma/client";

import { createNutritionistRepository } from "./nutritionistRepository";
import { createSessionRepository } from "./sessionRepository";
import { createPasswordResetRepository } from "./passwordResetRepository";
import { createPatientRepository } from "./patientRepository";
// TODO(medições): repositório de medições temporariamente desativado (ver
// measurementRepository.ts) — implementação inacabada, será substituída.
// import { createMeasurementRepository } from "./measurementRepository";
import { createNutritionistSettingsRepository } from "./settingsRepository";
import { createAppointmentRepository } from "./appointmentRepository";
import { createFoodRepository } from "./foodRepository";
import { createMealRepository } from "./mealRepository";
import { createAuditRepository } from "./auditRepository";
import { createFinanceRepository } from "./financeRepository";
import { createReportRepository } from "./reportRepository";

export function createRepositories(prisma: PrismaClient) {
  return {
    nutritionists: createNutritionistRepository(prisma),
    sessions: createSessionRepository(prisma),
    passwordResets: createPasswordResetRepository(prisma),
    patients: createPatientRepository(prisma),
    // TODO(medições): medições temporariamente desativadas (ver
    // measurementRepository.ts) — implementação inacabada, será substituída.
    // measurements: createMeasurementRepository(prisma),
    settings: createNutritionistSettingsRepository(prisma),
    appointments: createAppointmentRepository(prisma),
    foods: createFoodRepository(prisma),
    meals: createMealRepository(prisma),
    auditoria: createAuditRepository(prisma),
    lancamentos: createFinanceRepository(prisma),
    reports: createReportRepository(prisma),
  };
}
