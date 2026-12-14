import "dotenv/config";
import { randomUUID } from "node:crypto";
import argon2 from "argon2";
import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_ACTIVITY_FACTORS,
  calculateNutritionalMetrics,
} from "@salgaapp/shared";
import { assertSeedAllowed, resolveSeedPasswords } from "./seedConfig.js";

const prisma = new PrismaClient();

const demoNutritionistId = "10000000-0000-4000-8000-000000000001";
const nutritionistEmail = "demo@salgaapp.local";
const adminId = "10000000-0000-4000-8000-000000000002";
const adminEmail = "admin@salgaapp.local";
// Segundo nutricionista (demonstração): valida a regra de apagar alimento
// criado por outro nutricionista. Quando criado pelo seed, usa a mesma
// senha da demonstração (SEED_DEMO_PASSWORD ou a gerada na execução).
const secondNutritionistId = "10000000-0000-4000-8000-000000000003";
const secondNutritionistEmail = "demo2@salgaapp.local";
const formula = "mifflin" as const;

const patients = [
  {
    id: "20000000-0000-4000-8000-000000000001",
    nome: "Mariana Costa",
    dataNascimento: "1992-04-18",
    sexo: "F" as const,
    contato: "(11) 99999-1001",
    email: "mariana@example.local",
    telefone: "(11) 99999-1001",
    status: "ativo" as const,
    // Meta de peso (item 1 — extras): perder peso até 68 kg.
    metaPesoKg: 68,
    metaPesoData: dateStringOffset(60),
    objetivo: "Emagrecimento",
  },
  {
    id: "20000000-0000-4000-8000-000000000002",
    nome: "Rafael Almeida",
    dataNascimento: "1986-09-07",
    sexo: "M" as const,
    contato: "(11) 99999-1002",
    email: "rafael@example.local",
    telefone: "(11) 99999-1002",
    status: "retorno_pendente" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000003",
    nome: "Beatriz Oliveira",
    dataNascimento: "2001-01-26",
    sexo: "F" as const,
    contato: "(11) 99999-1003",
    email: "beatriz@example.local",
    telefone: "(11) 99999-1003",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000006",
    nome: "Ana Paula Souza",
    dataNascimento: "1990-06-23",
    sexo: "F" as const,
    contato: "(11) 99999-1006",
    email: "ana.paula@example.local",
    telefone: "(11) 99999-1006",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000007",
    nome: "Lucas Ferreira",
    dataNascimento: "1988-03-15",
    sexo: "M" as const,
    contato: "(11) 99999-1007",
    email: "lucas@example.local",
    telefone: "(11) 99999-1007",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000008",
    nome: "Juliana Ramos",
    dataNascimento: "1997-11-02",
    sexo: "F" as const,
    contato: "(11) 99999-1008",
    email: "juliana@example.local",
    telefone: "(11) 99999-1008",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000009",
    nome: "Pedro Henrique Alves",
    dataNascimento: "1995-08-30",
    sexo: "M" as const,
    contato: "(11) 99999-1009",
    email: "pedro.henrique@example.local",
    telefone: "(11) 99999-1009",
    status: "retorno_pendente" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000010",
    nome: "Camila Duarte",
    dataNascimento: "1984-01-19",
    sexo: "F" as const,
    contato: "(11) 99999-1010",
    email: "camila@example.local",
    telefone: "(11) 99999-1010",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000011",
    nome: "Thiago Nogueira",
    dataNascimento: "2000-05-27",
    sexo: "M" as const,
    contato: "(11) 99999-1011",
    email: "thiago@example.local",
    telefone: "(11) 99999-1011",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000012",
    nome: "Larissa Monteiro",
    dataNascimento: "1993-09-08",
    sexo: "F" as const,
    contato: "(11) 99999-1012",
    email: "larissa@example.local",
    telefone: "(11) 99999-1012",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000013",
    nome: "Gabriel Santos",
    dataNascimento: "1981-12-04",
    sexo: "M" as const,
    contato: "(11) 99999-1013",
    email: "gabriel@example.local",
    telefone: "(11) 99999-1013",
    status: "ativo" as const,
  },
  {
    id: "20000000-0000-4000-8000-000000000004",
    nome: "Carlos Mendes (arquivado)",
    dataNascimento: "1978-11-12",
    sexo: "M" as const,
    contato: "(11) 99999-1004",
    email: "carlos@example.local",
    telefone: "(11) 99999-1004",
    status: "inativo" as const,
    arquivadoEm: new Date("2026-10-01T12:00:00.000Z"),
  },
];

const foods = [
  {
    id: "30000000-0000-4000-8000-000000000001",
    idExterno: "salgaapp-demo-arroz-integral",
    nome: "Arroz integral cozido",
    nomeBusca: "arroz integral cozido",
    grupo: "Cereais e derivados",
    energiaKcal: 124,
    proteinaG: 2.6,
    lipidiosG: 1,
    carboidratoG: 25.8,
    fibraG: 2.7,
    sodioMg: 1,
  },
  {
    id: "30000000-0000-4000-8000-000000000002",
    idExterno: "salgaapp-demo-frango-grelhado",
    nome: "Peito de frango grelhado",
    nomeBusca: "peito de frango grelhado",
    grupo: "Carnes e derivados",
    energiaKcal: 159,
    proteinaG: 32,
    lipidiosG: 2.5,
    carboidratoG: 0,
    fibraG: 0,
    sodioMg: 50,
  },
  {
    id: "30000000-0000-4000-8000-000000000003",
    idExterno: "salgaapp-demo-banana-prata",
    nome: "Banana prata",
    nomeBusca: "banana prata",
    grupo: "Frutas e derivados",
    energiaKcal: 98,
    proteinaG: 1.3,
    lipidiosG: 0.1,
    carboidratoG: 26,
    fibraG: 2,
    sodioMg: 0,
  },
  {
    id: "30000000-0000-4000-8000-000000000004",
    idExterno: "salgaapp-demo-aveia",
    nome: "Aveia em flocos",
    nomeBusca: "aveia em flocos",
    grupo: "Cereais e derivados",
    energiaKcal: 394,
    proteinaG: 13.9,
    lipidiosG: 8.5,
    carboidratoG: 66.6,
    fibraG: 9.1,
    sodioMg: 5,
  },
  {
    id: "30000000-0000-4000-8000-000000000005",
    idExterno: "salgaapp-demo-brocolis",
    nome: "Brócolis cozido",
    nomeBusca: "brocolis cozido",
    grupo: "Verduras, hortaliças e derivados",
    energiaKcal: 25,
    proteinaG: 2.1,
    lipidiosG: 0.5,
    carboidratoG: 4.4,
    fibraG: 3.4,
    sodioMg: 2,
  },
  {
    id: "30000000-0000-4000-8000-000000000006",
    idExterno: "salgaapp-demo-iogurte-natural",
    nome: "Iogurte natural integral",
    nomeBusca: "iogurte natural integral",
    grupo: "Leites e derivados",
    energiaKcal: 61,
    proteinaG: 3.5,
    lipidiosG: 3.3,
    carboidratoG: 4.7,
    fibraG: 0,
    sodioMg: 52,
  },
  {
    id: "30000000-0000-4000-8000-000000000007",
    idExterno: "salgaapp-demo-ovo-cozido",
    nome: "Ovo de galinha cozido",
    nomeBusca: "ovo de galinha cozido",
    grupo: "Ovos e derivados",
    energiaKcal: 146,
    proteinaG: 13.3,
    lipidiosG: 9.5,
    carboidratoG: 0.6,
    fibraG: 0,
    sodioMg: 126,
  },
  {
    id: "30000000-0000-4000-8000-000000000008",
    idExterno: "salgaapp-demo-batata-doce",
    nome: "Batata-doce cozida",
    nomeBusca: "batata-doce cozida",
    grupo: "Tubérculos e derivados",
    energiaKcal: 77,
    proteinaG: 1.3,
    lipidiosG: 0.1,
    carboidratoG: 18.4,
    fibraG: 2.2,
    sodioMg: 15,
  },
  {
    id: "30000000-0000-4000-8000-000000000009",
    idExterno: "salgaapp-demo-pao-frances",
    nome: "Pão francês",
    nomeBusca: "pao frances",
    grupo: "Cereais e derivados",
    energiaKcal: 300,
    proteinaG: 8,
    lipidiosG: 3.1,
    carboidratoG: 58.6,
    fibraG: 2.3,
    sodioMg: 559,
  },
  {
    id: "30000000-0000-4000-8000-000000000010",
    idExterno: "salgaapp-demo-feijao-carioca",
    nome: "Feijão carioca cozido",
    nomeBusca: "feijao carioca cozido",
    grupo: "Leguminosas e derivados",
    energiaKcal: 76,
    proteinaG: 4.8,
    lipidiosG: 0.5,
    carboidratoG: 13.6,
    fibraG: 8.5,
    sodioMg: 2,
  },
  {
    id: "30000000-0000-4000-8000-000000000011",
    idExterno: "salgaapp-demo-mamao",
    nome: "Mamão papaia",
    nomeBusca: "mamao papaia",
    grupo: "Frutas e derivados",
    energiaKcal: 43,
    proteinaG: 0.5,
    lipidiosG: 0.1,
    carboidratoG: 11.2,
    fibraG: 1.8,
    sodioMg: 3,
  },
  {
    id: "30000000-0000-4000-8000-000000000012",
    idExterno: "salgaapp-demo-queijo-minas",
    nome: "Queijo minas frescal",
    nomeBusca: "queijo minas frescal",
    grupo: "Leites e derivados",
    energiaKcal: 264,
    proteinaG: 17.4,
    lipidiosG: 20.2,
    carboidratoG: 3.2,
    fibraG: 0,
    sodioMg: 400,
  },
];

