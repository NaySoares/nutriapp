/**
 * ⚠️ SEED TEMPORÁRIA — SERÁ DELETADA ⚠️
 *
 * Seed isolada de demonstração completa do SalgaApp: cria UMA
 * nutricionista fictícia nova (Marina Duarte, marina.demo@salgaapp.local)
 * com a conta "em uso há meses" — pacientes, prontuários, medições,
 * agenda, catálogo próprio, planos, financeiro, assinatura paga,
 * notificações, lembretes e auditoria — para navegar e testar o
 * sistema inteiro (inclusive o envio do plano por e-mail) sem tocar
 * nos dados das contas de demonstração do seed principal.
 *
 * NÃO está ligada ao seed principal (`seed.ts` não a importa nem a
 * executa) e não deve virar permanente: quando a demonstração acabar,
 * apague os dados com `--limpar` e delete este arquivo, o teste
 * `seed-demo-completa.test.ts`, o `SEED-DEMO-COMPLETA.md` e o script
 * `seed:demo-completa` do `apps/api/package.json`.
 *
 * Guardas (as mesmas do seed principal, ver `seedConfig.ts`): só roda
 * com `ALLOW_SEED=true` E `NODE_ENV=development` ou `test`. A senha
 * vem de `SEED_DEMO_COMPLETA_PASSWORD` (mínimo 12 caracteres) ou é
 * gerada aleatória e impressa uma única vez, só se a conta for criada
 * nesta execução; conta existente nunca tem a senha redefinida.
 *
 * Idempotente: todos os IDs são determinísticos num namespace próprio
 * (prefixos `d1…`/`d2…`/`d3…`…, sem colisão com os do `seed.ts`, que
 * usa `10000000`–`91000000` e `b0000000`) e a gravação é por upsert.
 * Rodar de novo atualiza os dados de demonstração para datas relativas
 * a hoje, preservando a senha da conta e o contato/e-mail/telefone dos
 * pacientes (para não desfazer a troca do e-mail de um paciente pelo
 * e-mail real feita na ficha). Nenhuma sessão/token é criado.
 *
 * Uso: ver `SEED-DEMO-COMPLETA.md` nesta pasta.
 */
import { pathToFileURL } from "node:url";
import type { PrismaClient as PrismaClientType } from "@prisma/client";
import {
  assertSeedAllowed,
  generateSeedPassword,
  type SeedEnv,
} from "./seedConfig.js";

export const EMAIL_DEMO_COMPLETA = "marina.demo@salgaapp.local";
export const NOME_DEMO_COMPLETA = "Marina Duarte";
export const ID_NUTRICIONISTA_DEMO_COMPLETA =
  "d1000000-0000-4000-8000-000000000001";

/** Valor mensal do plano único (PLANOS_ASSINATURA em @salgaapp/shared). */
export const VALOR_ASSINATURA_DEMO = 35;
/** Id do plano único no catálogo (PLANOS_ASSINATURA em @salgaapp/shared). */
export const PLANO_ASSINATURA_DEMO = "unico";

// ---------------------------------------------------------------------
// Tipos dos dados montados (espelham os campos graváveis do schema).
// São `type` (não `interface`) de propósito: os campos Json do Prisma
// aceitam objetos de type alias sem assinatura de índice explícita.
// ---------------------------------------------------------------------

export type Nutrientes = {
  energiaKcal: number;
  proteinaG: number;
  lipidiosG: number;
  carboidratoG: number;
  fibraG: number;
  sodioMg: number;
};

export type SubstitutoDemo = Nutrientes & {
  alimentoId: string;
  alimentoNome: string;
  gramas: number;
};

export type DadosDemoCompleta = {
  nutricionista: {
    id: string;
    email: string;
    nome: string;
    prefixoNome: "dra";
    crn: string;
    papel: "NUTRICIONISTA";
    emailVerificadoEm: Date;
    criadoEm: Date;
  };
  configuracao: {
    id: string;
    nutricionistaId: string;
    timezone: string;
    formulaPadrao: "mifflin";
    fatoresAtividade: {
      sedentario: number;
      leve: number;
      moderado: number;
      ativo: number;
      muito_ativo: number;
    };
    valorConsultaBase: number;
    valorRetornoBase: number;
    valorRetornoUsaBase: boolean;
    horaInicioExpediente: string;
    horaFimExpediente: string;
    diasAtendimento: number[];
    duracaoConsultaPadraoMin: number;
    intervaloEntreConsultasMin: number;
    formasPagamento: string[];
    primeiroDiaSemana: string;
    lembretes: {
      consulta: { ativo: boolean; canal: string; antecedenciaHoras: number };
      retorno: { ativo: boolean; canal: string; antecedenciaHoras: number };
      fechamentoMes: { ativo: boolean; canal: string };
    };
    intervaloRetornoPadraoDias: number;
    avisoCancelamentoHoras: number;
    criadoEm: Date;
  };
  assinatura: {
    id: string;
    nutricionistaId: string;
    asaasCustomerId: null;
    asaasSubscriptionId: null;
    planoId: string;
    status: "ativa";
    currentPeriodEnd: Date;
    cancelAtPeriodEnd: boolean;
    trialInicioEm: Date;
    trialFimEm: Date;
    proximaFormaPagamento: "pix";
    criadoEm: Date;
  };
  cobrancas: {
    id: string;
    assinaturaId: string;
    asaasPaymentId: null;
    valor: number;
    vencimento: Date;
    formaPagamento: "pix" | "cartao";
    status: "paga" | "pendente";
    pagoEm: Date | null;
    criadoEm: Date;
  }[];
  pacientes: {
    id: string;
    cpf: string | null;
    nutricionistaId: string;
    nome: string;
    dataNascimento: string;
    sexo: "M" | "F";
    contato: string;
    email: string | null;
    telefone: string | null;
    profissao: string | null;
    objetivo: string | null;
    metaPesoKg: number | null;
    metaPesoData: string | null;
    arquivadoEm: Date | null;
    status: "ativo" | "retorno_pendente" | "inativo";
    criadoEm: Date;
  }[];
  prontuarios: {
    id: string;
    pacienteId: string;
    nivelAtividade: string;
    esporte: string | null;
    frequenciaSemanal: string | null;
    duracaoMediaMin: number | null;
    tempoSentado: string | null;
    sonoHoras: number;
    aguaLitros: number;
    alergias: string[];
    medicamentos: string | null;
    precaucoes: string | null;
    anamnese: string;
    criadoEm: Date;
  }[];
  medicoes: {
    id: string;
    pacienteId: string;
    data: Date;
    pesoKg: number;
    alturaCm: number;
    circunferencias: {
      cintura: number;
      quadril: number;
      braco: number;
      coxa: number;
    };
    dobrasCutaneas: {
      tricipital: number;
      subescapular: number;
      supraIliaca: number;
      abdominal: number;
    };
    nivelAtividade: string;
    tmbKcal: number;
    getKcal: number;
    imc: number;
    rcq: number;
    percentualGordura: number;
    massaMagraKg: number;
    massaGordaKg: number;
    formulaUsada: "mifflin";
    fatorUsado: number;
    formulaGordura: string;
    aguaCorporalPct: number | null;
    gorduraVisceral: number | null;
    massaMuscularKg: number | null;
    observacao: string | null;
    consultaId: string | null;
    registradoPorId: string;
    criadoEm: Date;
  }[];
  agendamentos: {
    id: string;
    nutricionistaId: string;
    pacienteId: string | null;
    pacienteNome: string;
    contato: string;
    data: Date;
    horario: string;
    duracao: number;
    atendimento: "particular" | "hospitalar";
    tipoConsulta:
      | "consulta_de_retorno"
      | "avaliacao_nutricional"
      | "acompanhamento"
      | "revisao_de_plano"
      | "primeira_consulta";
    local: "consultorio" | "online" | "hospital";
    observacao: string | null;
    status:
      | "confirmada"
      | "aguardando_confirmacao"
      | "concluida"
      | "falta"
      | "cancelada";
    criadoEm: Date;
  }[];
  alimentos: (Nutrientes & {
    id: string;
    fonte: "manual";
    idExterno: null;
    nome: string;
    nomeBusca: string;
    grupo: string;
    porcaoReferencia: number;
    criadoPor: string;
    criadoEm: Date;
  })[];
  medidasCaseiras: {
    id: string;
    alimentoId: string;
    descricao: string;
    gramas: number;
  }[];
  alergicos: {
    id: string;
    nome: string;
    nomeBusca: string;
    criadoPor: string;
    criadoEm: Date;
  }[];
  receitas: (Nutrientes & {
    id: string;
    nome: string;
    descricao: string;
    tipo: "preparada" | "composta";
    porcaoGramas: number;
    criadoPor: string;
    criadoEm: Date;
  })[];
  itensReceita: {
    id: string;
    nome: string;
    refeicaoId: string;
    alimentoId: string;
    porcaoReferencia: number;
    gramas: number;
    ordem: number;
  }[];
  planos: {
    id: string;
    pacienteId: string | null;
    nome: string;
    descricao: string;
    objetivo: string;
    categoria: string | null;
    modelo: boolean;
    publicado: boolean;
    restricoes: string[];
    metaKcal: number;
    distribuicaoMacros: {
      carboidratoPct: number;
      proteinaPct: number;
      gorduraPct: number;
    };
    criadoPor: string;
    criadoEm: Date;
  }[];
  refeicoesPlano: (Nutrientes & {
    id: string;
    planoId: string;
    refeicaoId: string | null;
    nome: string;
    descricao: string | null;
    tipo: "composta";
    categoria:
      | "cafe_da_manha"
      | "lanche"
      | "almoco"
      | "jantar"
      | "ceia"
      | "outro";
    horario: string;
    ordem: number;
    porcaoGramas: number;
    criadoEm: Date;
  })[];
  itensRefeicaoPlano: (Nutrientes & {
    id: string;
    refeicaoPlanoId: string;
    alimentoId: string;
    alimentoNome: string;
    gramas: number;
    medidaId: string | null;
    medidaDescricao: string | null;
    quantidadeMedida: number | null;
    ordem: number;
    substitutos: SubstitutoDemo[];
  })[];
  lancamentos: {
    id: string;
    nutricionistaId: string;
    tipo: "receita" | "despesa";
    descricao: string;
    valor: number;
    data: Date;
    dataVencimento: Date;
    categoria: string;
    formaPagamento:
      | "pix"
      | "dinheiro"
      | "cartao_credito"
      | "cartao_debito"
      | "boleto"
      | "transferencia"
      | null;
    // "vencido" nunca é gravado: é derivado na leitura de pendente com
    // vencimento passado (mesma convenção do seed principal).
    status: "pago" | "pendente";
    pacienteNome: string | null;
    pacienteId: string | null;
    agendamentoId: string | null;
    recorrenciaId: string | null;
    criadoEm: Date;
  }[];
  despesasRecorrentes: {
    id: string;
    nutricionistaId: string;
    descricao: string;
    valor: number;
    categoria: string;
    formaPagamento:
      | "pix"
      | "dinheiro"
      | "cartao_credito"
      | "cartao_debito"
      | "boleto"
      | "transferencia";
    diaVencimento: number;
    ativa: boolean;
    criadoEm: Date;
  }[];
  notificacoes: {
    id: string;
    nutricionistaId: string;
    tipo:
      | "retorno"
      | "consulta"
      | "dados_faltando"
      | "pagamento_vencido"
      | "retorno_vencido"
      | "aviso";
    titulo: string;
    mensagem: string;
    lida: boolean;
    link: string | null;
    agendamentoId: string | null;
    pacienteId: string | null;
    chave: string;
    criadoEm: Date;
  }[];
  lembretes: {
    id: string;
    pacienteId: string;
    nutricionistaId: string;
    titulo: string;
    descricao: string | null;
    data: Date | null;
    concluido: boolean;
    criadoEm: Date;
  }[];
  consentimentos: {
    id: string;
    nutricionistaId: string;
    versaoTermo: string;
    aceitoEm: Date;
    ip: string;
    criadoEm: Date;
  }[];
  auditorias: {
    id: string;
    nutricionistaId: string;
    acao: string;
    entidade: string;
    entidadeId: string | null;
    sucesso: boolean;
    detalhes: string | null;
    ocorridoEm: Date;
    criadoEm: Date;
  }[];
  contagens: Record<string, number>;
};

// ---------------------------------------------------------------------
// Guardas e argumentos (funções puras, testadas sem banco)
// ---------------------------------------------------------------------

/** Só `--limpar` é aceito; qualquer outro argumento recusa a execução. */
export function validarArgumentos(argv: string[]): { limpar: boolean } {
  let limpar = false;
  for (const argumento of argv) {
    if (argumento === "--limpar") {
      limpar = true;
    } else {
      throw new Error(
        `Argumento desconhecido: "${argumento}". Uso: seed-demo-completa [--limpar].`,
      );
    }
  }
  return { limpar };
}

/**
 * Senha da conta demo completa: `SEED_DEMO_COMPLETA_PASSWORD` quando
 * definida (mínimo 12 caracteres, como nas outras senhas de seed) ou
 * aleatória gerada nesta execução. Nunca há senha fixa no código.
 */
