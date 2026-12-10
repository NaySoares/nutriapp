// Opções da aba Anamnese da ficha do paciente. Os valores são os rótulos
// exibidos na tela (mesmos da ficha antes desta PR, que eram fixos); o
// prontuário guarda o rótulo escolhido, sem tabela própria.
export const NIVEIS_ATIVIDADE_PRONTUARIO = [
  "Sedentário",
  "Levemente ativo",
  "Moderadamente ativo",
  "Muito ativo",
  "Extremamente ativo",
] as const;

export const ESPORTES_PRONTUARIO = [
  "Nenhuma",
  "Musculação",
  "Corrida",
  "Natação",
  "Ciclismo",
  "Cross training",
  "Pilates",
  "Yoga",
  "Esporte coletivo",
  "Outra atividade",
] as const;

export const FREQUENCIAS_PRONTUARIO = [
  "Não pratica",
  "1 vez por semana",
  "2 vezes por semana",
  "3 vezes por semana",
  "4 vezes por semana",
  "5 vezes por semana",
  "6 vezes por semana",
  "Todos os dias",
] as const;

export const MAX_ALERGIAS_PRONTUARIO = 20;
