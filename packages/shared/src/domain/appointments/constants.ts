export const ATENDIMENTOS = {
  PARTICULAR: "particular",
  HOSPITALAR: "hospitalar",
} as const;

export const ATENDIMENTOS_LABELS = {
  particular: "Particular",
  hospitalar: "Hospitalar",
} as const;

export const TIPOS_CONSULTA = [
  "consulta_de_retorno",
  "avaliacao_nutricional",
  "acompanhamento",
  "revisao_de_plano",
  "primeira_consulta",
] as const;

export const LOCAIS = [
  "consultorio",
  "online",
  "hospital",
] as const;

export const UPCOMING_STATUSES = [
  "confirmada",
  "aguardando_confirmacao",
] as const;

export const PAST_STATUSES = [
  "concluida",
  "falta",
] as const;

export const STATUS_AGENDAMENTO = [
  "confirmada",
  "aguardando_confirmacao",
  "concluida",
  "falta",
  "cancelada",
] as const;

export const TIPOS_CONSULTA_LABELS = {
  consulta_de_retorno: "Consulta de retorno",
  avaliacao_nutricional: "Avaliação nutricional",
  acompanhamento: "Acompanhamento",
  revisao_de_plano: "Revisão do plano",
  primeira_consulta: "Primeira consulta",
} as const;

export const LOCAIS_LABELS = {
  consultorio: "Consultório",
  online: "Online",
  hospital: "Hospital",
} as const;

export const STATUS_AGENDAMENTO_LABELS = {
  confirmada: "Confirmada",
  aguardando_confirmacao: "Aguardando confirmação",
  concluida: "Concluída",
  falta: "Falta",
  cancelada: "Cancelada",
} as const;

export const DURATION_APPOINTMENT = [
  30, 45, 50, 60, 90
] as const;

export const DURATION_APPOINTMENT_LABELS = {
  30: "30 minutos",
  45: "45 minutos",
  50: "50 minutos",
  60: "1 hora",
  90: "1 hora e meia"
} as const;
