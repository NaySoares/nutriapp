import { describe, expect, it } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";
import { createAppointmentRepository } from "./appointmentRepository.js";

describe("appointmentRepository.cancelUpcomingByPatient", () => {
  it("cancela só as consultas futuras (confirmadas ou aguardando) do paciente", async () => {
    let query: Prisma.AgendamentoUpdateManyArgs | undefined;
    const db = {
      agendamento: {
        updateMany: async (args: Prisma.AgendamentoUpdateManyArgs) => {
          query = args;
          return { count: 2 };
        },
      },
    } as unknown as Pick<PrismaClient, "agendamento">;
    const repository = createAppointmentRepository(db);

    const count = await repository.cancelUpcomingByPatient(
      "nutritionist-id",
      "patient-id",
      "2026-12-10",
      "14:00",
    );

    expect(count).toBe(2);
    expect(query?.where).toEqual({
      nutricionistaId: "nutritionist-id",
      pacienteId: "patient-id",
      status: { in: ["confirmada", "aguardando_confirmacao"] },
      OR: [
        { data: { gt: new Date("2026-12-10T00:00:00.000Z") } },
        {
          data: new Date("2026-12-10T00:00:00.000Z"),
          horario: { gt: "14:00" },
        },
      ],
    });
    expect(query?.data).toEqual({ status: "cancelada" });
  });
});

describe("appointmentRepository.listAppointments", () => {
  it("converte filtros de data para Date UTC inclusivas", async () => {
    let query: Prisma.AgendamentoFindManyArgs | undefined;
    const db = {
      agendamento: {
        findMany: async (args: Prisma.AgendamentoFindManyArgs) => {
          query = args;
          return [];
        },
      },
    } as unknown as Pick<PrismaClient, "agendamento">;
    const repository = createAppointmentRepository(db);

    await repository.listAppointments("nutritionist-id", {
      from: "2026-12-01",
      to: "2026-12-31",
    });

    expect(query?.where?.data).toEqual({
      gte: new Date("2026-12-01T00:00:00.000Z"),
      lte: new Date("2026-12-31T00:00:00.000Z"),
    });
  });
});