export function resolveSenhaDemoCompleta(
  env: SeedEnv,
  generate: () => string = generateSeedPassword,
): { senha: string; doAmbiente: boolean } {
  const doAmbiente = env.SEED_DEMO_COMPLETA_PASSWORD?.trim();
  if (!doAmbiente) return { senha: generate(), doAmbiente: false };
  if (doAmbiente.length < 12) {
    throw new Error(
      "SEED_DEMO_COMPLETA_PASSWORD precisa ter pelo menos 12 caracteres.",
    );
  }
  return { senha: doAmbiente, doAmbiente: true };
}

/** Guardas completas da execução (ambiente + senha), sem tocar no banco. */
export function validarAmbienteSeedDemoCompleta(env: SeedEnv): {
  senha: string;
  doAmbiente: boolean;
} {
  assertSeedAllowed(env);
  return resolveSenhaDemoCompleta(env);
}

// ---------------------------------------------------------------------
// Montagem dos dados (pura: só depende de `hoje`, não toca no banco)
// ---------------------------------------------------------------------

const FATORES_ATIVIDADE = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  ativo: 1.725,
  muito_ativo: 1.9,
} as const;

type NivelAtividade = keyof typeof FATORES_ATIVIDADE;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Sem acento e minúsculo, como o `nomeBusca` gravado pela API. */
function nomeBuscaDe(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function idadeEm(dataNascimento: string, data: Date): number {
  const nascimento = new Date(`${dataNascimento}T00:00:00.000Z`);
  let idade = data.getUTCFullYear() - nascimento.getUTCFullYear();
  if (
    data.getUTCMonth() < nascimento.getUTCMonth() ||
    (data.getUTCMonth() === nascimento.getUTCMonth() &&
      data.getUTCDate() < nascimento.getUTCDate())
  ) {
    idade -= 1;
  }
  return idade;
}

/**
 * Métricas da medição pelas mesmas fórmulas de
 * `calculateNutritionalMetrics` (@salgaapp/shared): Mifflin-St Jeor,
 * IMC, RCQ e Jackson & Pollock 4 dobras + Siri. Reimplementadas aqui
 * para a montagem dos dados continuar pura e testável sem build do
 * shared nem banco; os valores gravados são os mesmos que a API
 * calcularia ao registrar a medição pela tela.
 */
function metricasMedicao(input: {
  pesoKg: number;
  alturaCm: number;
  idade: number;
  sexo: "M" | "F";
  nivelAtividade: NivelAtividade;
  cintura: number;
  quadril: number;
  dobras: { tricipital: number; subescapular: number; supraIliaca: number; abdominal: number };
}) {
  const tmbKcal =
    10 * input.pesoKg +
    6.25 * input.alturaCm -
    5 * input.idade +
    (input.sexo === "M" ? 5 : -161);
  const fatorUsado = FATORES_ATIVIDADE[input.nivelAtividade];
  const alturaMetros = input.alturaCm / 100;
  const somaDobras =
    input.dobras.tricipital +
    input.dobras.subescapular +
    input.dobras.supraIliaca +
    input.dobras.abdominal;
  const densidade =
    input.sexo === "M"
      ? 1.112 - 0.00043499 * somaDobras + 0.00000055 * somaDobras ** 2 - 0.00028826 * input.idade
      : 1.097 - 0.00046971 * somaDobras + 0.00000056 * somaDobras ** 2 - 0.00012828 * input.idade;
  const percentualGordura = 495 / densidade - 450;
  return {
    tmbKcal: round2(tmbKcal),
    getKcal: round2(tmbKcal * fatorUsado),
    imc: round2(input.pesoKg / (alturaMetros * alturaMetros)),
    rcq: Math.round((input.cintura / input.quadril) * 1000) / 1000,
    percentualGordura: round2(percentualGordura),
    massaMagraKg: round2(input.pesoKg * (1 - percentualGordura / 100)),
    massaGordaKg: round2(input.pesoKg * (percentualGordura / 100)),
    fatorUsado,
  };
}

/**
 * Monta todos os dados da nutricionista demo completa com datas
 * relativas a `hoje` (conta criada há ~8 meses). Função pura: chamar
 * duas vezes com o mesmo `hoje` devolve dados idênticos, IDs
 * determinísticos incluídos.
 */
export function montarDadosDemo(hoje: Date): DadosDemoCompleta {
  const base = new Date(hoje);
  base.setUTCHours(0, 0, 0, 0);

  /** Data (meia-noite UTC) a `dias` de hoje; negativo = passado. */
  const dia = (dias: number): Date => {
    const data = new Date(base);
    data.setUTCDate(data.getUTCDate() + dias);
    return data;
  };
  /** Instante a `dias` de hoje, às 13:00 UTC (10:00 em São Paulo). */
  const instante = (dias: number): Date =>
    new Date(dia(dias).getTime() + 13 * 60 * 60 * 1000);
  const dataStr = (dias: number): string => dia(dias).toISOString().slice(0, 10);
  /** Dia `diaDoMes` do mês a `mesesAtras` meses atrás (clamp no fim do mês). */
  const noMes = (mesesAtras: number, diaDoMes: number): Date => {
    const ano = base.getUTCFullYear();
    const mes = base.getUTCMonth() - mesesAtras;
    const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ano, mes, Math.min(diaDoMes, ultimoDia)));
  };

  // IDs determinísticos no namespace próprio (prefixo d + entidade).
  const sequencias = new Map<string, number>();
  const id = (prefixo: string): string => {
    const proximo = (sequencias.get(prefixo) ?? 0) + 1;
    sequencias.set(prefixo, proximo);
    return `${prefixo}-0000-4000-8000-${String(proximo).padStart(12, "0")}`;
  };

  const nutricionistaId = ID_NUTRICIONISTA_DEMO_COMPLETA;
  // Reserva o nº 1 do prefixo d1000000 para a nutricionista.
  sequencias.set("d1000000", 1);
  const criadaHaDias = -240; // ~8 meses de uso

  const nutricionista: DadosDemoCompleta["nutricionista"] = {
    id: nutricionistaId,
    email: EMAIL_DEMO_COMPLETA,
    // Nome SEM prefixo: o "Dra." vem de prefixoNome, como nas contas reais.
    nome: NOME_DEMO_COMPLETA,
    prefixoNome: "dra",
    crn: "CRN-DEMO 0001",
    papel: "NUTRICIONISTA",
    emailVerificadoEm: instante(criadaHaDias),
    criadoEm: instante(criadaHaDias),
  };

  const configuracao: DadosDemoCompleta["configuracao"] = {
    id: id("d1000000"),
    nutricionistaId,
    timezone: "America/Sao_Paulo",
    formulaPadrao: "mifflin",
    fatoresAtividade: { ...FATORES_ATIVIDADE },
    valorConsultaBase: 220,
    valorRetornoBase: 160,
    valorRetornoUsaBase: false,
    horaInicioExpediente: "08:00",
    horaFimExpediente: "18:30",
    diasAtendimento: [1, 2, 3, 4, 5, 6],
    duracaoConsultaPadraoMin: 50,
    intervaloEntreConsultasMin: 10,
    formasPagamento: ["pix", "dinheiro", "cartao_credito", "cartao_debito"],
    primeiroDiaSemana: "segunda",
    lembretes: {
      consulta: { ativo: true, canal: "ambos", antecedenciaHoras: 24 },
      retorno: { ativo: true, canal: "email", antecedenciaHoras: 48 },
      fechamentoMes: { ativo: true, canal: "ambos" },
    },
    intervaloRetornoPadraoDias: 30,
    avisoCancelamentoHoras: 24,
    criadoEm: instante(criadaHaDias),
  };

  // Assinatura paga do plano único: teste de 15 dias no cadastro e
  // depois cobranças mensais de R$ 35. Sem IDs do Asaas (null): a
  // leitura só sincroniza com o gateway quando há
  // asaasSubscriptionId, então nada aqui tenta falar com o gateway.
  const assinaturaId = id("d1000000");
  const assinatura: DadosDemoCompleta["assinatura"] = {
    id: assinaturaId,
    nutricionistaId,
    asaasCustomerId: null,
    asaasSubscriptionId: null,
    planoId: PLANO_ASSINATURA_DEMO,
    status: "ativa",
    currentPeriodEnd: dia(15),
    cancelAtPeriodEnd: false,
    trialInicioEm: instante(criadaHaDias),
    trialFimEm: instante(criadaHaDias + 15),
    proximaFormaPagamento: "pix",
    criadoEm: instante(criadaHaDias),
  };
  const cobrancas: DadosDemoCompleta["cobrancas"] = [
    ...[-195, -165, -135, -105, -75, -45, -15].map((vencimentoDias, indice) => ({
      id: id("d1000000"),
      assinaturaId,
      asaasPaymentId: null,
      valor: VALOR_ASSINATURA_DEMO,
      vencimento: dia(vencimentoDias),
      formaPagamento: (indice % 2 === 0 ? "pix" : "cartao") as "pix" | "cartao",
      status: "paga" as const,
      pagoEm: instante(vencimentoDias),
      criadoEm: instante(vencimentoDias - 5),
    })),
    {
      id: id("d1000000"),
      assinaturaId,
      asaasPaymentId: null,
      valor: VALOR_ASSINATURA_DEMO,
      vencimento: dia(15),
      formaPagamento: "pix" as const,
      status: "pendente" as const,
      pagoEm: null,
      criadoEm: instante(-15),
    },
  ];

  // Pacientes: 6 ativos, 2 retorno_pendente, 1 inativo e 1 arquivado.
  // Camila e Marcos estão SEM e-mail de propósito (testar o bloqueio
  // do botão de enviar plano); os demais usam @example.local fictícios.
  type PacienteDef = Omit<DadosDemoCompleta["pacientes"][number], "id" | "nutricionistaId" | "criadoEm" | "arquivadoEm" | "metaPesoData"> & {
    criadoHaDias: number;
    arquivadoHaDias?: number;
    metaPesoEmDias?: number;
  };
  const pacientesDef: PacienteDef[] = [
    { nome: "Helena Vasques", dataNascimento: "1991-03-14", sexo: "F", contato: "(91) 98888-1001", email: "helena.demo@example.local", telefone: "(91) 98888-1001", cpf: "000.111.222-31", profissao: "Professora", objetivo: "Emagrecimento com rotina corrida", metaPesoKg: 64, metaPesoEmDias: 75, status: "ativo", criadoHaDias: -210 },
    { nome: "Ricardo Tavares", dataNascimento: "1985-07-02", sexo: "M", contato: "(91) 98888-1002", email: "ricardo.demo@example.local", telefone: "(91) 98888-1002", cpf: "000.111.222-32", profissao: "Engenheiro civil", objetivo: "Ganho de massa muscular", metaPesoKg: 84, metaPesoEmDias: 90, status: "ativo", criadoHaDias: -195 },
    { nome: "Camila Ferraz", dataNascimento: "1998-11-25", sexo: "F", contato: "(91) 98888-1003", email: null, telefone: "(91) 98888-1003", cpf: null, profissao: "Designer", objetivo: "Reeducação alimentar", metaPesoKg: null, status: "ativo", criadoHaDias: -160 },
    { nome: "João Pedro Sales", dataNascimento: "1990-01-30", sexo: "M", contato: "(91) 98888-1004", email: "joao.pedro.demo@example.local", telefone: "(91) 98888-1004", cpf: "000.111.222-34", profissao: "Motorista de aplicativo", objetivo: "Emagrecimento e controle da pressão", metaPesoKg: 82, metaPesoEmDias: 120, status: "retorno_pendente", criadoHaDias: -150 },
    { nome: "Fernanda Ribeiro", dataNascimento: "1988-05-19", sexo: "F", contato: "(91) 98888-1005", email: "fernanda.demo@example.local", telefone: "(91) 98888-1005", cpf: "000.111.222-35", profissao: "Enfermeira", objetivo: "Manutenção do peso e mais disposição", metaPesoKg: 60, metaPesoEmDias: 60, status: "ativo", criadoHaDias: -130 },
    { nome: "Marcos Vinícius Prado", dataNascimento: "1979-09-08", sexo: "M", contato: "(91) 98888-1006", email: null, telefone: null, cpf: "000.111.222-36", profissao: "Comerciante", objetivo: "Controle da glicemia", metaPesoKg: 88, metaPesoEmDias: 150, status: "ativo", criadoHaDias: -120 },
    { nome: "Larissa Camargo", dataNascimento: "2000-02-11", sexo: "F", contato: "(91) 98888-1007", email: "larissa.demo@example.local", telefone: "(91) 98888-1007", cpf: null, profissao: "Estudante de educação física", objetivo: "Ganho de massa e performance na corrida", metaPesoKg: 58, metaPesoEmDias: 90, status: "ativo", criadoHaDias: -95 },
    { nome: "Diego Fontoura", dataNascimento: "1993-06-27", sexo: "M", contato: "(91) 98888-1008", email: "diego.demo@example.local", telefone: "(91) 98888-1008", cpf: "000.111.222-38", profissao: "Analista de sistemas", objetivo: "Emagrecimento", metaPesoKg: 78, status: "inativo", criadoHaDias: -180 },
    { nome: "Patrícia Nogueira", dataNascimento: "1983-12-05", sexo: "F", contato: "(91) 98888-1009", email: "patricia.demo@example.local", telefone: "(91) 98888-1009", cpf: "000.111.222-39", profissao: "Advogada", objetivo: "Emagrecimento após a gestação", metaPesoKg: 66, metaPesoEmDias: 100, status: "retorno_pendente", criadoHaDias: -75 },
    { nome: "André Luiz Bastos", dataNascimento: "1975-04-16", sexo: "M", contato: "(91) 98888-1010", email: "andre.demo@example.local", telefone: "(91) 98888-1010", cpf: "000.111.222-40", profissao: "Aposentado", objetivo: "Manutenção e saúde cardiovascular", metaPesoKg: null, status: "inativo", criadoHaDias: -200, arquivadoHaDias: -40 },
  ];
  const pacientes: DadosDemoCompleta["pacientes"] = pacientesDef.map((def) => {
    const { criadoHaDias, arquivadoHaDias, metaPesoEmDias, ...dados } = def;
    return {
      ...dados,
      id: id("d2000000"),
      nutricionistaId,
      metaPesoData: metaPesoEmDias === undefined ? null : dataStr(metaPesoEmDias),
      arquivadoEm: arquivadoHaDias === undefined ? null : instante(arquivadoHaDias),
      criadoEm: instante(criadoHaDias),
    };
  });
  const paciente = (indice: number) => pacientes[indice]!;

  // Prontuário (anamnese) de 8 pacientes; Diego (inativo) e André
  // (arquivado) ficam sem, como acontece na prática.
  type ProntuarioDef = Omit<DadosDemoCompleta["prontuarios"][number], "id" | "pacienteId" | "criadoEm"> & {
    pacienteIndice: number;
    criadoHaDias: number;
  };
  const prontuariosDef: ProntuarioDef[] = [
    { pacienteIndice: 0, criadoHaDias: -210, nivelAtividade: "Levemente ativo", esporte: "Caminhada e pilates", frequenciaSemanal: "3 vezes por semana", duracaoMediaMin: 45, tempoSentado: "6 horas", sonoHoras: 6.5, aguaLitros: 1.6, alergias: [], medicamentos: "Anticoncepcional oral.", precaucoes: "Evitar dietas muito restritivas: histórico de efeito sanfona.", anamnese: "Professora, almoça na escola e belisca à tarde corrigindo provas. Gosta de comida caseira, não gosta de peixe. Café da manhã costuma ser só café com leite." },
    { pacienteIndice: 1, criadoHaDias: -195, nivelAtividade: "Muito ativo", esporte: "Musculação", frequenciaSemanal: "5 vezes por semana", duracaoMediaMin: 75, tempoSentado: "5 horas", sonoHoras: 7.5, aguaLitros: 3.0, alergias: [], medicamentos: "Whey protein e creatina (suplementos).", precaucoes: "Acompanhar função renal se aumentar muito a proteína.", anamnese: "Treina às 6h antes do trabalho. Quer ganhar massa sem aumentar a cintura. Come bem, mas pula o lanche da tarde em dias de obra." },
    { pacienteIndice: 2, criadoHaDias: -160, nivelAtividade: "Sedentário", esporte: null, frequenciaSemanal: null, duracaoMediaMin: null, tempoSentado: "10 horas", sonoHoras: 6, aguaLitros: 1.0, alergias: ["Amendoim"], medicamentos: "Nenhum medicamento informado.", precaucoes: "Alergia a amendoim: atenção a rótulos e contaminação cruzada.", anamnese: "Trabalha de casa, pede delivery 4x por semana. Quer aprender a montar refeições simples. Não tem e-mail cadastrado: contato só pelo WhatsApp." },
    { pacienteIndice: 3, criadoHaDias: -150, nivelAtividade: "Levemente ativo", esporte: "Futebol society", frequenciaSemanal: "1 vez por semana", duracaoMediaMin: 60, tempoSentado: "9 horas dirigindo", sonoHoras: 5.5, aguaLitros: 1.2, alergias: [], medicamentos: "Losartana 50 mg (pressão arterial).", precaucoes: "Reduzir sódio e embutidos; monitorar pressão nos retornos.", anamnese: "Motorista de aplicativo, come na rua entre corridas. Dorme pouco e acorda de madrugada. Faltou ao último retorno." },
    { pacienteIndice: 4, criadoHaDias: -130, nivelAtividade: "Moderadamente ativo", esporte: "Musculação e corrida leve", frequenciaSemanal: "4 vezes por semana", duracaoMediaMin: 50, tempoSentado: "4 horas", sonoHoras: 7, aguaLitros: 2.2, alergias: ["Gergelim"], medicamentos: "Vitamina D 2000 UI.", precaucoes: "Plantões noturnos 2x por mês bagunçam os horários das refeições.", anamnese: "Enfermeira em escala 12x36. Peso estável há um ano; quer manter e melhorar a disposição nos plantões. Leva marmita." },
    { pacienteIndice: 5, criadoHaDias: -120, nivelAtividade: "Sedentário", esporte: "Caminhada leve", frequenciaSemanal: "2 vezes por semana", duracaoMediaMin: 30, tempoSentado: "8 horas", sonoHoras: 6.5, aguaLitros: 1.5, alergias: [], medicamentos: "Metformina 850 mg (diabetes tipo 2).", precaucoes: "Distribuir carboidratos ao longo do dia; acompanhar glicemia de jejum.", anamnese: "Comerciante, almoça no restaurante ao lado da loja. Atendimento iniciado no hospital e continuado no consultório. Sem e-mail e sem telefone no cadastro: contato pelo telefone da loja." },
    { pacienteIndice: 6, criadoHaDias: -95, nivelAtividade: "Muito ativo", esporte: "Corrida e musculação", frequenciaSemanal: "6 vezes por semana", duracaoMediaMin: 60, tempoSentado: "5 horas", sonoHoras: 8, aguaLitros: 2.5, alergias: [], medicamentos: "Nenhum medicamento informado.", precaucoes: "Garantir carboidrato antes dos treinos longos de sábado.", anamnese: "Estudante de educação física, corre 10 km. Quer ganhar massa sem perder performance. Orçamento apertado: prefere alimentos baratos." },
    { pacienteIndice: 8, criadoHaDias: -75, nivelAtividade: "Levemente ativo", esporte: "Yoga", frequenciaSemanal: "2 vezes por semana", duracaoMediaMin: 40, tempoSentado: "7 horas", sonoHoras: 6, aguaLitros: 1.8, alergias: ["Mostarda"], medicamentos: "Levotiroxina 50 mcg (hipotireoidismo).", precaucoes: "Levotiroxina em jejum, 30 min antes do café da manhã.", anamnese: "Advogada, bebê de 1 ano. Quer voltar ao peso de antes da gestação sem pressa. Janta tarde por causa do trabalho." },
  ];
  const prontuarios: DadosDemoCompleta["prontuarios"] = prontuariosDef.map((def) => {
    const { pacienteIndice, criadoHaDias, ...dados } = def;
    return {
      ...dados,
      id: id("d2100000"),
      pacienteId: paciente(pacienteIndice).id,
      criadoEm: instante(criadoHaDias),
    };
  });

  // Agenda: concluídas (algumas ligadas a medições e lançamentos),
  // faltas, canceladas e futuras confirmadas/aguardando, em
  // consultório, online e hospital; duas sem paciente cadastrado.
  type AgendamentoDef = {
    chave: string;
    pacienteIndice: number | null;
    pacienteNome?: string;
    contato?: string;
    dias: number;
    horario: string;
    duracao?: number;
    atendimento?: "particular" | "hospitalar";
    tipoConsulta: DadosDemoCompleta["agendamentos"][number]["tipoConsulta"];
    local?: "consultorio" | "online" | "hospital";
    status: DadosDemoCompleta["agendamentos"][number]["status"];
    observacao?: string;
  };
  const agendamentosDef: AgendamentoDef[] = [
    { chave: "helena-primeira", pacienteIndice: 0, dias: -210, horario: "09:00", tipoConsulta: "primeira_consulta", status: "concluida", observacao: "Primeira consulta: anamnese completa e metas combinadas." },
    { chave: "helena-retorno-1", pacienteIndice: 0, dias: -150, horario: "09:00", tipoConsulta: "consulta_de_retorno", status: "concluida" },
    { chave: "helena-retorno-2", pacienteIndice: 0, dias: -90, horario: "10:00", tipoConsulta: "consulta_de_retorno", status: "concluida" },
    { chave: "helena-cancelada", pacienteIndice: 0, dias: -25, horario: "09:00", tipoConsulta: "consulta_de_retorno", status: "cancelada", observacao: "Cancelou por compromisso na escola; remarcada." },
    { chave: "helena-retorno-3", pacienteIndice: 0, dias: -7, horario: "09:00", tipoConsulta: "avaliacao_nutricional", status: "concluida", observacao: "Avaliação com bioimpedância; plano atualizado." },
    { chave: "helena-futura", pacienteIndice: 0, dias: 1, horario: "09:00", tipoConsulta: "consulta_de_retorno", status: "confirmada" },
    { chave: "ricardo-primeira", pacienteIndice: 1, dias: -195, horario: "07:30", tipoConsulta: "primeira_consulta", status: "concluida" },
    { chave: "ricardo-retorno-1", pacienteIndice: 1, dias: -135, horario: "07:30", tipoConsulta: "acompanhamento", status: "concluida" },
    { chave: "ricardo-retorno-2", pacienteIndice: 1, dias: -75, horario: "08:00", tipoConsulta: "acompanhamento", status: "concluida" },
    { chave: "ricardo-retorno-3", pacienteIndice: 1, dias: -5, horario: "07:30", tipoConsulta: "avaliacao_nutricional", status: "concluida", observacao: "Medição e ajuste de proteína do plano." },
    { chave: "ricardo-futura", pacienteIndice: 1, dias: 3, horario: "19:00", tipoConsulta: "revisao_de_plano", local: "online", status: "confirmada", observacao: "Revisão do plano por videochamada." },
    { chave: "camila-primeira", pacienteIndice: 2, dias: -160, horario: "14:00", tipoConsulta: "primeira_consulta", status: "concluida" },
    { chave: "camila-retorno", pacienteIndice: 2, dias: -45, horario: "14:00", tipoConsulta: "consulta_de_retorno", status: "concluida" },
    { chave: "camila-futura", pacienteIndice: 2, dias: 2, horario: "15:00", tipoConsulta: "consulta_de_retorno", status: "aguardando_confirmacao" },
    { chave: "joao-primeira", pacienteIndice: 3, dias: -150, horario: "11:00", tipoConsulta: "primeira_consulta", status: "concluida" },
    { chave: "joao-retorno", pacienteIndice: 3, dias: -60, horario: "11:00", tipoConsulta: "consulta_de_retorno", status: "concluida" },
    { chave: "joao-falta", pacienteIndice: 3, dias: -12, horario: "11:00", tipoConsulta: "consulta_de_retorno", status: "falta", observacao: "Não compareceu e não avisou." },
    { chave: "fernanda-primeira", pacienteIndice: 4, dias: -130, horario: "16:00", tipoConsulta: "primeira_consulta", status: "concluida" },
    { chave: "fernanda-retorno-1", pacienteIndice: 4, dias: -70, horario: "16:00", tipoConsulta: "acompanhamento", status: "concluida" },
    { chave: "fernanda-retorno-2", pacienteIndice: 4, dias: -10, horario: "16:30", tipoConsulta: "avaliacao_nutricional", status: "concluida" },
    { chave: "fernanda-futura", pacienteIndice: 4, dias: 7, horario: "16:00", tipoConsulta: "consulta_de_retorno", status: "confirmada" },
    { chave: "marcos-hospital", pacienteIndice: 5, dias: -15, horario: "10:00", duracao: 30, atendimento: "hospitalar", tipoConsulta: "acompanhamento", local: "hospital", status: "concluida", observacao: "Atendimento hospitalar de acompanhamento da glicemia." },
    { chave: "marcos-futura", pacienteIndice: 5, dias: 6, horario: "10:00", duracao: 30, atendimento: "hospitalar", tipoConsulta: "acompanhamento", local: "hospital", status: "confirmada" },
    { chave: "larissa-primeira", pacienteIndice: 6, dias: -95, horario: "17:00", tipoConsulta: "primeira_consulta", status: "concluida" },
    { chave: "larissa-retorno", pacienteIndice: 6, dias: -20, horario: "17:00", tipoConsulta: "consulta_de_retorno", status: "concluida" },
    { chave: "larissa-futura", pacienteIndice: 6, dias: 9, horario: "18:00", tipoConsulta: "revisao_de_plano", local: "online", status: "aguardando_confirmacao" },
    { chave: "diego-falta", pacienteIndice: 7, dias: -50, horario: "13:00", tipoConsulta: "consulta_de_retorno", status: "falta", observacao: "Segunda falta seguida; paciente ficou inativo." },
    { chave: "patricia-primeira", pacienteIndice: 8, dias: -75, horario: "09:30", tipoConsulta: "primeira_consulta", status: "concluida" },
    { chave: "patricia-retorno", pacienteIndice: 8, dias: -35, horario: "09:30", tipoConsulta: "consulta_de_retorno", status: "concluida" },
    { chave: "patricia-cancelada", pacienteIndice: 8, dias: -18, horario: "09:30", tipoConsulta: "consulta_de_retorno", status: "cancelada", observacao: "Bebê doente; pediu para remarcar." },
    { chave: "patricia-futura", pacienteIndice: 8, dias: 12, horario: "09:30", tipoConsulta: "consulta_de_retorno", status: "confirmada" },
    { chave: "nova-sem-cadastro", pacienteIndice: null, pacienteNome: "Renata (indicação da Helena)", contato: "(91) 97777-2001", dias: 5, horario: "11:00", tipoConsulta: "primeira_consulta", status: "aguardando_confirmacao", observacao: "Primeira consulta; cadastro a completar na chegada." },
    { chave: "novo-online", pacienteIndice: null, pacienteNome: "Felipe (primeira consulta online)", contato: "(91) 97777-2002", dias: 14, horario: "19:30", tipoConsulta: "primeira_consulta", local: "online", status: "aguardando_confirmacao" },
  ];
  const agendamentos: DadosDemoCompleta["agendamentos"] = agendamentosDef.map((def) => ({
    id: id("d7000000"),
    nutricionistaId,
    pacienteId: def.pacienteIndice === null ? null : paciente(def.pacienteIndice).id,
    pacienteNome: def.pacienteIndice === null ? def.pacienteNome! : paciente(def.pacienteIndice).nome,
    contato: def.pacienteIndice === null ? def.contato! : paciente(def.pacienteIndice).contato,
    data: dia(def.dias),
    horario: def.horario,
    duracao: def.duracao ?? 50,
    atendimento: def.atendimento ?? "particular",
    tipoConsulta: def.tipoConsulta,
    local: def.local ?? "consultorio",
    observacao: def.observacao ?? null,
    status: def.status,
    criadoEm: instante(Math.min(def.dias - 7, -1)),
  }));
  const agendamentoPorChave = new Map(
    agendamentosDef.map((def, indice) => [def.chave, agendamentos[indice]!]),
  );
  const agendamentoId = (chave: string): string => agendamentoPorChave.get(chave)!.id;

  // Medições em série temporal coerente com o objetivo de cada
  // paciente: [dias atrás, peso kg, cintura cm, quadril cm]. Braço,
  // coxa e dobras derivam de cintura/quadril/IMC para a evolução
  // acompanhar o peso; TMB/GET/IMC/RCQ/% de gordura são calculados.
  type SerieMedicao = {
    pacienteIndice: number;
    alturaCm: number;
    nivelAtividade: NivelAtividade;
    pontos: [number, number, number, number][];
    consultaChaveUltima?: string;
    bioimpedanciaUltima?: { aguaCorporalPct: number; gorduraVisceral: number; massaMuscularKg: number };
    observacaoUltima?: string;
  };
  const series: SerieMedicao[] = [
    { pacienteIndice: 0, alturaCm: 165, nivelAtividade: "leve", consultaChaveUltima: "helena-retorno-3",
      pontos: [[-210, 78.4, 94, 108], [-180, 76.9, 92, 106], [-150, 75.2, 90, 105], [-120, 73.6, 88, 103], [-90, 72.1, 86, 102], [-45, 70.4, 84, 100], [-7, 69.2, 82, 99]],
      bioimpedanciaUltima: { aguaCorporalPct: 52.4, gorduraVisceral: 8, massaMuscularKg: 44.1 },
      observacaoUltima: "Perdeu 9,2 kg desde o início; cintura −12 cm. Manter o plano e revisar em 30 dias." },
    { pacienteIndice: 1, alturaCm: 178, nivelAtividade: "muito_ativo", consultaChaveUltima: "ricardo-retorno-3",
      pontos: [[-195, 74.0, 80, 96], [-165, 75.3, 80, 97], [-135, 76.8, 81, 98], [-105, 78.1, 81, 99], [-75, 79.4, 82, 100], [-40, 80.6, 82, 101], [-5, 81.5, 83, 101]],
      bioimpedanciaUltima: { aguaCorporalPct: 58.9, gorduraVisceral: 5, massaMuscularKg: 62.3 },
      observacaoUltima: "Ganho consistente de massa com cintura estável. Subir 200 kcal no lanche pré-treino." },
    { pacienteIndice: 2, alturaCm: 162, nivelAtividade: "sedentario",
      pontos: [[-160, 66.0, 80, 100], [-105, 65.1, 79, 99], [-45, 64.3, 78, 98]] },
    { pacienteIndice: 3, alturaCm: 172, nivelAtividade: "leve",
      pontos: [[-150, 96.8, 108, 110], [-120, 95.0, 106, 109], [-90, 93.7, 104, 108], [-60, 92.9, 103, 107]],
      observacaoUltima: "Evolução desacelerou; faltou ao retorno seguinte. Reforçar rotina de sono." },
    { pacienteIndice: 4, alturaCm: 168, nivelAtividade: "moderado", consultaChaveUltima: "fernanda-retorno-2",
      pontos: [[-130, 61.5, 72, 96], [-100, 61.0, 71, 96], [-70, 60.6, 71, 95], [-40, 60.9, 71, 95], [-10, 60.4, 70, 95]],
      bioimpedanciaUltima: { aguaCorporalPct: 55.1, gorduraVisceral: 4, massaMuscularKg: 42.8 },
      observacaoUltima: "Peso estável, como combinado. Ajuste só nos dias de plantão noturno." },
    { pacienteIndice: 5, alturaCm: 170, nivelAtividade: "sedentario",
      pontos: [[-120, 98.2, 112, 112], [-80, 96.5, 110, 111], [-40, 95.1, 108, 110]] },
    { pacienteIndice: 6, alturaCm: 170, nivelAtividade: "ativo",
      pontos: [[-95, 52.8, 64, 90], [-70, 53.6, 64, 91], [-45, 54.4, 65, 92], [-20, 55.1, 65, 92]],
      observacaoUltima: "Ganhando massa e mantendo o ritmo da corrida. Meta de 58 kg no caminho." },
    { pacienteIndice: 7, alturaCm: 175, nivelAtividade: "leve",
      pontos: [[-180, 88.0, 100, 106], [-140, 87.2, 99, 105]] },
    { pacienteIndice: 8, alturaCm: 164, nivelAtividade: "leve",
      pontos: [[-75, 74.6, 90, 106], [-35, 72.8, 88, 104]] },
    { pacienteIndice: 9, alturaCm: 173, nivelAtividade: "leve",
      pontos: [[-200, 82.0, 98, 104], [-160, 81.4, 97, 103]] },
  ];
  const medicoes: DadosDemoCompleta["medicoes"] = series.flatMap((serie) => {
    const dadosPaciente = paciente(serie.pacienteIndice);
    return serie.pontos.map(([diasAtras, pesoKg, cintura, quadril], indicePonto) => {
      const data = dia(diasAtras);
      const ultima = indicePonto === serie.pontos.length - 1;
      const imcBruto = pesoKg / ((serie.alturaCm / 100) ** 2);
      const dobraBase = Math.min(34, Math.max(7, Math.round((imcBruto - 11) * 1.15)));
      const dobrasCutaneas = {
        tricipital: dobraBase,
        subescapular: Math.max(5, dobraBase - 2),
        supraIliaca: Math.max(5, dobraBase - 4),
        abdominal: dobraBase + 2,
      };
      const metricas = metricasMedicao({
        pesoKg,
        alturaCm: serie.alturaCm,
        idade: idadeEm(dadosPaciente.dataNascimento, data),
        sexo: dadosPaciente.sexo,
        nivelAtividade: serie.nivelAtividade,
        cintura,
        quadril,
        dobras: dobrasCutaneas,
      });
      return {
        id: id("d5000000"),
        pacienteId: dadosPaciente.id,
        data,
        pesoKg,
        alturaCm: serie.alturaCm,
        circunferencias: {
          cintura,
          quadril,
          braco: Math.round(cintura * 0.36),
          coxa: Math.round(quadril * 0.56),
        },
        dobrasCutaneas,
        nivelAtividade: serie.nivelAtividade,
        ...metricas,
        formulaUsada: "mifflin" as const,
        formulaGordura: "jackson_pollock_4",
        aguaCorporalPct: ultima ? serie.bioimpedanciaUltima?.aguaCorporalPct ?? null : null,
        gorduraVisceral: ultima ? serie.bioimpedanciaUltima?.gorduraVisceral ?? null : null,
        massaMuscularKg: ultima ? serie.bioimpedanciaUltima?.massaMuscularKg ?? null : null,
        observacao: ultima ? serie.observacaoUltima ?? null : null,
        consultaId: ultima && serie.consultaChaveUltima ? agendamentoId(serie.consultaChaveUltima) : null,
        registradoPorId: nutricionistaId,
        criadoEm: instante(diasAtras),
      };
    });
  });

  // Catálogo próprio dela (fonte manual, criadoPor ela): alimentos
  // com nutrientes por 100 g e medidas caseiras, receitas e
  // alérgicos. São catálogo compartilhado no sistema, mas criados
  // por ela — a limpeza apaga os dela.
  type AlimentoDef = Nutrientes & {
    nome: string;
    grupo: string;
    criadoHaDias: number;
    medidas: [string, number][];
  };
  const alimentosDef: AlimentoDef[] = [
    { nome: "Tapioca (goma hidratada)", grupo: "Cereais e derivados", criadoHaDias: -230, energiaKcal: 240, proteinaG: 0.2, lipidiosG: 0, carboidratoG: 60, fibraG: 0.5, sodioMg: 10, medidas: [["colher de sopa", 20], ["disco médio", 60]] },
    { nome: "Cuscuz de milho cozido", grupo: "Cereais e derivados", criadoHaDias: -228, energiaKcal: 113, proteinaG: 2.2, lipidiosG: 0.7, carboidratoG: 23.5, fibraG: 1.8, sodioMg: 5, medidas: [["fatia média", 80], ["xícara", 120]] },
    { nome: "Açaí sem açúcar", grupo: "Frutas e derivados", criadoHaDias: -225, energiaKcal: 58, proteinaG: 0.8, lipidiosG: 3.9, carboidratoG: 6.2, fibraG: 2.6, sodioMg: 3, medidas: [["tigela pequena", 200], ["copo", 300]] },
    { nome: "Castanha-do-pará", grupo: "Oleaginosas", criadoHaDias: -220, energiaKcal: 659, proteinaG: 14.3, lipidiosG: 67.1, carboidratoG: 12.3, fibraG: 7.5, sodioMg: 3, medidas: [["unidade", 5]] },
    { nome: "Sardinha grelhada", grupo: "Peixes e frutos do mar", criadoHaDias: -215, energiaKcal: 208, proteinaG: 24.6, lipidiosG: 11.5, carboidratoG: 0, fibraG: 0, sodioMg: 505, medidas: [["unidade média", 60], ["filé", 120]] },
    { nome: "Lentilha cozida", grupo: "Leguminosas e derivados", criadoHaDias: -212, energiaKcal: 93, proteinaG: 6.3, lipidiosG: 0.5, carboidratoG: 16.3, fibraG: 7.9, sodioMg: 6, medidas: [["concha", 80], ["xícara", 180]] },
    { nome: "Grão-de-bico cozido", grupo: "Leguminosas e derivados", criadoHaDias: -210, energiaKcal: 164, proteinaG: 8.9, lipidiosG: 2.6, carboidratoG: 27.4, fibraG: 7.6, sodioMg: 24, medidas: [["concha", 80], ["xícara", 165]] },
    { nome: "Ricota fresca", grupo: "Leites e derivados", criadoHaDias: -205, energiaKcal: 174, proteinaG: 11.3, lipidiosG: 13, carboidratoG: 3, fibraG: 0, sodioMg: 84, medidas: [["fatia", 30], ["colher de sopa", 15]] },
    { nome: "Leite desnatado", grupo: "Leites e derivados", criadoHaDias: -205, energiaKcal: 35, proteinaG: 3.4, lipidiosG: 0.2, carboidratoG: 5, fibraG: 0, sodioMg: 50, medidas: [["copo", 200], ["xícara", 240]] },
    { nome: "Maçã gala", grupo: "Frutas e derivados", criadoHaDias: -200, energiaKcal: 56, proteinaG: 0.3, lipidiosG: 0.2, carboidratoG: 15.2, fibraG: 1.3, sodioMg: 1, medidas: [["unidade média", 130]] },
    { nome: "Alface americana", grupo: "Verduras, hortaliças e derivados", criadoHaDias: -198, energiaKcal: 14, proteinaG: 0.9, lipidiosG: 0.2, carboidratoG: 2.9, fibraG: 1.2, sodioMg: 10, medidas: [["folha", 10], ["prato de sobremesa", 50]] },
    { nome: "Azeite de oliva", grupo: "Óleos e gorduras", criadoHaDias: -198, energiaKcal: 884, proteinaG: 0, lipidiosG: 100, carboidratoG: 0, fibraG: 0, sodioMg: 2, medidas: [["colher de chá", 5], ["colher de sopa", 13]] },
  ];
  const alimentos: DadosDemoCompleta["alimentos"] = alimentosDef.map((def) => ({
    id: id("d3000000"),
    fonte: "manual",
    idExterno: null,
    nome: def.nome,
    nomeBusca: nomeBuscaDe(def.nome),
    grupo: def.grupo,
    porcaoReferencia: 100,
    energiaKcal: def.energiaKcal,
    proteinaG: def.proteinaG,
    lipidiosG: def.lipidiosG,
    carboidratoG: def.carboidratoG,
    fibraG: def.fibraG,
    sodioMg: def.sodioMg,
    criadoPor: nutricionistaId,
    criadoEm: instante(def.criadoHaDias),
  }));
  const medidasCaseiras: DadosDemoCompleta["medidasCaseiras"] = alimentosDef.flatMap(
    (def, indiceAlimento) =>
      def.medidas.map(([descricao, gramas]) => ({
        id: id("d3100000"),
        alimentoId: alimentos[indiceAlimento]!.id,
        descricao,
        gramas,
      })),
  );
  const alimento = (indice: number) => alimentos[indice]!;
  /** Snapshot de nutrientes de `gramas` do alimento (por 100 g na base). */
  const nutrientesDe = (indiceAlimento: number, gramas: number): Nutrientes => {
    const baseAlimento = alimento(indiceAlimento);
    const escala = gramas / 100;
    return {
      energiaKcal: round2(baseAlimento.energiaKcal * escala),
      proteinaG: round2(baseAlimento.proteinaG * escala),
      lipidiosG: round2(baseAlimento.lipidiosG * escala),
      carboidratoG: round2(baseAlimento.carboidratoG * escala),
      fibraG: round2(baseAlimento.fibraG * escala),
      sodioMg: round2(baseAlimento.sodioMg * escala),
    };
  };
  const totaisDe = (itens: { alimentoIndice: number; gramas: number }[]): Nutrientes => {
    const chaves = ["energiaKcal", "proteinaG", "lipidiosG", "carboidratoG", "fibraG", "sodioMg"] as const;
    return Object.fromEntries(
      chaves.map((chave) => [
        chave,
        round2(itens.reduce((soma, item) => soma + nutrientesDe(item.alimentoIndice, item.gramas)[chave], 0)),
      ]),
    ) as Nutrientes;
  };

  const alergicos: DadosDemoCompleta["alergicos"] = [
    { nome: "Gergelim", criadoHaDias: -130 },
    { nome: "Mostarda", criadoHaDias: -75 },
    { nome: "Sulfitos", criadoHaDias: -60 },
  ].map((def) => ({
    id: id("d3200000"),
    nome: def.nome,
    nomeBusca: nomeBuscaDe(def.nome),
    criadoPor: nutricionistaId,
    criadoEm: instante(def.criadoHaDias),
  }));

  // Receitas dela, compostas dos alimentos dela.
  type ReceitaDef = {
    nome: string;
    descricao: string;
    tipo: "preparada" | "composta";
    criadoHaDias: number;
    itens: { alimentoIndice: number; gramas: number }[];
  };
  const receitasDef: ReceitaDef[] = [
    { nome: "Tapioca com ricota temperada", descricao: "Café da manhã rápido, sem glúten.", tipo: "composta", criadoHaDias: -200, itens: [{ alimentoIndice: 0, gramas: 60 }, { alimentoIndice: 7, gramas: 40 }] },
    { nome: "Açaí com castanha-do-pará", descricao: "Lanche da tarde regional, sem açúcar.", tipo: "composta", criadoHaDias: -190, itens: [{ alimentoIndice: 2, gramas: 200 }, { alimentoIndice: 3, gramas: 15 }] },
    { nome: "Salada de grão-de-bico com alface", descricao: "Acompanhamento frio para o almoço.", tipo: "composta", criadoHaDias: -180, itens: [{ alimentoIndice: 6, gramas: 120 }, { alimentoIndice: 10, gramas: 50 }, { alimentoIndice: 11, gramas: 5 }] },
    { nome: "Sardinha com lentilha", descricao: "Jantar proteico e barato.", tipo: "composta", criadoHaDias: -170, itens: [{ alimentoIndice: 4, gramas: 120 }, { alimentoIndice: 5, gramas: 100 }] },
    { nome: "Cuscuz com leite e maçã", descricao: "Café da manhã nordestino adaptado.", tipo: "composta", criadoHaDias: -150, itens: [{ alimentoIndice: 1, gramas: 100 }, { alimentoIndice: 8, gramas: 150 }, { alimentoIndice: 9, gramas: 80 }] },
    { nome: "Vitamina de maçã com castanha", descricao: "Ceia leve, batida na hora.", tipo: "preparada", criadoHaDias: -120, itens: [{ alimentoIndice: 9, gramas: 120 }, { alimentoIndice: 8, gramas: 200 }, { alimentoIndice: 3, gramas: 10 }] },
  ];
  const receitas: DadosDemoCompleta["receitas"] = receitasDef.map((def) => ({
    id: id("d4000000"),
    nome: def.nome,
    descricao: def.descricao,
    tipo: def.tipo,
    porcaoGramas: def.itens.reduce((soma, item) => soma + item.gramas, 0),
    ...totaisDe(def.itens),
    criadoPor: nutricionistaId,
    criadoEm: instante(def.criadoHaDias),
  }));
  const itensReceita: DadosDemoCompleta["itensReceita"] = receitasDef.flatMap((def, indiceReceita) =>
    def.itens.map((item, ordem) => ({
      id: id("d4100000"),
      nome: alimento(item.alimentoIndice).nome,
      refeicaoId: receitas[indiceReceita]!.id,
      alimentoId: alimento(item.alimentoIndice).id,
      porcaoReferencia: 100,
      gramas: item.gramas,
      ordem,
    })),
  );

  // Planos: 2 modelos publicados dela e planos de 6 pacientes, com
  // refeições por categoria/horário, itens com snapshot de nutrientes
  // calculado dos alimentos e substitutos em alguns itens. A
  // descrição dos planos de paciente é texto pensado para sair no
  // PDF/e-mail que o paciente recebe.
  type ItemPlanoDef = {
    alimentoIndice: number;
    gramas: number;
    substitutos?: { alimentoIndice: number; gramas: number }[];
  };
  type RefeicaoPlanoDef = {
    nome: string;
    descricao?: string;
    categoria: DadosDemoCompleta["refeicoesPlano"][number]["categoria"];
    horario: string;
    receitaIndice?: number;
    itens: ItemPlanoDef[];
  };
  type PlanoDef = {
    pacienteIndice: number | null;
    nome: string;
    descricao: string;
    objetivo: string;
    categoria: string | null;
    modelo: boolean;
    publicado: boolean;
    restricoes: string[];
    metaKcal: number;
    distribuicaoMacros: DadosDemoCompleta["planos"][number]["distribuicaoMacros"];
    criadoHaDias: number;
    refeicoes: RefeicaoPlanoDef[];
  };

  const cafeLeve: RefeicaoPlanoDef = {
    nome: "Café da manhã", categoria: "cafe_da_manha", horario: "07:30", receitaIndice: 0,
    descricao: "Tapioca com ricota e uma fruta para começar o dia sem fome até o almoço.",
    itens: [
      { alimentoIndice: 0, gramas: 60, substitutos: [{ alimentoIndice: 1, gramas: 80 }] },
      { alimentoIndice: 7, gramas: 40 },
      { alimentoIndice: 9, gramas: 100 },
    ],
  };
  const cafeReforcado: RefeicaoPlanoDef = {
    nome: "Café da manhã", categoria: "cafe_da_manha", horario: "06:30", receitaIndice: 4,
    descricao: "Cuscuz com leite e fruta: energia para treinar ou trabalhar a manhã toda.",
    itens: [
      { alimentoIndice: 1, gramas: 120, substitutos: [{ alimentoIndice: 0, gramas: 80 }] },
      { alimentoIndice: 8, gramas: 200 },
      { alimentoIndice: 9, gramas: 100 },
      { alimentoIndice: 3, gramas: 10 },
    ],
  };
  const almocoBase: RefeicaoPlanoDef = {
    nome: "Almoço", categoria: "almoco", horario: "12:30", receitaIndice: 3,
    descricao: "Sardinha com lentilha e salada: proteína, ferro e saciedade.",
    itens: [
      { alimentoIndice: 4, gramas: 120 },
      { alimentoIndice: 5, gramas: 120, substitutos: [{ alimentoIndice: 6, gramas: 100 }] },
      { alimentoIndice: 10, gramas: 60 },
      { alimentoIndice: 11, gramas: 5 },
    ],
  };
  const almocoReforcado: RefeicaoPlanoDef = {
    nome: "Almoço", categoria: "almoco", horario: "12:30", receitaIndice: 2,
    descricao: "Porção maior para quem treina: grão-de-bico, sardinha e cuscuz.",
    itens: [
      { alimentoIndice: 6, gramas: 150 },
      { alimentoIndice: 4, gramas: 150 },
      { alimentoIndice: 1, gramas: 100, substitutos: [{ alimentoIndice: 0, gramas: 60 }] },
      { alimentoIndice: 10, gramas: 50 },
      { alimentoIndice: 11, gramas: 10 },
    ],
  };
  const lancheAcai: RefeicaoPlanoDef = {
    nome: "Lanche da tarde", categoria: "lanche", horario: "16:00", receitaIndice: 1,
    descricao: "Açaí sem açúcar com castanha: o lanche que segura até o jantar.",
    itens: [
      { alimentoIndice: 2, gramas: 200, substitutos: [{ alimentoIndice: 9, gramas: 130 }] },
      { alimentoIndice: 3, gramas: 15 },
    ],
  };
  const lancheLeve: RefeicaoPlanoDef = {
    nome: "Lanche da tarde", categoria: "lanche", horario: "16:00",
    descricao: "Fruta com ricota para não chegar ao jantar com muita fome.",
    itens: [
      { alimentoIndice: 9, gramas: 120 },
      { alimentoIndice: 7, gramas: 50, substitutos: [{ alimentoIndice: 8, gramas: 200 }] },
    ],
  };
  const jantarLeve: RefeicaoPlanoDef = {
    nome: "Jantar", categoria: "jantar", horario: "19:30", receitaIndice: 2,
    descricao: "Salada de grão-de-bico com ricota: leve e completa.",
    itens: [
      { alimentoIndice: 6, gramas: 100 },
      { alimentoIndice: 10, gramas: 80 },
      { alimentoIndice: 7, gramas: 40 },
      { alimentoIndice: 11, gramas: 5 },
    ],
  };
  const jantarReforcado: RefeicaoPlanoDef = {
    nome: "Jantar", categoria: "jantar", horario: "20:00", receitaIndice: 3,
    descricao: "Sardinha com lentilha em porção generosa para fechar o dia.",
    itens: [
      { alimentoIndice: 4, gramas: 150 },
      { alimentoIndice: 5, gramas: 150, substitutos: [{ alimentoIndice: 6, gramas: 120 }] },
      { alimentoIndice: 10, gramas: 60 },
    ],
  };
  const ceia: RefeicaoPlanoDef = {
    nome: "Ceia", categoria: "ceia", horario: "21:30", receitaIndice: 5,
    descricao: "Vitamina de maçã com castanha antes de dormir.",
    itens: [
      { alimentoIndice: 8, gramas: 200 },
      { alimentoIndice: 9, gramas: 100 },
      { alimentoIndice: 3, gramas: 10 },
    ],
  };

  const planosDef: PlanoDef[] = [
    {
      pacienteIndice: null, modelo: true, publicado: true, criadoHaDias: -180,
      nome: "Emagrecimento — rotina da Marina",
      descricao: "Modelo base de emagrecimento com alimentos regionais e refeições simples de montar.",
      objetivo: "Emagrecimento", categoria: "Rotina prática", restricoes: ["sem açúcar"],
      metaKcal: 1600, distribuicaoMacros: { carboidratoPct: 45, proteinaPct: 30, gorduraPct: 25 },
      refeicoes: [cafeLeve, almocoBase, lancheLeve, jantarLeve],
    },
    {
      pacienteIndice: null, modelo: true, publicado: true, criadoHaDias: -160,
      nome: "Ganho de massa — base proteica",
      descricao: "Modelo base para ganho de massa com proteína em todas as refeições.",
      objetivo: "Ganho de massa", categoria: "Hipertrofia", restricoes: [],
      metaKcal: 2800, distribuicaoMacros: { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 },
      refeicoes: [cafeReforcado, almocoReforcado, lancheAcai, jantarReforcado, ceia],
    },
    {
      pacienteIndice: 0, modelo: false, publicado: false, criadoHaDias: -45,
      nome: "Plano da Helena — fase 2",
      descricao: "Helena, este é o seu plano da fase 2: mantemos o café da manhã que você gostou, o almoço com sardinha e lentilha nos dias de escola e o lanche de açaí nos dias de pilates. Se faltar algum alimento, use as substituições indicadas em cada refeição. Qualquer dúvida, me chame no WhatsApp. — Dra. Marina",
      objetivo: "Emagrecimento com rotina corrida", categoria: null, restricoes: [],
      metaKcal: 1650, distribuicaoMacros: { carboidratoPct: 45, proteinaPct: 30, gorduraPct: 25 },
      refeicoes: [cafeLeve, almocoBase, lancheAcai, jantarLeve],
    },
    {
      pacienteIndice: 1, modelo: false, publicado: false, criadoHaDias: -40,
      nome: "Plano do Ricardo — ganho de massa",
      descricao: "Ricardo, plano ajustado para o treino das 6h: café reforçado depois do treino, almoço e jantar com porções maiores e a ceia para fechar a proteína do dia. Nos dias sem treino, pode reduzir o cuscuz do café pela metade. — Dra. Marina",
      objetivo: "Ganho de massa muscular", categoria: null, restricoes: [],
      metaKcal: 3000, distribuicaoMacros: { carboidratoPct: 50, proteinaPct: 30, gorduraPct: 20 },
      refeicoes: [cafeReforcado, almocoReforcado, lancheAcai, jantarReforcado, ceia],
    },
    {
      pacienteIndice: 2, modelo: false, publicado: false, criadoHaDias: -45,
      nome: "Plano da Camila — primeiros passos",
      descricao: "Camila, começamos simples: três refeições montadas com poucos ingredientes e o lanche da tarde para substituir o delivery. Atenção: nada de amendoim nem produtos que possam conter amendoim. — Dra. Marina",
      objetivo: "Reeducação alimentar", categoria: null, restricoes: ["sem amendoim"],
      metaKcal: 1800, distribuicaoMacros: { carboidratoPct: 50, proteinaPct: 25, gorduraPct: 25 },
      refeicoes: [cafeLeve, almocoBase, lancheLeve, jantarLeve],
    },
    {
      pacienteIndice: 4, modelo: false, publicado: false, criadoHaDias: -35,
      nome: "Plano da Fernanda — manutenção",
      descricao: "Fernanda, plano de manutenção pensado para os plantões: marmita do almoço, lanche que aguenta na bolsa térmica e jantar leve ao chegar em casa. Nos plantões noturnos, antecipe a ceia para o intervalo. — Dra. Marina",
      objetivo: "Manutenção do peso e mais disposição", categoria: null, restricoes: ["sem gergelim"],
      metaKcal: 1950, distribuicaoMacros: { carboidratoPct: 48, proteinaPct: 27, gorduraPct: 25 },
      refeicoes: [cafeLeve, almocoBase, lancheAcai, jantarLeve, ceia],
    },
    {
      pacienteIndice: 6, modelo: false, publicado: false, criadoHaDias: -20,
      nome: "Plano da Larissa — performance",
      descricao: "Larissa, plano para ganhar massa sem perder o ritmo da corrida: carboidrato reforçado no café e no almoço, proteína em todas as refeições e açaí no lanche dos dias de treino longo. — Dra. Marina",
      objetivo: "Ganho de massa e performance na corrida", categoria: null, restricoes: [],
      metaKcal: 2600, distribuicaoMacros: { carboidratoPct: 55, proteinaPct: 25, gorduraPct: 20 },
      refeicoes: [cafeReforcado, almocoReforcado, lancheAcai, jantarLeve],
    },
    {
      pacienteIndice: 8, modelo: false, publicado: false, criadoHaDias: -35,
      nome: "Plano da Patrícia — pós-gestação",
      descricao: "Patrícia, plano sem pressa e sem restrições malucas: refeições completas, jantar mais cedo quando der e o lanche da tarde para não beliscar enquanto trabalha. Lembrete: a levotiroxina continua em jejum, 30 minutos antes do café. — Dra. Marina",
      objetivo: "Emagrecimento após a gestação", categoria: null, restricoes: ["sem mostarda"],
      metaKcal: 1700, distribuicaoMacros: { carboidratoPct: 45, proteinaPct: 30, gorduraPct: 25 },
      refeicoes: [cafeLeve, almocoBase, lancheLeve, jantarLeve],
    },
  ];

  const planos: DadosDemoCompleta["planos"] = [];
  const refeicoesPlano: DadosDemoCompleta["refeicoesPlano"] = [];
  const itensRefeicaoPlano: DadosDemoCompleta["itensRefeicaoPlano"] = [];
  for (const def of planosDef) {
    const planoId = id("d6000000");
    planos.push({
      id: planoId,
      pacienteId: def.pacienteIndice === null ? null : paciente(def.pacienteIndice).id,
      nome: def.nome,
      descricao: def.descricao,
      objetivo: def.objetivo,
      categoria: def.categoria,
      modelo: def.modelo,
      publicado: def.publicado,
      restricoes: def.restricoes,
      metaKcal: def.metaKcal,
      distribuicaoMacros: def.distribuicaoMacros,
      criadoPor: nutricionistaId,
      criadoEm: instante(def.criadoHaDias),
    });
    def.refeicoes.forEach((refeicaoDef, ordem) => {
      const refeicaoPlanoId = id("d6100000");
      refeicoesPlano.push({
        id: refeicaoPlanoId,
        planoId,
        refeicaoId: refeicaoDef.receitaIndice === undefined ? null : receitas[refeicaoDef.receitaIndice]!.id,
        nome: refeicaoDef.nome,
        descricao: refeicaoDef.descricao ?? null,
        tipo: "composta",
        categoria: refeicaoDef.categoria,
        horario: refeicaoDef.horario,
        ordem,
        porcaoGramas: refeicaoDef.itens.reduce((soma, item) => soma + item.gramas, 0),
        ...totaisDe(refeicaoDef.itens),
        criadoEm: instante(def.criadoHaDias),
      });
      refeicaoDef.itens.forEach((item, ordemItem) => {
        itensRefeicaoPlano.push({
          id: id("d6200000"),
          refeicaoPlanoId,
          alimentoId: alimento(item.alimentoIndice).id,
          alimentoNome: alimento(item.alimentoIndice).nome,
          gramas: item.gramas,
          medidaId: null,
          medidaDescricao: null,
          quantidadeMedida: null,
          ordem: ordemItem,
          ...nutrientesDe(item.alimentoIndice, item.gramas),
          substitutos: (item.substitutos ?? []).map((substituto) => ({
            alimentoId: alimento(substituto.alimentoIndice).id,
            alimentoNome: alimento(substituto.alimentoIndice).nome,
            gramas: substituto.gramas,
            ...nutrientesDe(substituto.alimentoIndice, substituto.gramas),
          })),
        });
      });
    });
  }

  // Financeiro: receitas de consultas (várias ligadas aos
  // agendamentos concluídos), pendentes e vencidas derivadas
  // (pendente com vencimento passado — "vencido" não é gravado),
  // despesas avulsas e as geradas pelas recorrentes nos últimos
  // meses, para extrato e relatórios abrirem com histórico.
  // Atendimento hospitalar não gera lançamento (convenção do sistema).
  const despesasRecorrentes: DadosDemoCompleta["despesasRecorrentes"] = [
    { descricao: "Aluguel do consultório", valor: 1400, categoria: "Consultório", formaPagamento: "pix" as const, diaVencimento: 5 },
    { descricao: "Internet do consultório", valor: 130, categoria: "Consultório", formaPagamento: "cartao_debito" as const, diaVencimento: 10 },
    { descricao: "Assinatura de software de agenda", valor: 99, categoria: "Consultório", formaPagamento: "cartao_credito" as const, diaVencimento: 15 },
  ].map((def) => ({
    ...def,
    id: id("d9100000"),
    nutricionistaId,
    ativa: true,
    criadoEm: instante(criadaHaDias + 10),
  }));

  type LancamentoDef = {
    tipo: "receita" | "despesa";
    descricao: string;
    valor: number;
    dias: number;
    vencimentoDias: number;
    categoria: string;
    formaPagamento: DadosDemoCompleta["lancamentos"][number]["formaPagamento"];
    status: "pago" | "pendente";
    pacienteIndice?: number;
    agendamentoChave?: string;
  };
  const lancamentosDef: LancamentoDef[] = [
    // Receitas ligadas a consultas concluídas (primeira 220, retorno 160).
    { tipo: "receita", descricao: "Primeira consulta — Helena Vasques", valor: 220, dias: -210, vencimentoDias: -210, categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteIndice: 0, agendamentoChave: "helena-primeira" },
    { tipo: "receita", descricao: "Consulta de retorno — Helena Vasques", valor: 160, dias: -150, vencimentoDias: -150, categoria: "Retornos", formaPagamento: "cartao_credito", status: "pago", pacienteIndice: 0, agendamentoChave: "helena-retorno-1" },
    { tipo: "receita", descricao: "Consulta de retorno — Helena Vasques", valor: 160, dias: -90, vencimentoDias: -90, categoria: "Retornos", formaPagamento: "pix", status: "pago", pacienteIndice: 0, agendamentoChave: "helena-retorno-2" },
    { tipo: "receita", descricao: "Avaliação nutricional — Helena Vasques", valor: 220, dias: -7, vencimentoDias: -7, categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteIndice: 0, agendamentoChave: "helena-retorno-3" },
    { tipo: "receita", descricao: "Primeira consulta — Ricardo Tavares", valor: 220, dias: -195, vencimentoDias: -195, categoria: "Consultas", formaPagamento: "cartao_credito", status: "pago", pacienteIndice: 1, agendamentoChave: "ricardo-primeira" },
    { tipo: "receita", descricao: "Acompanhamento — Ricardo Tavares", valor: 160, dias: -135, vencimentoDias: -135, categoria: "Retornos", formaPagamento: "pix", status: "pago", pacienteIndice: 1, agendamentoChave: "ricardo-retorno-1" },
    { tipo: "receita", descricao: "Acompanhamento — Ricardo Tavares", valor: 160, dias: -75, vencimentoDias: -75, categoria: "Retornos", formaPagamento: "transferencia", status: "pago", pacienteIndice: 1, agendamentoChave: "ricardo-retorno-2" },
    { tipo: "receita", descricao: "Avaliação nutricional — Ricardo Tavares", valor: 220, dias: -5, vencimentoDias: -5, categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteIndice: 1, agendamentoChave: "ricardo-retorno-3" },
    { tipo: "receita", descricao: "Primeira consulta — Camila Ferraz", valor: 220, dias: -160, vencimentoDias: -160, categoria: "Consultas", formaPagamento: "dinheiro", status: "pago", pacienteIndice: 2, agendamentoChave: "camila-primeira" },
    { tipo: "receita", descricao: "Consulta de retorno — Camila Ferraz", valor: 160, dias: -45, vencimentoDias: -45, categoria: "Retornos", formaPagamento: "pix", status: "pago", pacienteIndice: 2, agendamentoChave: "camila-retorno" },
    { tipo: "receita", descricao: "Primeira consulta — João Pedro Sales", valor: 220, dias: -150, vencimentoDias: -150, categoria: "Consultas", formaPagamento: "cartao_debito", status: "pago", pacienteIndice: 3, agendamentoChave: "joao-primeira" },
    { tipo: "receita", descricao: "Consulta de retorno — João Pedro Sales", valor: 160, dias: -60, vencimentoDias: -60, categoria: "Retornos", formaPagamento: "boleto", status: "pago", pacienteIndice: 3, agendamentoChave: "joao-retorno" },
    { tipo: "receita", descricao: "Primeira consulta — Fernanda Ribeiro", valor: 220, dias: -130, vencimentoDias: -130, categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteIndice: 4, agendamentoChave: "fernanda-primeira" },
    { tipo: "receita", descricao: "Avaliação nutricional — Fernanda Ribeiro", valor: 220, dias: -10, vencimentoDias: -10, categoria: "Consultas", formaPagamento: "cartao_credito", status: "pago", pacienteIndice: 4, agendamentoChave: "fernanda-retorno-2" },
    { tipo: "receita", descricao: "Primeira consulta — Larissa Camargo", valor: 220, dias: -95, vencimentoDias: -95, categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteIndice: 6, agendamentoChave: "larissa-primeira" },
    { tipo: "receita", descricao: "Consulta de retorno — Larissa Camargo", valor: 160, dias: -20, vencimentoDias: -20, categoria: "Retornos", formaPagamento: "pix", status: "pago", pacienteIndice: 6, agendamentoChave: "larissa-retorno" },
    { tipo: "receita", descricao: "Primeira consulta — Patrícia Nogueira", valor: 220, dias: -75, vencimentoDias: -75, categoria: "Consultas", formaPagamento: "cartao_credito", status: "pago", pacienteIndice: 8, agendamentoChave: "patricia-primeira" },
    // Receita vencida (derivada): retorno da Patrícia sem pagamento.
    { tipo: "receita", descricao: "Consulta de retorno — Patrícia Nogueira", valor: 160, dias: -35, vencimentoDias: -25, categoria: "Retornos", formaPagamento: "boleto", status: "pendente", pacienteIndice: 8, agendamentoChave: "patricia-retorno" },
    // Receitas avulsas de meses anteriores e pendentes futuras.
    { tipo: "receita", descricao: "Consulta — André Luiz Bastos", valor: 220, dias: -200, vencimentoDias: -200, categoria: "Consultas", formaPagamento: "dinheiro", status: "pago", pacienteIndice: 9 },
    { tipo: "receita", descricao: "Consulta — Diego Fontoura", valor: 220, dias: -180, vencimentoDias: -180, categoria: "Consultas", formaPagamento: "pix", status: "pago", pacienteIndice: 7 },
    { tipo: "receita", descricao: "Pacote de 4 retornos — Helena Vasques", valor: 560, dias: -100, vencimentoDias: -100, categoria: "Pacotes", formaPagamento: "cartao_credito", status: "pago", pacienteIndice: 0 },
    { tipo: "receita", descricao: "Consulta de retorno — João Pedro Sales", valor: 160, dias: 0, vencimentoDias: 6, categoria: "Retornos", formaPagamento: "pix", status: "pendente", pacienteIndice: 3 },
    { tipo: "receita", descricao: "Consulta de retorno — Camila Ferraz", valor: 160, dias: 0, vencimentoDias: 10, categoria: "Retornos", formaPagamento: null, status: "pendente", pacienteIndice: 2 },
    { tipo: "receita", descricao: "Revisão de plano — Larissa Camargo", valor: 120, dias: 0, vencimentoDias: 4, categoria: "Consultas", formaPagamento: "pix", status: "pendente", pacienteIndice: 6 },
    // Despesas avulsas pagas/pendentes (uma vencida derivada).
    { tipo: "despesa", descricao: "Materiais de avaliação (fitas e adipômetro)", valor: 340, dias: -18, vencimentoDias: -18, categoria: "Materiais", formaPagamento: "cartao_credito", status: "pago" },
    { tipo: "despesa", descricao: "Impulsionamento de posts do consultório", valor: 250, dias: -40, vencimentoDias: -40, categoria: "Marketing", formaPagamento: "pix", status: "pago" },
    { tipo: "despesa", descricao: "Impostos do mês (DAS)", valor: 480, dias: -12, vencimentoDias: -12, categoria: "Impostos", formaPagamento: "boleto", status: "pago" },
    { tipo: "despesa", descricao: "Curso de nutrição esportiva", valor: 600, dias: -70, vencimentoDias: -70, categoria: "Formação", formaPagamento: "cartao_credito", status: "pago" },
    { tipo: "despesa", descricao: "Reposição de materiais descartáveis", valor: 210, dias: 0, vencimentoDias: 8, categoria: "Materiais", formaPagamento: "pix", status: "pendente" },
    { tipo: "despesa", descricao: "Manutenção da balança de bioimpedância", valor: 180, dias: -10, vencimentoDias: -3, categoria: "Consultório", formaPagamento: "transferencia", status: "pendente" },
  ];
  const lancamentos: DadosDemoCompleta["lancamentos"] = lancamentosDef.map((def) => ({
    id: id("d9000000"),
    nutricionistaId,
    tipo: def.tipo,
    descricao: def.descricao,
    valor: def.valor,
    data: dia(def.dias),
    dataVencimento: dia(def.vencimentoDias),
    categoria: def.categoria,
    formaPagamento: def.formaPagamento,
    status: def.status,
    pacienteNome: def.pacienteIndice === undefined ? null : paciente(def.pacienteIndice).nome,
    pacienteId: def.pacienteIndice === undefined ? null : paciente(def.pacienteIndice).id,
    agendamentoId: def.agendamentoChave ? agendamentoId(def.agendamentoChave) : null,
    recorrenciaId: null,
    criadoEm: instante(def.dias),
  }));
  // Lançamentos das recorrentes dos últimos 6 meses (mês atual só se
  // o dia do vencimento já passou, como a geração sob demanda faria).
  for (const recorrente of despesasRecorrentes) {
    for (let mesesAtras = 6; mesesAtras >= 0; mesesAtras -= 1) {
      const data = noMes(mesesAtras, recorrente.diaVencimento);
      if (data.getTime() > base.getTime()) continue;
      lancamentos.push({
        id: id("d9000000"),
        nutricionistaId,
        tipo: "despesa",
        descricao: recorrente.descricao,
        valor: recorrente.valor,
        data,
        dataVencimento: data,
        categoria: recorrente.categoria,
        formaPagamento: recorrente.formaPagamento,
        status: "pago",
        pacienteNome: null,
        pacienteId: null,
        agendamentoId: null,
        recorrenciaId: recorrente.id,
        criadoEm: new Date(data.getTime() + 13 * 60 * 60 * 1000),
      });
    }
  }

  type NotificacaoDef = {
    tipo: DadosDemoCompleta["notificacoes"][number]["tipo"];
    titulo: string;
    mensagem: string;
    lida: boolean;
    link: string;
    pacienteIndice?: number;
    agendamentoChave?: string;
    chave: string;
    dias: number;
  };
  const notificacoesDef: NotificacaoDef[] = [
    { tipo: "pagamento_vencido", titulo: "Pagamento vencido de Patrícia Nogueira", mensagem: "A consulta de retorno de Patrícia Nogueira (R$ 160,00) venceu e ainda não foi paga.", lida: false, link: "/app/financeiro", pacienteIndice: 8, chave: "demo-completa:pagamento-vencido:patricia", dias: -24 },
    { tipo: "retorno_vencido", titulo: "Retorno vencido de João Pedro Sales", mensagem: "João Pedro Sales faltou ao retorno e está sem nova consulta marcada há mais de 30 dias.", lida: false, link: `/app/paciente?id=${paciente(3).id}`, pacienteIndice: 3, chave: "demo-completa:retorno-vencido:joao-pedro", dias: -2 },
    { tipo: "dados_faltando", titulo: "Dados faltando de Diego Fontoura", mensagem: "Diego Fontoura está sem prontuário preenchido.", lida: false, link: `/app/paciente?id=${paciente(7).id}`, pacienteIndice: 7, chave: "demo-completa:dados-faltando:diego", dias: -1 },
    { tipo: "consulta", titulo: "Consulta amanhã: Helena Vasques", mensagem: "Retorno de Helena Vasques amanhã às 09:00 no consultório.", lida: false, link: "/app/agenda", pacienteIndice: 0, agendamentoChave: "helena-futura", chave: "demo-completa:consulta:helena-amanha", dias: 0 },
    { tipo: "retorno", titulo: "Retorno próximo de Fernanda Ribeiro", mensagem: "Fernanda Ribeiro tem retorno marcado e o plano foi atualizado na última avaliação.", lida: true, link: "/app/agenda", pacienteIndice: 4, agendamentoChave: "fernanda-futura", chave: "demo-completa:retorno:fernanda", dias: -3 },
    { tipo: "aviso", titulo: "Fechamento do mês", mensagem: "Confira o financeiro do mês: há 1 receita vencida e despesas recorrentes pagas.", lida: true, link: "/app/financeiro", chave: "demo-completa:aviso:fechamento-mes", dias: -4 },
  ];
  const notificacoes: DadosDemoCompleta["notificacoes"] = notificacoesDef.map((def) => ({
    id: id("d9500000"),
    nutricionistaId,
    tipo: def.tipo,
    titulo: def.titulo,
    mensagem: def.mensagem,
    lida: def.lida,
    link: def.link,
    agendamentoId: def.agendamentoChave ? agendamentoId(def.agendamentoChave) : null,
    pacienteId: def.pacienteIndice === undefined ? null : paciente(def.pacienteIndice).id,
    chave: def.chave,
    criadoEm: instante(def.dias),
  }));

  const lembretes: DadosDemoCompleta["lembretes"] = [
    { pacienteIndice: 0, titulo: "Enviar o plano atualizado por e-mail", descricao: "Confirmar o recebimento na próxima consulta.", dias: 1, concluido: false, criadoHaDias: -7 },
    { pacienteIndice: 3, titulo: "Ligar para remarcar o retorno", descricao: "Faltou ao último retorno; oferecer horário no fim da tarde.", dias: 0, concluido: false, criadoHaDias: -12 },
    { pacienteIndice: 5, titulo: "Pedir exames recentes de glicemia", descricao: "Trazer na próxima visita ao hospital.", dias: 6, concluido: false, criadoHaDias: -15 },
    { pacienteIndice: 8, titulo: "Cobrar o retorno vencido com gentileza", descricao: "Boleto vencido; oferecer Pix.", dias: 2, concluido: false, criadoHaDias: -20 },
    { pacienteIndice: 1, titulo: "Revisar suplementação", descricao: "Creatina mantida; avaliar whey no pós-treino.", dias: -30, concluido: true, criadoHaDias: -40 },
  ].map((def) => ({
    id: id("d2200000"),
    pacienteId: paciente(def.pacienteIndice).id,
    nutricionistaId,
    titulo: def.titulo,
    descricao: def.descricao,
    data: dia(def.dias),
    concluido: def.concluido,
    criadoEm: instante(def.criadoHaDias),
  }));

  const consentimentos: DadosDemoCompleta["consentimentos"] = [
    {
      id: id("d1000000"),
      nutricionistaId,
      versaoTermo: "1.0",
      aceitoEm: instante(criadaHaDias),
      // IP de documentação (TEST-NET-1), fictício como o resto da seed.
      ip: "192.0.2.10",
      criadoEm: instante(criadaHaDias),
    },
  ];

  // Auditoria coerente com a história da conta (ações de
  // AUDIT_ACTIONS em @salgaapp/shared).
  const auditorias: DadosDemoCompleta["auditorias"] = [
    { acao: "CADASTRO", entidade: "nutricionista", entidadeId: nutricionistaId, detalhes: null, dias: criadaHaDias },
    { acao: "CONFIGURACOES_ATUALIZADAS", entidade: "configuracoes", entidadeId: null, detalhes: "Expediente e valores de consulta definidos", dias: criadaHaDias + 1 },
    { acao: "PACIENTE_CRIADO", entidade: "paciente", entidadeId: paciente(0).id, detalhes: paciente(0).nome, dias: -210 },
    { acao: "PACIENTE_CRIADO", entidade: "paciente", entidadeId: paciente(1).id, detalhes: paciente(1).nome, dias: -195 },
    { acao: "RECEITA_CRIADA", entidade: "receita", entidadeId: receitas[0]!.id, detalhes: receitas[0]!.nome, dias: -200 },
    { acao: "PLANO_MODELO_CRIADO", entidade: "plano_modelo", entidadeId: planos[0]!.id, detalhes: planos[0]!.nome, dias: -180 },
    { acao: "MEDICAO_CRIADA", entidade: "medicao", entidadeId: null, detalhes: paciente(0).nome, dias: -7 },
    { acao: "PLANO_PACIENTE_CRIADO", entidade: "plano_paciente", entidadeId: planos[2]!.id, detalhes: planos[2]!.nome, dias: -45 },
    { acao: "LANCAMENTO_CRIADO", entidade: "lancamento", entidadeId: null, detalhes: "Avaliação nutricional — Helena Vasques", dias: -7 },
    { acao: "LOGIN_SUCESSO", entidade: "nutricionista", entidadeId: nutricionistaId, detalhes: null, dias: -1 },
    { acao: "LOGOUT", entidade: "sessao", entidadeId: null, detalhes: null, dias: -1 },
    { acao: "LOGIN_SUCESSO", entidade: "nutricionista", entidadeId: nutricionistaId, detalhes: null, dias: 0 },
  ].map((def) => ({
    id: id("d8000000"),
    nutricionistaId,
    acao: def.acao,
    entidade: def.entidade,
    entidadeId: def.entidadeId,
    sucesso: true,
    detalhes: def.detalhes,
    ocorridoEm: instante(def.dias),
    criadoEm: instante(def.dias),
  }));

  const contagens: Record<string, number> = {
    nutricionista: 1,
    configuracao: 1,
    assinatura: 1,
    cobrancasAssinatura: cobrancas.length,
    pacientes: pacientes.length,
    prontuarios: prontuarios.length,
    medicoes: medicoes.length,
    agendamentos: agendamentos.length,
    alimentos: alimentos.length,
    medidasCaseiras: medidasCaseiras.length,
    alergicos: alergicos.length,
    receitas: receitas.length,
    itensReceita: itensReceita.length,
    planos: planos.length,
    refeicoesPlano: refeicoesPlano.length,
    itensRefeicaoPlano: itensRefeicaoPlano.length,
    lancamentosFinanceiros: lancamentos.length,
    despesasRecorrentes: despesasRecorrentes.length,
    notificacoes: notificacoes.length,
    lembretes: lembretes.length,
    consentimentos: consentimentos.length,
    auditorias: auditorias.length,
  };

  return {
    nutricionista,
    configuracao,
    assinatura,
    cobrancas,
    pacientes,
    prontuarios,
    medicoes,
    agendamentos,
    alimentos,
    medidasCaseiras,
    alergicos,
    receitas,
    itensReceita,
    planos,
    refeicoesPlano,
    itensRefeicaoPlano,
    lancamentos,
    despesasRecorrentes,
    notificacoes,
    lembretes,
    consentimentos,
    auditorias,
    contagens,
  };
}

