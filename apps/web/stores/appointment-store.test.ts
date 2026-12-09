import { describe, it, expect, beforeEach } from "vitest";
import type { PatientRecord } from "@salgaapp/shared";
import { useAppointmentContext } from "./appointment-store";

const patient: PatientRecord = {
  id: "pac-1",
  cpf: null,
  nutricionistaId: "nutri-1",
  nome: "Maria Silva",
  dataNascimento: "1990-05-10",
  sexo: "F",
  contato: "91999999999",
  email: null,
  telefone: null,
  metaPesoKg: null,
  metaPesoData: null,
  arquivadoEm: null,
  status: "ativo",
  criadoEm: new Date(2026, 0, 10),
  atualizadoEm: new Date(2026, 0, 10),
};

describe("useAppointmentContext", () => {
  beforeEach(() => {
    useAppointmentContext.getState().clearPatient();
  });

  it("começa sem paciente", () => {
    expect(useAppointmentContext.getState().patient).toBeNull();
  });

  it("setPatient guarda o paciente", () => {
    useAppointmentContext.getState().setPatient(patient);
    expect(useAppointmentContext.getState().patient).toEqual(patient);
  });

  it("setPatient aceita null para limpar o paciente", () => {
    useAppointmentContext.getState().setPatient(patient);
    useAppointmentContext.getState().setPatient(null);
    expect(useAppointmentContext.getState().patient).toBeNull();
  });

  it("clearPatient limpa o paciente", () => {
    useAppointmentContext.getState().setPatient(patient);
    useAppointmentContext.getState().clearPatient();
    expect(useAppointmentContext.getState().patient).toBeNull();
  });
});
