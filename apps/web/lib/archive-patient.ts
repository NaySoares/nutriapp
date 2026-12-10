import { UPCOMING_STATUSES, type AppointmentRecord, type PatientRecord } from "@salgaapp/shared";
import { apiRequest } from "./api";

export type ArchivePatientResponse = {
  status: string;
  consultasCanceladas: number;
};

/** Consulta futura: confirmada ou aguardando confirmação, em data/hora posterior a `now` (horário local do navegador). */
export function isFutureAppointment(
  appointment: AppointmentRecord,
  now = new Date(),
): boolean {
  if (
    !(UPCOMING_STATUSES as readonly string[]).includes(appointment.status)
  ) {
    return false;
  }
  const today = now.toLocaleDateString("en-CA");
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes(),
  ).padStart(2, "0")}`;
  return (
    appointment.data > today ||
    (appointment.data === today && appointment.horario > time)
  );
}

/** Consultas futuras de um paciente, ordenadas por data e horário. */
export function filterFutureAppointments(
  appointments: AppointmentRecord[],
  patientId: string,
  now = new Date(),
): AppointmentRecord[] {
  return appointments
    .filter(
      (appointment) =>
        appointment.pacienteId === patientId &&
        isFutureAppointment(appointment, now),
    )
    .sort((a, b) =>
      a.data === b.data
        ? a.horario.localeCompare(b.horario)
        : a.data.localeCompare(b.data),
    );
}

/** Busca as consultas futuras do paciente (para listar no aviso de arquivamento). */
export async function listFutureAppointments(
  patientId: string,
): Promise<AppointmentRecord[]> {
  const response = await apiRequest<{ agendamentos: AppointmentRecord[] }>(
    "/appointments",
  );
  return filterFutureAppointments(response.agendamentos, patientId);
}

/** Arquiva o paciente (POST /patients/:id/archive); a API cancela as consultas futuras junto. */
export function archivePatient(
  patientId: string,
): Promise<ArchivePatientResponse> {
  return apiRequest<ArchivePatientResponse>(
    `/patients/${patientId}/archive`,
    { method: "POST" },
  );
}

export function archiveSuccessMessage(consultasCanceladas: number): string {
  if (consultasCanceladas === 0) return "Paciente arquivado.";
  if (consultasCanceladas === 1)
    return "Paciente arquivado. 1 consulta futura foi cancelada.";
  return `Paciente arquivado. ${consultasCanceladas} consultas futuras foram canceladas.`;
}

/** Des-arquiva o paciente (POST /patients/:id/restore); devolve o registro atualizado, com `arquivadoEm` nulo. */
export function restorePatient(
  patientId: string,
): Promise<{ paciente: PatientRecord }> {
  return apiRequest<{ paciente: PatientRecord }>(
    `/patients/${patientId}/restore`,
    { method: "POST" },
  );
}
