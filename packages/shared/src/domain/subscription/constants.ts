import type { PlanoAssinaturaId } from "./types.js";

/**
 * Catálogo de planos de assinatura do SalgaApp (preços vivem no Stripe).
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
  /** Variável de ambiente com o ID do preço no Stripe (price_...). */
  precoEnv: string;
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
    precoEnv: "STRIPE_PRICE_UNICO",
  },
];
