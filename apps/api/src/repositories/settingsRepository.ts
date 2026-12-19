import type { Prisma, PrismaClient } from "@prisma/client";
import {
  DEFAULT_SETTINGS,
  formaPagamentoSchema,
  Settings,
  SettingsUpdate,
} from "@salgaapp/shared";

type Db = Pick<PrismaClient, "configuracaoNutricionista">;

export type Formula = "mifflin" | "harris_benedict";

const settingsSelect = {
  formulaPadrao: true,
  fatoresAtividade: true,
  timezone: true,
  valorConsultaBase: true,
  valorRetornoBase: true,
  valorRetornoUsaBase: true,
  horaInicioExpediente: true,
  horaFimExpediente: true,
  diasAtendimento: true,
  duracaoConsultaPadraoMin: true,
  intervaloEntreConsultasMin: true,
  formasPagamento: true,
  primeiroDiaSemana: true,
  lembretes: true,
  intervaloRetornoPadraoDias: true,
  avisoCancelamentoHoras: true,
  antecedenciaMarcacaoPacienteHoras: true,
  horizonteMarcacaoPacienteDias: true,
} as const;

type SettingsRow = Prisma.ConfiguracaoNutricionistaGetPayload<{
  select: typeof settingsSelect;
}>;

const JSON_FIELDS = [
  "fatoresAtividade",
  "diasAtendimento",
  "formasPagamento",
  "lembretes",
] as const;

/** Completa com os padrões o que o banco não tem (linhas antigas / JSON parcial). */
function toSettings(row: SettingsRow): Settings {
  const fatores = row.fatoresAtividade as Record<string, number> | null;
  const dias = row.diasAtendimento as number[] | null;
  const formas = row.formasPagamento as string[] | null;
  // O JSON do banco pode conter qualquer string; só aceita valores do enum.
  const formasPagamento = (
    formas ?? DEFAULT_SETTINGS.formasPagamento
  ).filter(
    (forma): forma is Settings["formasPagamento"][number] =>
      formaPagamentoSchema.safeParse(forma).success,
  );
  const lembretes = row.lembretes as Settings["lembretes"] | null;
  return {
    ...DEFAULT_SETTINGS,
    formulaPadrao: row.formulaPadrao,
    fatoresAtividade: {
      ...DEFAULT_SETTINGS.fatoresAtividade,
      ...(fatores ?? {}),
    },
    timezone: row.timezone,
    valorConsultaBase:
      row.valorConsultaBase === null ? null : row.valorConsultaBase.toNumber(),
    valorRetornoBase:
      row.valorRetornoBase === null ? null : row.valorRetornoBase.toNumber(),
    valorRetornoUsaBase: row.valorRetornoUsaBase,
    horaInicioExpediente: row.horaInicioExpediente,
    horaFimExpediente: row.horaFimExpediente,
    diasAtendimento: dias ?? DEFAULT_SETTINGS.diasAtendimento,
    duracaoConsultaPadraoMin: row.duracaoConsultaPadraoMin,
    intervaloEntreConsultasMin: row.intervaloEntreConsultasMin,
    formasPagamento,
    primeiroDiaSemana: row
      .primeiroDiaSemana as Settings["primeiroDiaSemana"],
    lembretes: {
      consulta: {
        ...DEFAULT_SETTINGS.lembretes.consulta,
        ...(lembretes?.consulta ?? {}),
      },
      retorno: {
        ...DEFAULT_SETTINGS.lembretes.retorno,
        ...(lembretes?.retorno ?? {}),
      },
      fechamentoMes: {
        ...DEFAULT_SETTINGS.lembretes.fechamentoMes,
        ...(lembretes?.fechamentoMes ?? {}),
      },
    },
    intervaloRetornoPadraoDias: row.intervaloRetornoPadraoDias,
    avisoCancelamentoHoras: row.avisoCancelamentoHoras,
    antecedenciaMarcacaoPacienteHoras:
      row.antecedenciaMarcacaoPacienteHoras,
    horizonteMarcacaoPacienteDias: row.horizonteMarcacaoPacienteDias,
  };
}

export type SettingsRepository = ReturnType<typeof createNutritionistSettingsRepository>;

export function createNutritionistSettingsRepository(
  db: Db
) {
  return {
    findNutritionistSettings: async (nutritionistId: string) => {
      const settings = await db.configuracaoNutricionista.findUnique({
        where: { nutricionistaId: nutritionistId },
        select: settingsSelect,
      });

      if (!settings) return null;

      return {
        formulaPadrao: settings.formulaPadrao,
        fatoresAtividade:
          settings.fatoresAtividade as Record<string, number>,
        timezone: settings.timezone
      };
    },

    findSettings: async (nutritionistId: string) => {
      const settings = await db.configuracaoNutricionista.findUnique({
        where: { nutricionistaId: nutritionistId },
        select: settingsSelect,
      });

      if (!settings) return null;

      return toSettings(settings);
    },

    updateSettings: async (nutritionistId: string, data: SettingsUpdate) => {
      const updateData = Object.fromEntries(
        Object.entries(data).map(([key, value]) => [
          key,
          (JSON_FIELDS as readonly string[]).includes(key) && value !== undefined
            ? (value as Prisma.InputJsonValue)
            : value,
        ]),
      ) as Prisma.ConfiguracaoNutricionistaUpdateInput;

      const settings = await db.configuracaoNutricionista.update({
        where: { nutricionistaId: nutritionistId },
        data: updateData,
        select: settingsSelect,
      });

      return toSettings(settings);
    },
  };
}
