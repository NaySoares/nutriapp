import { describe, it, expect, beforeEach } from "vitest";
import type { PatientRecord } from "@salgaapp/shared";
import { usePatientStore } from "./patient-store";

const patient: PatientRecord = {
  id: "pac-1",
  cpf: "12345678900",
  nutricionistaId: "nutri-1",
  nome: "Maria Silva",
  dataNascimento: "1990-05-10",
  sexo: "F",
  contato: "91999999999",
  email: "maria@example.com",
  telefone: "9133333333",
  metaPesoKg: null,
  metaPesoData: null,
  arquivadoEm: null,
  status: "ativo",
  criadoEm: new Date(2026, 0, 10),
  atualizadoEm: new Date(2026, 0, 10),
};

describe("usePatientStore", () => {
  beforeEach(() => {
    usePatientStore.getState().reset();
  });

  it("começa sem paciente e sem edição", () => {
    const state = usePatientStore.getState();
    expect(state.patient).toBeNull();
    expect(state.isEditing).toBe(false);
  });

  it("setPatient guarda o paciente", () => {
    usePatientStore.getState().setPatient(patient);
    expect(usePatientStore.getState().patient).toEqual(patient);
  });

  it("setPatient substitui o paciente anterior", () => {
    usePatientStore.getState().setPatient(patient);
    const other = { ...patient, id: "pac-2", nome: "João" };
    usePatientStore.getState().setPatient(other);
    expect(usePatientStore.getState().patient).toEqual(other);
  });

  it("setIsEditing alterna o modo de edição", () => {
    usePatientStore.getState().setIsEditing(true);
    expect(usePatientStore.getState().isEditing).toBe(true);
    usePatientStore.getState().setIsEditing(false);
    expect(usePatientStore.getState().isEditing).toBe(false);
  });

  it("reset limpa o paciente e sai do modo de edição", () => {
    usePatientStore.getState().setPatient(patient);
    usePatientStore.getState().setIsEditing(true);
    usePatientStore.getState().reset();
    const state = usePatientStore.getState();
    expect(state.patient).toBeNull();
    expect(state.isEditing).toBe(false);
  });
});