// Alimentos do segundo nutricionista (demonstração): criados por ele, para
// validar a regra de apagar — só quem criou ou o admin gerencia. O salmão
// fica sem uso (caso de validação da posse); quinoa e abacate entram na
// receita dele e ficam bloqueados por EM_USO.
const secondNutritionistFoods = [
  {
    id: "30000000-0000-4000-8000-000000000013",
    idExterno: "salgaapp-demo-salmao-grelhado",
    nome: "Salmão grelhado",
    nomeBusca: "salmao grelhado",
    grupo: "Peixes e frutos do mar",
    energiaKcal: 206,
    proteinaG: 22,
    lipidiosG: 12,
    carboidratoG: 0,
    fibraG: 0,
    sodioMg: 59,
  },
  {
    id: "30000000-0000-4000-8000-000000000014",
    idExterno: "salgaapp-demo-quinoa-cozida",
    nome: "Quinoa cozida",
    nomeBusca: "quinoa cozida",
    grupo: "Cereais e derivados",
    energiaKcal: 120,
    proteinaG: 4.4,
    lipidiosG: 1.9,
    carboidratoG: 21.3,
    fibraG: 2.8,
    sodioMg: 7,
  },
  {
    id: "30000000-0000-4000-8000-000000000015",
    idExterno: "salgaapp-demo-abacate",
    nome: "Abacate",
    nomeBusca: "abacate",
    grupo: "Frutas e derivados",
    energiaKcal: 160,
    proteinaG: 2,
    lipidiosG: 14.7,
    carboidratoG: 8.5,
    fibraG: 6.7,
    sodioMg: 7,
  },
];

const foodMeasures = [
  { id: "31000000-0000-4000-8000-000000000001", alimentoId: foods[0]!.id, descricao: "colher de servir", gramas: 45 },
  { id: "31000000-0000-4000-8000-000000000002", alimentoId: foods[1]!.id, descricao: "filé médio", gramas: 120 },
  { id: "31000000-0000-4000-8000-000000000003", alimentoId: foods[2]!.id, descricao: "unidade média", gramas: 80 },
  { id: "31000000-0000-4000-8000-000000000004", alimentoId: foods[3]!.id, descricao: "colher de sopa", gramas: 10 },
  { id: "31000000-0000-4000-8000-000000000005", alimentoId: foods[4]!.id, descricao: "ramo médio", gramas: 30 },
  { id: "31000000-0000-4000-8000-000000000006", alimentoId: foods[5]!.id, descricao: "pote", gramas: 170 },
];

