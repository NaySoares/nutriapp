import type {
  AppointmentCreateInput as AppointmentCreateInputType,
} from "./types.js";

export * from "./constants.js";
export {
  sexSchema,
  atendimentosSchema,
  appointmentCreateSchema,
  AppointmentCreateInput,
  appointmentUpdateSchema,
  appointmentIdSchema,
} from "./schemas.js";

export type AppointmentCreateInput = AppointmentCreateInputType;

export type {
  Atendimentos,
  AppointmentStatus,
  AppointmentRecord,
  AppointmentCreate,
  AppointmentUpdate,
  AppointmentUpdateInput,
  CreateAppointmentResult,
  FindUpcomingAppointmentResult,
  ListAppointmentsResult,
  UpdateAppointmentResult,
  DeleteAppointmentResult,
} from "./types.js";