// ---------------------------------------------------------------------
// Gravação no banco (upserts idempotentes) e limpeza (--limpar)
// ---------------------------------------------------------------------

/** Cópia sem as chaves indicadas (para o `update` dos upserts). */
function sem<T extends object, K extends keyof T>(objeto: T, ...chaves: K[]): Omit<T, K> {
  const copia = { ...objeto };
  for (const chave of chaves) delete copia[chave];
  return copia;
}

type Prisma = PrismaClientType;
type Tx = Parameters<Parameters<Prisma["$transaction"]>[0]>[0];

async function gravarDados(tx: Tx, dados: DadosDemoCompleta): Promise<void> {
  const configuracao = sem(dados.configuracao, "id");
  await tx.configuracaoNutricionista.upsert({
    where: { nutricionistaId: dados.configuracao.nutricionistaId },
    create: dados.configuracao,
    update: configuracao,
  });

  const assinatura = sem(dados.assinatura, "id", "asaasCustomerId", "asaasSubscriptionId");
  await tx.assinatura.upsert({
    where: { nutricionistaId: dados.assinatura.nutricionistaId },
    create: dados.assinatura,
    // Sem os IDs do Asaas no update: se um dia a conta tiver uma
    // assinatura real ligada, a seed não a desliga do gateway.
    update: assinatura,
  });
  for (const cobranca of dados.cobrancas) {
    const { id, ...resto } = cobranca;
    await tx.cobrancaAssinatura.upsert({
      where: { id },
      create: cobranca,
      update: resto,
    });
  }

  for (const pacienteDados of dados.pacientes) {
    const { id } = pacienteDados;
    const resto = sem(pacienteDados, "id", "contato", "email", "telefone");
    await tx.paciente.upsert({
      where: { id },
      create: pacienteDados,
      // Contato/e-mail/telefone ficam fora do update de propósito:
      // trocar o e-mail de um paciente pelo e-mail real na ficha (para
      // receber o plano) não pode ser desfeito ao rodar a seed de novo.
      update: resto,
    });
  }
  for (const prontuario of dados.prontuarios) {
    const { pacienteId } = prontuario;
    const resto = sem(prontuario, "id", "pacienteId");
    await tx.prontuario.upsert({
      where: { pacienteId },
      create: prontuario,
      update: resto,
    });
  }

  for (const alimentoDados of dados.alimentos) {
    const { id, ...resto } = alimentoDados;
    await tx.alimento.upsert({ where: { id }, create: alimentoDados, update: resto });
  }
  for (const medida of dados.medidasCaseiras) {
    const { id, ...resto } = medida;
    await tx.medidaCaseira.upsert({ where: { id }, create: medida, update: resto });
  }
  for (const alergico of dados.alergicos) {
    // nomeBusca é único no catálogo compartilhado: se outra pessoa já
    // criou um alérgico com o mesmo nome, ele não é dela — não cria
    // duplicado nem toma a posse; a limpeza também não o apaga.
    const existente = await tx.alergico.findUnique({
      where: { nomeBusca: alergico.nomeBusca },
      select: { id: true },
    });
    if (existente && existente.id !== alergico.id) continue;
    const { id, ...resto } = alergico;
    await tx.alergico.upsert({ where: { id }, create: alergico, update: resto });
  }

  for (const receita of dados.receitas) {
    const { id, ...resto } = receita;
    await tx.refeicao.upsert({ where: { id }, create: receita, update: resto });
  }
  await tx.itemRefeicao.deleteMany({
    where: { refeicaoId: { in: dados.receitas.map((receita) => receita.id) } },
  });
  await tx.itemRefeicao.createMany({ data: dados.itensReceita });

  for (const plano of dados.planos) {
    const { id, ...resto } = plano;
    await tx.plano.upsert({ where: { id }, create: plano, update: resto });
  }
  for (const refeicaoPlano of dados.refeicoesPlano) {
    const { id, ...resto } = refeicaoPlano;
    await tx.refeicaoPlano.upsert({
      where: { id },
      create: refeicaoPlano,
      update: resto,
    });
  }
  await tx.itemRefeicaoPlano.deleteMany({
    where: {
      refeicaoPlanoId: { in: dados.refeicoesPlano.map((refeicao) => refeicao.id) },
    },
  });
  await tx.itemRefeicaoPlano.createMany({ data: dados.itensRefeicaoPlano });

  for (const agendamento of dados.agendamentos) {
    const { id, ...resto } = agendamento;
    await tx.agendamento.upsert({
      where: { id },
      create: agendamento,
      update: resto,
    });
  }
  for (const medicao of dados.medicoes) {
    const { id, ...resto } = medicao;
    await tx.medicao.upsert({ where: { id }, create: medicao, update: resto });
  }

  for (const recorrente of dados.despesasRecorrentes) {
    const { id, ...resto } = recorrente;
    await tx.despesaRecorrente.upsert({
      where: { id },
      create: recorrente,
      update: resto,
    });
  }
  for (const lancamento of dados.lancamentos) {
    const { id, ...resto } = lancamento;
    await tx.lancamentoFinanceiro.upsert({
      where: { id },
      create: lancamento,
      update: resto,
    });
  }

  for (const notificacao of dados.notificacoes) {
    const { id, ...resto } = notificacao;
    await tx.notificacao.upsert({
      where: { id },
      create: notificacao,
      update: resto,
    });
  }
  for (const lembrete of dados.lembretes) {
    const { id, ...resto } = lembrete;
    await tx.lembrete.upsert({ where: { id }, create: lembrete, update: resto });
  }
  for (const consentimento of dados.consentimentos) {
    const { id, ...resto } = consentimento;
    await tx.consentimento.upsert({
      where: { id },
      create: consentimento,
      update: resto,
    });
  }
  for (const auditoria of dados.auditorias) {
    const { id, ...resto } = auditoria;
    await tx.auditoriaAcesso.upsert({
      where: { id },
      create: auditoria,
      update: resto,
    });
  }
}

