import type { PlanoAssinaturaId } from "./types.js";

/** Catálogo de planos de assinatura do SalgaApp (preços vivem no Stripe). */
export const PLANOS_ASSINATURA: {
  id: PlanoAssinaturaId;
  nome: string;
  descricao: string;
  recursos: string[];
  /** Variável de ambiente com o ID do preço no Stripe (price_...). */
  precoEnv: string;
}[] = [
  {
    id: "essencial",
    nome: "Essencial",
    descricao: "Pacientes, medições, planos alimentares e agenda.",
    recursos: [
      "Pacientes e histórico",
      "Medições e evolução",
      "Planos alimentares",
      "Agenda",
    ],
    precoEnv: "STRIPE_PRICE_ESSENCIAL",
  },
  {
    id: "profissional",
    nome: "Profissional",
    descricao: "Tudo do Essencial, mais financeiro e relatórios.",
    recursos: [
      "Tudo do plano Essencial",
      "Financeiro do consultório",
      "Relatórios",
    ],
    precoEnv: "STRIPE_PRICE_PROFISSIONAL",
  },
];
