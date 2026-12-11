import type { PlanoAssinaturaId } from "./types.js";

/**
 * Catálogo de planos de assinatura do SalgaApp (valores cobrados no Asaas).
 * Plano único: R$ 35/mês com acesso a tudo no sistema (decisão do usuário
 * em 2026-12-09, substituindo Essencial/Profissional da PR #34).
 */
export const PLANOS_ASSINATURA: {
  id: PlanoAssinaturaId;
  nome: string;
  descricao: string;
  recursos: string[];
  /** Preço mensal exibido na tela. */
  preco: string;
  /** Valor mensal em reais cobrado na assinatura do Asaas. */
  valorMensal: number;
}[] = [
  {
    id: "unico",
    nome: "Único",
    descricao: "Acesso a tudo no sistema.",
    recursos: [
      "Pacientes e histórico",
      "Medições e evolução",
      "Planos alimentares",
      "Agenda",
      "Financeiro do consultório",
      "Relatórios",
    ],
    preco: "R$ 35/mês",
    valorMensal: 35,
  },
];