async function executarSeed(prisma: Prisma): Promise<void> {
  const { senha, doAmbiente } = resolveSenhaDemoCompleta(process.env);
  const dados = montarDadosDemo(new Date());

  const existente = await prisma.nutricionista.findUnique({
    where: { email: EMAIL_DEMO_COMPLETA },
    select: { id: true },
  });
  if (existente && existente.id !== ID_NUTRICIONISTA_DEMO_COMPLETA) {
    throw new Error(
      `Já existe uma conta com ${EMAIL_DEMO_COMPLETA} que não é a da seed demo completa ` +
        `(id diferente do determinístico). Nada foi alterado.`,
    );
  }
  const contaCriada = existente === null;

  // Senha só é gerada/gravada na criação; conta existente mantém a sua.
  let senhaHash = "";
  if (contaCriada) {
    const argon2 = (await import("argon2")).default;
    senhaHash = await argon2.hash(senha, { type: argon2.argon2id });
  }

  await prisma.$transaction(
    async (tx) => {
      const perfil = sem(dados.nutricionista, "id", "email");
      await tx.nutricionista.upsert({
        where: { email: EMAIL_DEMO_COMPLETA },
        create: { ...dados.nutricionista, senhaHash },
        update: perfil,
      });
      await gravarDados(tx, dados);
    },
    { maxWait: 30_000, timeout: 120_000 },
  );

  console.info("Seed demo completa concluída (conta fictícia de demonstração).");
  console.info(`Login: ${EMAIL_DEMO_COMPLETA}`);
  if (!contaCriada) {
    console.info("Senha: conta já existia — senha mantida, sem alteração.");
  } else if (doAmbiente) {
    console.info("Senha: definida em SEED_DEMO_COMPLETA_PASSWORD (não exibida).");
  } else {
    console.info(
      `Senha gerada nesta execução (anote agora, não será exibida de novo): ${senha}`,
    );
  }
  console.info(
    `Dados: ${Object.entries(dados.contagens)
      .map(([entidade, total]) => `${entidade}=${total}`)
      .join(", ")}`,
  );
  console.info("Use apenas em ambiente local/de desenvolvimento.");
  console.info("Para apagar tudo: rode de novo com --limpar (ver SEED-DEMO-COMPLETA.md).");
}

