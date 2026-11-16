export const LIMITS = {
  pesoKg: { min: 2, max: 500 },
  alturaCm: { min: 50, max: 250 },
  idade: { min: 0, max: 120 },
} as const;

export const DEFAULT_ACTIVITY_FACTORS = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  ativo: 1.725,
  muito_ativo: 1.9,
} as const;
