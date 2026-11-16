export const SEX_LABELS = {
  M: "Masculino",
  F: "Feminino",
} as const;

export const CLINICAL_STATUS = [
  "eutrofia",
  "sobrepeso",
  "obesidade_nv1",
  "obesidade_nv2",
  "obesidade_nv3",
  "baixo_peso",
] as const;

export const CLINICAL_STATUS_LABELS = {
  eutrofia: "Eutrofia",
  sobrepeso: "Sobrepeso",
  obesidade_nv1: "Obesidade Nível 1",
  obesidade_nv2: "Obesidade Nível 2",
  obesidade_nv3: "Obesidade Nível 3",
  baixo_peso: "Baixo Peso",
} as const;

export const PATIENT_STATUS = {
  ATIVO: "ativo",
  RETORNO_PENDENTE: "retorno_pendente",
  INATIVO: "inativo",
} as const;

export const PATIENT_STATUS_LABELS = {
  ativo: "Ativo",
  retorno_pendente: "Retorno Pendente",
  inativo: "Inativo",
} as const;