/**
 * Apaga só os dados da nutricionista da seed demo completa (conta
 * incluída), na ordem das chaves estrangeiras. Alimentos/receitas
 * dela são catálogo compartilhado: se uma receita de outra pessoa
 * estiver usando um alimento dela, a limpeza para sem apagar nada
 * (apagar o item mudaria a receita alheia em silêncio).
 */
async function executarLimpeza(prisma: Prisma): Promise<void> {
  const nutricionistaId = ID_NUTRICIONISTA_DEMO_COMPLETA;
  const existente = await prisma.nutricionista.findUnique({
    where: { email: EMAIL_DEMO_COMPLETA },
    select: { id: true },
  });
  if (existente && existente.id !== nutricionistaId) {
    throw new Error(
      `A conta ${EMAIL_DEMO_COMPLETA} não é a da seed demo completa (id diferente do ` +
        `determinístico). Nada foi apagado.`,
    );
  }

  const alimentosDela = await prisma.alimento.findMany({
    where: { criadoPor: nutricionistaId },
    select: { id: true },
  });
  const alimentoIds = alimentosDela.map((alimento) => alimento.id);
  const receitasDela = await prisma.refeicao.findMany({
    where: { criadoPor: nutricionistaId },
    select: { id: true },
  });
  const receitaIds = receitasDela.map((receita) => receita.id);
  const itensDeOutros = await prisma.itemRefeicao.count({
    where: {
      alimentoId: { in: alimentoIds },
      refeicaoId: { notIn: receitaIds },
    },
  });
  if (itensDeOutros > 0) {
    throw new Error(
      `Limpeza interrompida sem apagar nada: ${itensDeOutros} item(ns) de receitas de ` +
        `outras pessoas usam alimentos criados pela conta demo. Remova esses usos ` +
        `antes de limpar.`,
    );
  }

  const pacientesDela = await prisma.paciente.findMany({
    where: { nutricionistaId },
    select: { id: true },
  });
  const pacienteIds = pacientesDela.map((pacienteDados) => pacienteDados.id);

  const apagados = await prisma.$transaction(
    async (tx) => {
      const contagens: Record<string, number> = {};
      const registrar = (entidade: string, total: number) => {
        contagens[entidade] = total;
      };

      registrar(
        "notificacoesDispensadas",
        (await tx.notificacaoDispensada.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "notificacoes",
        (await tx.notificacao.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "lembretes",
        (await tx.lembrete.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "lancamentosFinanceiros",
        (await tx.lancamentoFinanceiro.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "despesasRecorrentes",
        (await tx.despesaRecorrente.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "medicoes",
        (
          await tx.medicao.deleteMany({
            where: {
              OR: [
                { pacienteId: { in: pacienteIds } },
                { registradoPorId: nutricionistaId },
              ],
            },
          })
        ).count,
      );
      // Planos dela (modelos e dos pacientes dela): refeições e itens
      // saem em cascata. Planos de outras pessoas que apontam para
      // receitas/alimentos dela só perdem a referência (SetNull) e
      // mantêm o snapshot.
      registrar(
        "planos",
        (
          await tx.plano.deleteMany({
            where: {
              OR: [
                { criadoPor: nutricionistaId },
                { pacienteId: { in: pacienteIds } },
              ],
            },
          })
        ).count,
      );
      registrar(
        "receitas",
        (await tx.refeicao.deleteMany({ where: { criadoPor: nutricionistaId } })).count,
      );
      registrar(
        "alimentos",
        (await tx.alimento.deleteMany({ where: { criadoPor: nutricionistaId } })).count,
      );
      registrar(
        "alergicos",
        (await tx.alergico.deleteMany({ where: { criadoPor: nutricionistaId } })).count,
      );
      registrar(
        "agendamentos",
        (await tx.agendamento.deleteMany({ where: { nutricionistaId } })).count,
      );
      // Pacientes levam prontuário (e o que restou) em cascata.
      registrar(
        "pacientes",
        (await tx.paciente.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "assinatura",
        (await tx.assinatura.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "consentimentos",
        (await tx.consentimento.deleteMany({ where: { nutricionistaId } })).count,
      );
      registrar(
        "auditorias",
        (await tx.auditoriaAcesso.deleteMany({ where: { nutricionistaId } })).count,
      );
      // A conta leva em cascata configuração, sessões/tokens que ela
      // tiver criado ao navegar e registros de broadcast.
      registrar(
        "nutricionista",
        (await tx.nutricionista.deleteMany({ where: { id: nutricionistaId } })).count,
      );
      return contagens;
    },
    { maxWait: 30_000, timeout: 120_000 },
  );

  console.info("Limpeza da seed demo completa concluída.");
  console.info(
    `Apagados: ${Object.entries(apagados)
      .map(([entidade, total]) => `${entidade}=${total}`)
      .join(", ")}`,
  );
}

async function main(): Promise<void> {
  const { limpar } = validarArgumentos(process.argv.slice(2));
  // Mesmas guardas do seed principal, também para limpar.
  assertSeedAllowed(process.env);
  await import("dotenv/config");
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    if (limpar) {
      await executarLimpeza(prisma);
    } else {
      await executarSeed(prisma);
    }
  } finally {
    await prisma.$disconnect();
  }
}

// Só executa quando chamado direto (tsx prisma/seed-demo-completa.ts);
// importar o módulo (testes) não toca no banco.
const executadoDireto =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (executadoDireto) {
  main().catch((error: unknown) => {
    console.error("Falha na seed demo completa:", error);
    process.exitCode = 1;
  });
}
