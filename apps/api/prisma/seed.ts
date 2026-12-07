import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_ACTIVITY_FACTORS,
  calculateNutritionalMetrics,
} from "@salgaapp/shared";

const prisma = new PrismaClient();

const demoNutritionistId = "10000000-0000-4000-8000-000000000001";
const nutritionistEmail = "demo@salgaapp.local";
const demoPassword = "SalgaApp123!";
const adminId = "10000000-0000-4000-8000-000000000002";
const adminEmail = "admin@salgaapp.local";
const adminPassword = "SalgaAppAdmin123!";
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
    items: [],
  },
];

function dateOffset(days: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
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
  const food = foods.find(({ id }) => id === foodId);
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
  if (process.env.NODE_ENV === "production") {
    throw new Error("O seed de demonstração não pode ser executado com NODE_ENV=production.");
  }

  const senhaHash = await argon2.hash(demoPassword, { type: argon2.argon2id });

  const nutritionist = await prisma.nutricionista.upsert({
    where: { email: nutritionistEmail },
    create: {
      id: demoNutritionistId,
      email: nutritionistEmail,
      senhaHash,
      nome: "Dra. Ana Nutricionista",
      crn: "CRN-3 12345",
    },
    update: { senhaHash, nome: "Dra. Ana Nutricionista", crn: "CRN-3 12345" },
  });

  // Perfil administrador (demonstração): único papel que acessa
  // GET /admin/auditoria e a tela /app/auditoria. A senha está documentada
  // no README e na descrição da PR; nunca use em produção.
  const adminSenhaHash = await argon2.hash(adminPassword, { type: argon2.argon2id });
  const admin = await prisma.nutricionista.upsert({
    where: { email: adminEmail },
    create: {
      id: adminId,
      email: adminEmail,
      senhaHash: adminSenhaHash,
      nome: "Administrador SalgaApp",
      crn: null,
      papel: "ADMINISTRADOR",
    },
    update: { senhaHash: adminSenhaHash, nome: "Administrador SalgaApp", crn: null, papel: "ADMINISTRADOR" },
  });

  await prisma.configuracaoNutricionista.upsert({
    where: { nutricionistaId: admin.id },
    create: {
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
        nutricionistaId: nutritionist.id,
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

    const measurementSamples = [
      { patient: patients[0]!, daysAgo: 90, pesoKg: 72.4, alturaCm: 164, nivelAtividade: "leve" as const, cintura: 82 },
      { patient: patients[0]!, daysAgo: 30, pesoKg: 70.8, alturaCm: 164, nivelAtividade: "moderado" as const, cintura: 79 },
      { patient: patients[0]!, daysAgo: 3, pesoKg: 70.2, alturaCm: 164, nivelAtividade: "moderado" as const, cintura: 78 },
      { patient: patients[1]!, daysAgo: 60, pesoKg: 94.5, alturaCm: 178, nivelAtividade: "leve" as const, cintura: 101 },
      { patient: patients[1]!, daysAgo: 14, pesoKg: 92.1, alturaCm: 178, nivelAtividade: "moderado" as const, cintura: 98 },
      { patient: patients[2]!, daysAgo: 45, pesoKg: 58.2, alturaCm: 166, nivelAtividade: "ativo" as const, cintura: 68 },
      { patient: patients[2]!, daysAgo: 7, pesoKg: 58.8, alturaCm: 166, nivelAtividade: "ativo" as const, cintura: 69 },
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
      });
      await tx.medicao.upsert({
        where: { id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` },
        create: {
          id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
          pacienteId: sample.patient.id,
          data: date,
          pesoKg: sample.pesoKg,
          alturaCm: sample.alturaCm,
          circunferencias: { cintura: sample.cintura },
          nivelAtividade: sample.nivelAtividade,
          tmbKcal: round(metrics.tmbKcal),
          getKcal: round(metrics.getKcal),
          imc: round(metrics.imc),
          formulaUsada: metrics.formulaUsada,
          fatorUsado: metrics.fatorUsado,
        },
        update: {
          pacienteId: sample.patient.id,
          data: date,
          pesoKg: sample.pesoKg,
          alturaCm: sample.alturaCm,
          circunferencias: { cintura: sample.cintura },
          nivelAtividade: sample.nivelAtividade,
          tmbKcal: round(metrics.tmbKcal),
          getKcal: round(metrics.getKcal),
          imc: round(metrics.imc),
          formulaUsada: metrics.formulaUsada,
          fatorUsado: metrics.fatorUsado,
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

    const planId = "60000000-0000-4000-8000-000000000001";
    await tx.plano.upsert({
      where: { id: planId },
      create: {
        id: planId,
        pacienteId: patients[0]!.id,
        nome: "Plano alimentar - acompanhamento",
        metaKcal: 1800,
      },
      update: {
        pacienteId: patients[0]!.id,
        nome: "Plano alimentar - acompanhamento",
        metaKcal: 1800,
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
      detalhes: "tentativa@exemplo.local",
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
  console.info(`Login: ${nutritionistEmail}`);
  console.info(`Senha: ${demoPassword}`);
  console.info(`Login do administrador: ${adminEmail}`);
  console.info(`Senha do administrador: ${adminPassword}`);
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
