import { describe, expect, it } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";
import { createAppointmentRepository } from "./appointmentRepository.js";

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