const mealTemplates = [
  {
    id: "40000000-0000-4000-8000-000000000001",
    nome: "Aveia com banana e iogurte",
    descricao: "Sugestão de café da manhã",
    tipo: "composta" as const,
    items: [
      { foodId: foods[3]!.id, gramas: 30 },
      { foodId: foods[2]!.id, gramas: 80 },
      { foodId: foods[5]!.id, gramas: 170 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000002",
    nome: "Prato de frango, arroz e brócolis",
    descricao: "Sugestão de almoço",
    tipo: "composta" as const,
    items: [
      { foodId: foods[1]!.id, gramas: 120 },
      { foodId: foods[0]!.id, gramas: 100 },
      { foodId: foods[4]!.id, gramas: 80 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000003",
    nome: "Iogurte natural",
    descricao: "Lanche rápido",
    tipo: "preparada" as const,
    // Preparada usa os valores gravados: a porção é o próprio iogurte.
    items: [{ foodId: foods[5]!.id, gramas: 170 }],
  },
  {
    id: "40000000-0000-4000-8000-000000000004",
    nome: "Mingau de aveia com banana",
    descricao: "Café da manhã quente e prático",
    tipo: "composta" as const,
    items: [
      { foodId: foods[3]!.id, gramas: 40 },
      { foodId: foods[2]!.id, gramas: 80 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000005",
    nome: "Ovos mexidos com pão francês",
    descricao: "Café da manhã proteico",
    tipo: "composta" as const,
    items: [
      { foodId: foods[6]!.id, gramas: 100 },
      { foodId: foods[8]!.id, gramas: 50 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000006",
    nome: "Arroz integral, feijão e frango",
    descricao: "Prato brasileiro básico",
    tipo: "composta" as const,
    items: [
      { foodId: foods[0]!.id, gramas: 100 },
      { foodId: foods[9]!.id, gramas: 80 },
      { foodId: foods[1]!.id, gramas: 100 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000007",
    nome: "Batata-doce com frango grelhado",
    descricao: "Jantar leve e proteico",
    tipo: "composta" as const,
    items: [
      { foodId: foods[7]!.id, gramas: 150 },
      { foodId: foods[1]!.id, gramas: 120 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000008",
    nome: "Salada de brócolis com queijo minas",
    descricao: "Acompanhamento leve",
    tipo: "composta" as const,
    items: [
      { foodId: foods[4]!.id, gramas: 100 },
      { foodId: foods[11]!.id, gramas: 40 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000009",
    nome: "Vitamina de mamão com aveia",
    descricao: "Lanche cremoso",
    tipo: "composta" as const,
    items: [
      { foodId: foods[10]!.id, gramas: 150 },
      { foodId: foods[5]!.id, gramas: 170 },
      { foodId: foods[3]!.id, gramas: 20 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000010",
    nome: "Lanche de iogurte, banana e aveia",
    descricao: "Lanche da tarde prático",
    tipo: "composta" as const,
    items: [
      { foodId: foods[5]!.id, gramas: 170 },
      { foodId: foods[2]!.id, gramas: 80 },
      { foodId: foods[3]!.id, gramas: 20 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000011",
    nome: "Sopa leve de brócolis com frango",
    descricao: "Jantar leve",
    tipo: "composta" as const,
    items: [
      { foodId: foods[4]!.id, gramas: 150 },
      { foodId: foods[1]!.id, gramas: 80 },
    ],
  },
  {
    id: "40000000-0000-4000-8000-000000000012",
    nome: "Pão francês com queijo minas e mamão",
    descricao: "Café da manhã completo",
    tipo: "composta" as const,
    items: [
      { foodId: foods[8]!.id, gramas: 50 },
      { foodId: foods[11]!.id, gramas: 30 },
      { foodId: foods[10]!.id, gramas: 100 },
    ],
  },
];

/**
 * Modelos base de plano alimentar (compartilhados, publicados): o conjunto
 * inicial para ninguém começar do zero. Cada refeição referencia uma
 * receita do seed e guarda o snapshot do conteúdo dela.
 */
const planTemplates = [
  {
    id: "62000000-0000-4000-8000-000000000001",
    nome: "Emagrecimento — rotina prática",
    descricao: "Refeições simples e práticas para perda de peso.",
    objetivo: "Emagrecimento",
    categoria: "Rotina prática",
    metaKcal: 1800,
    publicado: true,
    refeicoes: [
      { id: "63000000-0000-4000-8000-000000000001", refeicaoIndex: 0, nome: "Café da manhã", categoria: "cafe_da_manha" as const, horario: "07:00", ordem: 0 },
      { id: "63000000-0000-4000-8000-000000000002", refeicaoIndex: 5, nome: "Almoço", categoria: "almoco" as const, horario: "12:30", ordem: 1 },
      { id: "63000000-0000-4000-8000-000000000003", refeicaoIndex: 9, nome: "Lanche da tarde", categoria: "lanche" as const, horario: "16:00", ordem: 2 },
      { id: "63000000-0000-4000-8000-000000000004", refeicaoIndex: 6, nome: "Jantar", categoria: "jantar" as const, horario: "19:30", ordem: 3 },
    ],
  },
  {
    id: "62000000-0000-4000-8000-000000000002",
    nome: "Hipertrofia — ganho de massa",
    descricao: "Mais calorias e proteína distribuídas ao longo do dia.",
    objetivo: "Ganho de massa",
    categoria: "Hipertrofia",
    metaKcal: 2600,
    publicado: true,
    refeicoes: [
      { id: "63000000-0000-4000-8000-000000000005", refeicaoIndex: 4, nome: "Café da manhã", categoria: "cafe_da_manha" as const, horario: "07:00", ordem: 0 },
      { id: "63000000-0000-4000-8000-000000000006", refeicaoIndex: 5, nome: "Almoço", categoria: "almoco" as const, horario: "12:30", ordem: 1 },
      { id: "63000000-0000-4000-8000-000000000007", refeicaoIndex: 8, nome: "Lanche da tarde", categoria: "lanche" as const, horario: "16:00", ordem: 2 },
      { id: "63000000-0000-4000-8000-000000000008", refeicaoIndex: 6, nome: "Jantar", categoria: "jantar" as const, horario: "19:30", ordem: 3 },
      { id: "63000000-0000-4000-8000-000000000009", refeicaoIndex: 2, nome: "Ceia", categoria: "ceia" as const, horario: "21:30", ordem: 4 },
    ],
  },
  {
    id: "62000000-0000-4000-8000-000000000003",
    nome: "Manutenção — alimentação equilibrada",
    descricao: "Rotina equilibrada para manter o peso.",
    objetivo: "Manutenção",
    categoria: "Rotina prática",
    metaKcal: 2000,
    publicado: true,
    refeicoes: [
      { id: "63000000-0000-4000-8000-000000000010", refeicaoIndex: 11, nome: "Café da manhã", categoria: "cafe_da_manha" as const, horario: "07:00", ordem: 0 },
      { id: "63000000-0000-4000-8000-000000000011", refeicaoIndex: 1, nome: "Almoço", categoria: "almoco" as const, horario: "12:30", ordem: 1 },
      { id: "63000000-0000-4000-8000-000000000012", refeicaoIndex: 9, nome: "Lanche da tarde", categoria: "lanche" as const, horario: "16:00", ordem: 2 },
      { id: "63000000-0000-4000-8000-000000000013", refeicaoIndex: 10, nome: "Jantar", categoria: "jantar" as const, horario: "19:30", ordem: 3 },
    ],
  },
  {
    id: "62000000-0000-4000-8000-000000000004",
    nome: "Reeducação alimentar — primeiros passos",
    descricao: "Poucas mudanças por vez, com alimentos do dia a dia.",
    objetivo: "Reeducação alimentar",
    categoria: "Hábitos",
    metaKcal: 1900,
    publicado: true,
    refeicoes: [
      { id: "63000000-0000-4000-8000-000000000014", refeicaoIndex: 3, nome: "Café da manhã", categoria: "cafe_da_manha" as const, horario: "07:00", ordem: 0 },
      { id: "63000000-0000-4000-8000-000000000015", refeicaoIndex: 5, nome: "Almoço", categoria: "almoco" as const, horario: "12:30", ordem: 1 },
      { id: "63000000-0000-4000-8000-000000000016", refeicaoIndex: 2, nome: "Lanche da tarde", categoria: "lanche" as const, horario: "16:00", ordem: 2 },
      { id: "63000000-0000-4000-8000-000000000017", refeicaoIndex: 7, nome: "Jantar", categoria: "jantar" as const, horario: "19:30", ordem: 3 },
    ],
  },
];

function dateOffset(days: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

/** Data em AAAA-MM-DD (mesma convenção de dataNascimento e metaPesoData). */
function dateStringOffset(days: number): string {
  return dateOffset(days).toISOString().slice(0, 10);
}

/** dd/mm/aaaa a partir de AAAA-MM-DD (texto das notificações do seed). */
function formatarDataBR(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function ageOnDate(birthDate: string, date: Date): number {
  const birth = new Date(`${birthDate}T00:00:00.000Z`);
  let age = date.getUTCFullYear() - birth.getUTCFullYear();
  if (
    date.getUTCMonth() < birth.getUTCMonth()
    || (date.getUTCMonth() === birth.getUTCMonth() && date.getUTCDate() < birth.getUTCDate())
  ) age -= 1;
  return age;
}

function foodById(foodId: string) {
  const food = [...foods, ...secondNutritionistFoods].find(({ id }) => id === foodId);
  if (!food) throw new Error(`Alimento não encontrado no seed: ${foodId}`);
  return food;
}

function nutrientTotals(items: { foodId: string; gramas: number }[]) {
  const keys = ["energiaKcal", "proteinaG", "lipidiosG", "carboidratoG", "fibraG", "sodioMg"] as const;
  return Object.fromEntries(keys.map((key) => [
    key,
    round(items.reduce((total, item) => total + foodById(item.foodId)[key] * item.gramas / 100, 0)),
  ]));
}

async function seed() {
  // Achado C1: o seed só roda liberado explicitamente e fora de
  // produção (ALLOW_SEED=true + NODE_ENV development/test), e nenhuma
  // senha fica escrita no código — vem do ambiente ou é gerada
  // aleatória nesta execução (ver seedConfig.ts).
  assertSeedAllowed(process.env);
  const seedPasswords = resolveSeedPasswords(process.env);

  // Quem já existe mantém a senha que tem: o upsert abaixo nunca
  // redefine senhaHash. Saber quem será criado também decide o que
  // pode ser impresso no fim — senha gerada só aparece, uma única
  // vez, para conta criada nesta execução.
  const existingAccounts = await prisma.nutricionista.findMany({
    where: { email: { in: [nutritionistEmail, adminEmail, secondNutritionistEmail] } },
    select: { email: true },
  });
  const existingEmails = new Set(existingAccounts.map((account) => account.email));
  const createdDemo = !existingEmails.has(nutritionistEmail);
  const createdAdmin = !existingEmails.has(adminEmail);
  const createdSecond = !existingEmails.has(secondNutritionistEmail);

  const senhaHash =
    createdDemo || createdSecond
      ? await argon2.hash(seedPasswords.demoPassword, { type: argon2.argon2id })
      : "";
  const adminSenhaHash = createdAdmin
    ? await argon2.hash(seedPasswords.adminPassword, { type: argon2.argon2id })
    : "";

  const nutritionist = await prisma.nutricionista.upsert({
    where: { email: nutritionistEmail },
    create: {
      id: demoNutritionistId,
      email: nutritionistEmail,
      senhaHash,
      nome: "Dra. Ana Nutricionista",
      crn: "CRN-3 12345",
      // Conta de demonstração: já verificada (ver docs/decisoes.md) —
      // o e-mail é @example.local e não recebe o link.
      emailVerificadoEm: new Date(),
    },
    // Sem senhaHash no update: conta existente mantém a própria senha.
    update: { nome: "Dra. Ana Nutricionista", crn: "CRN-3 12345", emailVerificadoEm: new Date() },
  });

  // Perfil administrador (demonstração): único papel que acessa auditoria.
  const admin = await prisma.nutricionista.upsert({
    where: { email: adminEmail },
    create: {
      id: adminId,
      email: adminEmail,
      senhaHash: adminSenhaHash,
      nome: "Administrador SalgaApp",
      crn: null,
      papel: "ADMINISTRADOR",
      emailVerificadoEm: new Date(),
    },
    // Sem senhaHash no update: rodar o seed de novo nunca volta a
    // senha do admin para um valor conhecido (achado C1).
    update: { nome: "Administrador SalgaApp", crn: null, papel: "ADMINISTRADOR", emailVerificadoEm: new Date() },
  });

  // Segundo nutricionista (demonstração): valida a regra de apagar alimento
  // criado por outro nutricionista — só quem criou ou o admin gerencia.
  // Quando criado, usa a mesma senha da demonstração.
  const secondNutritionist = await prisma.nutricionista.upsert({
    where: { email: secondNutritionistEmail },
    create: {
      id: secondNutritionistId,
      email: secondNutritionistEmail,
      senhaHash,
      nome: "Dr. Bruno Nutricionista",
      crn: "CRN-3 54321",
      emailVerificadoEm: new Date(),
    },
    update: { nome: "Dr. Bruno Nutricionista", crn: "CRN-3 54321", emailVerificadoEm: new Date() },
  });

  await prisma.configuracaoNutricionista.upsert({
    where: { nutricionistaId: admin.id },
    create: {
      id: randomUUID(),
      nutricionistaId: admin.id,
      formulaPadrao: formula,
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
    },
    update: {
      formulaPadrao: formula,
      fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
    },
  });

  await prisma.$transaction(async (tx) => {
    await tx.configuracaoNutricionista.upsert({
      where: { nutricionistaId: nutritionist.id },
      create: {
        id: randomUUID(),
        nutricionistaId: nutritionist.id,
        formulaPadrao: formula,
        fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      },
      update: {
        formulaPadrao: formula,
        fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      },
    });

    await tx.configuracaoNutricionista.upsert({
      where: { nutricionistaId: secondNutritionist.id },
      create: {
        id: randomUUID(),
        nutricionistaId: secondNutritionist.id,
        formulaPadrao: formula,
        fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      },
      update: {
        formulaPadrao: formula,
        fatoresAtividade: { ...DEFAULT_ACTIVITY_FACTORS },
      },
    });

    for (const patient of patients) {
      const { id, ...data } = patient;
      await tx.paciente.upsert({
        where: { id },
        create: { id, nutricionistaId: nutritionist.id, ...data },
        update: data,
      });
    }

    // Paciente do segundo nutricionista (demonstração).
    await tx.paciente.upsert({
      where: { id: "20000000-0000-4000-8000-000000000005" },
      create: {
        id: "20000000-0000-4000-8000-000000000005",
        nutricionistaId: secondNutritionist.id,
        nome: "Fernanda Lima",
        dataNascimento: "1995-02-14",
        sexo: "F",
        contato: "(11) 99999-1005",
        email: "fernanda@example.local",
        telefone: "(11) 99999-1005",
        status: "ativo",
      },
      update: {
        nutricionistaId: secondNutritionist.id,
        nome: "Fernanda Lima",
        dataNascimento: "1995-02-14",
        sexo: "F",
        contato: "(11) 99999-1005",
        email: "fernanda@example.local",
        telefone: "(11) 99999-1005",
        status: "ativo",
      },
    });

    const measurementSamples = [
      {
        patient: patients[0]!, daysAgo: 90, pesoKg: 72.4, alturaCm: 164, nivelAtividade: "leve" as const,
        circunferencias: { cintura: 82, quadril: 102, braco: 30, coxa: 58 },
        dobrasCutaneas: { tricipital: 22, subescapular: 20, supraIliaca: 18, abdominal: 24 },
        formulaGordura: "jackson_pollock_4" as const,
      },
      {
        patient: patients[0]!, daysAgo: 30, pesoKg: 70.8, alturaCm: 164, nivelAtividade: "moderado" as const,
        circunferencias: { cintura: 79, quadril: 100, braco: 29, coxa: 56 },
        dobrasCutaneas: { tricipital: 20, subescapular: 18, supraIliaca: 16, abdominal: 22 },
        formulaGordura: "jackson_pollock_4" as const,
      },
      {
        patient: patients[0]!, daysAgo: 3, pesoKg: 70.2, alturaCm: 164, nivelAtividade: "moderado" as const,
        circunferencias: { cintura: 78, quadril: 99, braco: 28, coxa: 55 },
        dobrasCutaneas: { tricipital: 19, subescapular: 17, supraIliaca: 15, abdominal: 21 },
        formulaGordura: "jackson_pollock_4" as const,
        // Bioimpedância (valores do aparelho, item 1 — extras).
        aguaCorporalPct: 55.2,
        gorduraVisceral: 6,
        massaMuscularKg: 48.5,
        observacao: "Paciente relata mais disposição; manteve a rotina de caminhada.",
      },
      {
        patient: patients[1]!, daysAgo: 60, pesoKg: 94.5, alturaCm: 178, nivelAtividade: "leve" as const,
        circunferencias: { cintura: 101, quadril: 108, braco: 36, coxa: 62 },
        dobrasCutaneas: { tricipital: 24, subescapular: 26, supraIliaca: 22, abdominal: 28 },
        // Fórmula alternativa (Faulkner) para exercitar o snapshot da fórmula.
        formulaGordura: "faulkner" as const,
      },
      {
        patient: patients[1]!, daysAgo: 14, pesoKg: 92.1, alturaCm: 178, nivelAtividade: "moderado" as const,
        circunferencias: { cintura: 98, quadril: 106, braco: 35, coxa: 61 },
        dobrasCutaneas: { tricipital: 22, subescapular: 24, supraIliaca: 20, abdominal: 26 },
        formulaGordura: "faulkner" as const,
        aguaCorporalPct: 52.8,
        gorduraVisceral: 11,
        massaMuscularKg: 58.2,
      },
      {
        patient: patients[2]!, daysAgo: 45, pesoKg: 58.2, alturaCm: 166, nivelAtividade: "ativo" as const,
        circunferencias: { cintura: 68, quadril: 92, braco: 25, coxa: 52 },
        dobrasCutaneas: { tricipital: 14, subescapular: 12, supraIliaca: 10, abdominal: 14 },
        formulaGordura: "jackson_pollock_4" as const,
      },
      {
        patient: patients[2]!, daysAgo: 7, pesoKg: 58.8, alturaCm: 166, nivelAtividade: "ativo" as const,
        circunferencias: { cintura: 69, quadril: 93, braco: 25, coxa: 53 },
        dobrasCutaneas: { tricipital: 14, subescapular: 13, supraIliaca: 11, abdominal: 15 },
        formulaGordura: "jackson_pollock_4" as const,
      },
      {
        patient: patients[1]!, daysAgo: 2, pesoKg: 91.4, alturaCm: 178, nivelAtividade: "moderado" as const,
        circunferencias: { cintura: 97, quadril: 105, braco: 35, coxa: 60 },
        dobrasCutaneas: { tricipital: 21, subescapular: 23, supraIliaca: 19, abdominal: 25 },
        formulaGordura: "faulkner" as const,
        aguaCorporalPct: 53.1,
        gorduraVisceral: 10,
        massaMuscularKg: 58.6,
        observacao: "Primeira avaliação de dezembro; evolução desde novembro.",
      },
      {
        patient: patients[0]!, daysAgo: 1, pesoKg: 69.9, alturaCm: 164, nivelAtividade: "moderado" as const,
        circunferencias: { cintura: 77, quadril: 98, braco: 28, coxa: 55 },
        dobrasCutaneas: { tricipital: 18, subescapular: 16, supraIliaca: 14, abdominal: 20 },
        formulaGordura: "jackson_pollock_4" as const,
        aguaCorporalPct: 55.5,
        gorduraVisceral: 6,
        massaMuscularKg: 48.8,
        observacao: "Evolução mantida; nova avaliação de dezembro.",
      },
    ];

    for (const [index, sample] of measurementSamples.entries()) {
      const date = dateOffset(-sample.daysAgo);
      const factor = DEFAULT_ACTIVITY_FACTORS[sample.nivelAtividade];
      const metrics = calculateNutritionalMetrics({
        pesoKg: sample.pesoKg,
        alturaCm: sample.alturaCm,
        idade: ageOnDate(sample.patient.dataNascimento, date),
        sexo: sample.patient.sexo,
        formula,
        fatorAtividade: factor,
        circunferencias: sample.circunferencias,
        dobrasCutaneas: sample.dobrasCutaneas,
        formulaGordura: sample.formulaGordura,
      });
      await tx.medicao.upsert({
        where: { id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` },
        create: {
          id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
          pacienteId: sample.patient.id,
          data: date,
          pesoKg: sample.pesoKg,
          alturaCm: sample.alturaCm,
          circunferencias: sample.circunferencias,
          dobrasCutaneas: sample.dobrasCutaneas,
          nivelAtividade: sample.nivelAtividade,
          tmbKcal: round(metrics.tmbKcal),
          getKcal: round(metrics.getKcal),
          imc: round(metrics.imc),
          rcq: metrics.rcq === null ? null : round(metrics.rcq),
          percentualGordura: metrics.percentualGordura === null ? null : round(metrics.percentualGordura),
          massaMagraKg: metrics.massaMagraKg === null ? null : round(metrics.massaMagraKg),
          massaGordaKg: metrics.massaGordaKg === null ? null : round(metrics.massaGordaKg),
          formulaUsada: metrics.formulaUsada,
          fatorUsado: metrics.fatorUsado,
          formulaGordura: metrics.formulaGordura,
          aguaCorporalPct: sample.aguaCorporalPct ?? null,
          gorduraVisceral: sample.gorduraVisceral ?? null,
          massaMuscularKg: sample.massaMuscularKg ?? null,
          observacao: sample.observacao ?? null,
        },
        update: {
          pacienteId: sample.patient.id,
          data: date,
          pesoKg: sample.pesoKg,
          alturaCm: sample.alturaCm,
          circunferencias: sample.circunferencias,
          dobrasCutaneas: sample.dobrasCutaneas,
          nivelAtividade: sample.nivelAtividade,
          tmbKcal: round(metrics.tmbKcal),
          getKcal: round(metrics.getKcal),
          imc: round(metrics.imc),
          rcq: metrics.rcq === null ? null : round(metrics.rcq),
          percentualGordura: metrics.percentualGordura === null ? null : round(metrics.percentualGordura),
          massaMagraKg: metrics.massaMagraKg === null ? null : round(metrics.massaMagraKg),
          massaGordaKg: metrics.massaGordaKg === null ? null : round(metrics.massaGordaKg),
          formulaUsada: metrics.formulaUsada,
          fatorUsado: metrics.fatorUsado,
          formulaGordura: metrics.formulaGordura,
          aguaCorporalPct: sample.aguaCorporalPct ?? null,
          gorduraVisceral: sample.gorduraVisceral ?? null,
          massaMuscularKg: sample.massaMuscularKg ?? null,
          observacao: sample.observacao ?? null,
        },
      });
    }

    for (const food of foods) {
      await tx.alimento.upsert({
        where: { id: food.id },
        create: { ...food, fonte: "manual", porcaoReferencia: 100, criadoPor: nutritionist.id },
        update: { ...food, fonte: "manual", porcaoReferencia: 100, criadoPor: nutritionist.id },
      });
    }

    // Alimentos do segundo nutricionista: criados por ele, para validar a
    // regra de apagar — só quem criou ou o admin gerencia.
    for (const food of secondNutritionistFoods) {
      await tx.alimento.upsert({
        where: { id: food.id },
        create: { ...food, fonte: "manual", porcaoReferencia: 100, criadoPor: secondNutritionist.id },
        update: { ...food, fonte: "manual", porcaoReferencia: 100, criadoPor: secondNutritionist.id },
      });
    }

    for (const measure of foodMeasures) {
      await tx.medidaCaseira.upsert({
        where: { id: measure.id },
        create: measure,
        update: measure,
      });
    }

    for (const meal of mealTemplates) {
      const totals = nutrientTotals(meal.items);
      await tx.refeicao.upsert({
        where: { id: meal.id },
        create: {
          id: meal.id,
          nome: meal.nome,
          descricao: meal.descricao,
          tipo: meal.tipo,
          porcaoGramas: meal.items.reduce((sum, item) => sum + item.gramas, 0),
          ...totals,
          criadoPor: nutritionist.id,
        },
        update: {
          nome: meal.nome,
          descricao: meal.descricao,
          tipo: meal.tipo,
          porcaoGramas: meal.items.reduce((sum, item) => sum + item.gramas, 0),
          ...totals,
          criadoPor: nutritionist.id,
        },
      });
      await tx.itemRefeicao.deleteMany({ where: { refeicaoId: meal.id } });
      if (meal.items.length > 0) {
        await tx.itemRefeicao.createMany({
          data: meal.items.map((item, ordem) => ({
            refeicaoId: meal.id,
            alimentoId: item.foodId,
            nome: foodById(item.foodId).nome,
            porcaoReferencia: 100,
            gramas: item.gramas,
            ordem,
          })),
        });
      }
    }

    // Receita do segundo nutricionista (demonstração): usa os alimentos dele
    // (quinoa e abacate) — por estarem em uso, a exclusão deles é bloqueada
    // com EM_USO mesmo para quem criou. O salmão fica sem uso, para validar
    // a negação (FORBIDDEN) a quem não criou e a exclusão pelo criador/admin.
    const secondNutritionistMealId = "40000000-0000-4000-8000-000000000013";
    const secondNutritionistMealItems = [
      { foodId: secondNutritionistFoods[1]!.id, gramas: 100 },
      { foodId: secondNutritionistFoods[2]!.id, gramas: 50 },
    ];
    const secondNutritionistMealTotals = nutrientTotals(secondNutritionistMealItems);
    await tx.refeicao.upsert({
      where: { id: secondNutritionistMealId },
      create: {
        id: secondNutritionistMealId,
        nome: "Quinoa com abacate",
        descricao: "Acompanhamento leve",
        tipo: "composta",
        porcaoGramas: 150,
        ...secondNutritionistMealTotals,
        criadoPor: secondNutritionist.id,
      },
      update: {
        nome: "Quinoa com abacate",
        descricao: "Acompanhamento leve",
        tipo: "composta",
        porcaoGramas: 150,
        ...secondNutritionistMealTotals,
        criadoPor: secondNutritionist.id,
      },
    });
    await tx.itemRefeicao.deleteMany({ where: { refeicaoId: secondNutritionistMealId } });
    await tx.itemRefeicao.createMany({
      data: secondNutritionistMealItems.map((item, ordem) => ({
        refeicaoId: secondNutritionistMealId,
        alimentoId: item.foodId,
        nome: foodById(item.foodId).nome,
        porcaoReferencia: 100,
        gramas: item.gramas,
        ordem,
      })),
    });

    const planId = "60000000-0000-4000-8000-000000000001";
    await tx.plano.upsert({
      where: { id: planId },
      create: {
        id: planId,
        pacienteId: patients[0]!.id,
        nome: "Plano alimentar - acompanhamento",
        metaKcal: 1800,
        // Distribuição de macros (item 4): 45% carboidrato, 30% proteína, 25% gordura.
        distribuicaoMacros: { carboidratoPct: 45, proteinaPct: 30, gorduraPct: 25 },
        // Plano do paciente é privado de quem criou (item 3): sem criadoPor
        // ele não aparece para a nutricionista de demonstração.
        criadoPor: nutritionist.id,
      },
      update: {
        pacienteId: patients[0]!.id,
        nome: "Plano alimentar - acompanhamento",
        metaKcal: 1800,
        distribuicaoMacros: { carboidratoPct: 45, proteinaPct: 30, gorduraPct: 25 },
        criadoPor: nutritionist.id,
      },
    });

    const plannedMeals = [
      {
        id: "61000000-0000-4000-8000-000000000001",
        nome: "Café da manhã",
        categoria: "cafe_da_manha" as const,
        horario: "08:00",
        ordem: 0,
        items: [
          { foodId: foods[3]!.id, gramas: 30 },
          { foodId: foods[2]!.id, gramas: 80 },
          { foodId: foods[5]!.id, gramas: 170 },
        ],
      },
      {
        id: "61000000-0000-4000-8000-000000000002",
        nome: "Almoço",
        categoria: "almoco" as const,
        horario: "12:30",
        ordem: 1,
        items: [
          { foodId: foods[1]!.id, gramas: 120 },
          { foodId: foods[0]!.id, gramas: 100 },
          { foodId: foods[4]!.id, gramas: 80 },
        ],
      },
      {
        id: "61000000-0000-4000-8000-000000000003",
        nome: "Lanche da tarde",
        categoria: "lanche" as const,
        horario: "16:00",
        ordem: 2,
        items: [{ foodId: foods[5]!.id, gramas: 170 }, { foodId: foods[2]!.id, gramas: 80 }],
      },
    ];

    for (const meal of plannedMeals) {
      const totals = nutrientTotals(meal.items);
      await tx.refeicaoPlano.upsert({
        where: { id: meal.id },
        create: {
          id: meal.id,
          planoId: planId,
          refeicaoId: meal.id === plannedMeals[0]!.id
            ? mealTemplates[0]!.id
            : meal.id === plannedMeals[1]!.id ? mealTemplates[1]!.id : null,
          nome: meal.nome,
          tipo: "composta",
          categoria: meal.categoria,
          horario: meal.horario,
          ordem: meal.ordem,
          porcaoGramas: meal.items.reduce((sum, item) => sum + item.gramas, 0),
          ...totals,
        },
        update: {
          planoId: planId,
          refeicaoId: meal.id === plannedMeals[0]!.id
            ? mealTemplates[0]!.id
            : meal.id === plannedMeals[1]!.id ? mealTemplates[1]!.id : null,
          nome: meal.nome,
          tipo: "composta",
          categoria: meal.categoria,
          horario: meal.horario,
          ordem: meal.ordem,
          porcaoGramas: meal.items.reduce((sum, item) => sum + item.gramas, 0),
          ...totals,
        },
      });
      await tx.itemRefeicaoPlano.deleteMany({ where: { refeicaoPlanoId: meal.id } });
      await tx.itemRefeicaoPlano.createMany({
        data: meal.items.map((item, ordem) => {
          const food = foodById(item.foodId);
          const scale = item.gramas / 100;
          return {
            refeicaoPlanoId: meal.id,
            alimentoId: food.id,
            alimentoNome: food.nome,
            gramas: item.gramas,
            ordem,
            energiaKcal: round(food.energiaKcal * scale),
            proteinaG: round(food.proteinaG * scale),
            lipidiosG: round(food.lipidiosG * scale),
            carboidratoG: round(food.carboidratoG * scale),
            fibraG: round(food.fibraG * scale),
            sodioMg: round(food.sodioMg * scale),
          };
        }),
      });
    }

    // Modelos base de plano alimentar (compartilhados): cada refeição é um
    // snapshot da receita referenciada, como na API (resolverRefeicoes).
    for (const template of planTemplates) {
      await tx.plano.upsert({
        where: { id: template.id },
        create: {
          id: template.id,
          pacienteId: null,
          modelo: true,
          nome: template.nome,
          descricao: template.descricao,
          objetivo: template.objetivo,
          categoria: template.categoria,
          metaKcal: template.metaKcal,
          publicado: template.publicado,
          criadoPor: nutritionist.id,
        },
        update: {
          pacienteId: null,
          modelo: true,
          nome: template.nome,
          descricao: template.descricao,
          objetivo: template.objetivo,
          categoria: template.categoria,
          metaKcal: template.metaKcal,
          publicado: template.publicado,
          criadoPor: nutritionist.id,
        },
      });

      for (const refeicao of template.refeicoes) {
        const receita = mealTemplates[refeicao.refeicaoIndex]!;
        const totals = nutrientTotals(receita.items);
        await tx.refeicaoPlano.upsert({
          where: { id: refeicao.id },
          create: {
            id: refeicao.id,
            planoId: template.id,
            refeicaoId: receita.id,
            nome: receita.nome,
            descricao: receita.descricao,
            tipo: receita.tipo,
            categoria: refeicao.categoria,
            horario: refeicao.horario,
            ordem: refeicao.ordem,
            porcaoGramas: receita.items.reduce((sum, item) => sum + item.gramas, 0),
            ...totals,
          },
          update: {
            planoId: template.id,
            refeicaoId: receita.id,
            nome: receita.nome,
            descricao: receita.descricao,
            tipo: receita.tipo,
            categoria: refeicao.categoria,
            horario: refeicao.horario,
            ordem: refeicao.ordem,
            porcaoGramas: receita.items.reduce((sum, item) => sum + item.gramas, 0),
            ...totals,
          },
        });
        await tx.itemRefeicaoPlano.deleteMany({ where: { refeicaoPlanoId: refeicao.id } });
        if (receita.items.length > 0) {
          await tx.itemRefeicaoPlano.createMany({
            data: receita.items.map((item, ordem) => {
              const food = foodById(item.foodId);
              const scale = item.gramas / 100;
              return {
                refeicaoPlanoId: refeicao.id,
                alimentoId: food.id,
                alimentoNome: food.nome,
                gramas: item.gramas,
                ordem,
                energiaKcal: round(food.energiaKcal * scale),
                proteinaG: round(food.proteinaG * scale),
                lipidiosG: round(food.lipidiosG * scale),
                carboidratoG: round(food.carboidratoG * scale),
                fibraG: round(food.fibraG * scale),
                sodioMg: round(food.sodioMg * scale),
              };
            }),
          });
        }
      }
    }

    const appointments = [
      {
        id: "70000000-0000-4000-8000-000000000001",
        patient: patients[0]!,
        days: -12,
        horario: "09:00",
        status: "concluida" as const,
        tipoConsulta: "avaliacao_nutricional" as const,
      },
      {
        id: "70000000-0000-4000-8000-000000000002",
        patient: patients[0]!,
        days: 5,
        horario: "10:30",
        status: "confirmada" as const,
        tipoConsulta: "consulta_de_retorno" as const,
      },
      {
        id: "70000000-0000-4000-8000-000000000003",
        patient: patients[1]!,
        days: 2,
        horario: "14:00",
        status: "aguardando_confirmacao" as const,
        tipoConsulta: "acompanhamento" as const,
      },
      {
        id: "70000000-0000-4000-8000-000000000004",
        patient: null,
        days: 9,
        horario: "11:00",
        status: "aguardando_confirmacao" as const,
        tipoConsulta: "primeira_consulta" as const,
      },
      // Consultas de dezembro (mês corrente do seed): sem elas, o relatório
      // do período padrão ("Este mês") ficava zerado — a única concluída
      // era de novembro (-12 dias) e não havia falta nem cancelamento.
      {
        id: "70000000-0000-4000-8000-000000000005",
        patient: patients[1]!,
        days: -6,
        horario: "14:00",
        status: "concluida" as const,
        tipoConsulta: "consulta_de_retorno" as const,
      },
      {
        id: "70000000-0000-4000-8000-000000000006",
        patient: patients[0]!,
        days: -3,
        horario: "09:00",
        status: "concluida" as const,
        tipoConsulta: "avaliacao_nutricional" as const,
      },
      {
        id: "70000000-0000-4000-8000-000000000007",
        patient: patients[2]!,
        days: -1,
        horario: "11:00",
        status: "falta" as const,
        tipoConsulta: "primeira_consulta" as const,
      },
      {
        id: "70000000-0000-4000-8000-000000000008",
        patient: patients[0]!,
        days: -8,
        horario: "10:30",
        status: "cancelada" as const,
        tipoConsulta: "consulta_de_retorno" as const,
      },
    ];

    for (const appointment of appointments) {
      await tx.agendamento.upsert({
        where: { id: appointment.id },
        create: {
          id: appointment.id,
          nutricionistaId: nutritionist.id,
          pacienteId: appointment.patient?.id ?? null,
          pacienteNome: appointment.patient?.nome ?? "Nova paciente (sem cadastro)",
          contato: appointment.patient?.contato ?? "(11) 99999-2001",
          data: dateOffset(appointment.days),
          horario: appointment.horario,
          duracao: 50,
          atendimento: "particular",
          tipoConsulta: appointment.tipoConsulta,
          local: "consultorio",
          observacao: "Agendamento de demonstração",
          status: appointment.status,
        },
        update: {
          nutricionistaId: nutritionist.id,
          pacienteId: appointment.patient?.id ?? null,
          pacienteNome: appointment.patient?.nome ?? "Nova paciente (sem cadastro)",
          contato: appointment.patient?.contato ?? "(11) 99999-2001",
          data: dateOffset(appointment.days),
          horario: appointment.horario,
          duracao: 50,
          atendimento: "particular",
          tipoConsulta: appointment.tipoConsulta,
          local: "consultorio",
          observacao: "Agendamento de demonstração",
          status: appointment.status,
        },
      });
    }
    // Financeiro: lançamentos e despesas recorrentes para o mês corrente
    // não abrir vazio (receita ligada à consulta concluída do seed).
    const financeEntries = [
      {
        id: "90000000-0000-4000-8000-000000000001",
        tipo: "receita" as const,
        descricao: "Consulta — Mariana Costa",
        valor: 180,
        days: -12,
        vencimentoDays: -12,
        categoria: "Consultas",
        formaPagamento: "pix" as const,
        status: "pago" as const,
        pacienteNome: patients[0]!.nome,
        pacienteId: patients[0]!.id,
        agendamentoId: "70000000-0000-4000-8000-000000000001",
      },
      {
        id: "90000000-0000-4000-8000-000000000002",
        tipo: "receita" as const,
        descricao: "Consulta de retorno — Rafael Almeida",
        valor: 100,
        days: 0,
        vencimentoDays: 5,
        categoria: "Consultas",
        formaPagamento: "cartao_credito" as const,
        status: "pendente" as const,
        pacienteNome: patients[1]!.nome,
        pacienteId: patients[1]!.id,
        agendamentoId: null,
      },
      {
        id: "90000000-0000-4000-8000-000000000003",
        tipo: "receita" as const,
        descricao: "Consulta — Beatriz Oliveira",
        valor: 150,
        days: -20,
        vencimentoDays: -10,
        categoria: "Consultas",
        formaPagamento: "dinheiro" as const,
        // Pendente com vencimento passado: a tela deriva "vencido" na leitura.
        status: "pendente" as const,
        pacienteNome: patients[2]!.nome,
        pacienteId: patients[2]!.id,
        agendamentoId: null,
      },
      {
        id: "90000000-0000-4000-8000-000000000004",
        tipo: "despesa" as const,
        descricao: "Aluguel do consultório",
        valor: 1200,
        days: -5,
        vencimentoDays: -5,
        categoria: "Consultório",
        formaPagamento: "pix" as const,
        status: "pago" as const,
        pacienteNome: null,
        pacienteId: null,
        agendamentoId: null,
      },
      {
        id: "90000000-0000-4000-8000-000000000005",
        tipo: "despesa" as const,
        descricao: "Internet do consultório",
        valor: 120,
        days: 0,
        vencimentoDays: 3,
        categoria: "Consultório",
        formaPagamento: "cartao_debito" as const,
        status: "pendente" as const,
        pacienteNome: null,
        pacienteId: null,
        agendamentoId: null,
      },
      // Receitas pagas de dezembro, ligadas às consultas concluídas do mês
      // (acima): sem elas, a receita paga e o ticket médio do relatório
      // de "Este mês" ficavam zerados — a única receita paga era de novembro.
      {
        id: "90000000-0000-4000-8000-000000000006",
        tipo: "receita" as const,
        descricao: "Consulta de retorno — Rafael Almeida",
        valor: 150,
        days: -6,
        vencimentoDays: -6,
        categoria: "Consultas",
        formaPagamento: "pix" as const,
        status: "pago" as const,
        pacienteNome: patients[1]!.nome,
        pacienteId: patients[1]!.id,
        agendamentoId: "70000000-0000-4000-8000-000000000006",
      },
      {
        id: "90000000-0000-4000-8000-000000000007",
        tipo: "receita" as const,
        descricao: "Avaliação nutricional — Mariana Costa",
        valor: 180,
        days: -3,
        vencimentoDays: -3,
        categoria: "Consultas",
        formaPagamento: "pix" as const,
        status: "pago" as const,
        pacienteNome: patients[0]!.nome,
        pacienteId: patients[0]!.id,
        agendamentoId: "70000000-0000-4000-8000-000000000005",
      },
    ];

    for (const entry of financeEntries) {
      const { id, days, vencimentoDays, ...data } = entry;
      await tx.lancamentoFinanceiro.upsert({
        where: { id },
        create: {
          id,
          nutricionistaId: nutritionist.id,
          data: dateOffset(days),
          dataVencimento: dateOffset(vencimentoDays),
          ...data,
        },
        update: {
          nutricionistaId: nutritionist.id,
          data: dateOffset(days),
          dataVencimento: dateOffset(vencimentoDays),
          ...data,
        },
      });
    }

    const recurringExpenses = [
      {
        id: "91000000-0000-4000-8000-000000000001",
        descricao: "Aluguel do consultório",
        valor: 1200,
        categoria: "Consultório",
        formaPagamento: "pix" as const,
        diaVencimento: 5,
        ativa: true,
      },
      {
        id: "91000000-0000-4000-8000-000000000002",
        descricao: "Plano de internet",
        valor: 120,
        categoria: "Consultório",
        formaPagamento: "cartao_debito" as const,
        diaVencimento: 10,
        ativa: true,
      },
      {
        id: "91000000-0000-4000-8000-000000000003",
        descricao: "Assinatura de software",
        valor: 89.9,
        categoria: "Consultório",
        formaPagamento: "cartao_credito" as const,
        diaVencimento: 15,
        ativa: false,
      },
    ];

    for (const expense of recurringExpenses) {
      const { id, ...data } = expense;
      await tx.despesaRecorrente.upsert({
        where: { id },
        create: { id, nutricionistaId: nutritionist.id, ...data },
        update: { nutricionistaId: nutritionist.id, ...data },
      });
    }

    // Prontuário da Mariana (ficha): os valores que a aba Anamnese
    // exibia fixos para todo paciente antes da PR da ficha — agora
    // vivem no prontuário dela e são editáveis na tela.
    await tx.prontuario.upsert({
      where: { pacienteId: patients[0]!.id },
      create: {
        pacienteId: patients[0]!.id,
        nivelAtividade: "Moderadamente ativo",
        esporte: "Musculação",
        frequenciaSemanal: "4 vezes por semana",
        duracaoMediaMin: 60,
        tempoSentado: "8 horas",
        sonoHoras: 7,
        aguaLitros: 2.0,
        alergias: ["Leite e derivados"],
        medicamentos: "Nenhum medicamento informado.",
        precaucoes:
          "Investigar desconforto gastrointestinal em consultas de retorno.",
      },
      update: {
        nivelAtividade: "Moderadamente ativo",
        esporte: "Musculação",
        frequenciaSemanal: "4 vezes por semana",
        duracaoMediaMin: 60,
        tempoSentado: "8 horas",
        sonoHoras: 7,
        aguaLitros: 2.0,
        alergias: ["Leite e derivados"],
        medicamentos: "Nenhum medicamento informado.",
        precaucoes:
          "Investigar desconforto gastrointestinal em consultas de retorno.",
      },
    });

    // Lembrete de exemplo na ficha da Mariana.
    await tx.lembrete.upsert({
      where: { id: "70000000-0000-4000-8000-000000000001" },
      create: {
        id: "70000000-0000-4000-8000-000000000001",
        pacienteId: patients[0]!.id,
        nutricionistaId: nutritionist.id,
        titulo: "Revisar tolerância ao plano",
        data: dateOffset(2),
      },
      update: {
        pacienteId: patients[0]!.id,
        nutricionistaId: nutritionist.id,
        titulo: "Revisar tolerância ao plano",
        data: dateOffset(2),
      },
    });

    // Notificação de exemplo para o sino do header não abrir vazio:
    // o pagamento pendente da Beatriz, derivado dos dados já semeados.
    // A chave é a mesma do evento real, então não duplica se o evento
    // acontecer de novo. "Consulta amanhã" e "retorno vencendo" não
    // entram aqui: são geradas na leitura a partir dos agendamentos do
    // dia seguinte (ver docs/decisoes.md). Não há notificação de falta
    // no seed: ela não é mais gerada (ver docs/decisoes.md).
    const seedNotifications = [
      {
        id: "60000000-0000-4000-8000-000000000002",
        tipo: "pagamento" as const,
        titulo: "Pagamento pendente de Beatriz Oliveira",
        mensagem: `Consulta de ${formatarDataBR(dateStringOffset(-20))} — R$ 150,00 ainda não foi paga.`,
        lida: false,
        link: "/app/financeiro",
        agendamentoId: null,
        pacienteId: patients[2]!.id,
        chave: "seed-pagamento-beatriz",
        criadoEm: new Date(dateOffset(-20).getTime() + 10 * 60 * 60 * 1000),
      },
    ];

    for (const notification of seedNotifications) {
      const { id, ...data } = notification;
      await tx.notificacao.upsert({
        where: { id },
        create: { id, nutricionistaId: nutritionist.id, ...data },
        update: {
          nutricionistaId: nutritionist.id,
          tipo: data.tipo,
          titulo: data.titulo,
          mensagem: data.mensagem,
          lida: data.lida,
          link: data.link,
          agendamentoId: data.agendamentoId,
          pacienteId: data.pacienteId,
          chave: data.chave,
        },
      });
    }

    // Assinaturas de demonstração (validação visual da aba Plano):
    // - demo@salgaapp.local (Dra. Ana Nutricionista): teste gratuito de
    //   15 dias, como o cadastro cria (ver authService.register). O
    //   início é a data do seed e o fim é +15 dias; a expiração é
    //   derivada na leitura (statusAssinaturaEfetivo), então rodar o
    //   seed de novo reinicia o teste. Sem cobranças: teste não cobra.
    // - demo2@salgaapp.local (Dr. Bruno Nutricionista): plano Único
    //   pago (R$ 35/mês), com cobranças fictícias para o histórico da
    //   aba Plano: 2 pagas (cartão há 60 dias, Pix há 30 dias) e 1
    //   pendente no vencimento do período vigente (próxima cobrança).
    //   Sem IDs do gateway (asaasCustomerId/asaasSubscriptionId): são
    //   fictícias, sem assinatura real no Asaas; a sincronização do
    //   gateway não as sobrescreve sem credenciais configuradas.
    // O admin (admin@salgaapp.local) fica sem assinatura, como uma
    // conta sem plano. Logins/senhas no fim do seed.
    await tx.assinatura.upsert({
      where: { nutricionistaId: nutritionist.id },
      create: {
        nutricionistaId: nutritionist.id,
        planoId: "unico",
        status: "teste",
        trialInicioEm: new Date(),
        trialFimEm: dateOffset(15),
      },
      update: {
        planoId: "unico",
        status: "teste",
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        asaasCustomerId: null,
        asaasSubscriptionId: null,
        proximaFormaPagamento: null,
        trialInicioEm: new Date(),
        trialFimEm: dateOffset(15),
      },
    });

    const paidAssinaturaId = "b0000000-0000-4000-8000-000000000001";
    await tx.assinatura.upsert({
      where: { nutricionistaId: secondNutritionist.id },
      create: {
        id: paidAssinaturaId,
        nutricionistaId: secondNutritionist.id,
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: dateOffset(30),
        proximaFormaPagamento: "cartao",
      },
      update: {
        planoId: "unico",
        status: "ativa",
        currentPeriodEnd: dateOffset(30),
        cancelAtPeriodEnd: false,
        cancelamentoMotivo: null,
        asaasCustomerId: null,
        asaasSubscriptionId: null,
        proximaFormaPagamento: "cartao",
        trialInicioEm: null,
        trialFimEm: null,
      },
    });

    const paidCharges = [
      {
        id: "b0000000-0000-4000-8000-000000000002",
        vencimentoDays: -60,
        formaPagamento: "cartao" as const,
        status: "paga" as const,
        pagoDaysAgo: -60,
      },
      {
        id: "b0000000-0000-4000-8000-000000000003",
        vencimentoDays: -30,
        formaPagamento: "pix" as const,
        status: "paga" as const,
        pagoDaysAgo: -30,
      },
      {
        id: "b0000000-0000-4000-8000-000000000004",
        vencimentoDays: 30,
        formaPagamento: "cartao" as const,
        status: "pendente" as const,
        pagoDaysAgo: null,
      },
    ];
    for (const charge of paidCharges) {
      await tx.cobrancaAssinatura.upsert({
        where: { id: charge.id },
        create: {
          id: charge.id,
          assinaturaId: paidAssinaturaId,
          valor: 35,
          vencimento: dateOffset(charge.vencimentoDays),
          formaPagamento: charge.formaPagamento,
          status: charge.status,
          pagoEm: charge.pagoDaysAgo === null ? null : dateOffset(charge.pagoDaysAgo),
        },
        update: {
          assinaturaId: paidAssinaturaId,
          valor: 35,
          vencimento: dateOffset(charge.vencimentoDays),
          formaPagamento: charge.formaPagamento,
          status: charge.status,
          pagoEm: charge.pagoDaysAgo === null ? null : dateOffset(charge.pagoDaysAgo),
        },
      });
    }
  });

  // Eventos de demonstração para a tela de auditoria não abrir vazia.
  // Os `ocorridoEm` são relativos ao momento do seed; o upsert é
  // idempotente como o restante do seed.
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);
  const auditSamples = [
    {
      id: "80000000-0000-4000-8000-000000000001",
      nutricionistaId: nutritionist.id,
      acao: "LOGIN_SUCESSO",
      entidade: "nutricionista",
      entidadeId: nutritionist.id,
      sucesso: true,
      detalhes: null,
      ocorridoEm: hoursAgo(2),
    },
    {
      id: "80000000-0000-4000-8000-000000000002",
      nutricionistaId: null,
      acao: "LOGIN_FALHA",
      entidade: "autenticacao",
      entidadeId: null,
      sucesso: false,
      // Sem e-mail cru (B3): mesmo formato do hash da LOGIN_FALHA real.
      detalhes: "e-mail tentado (hash): 0123456789abcdef",
      ocorridoEm: hoursAgo(5),
    },
    {
      id: "80000000-0000-4000-8000-000000000003",
      nutricionistaId: nutritionist.id,
      acao: "PACIENTE_CRIADO",
      entidade: "paciente",
      entidadeId: patients[0]!.id,
      sucesso: true,
      detalhes: patients[0]!.nome,
      ocorridoEm: dateOffset(-3),
    },
    {
      id: "80000000-0000-4000-8000-000000000004",
      nutricionistaId: nutritionist.id,
      acao: "LOGOUT",
      entidade: "sessao",
      entidadeId: null,
      sucesso: true,
      detalhes: null,
      ocorridoEm: hoursAgo(1),
    },
    {
      id: "80000000-0000-4000-8000-000000000005",
      nutricionistaId: admin.id,
      acao: "LOGIN_SUCESSO",
      entidade: "nutricionista",
      entidadeId: admin.id,
      sucesso: true,
      detalhes: null,
      ocorridoEm: hoursAgo(0.5),
    },
  ];
  for (const event of auditSamples) {
    const { id, ...data } = event;
    await prisma.auditoriaAcesso.upsert({
      where: { id },
      create: { id, ...data },
      update: data,
    });
  }

  console.info("Seed de demonstração concluído.");
  // Senha só é impressa quando foi gerada nesta execução para uma
  // conta criada agora — é a única chance de conhecê-la. Senha vinda
  // do ambiente não é exibida, e conta que já existia mantém a senha
  // dela, que o seed não conhece nem altera.
  const describePassword = (
    created: boolean,
    password: string,
    fromEnv: boolean,
    variable: string,
  ): string => {
    if (!created) return "conta já existia — senha mantida, sem alteração";
    if (fromEnv) return `senha definida em ${variable} (não exibida)`;
    return `senha gerada nesta execução (anote agora, não será exibida de novo): ${password}`;
  };
  console.info(`Login: ${nutritionistEmail}`);
  console.info(
    `Senha da demonstração: ${describePassword(createdDemo, seedPasswords.demoPassword, seedPasswords.demoPasswordFromEnv, "SEED_DEMO_PASSWORD")}`,
  );
  console.info(`Login do segundo nutricionista: ${secondNutritionistEmail}`);
  console.info(
    createdSecond && (createdDemo || seedPasswords.demoPasswordFromEnv)
      ? "Senha do segundo nutricionista: a mesma da demonstração, acima."
      : `Senha do segundo nutricionista: ${describePassword(createdSecond, seedPasswords.demoPassword, seedPasswords.demoPasswordFromEnv, "SEED_DEMO_PASSWORD")}`,
  );
  console.info(`Login do administrador: ${adminEmail}`);
  console.info(
    `Senha do administrador: ${describePassword(createdAdmin, seedPasswords.adminPassword, seedPasswords.adminPasswordFromEnv, "SEED_ADMIN_PASSWORD")}`,
  );
  console.info("Assinaturas de demonstração (aba Plano):");
  console.info(`- ${nutritionistEmail}: teste gratuito de 15 dias (plano Único), sem cobranças.`);
  console.info(`- ${secondNutritionistEmail}: plano Único pago (R$ 35/mês), com 2 cobranças fictícias pagas (cartão e Pix) e 1 pendente na próxima cobrança.`);
  console.info("Use apenas em ambiente local/de desenvolvimento.");
}

seed()
  .catch((error: unknown) => {
    console.error("Falha ao executar seed de demonstração:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
