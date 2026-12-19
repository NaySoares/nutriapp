import { z } from "zod";
import { CATEGORIA_REFEICAO } from "../plan-meal/constants.js";

/**
 * Início e plano alimentar do paciente no aplicativo (pacote 4 — ver
 * docs/decisoes.md): resumo do dia, plano atual com medidas caseiras e
 * substituições, lista de compras marcável e planos anteriores em
 * leitura.
 *
 * A visão do paciente segue o PDF do paciente (decisão de 2026-12-15):
 * alimento, medida caseira + gramas, refeições e observações — sem
 * macros, kcal, meta energética nem dado técnico. Por isso nenhum
 * schema daqui carrega nutriente: o que não está no contrato não vaza
 * para o aplicativo nem por engano de montagem na API.
 *
 * Plano atual = o plano mais recentemente atualizado do paciente
 * (`atualizadoEm` desc), a mesma regra do "plano vigente" da ficha na
 * web — não há marca de "atual" gravada. Os demais são os anteriores,
 * em leitura.
 */

export const categoriaRefeicaoPacienteSchema = z.enum(CATEGORIA_REFEICAO);
export type CategoriaRefeicaoPaciente = z.infer<
  typeof categoriaRefeicaoPacienteSchema
>;

export const CATEGORIA_REFEICAO_LABELS: Record<
  CategoriaRefeicaoPaciente,
  string
> = {
  cafe_da_manha: "Café da manhã",
  lanche: "Lanche",
  almoco: "Almoço",
  jantar: "Jantar",
  ceia: "Ceia",
  outro: "Outro",
};

/**
 * Porção como o paciente lê: gramas sempre; medida caseira quando a
 * nutricionista prescreveu nela ("2 × colher de sopa cheia (30 g)").
 * Sem medida, só gramas — nunca uma medida inventada.
 */
export const porcaoPacienteSchema = z.object({
  gramas: z.number().finite().positive(),
  medidaDescricao: z.string().nullable(),
  quantidadeMedida: z.number().finite().positive().nullable(),
});
export type PorcaoPaciente = z.infer<typeof porcaoPacienteSchema>;

/** Alimento simples da composição de uma receita do plano. */
export const alimentoComposicaoPacienteSchema = z.object({
  nome: z.string().min(1),
  porcao: porcaoPacienteSchema,
});
export type AlimentoComposicaoPaciente = z.infer<
  typeof alimentoComposicaoPacienteSchema
>;

/**
 * Item de uma refeição do plano na visão do paciente.
 *
 * - `composicao`: quando o item é uma receita cadastrada que entrou no
 *   plano ("anotações da refeição" na ficha), os alimentos dela; null
 *   nos itens comuns e nas receitas preparadas sem alimentos lançados
 *   (não se inventa composição).
 * - `substitutos`: as trocas que a nutricionista deixou para este
 *   alimento, cada uma com a própria porção. Substituto é alternativa:
 *   não soma na lista de compras.
 */
export const itemPlanoPacienteSchema = z.object({
  nome: z.string().min(1),
  porcao: porcaoPacienteSchema,
  composicao: z.array(alimentoComposicaoPacienteSchema).nullable(),
  substitutos: z.array(alimentoComposicaoPacienteSchema),
});
export type ItemPlanoPaciente = z.infer<typeof itemPlanoPacienteSchema>;

export const refeicaoPlanoPacienteSchema = z.object({
  id: z.string().uuid(),
  nome: z.string().min(1),
  descricao: z.string().nullable(),
  categoria: categoriaRefeicaoPacienteSchema,
  /** Horário sugerido "HH:mm"; null quando a nutricionista não definiu. */
  horario: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
  itens: z.array(itemPlanoPacienteSchema),
});
export type RefeicaoPlanoPaciente = z.infer<
  typeof refeicaoPlanoPacienteSchema
>;

/** Plano completo na visão do paciente (atual ou anterior, em leitura). */
export const planoPacienteAppSchema = z.object({
  id: z.string().uuid(),
  nome: z.string().min(1),
  /** Observações da nutricionista para o paciente; null sem observações. */
  descricao: z.string().nullable(),
  objetivo: z.string().nullable(),
  atualizadoEm: z.string().datetime({ offset: true }),
  refeicoes: z.array(refeicaoPlanoPacienteSchema),
});
export type PlanoPacienteApp = z.infer<typeof planoPacienteAppSchema>;

/** Resumo de um plano para listas (anteriores e cartão do início). */
export const planoPacienteAppResumoSchema = z.object({
  id: z.string().uuid(),
  nome: z.string().min(1),
  objetivo: z.string().nullable(),
  atualizadoEm: z.string().datetime({ offset: true }),
  totalRefeicoes: z.number().int().nonnegative(),
});
export type PlanoPacienteAppResumo = z.infer<
  typeof planoPacienteAppResumoSchema
>;

/**
 * `GET /paciente/plano`: o plano atual completo (null quando a
 * nutricionista ainda não montou nenhum) e os anteriores resumidos,
 * do mais recente para o mais antigo.
 */
export const pacientePlanoResponseSchema = z.object({
  plano: planoPacienteAppSchema.nullable(),
  anteriores: z.array(planoPacienteAppResumoSchema),
});
export type PacientePlanoResponse = z.infer<
  typeof pacientePlanoResponseSchema
>;

/** `GET /paciente/planos/:id`: um plano do próprio paciente, em leitura. */
export const pacientePlanoDetalheResponseSchema = z.object({
  plano: planoPacienteAppSchema,
});
export type PacientePlanoDetalheResponse = z.infer<
  typeof pacientePlanoDetalheResponseSchema
>;

/**
 * Item da lista de compras derivada do plano atual: o alimento somado
 * de todas as refeições do dia (`gramasPorDia`), com onde ele aparece
 * (`ocorrencias`, para o paciente conferir a origem) e a marcação dele
 * (`marcado`, persistida por paciente + plano).
 */
export const itemListaComprasPacienteSchema = z.object({
  /** Identidade estável do item dentro do plano (ver listaCompras.ts). */
  chave: z.string().min(1).max(320),
  nome: z.string().min(1),
  gramasPorDia: z.number().finite().positive(),
  ocorrencias: z.array(
    z.object({
      refeicaoNome: z.string().min(1),
      porcao: porcaoPacienteSchema,
    }),
  ),
  marcado: z.boolean(),
});
export type ItemListaComprasPaciente = z.infer<
  typeof itemListaComprasPacienteSchema
>;

/**
 * `GET /paciente/plano/lista-compras`: sem plano atual, `planoId` null
 * e lista vazia — estado vazio guiado no aplicativo, nunca erro.
 */
export const pacienteListaComprasResponseSchema = z.object({
  planoId: z.string().uuid().nullable(),
  planoNome: z.string().nullable(),
  itens: z.array(itemListaComprasPacienteSchema),
  totalMarcados: z.number().int().nonnegative(),
});
export type PacienteListaComprasResponse = z.infer<
  typeof pacienteListaComprasResponseSchema
>;

/** Marcar/desmarcar um item (`POST /paciente/plano/lista-compras/marcacao`). */
export const pacienteListaComprasMarcacaoInputSchema = z.object({
  chave: z.string().trim().min(1).max(320),
  marcado: z.boolean(),
});
export type PacienteListaComprasMarcacaoInput = z.infer<
  typeof pacienteListaComprasMarcacaoInputSchema
>;

export const pacienteListaComprasMarcacaoResponseSchema = z.object({
  chave: z.string().min(1),
  marcado: z.boolean(),
  totalMarcados: z.number().int().nonnegative(),
});
export type PacienteListaComprasMarcacaoResponse = z.infer<
  typeof pacienteListaComprasMarcacaoResponseSchema
>;

/** Refeição do plano atual no resumo do dia (sem itens: é o relance). */
export const refeicaoResumoDiaPacienteSchema = z.object({
  id: z.string().uuid(),
  nome: z.string().min(1),
  categoria: categoriaRefeicaoPacienteSchema,
  horario: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable(),
});
export type RefeicaoResumoDiaPaciente = z.infer<
  typeof refeicaoResumoDiaPacienteSchema
>;

/**
 * Próxima consulta já marcada (hoje ainda por vir ou futura), só o que
 * o paciente precisa para se organizar. Marcar/remarcar é do pacote de
 * consultas; aqui é leitura — e continua visível com o atendimento
 * pausado, como as consultas já marcadas.
 */
export const proximaConsultaPacienteSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  status: z.enum(["confirmada", "aguardando_confirmacao"]),
  tipoConsulta: z.string().min(1),
  atendimento: z.string().min(1),
  local: z.string().min(1),
});
export type ProximaConsultaPaciente = z.infer<
  typeof proximaConsultaPacienteSchema
>;

/**
 * `GET /paciente/inicio`: o resumo do dia que ESTE pacote entrega —
 * plano atual, refeições de hoje segundo o plano, próxima refeição
 * pelo horário e próxima consulta já marcada.
 *
 * Diário e metas vêm dos pacotes seguintes (diário → metas → início) e
 * NÃO são fingidos aqui: o aplicativo os consome de forma resiliente
 * dos endpoints deles (ver schemas tolerantes abaixo e
 * apps/mobile/src/resumoOpcional.ts); enquanto não existem, o cartão
 * correspondente convida sem mostrar número inventado.
 *
 * `data`/`horaLocal` são o "hoje/agora" no fuso das Configurações da
 * nutricionista vinculada (mesmo padrão do restante do sistema).
 */
export const pacienteInicioResponseSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  horaLocal: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  planoAtual: planoPacienteAppResumoSchema.nullable(),
  refeicoesHoje: z.array(refeicaoResumoDiaPacienteSchema),
  /** Primeira refeição com horário ainda por vir hoje; null sem horário/restante. */
  proximaRefeicao: refeicaoResumoDiaPacienteSchema.nullable(),
  proximaConsulta: proximaConsultaPacienteSchema.nullable(),
});
export type PacienteInicioResponse = z.infer<
  typeof pacienteInicioResponseSchema
>;

/**
 * Contratos MÍNIMOS e tolerantes do resumo do diário e das metas, para
 * o início consumir quando os pacotes de diário e de metas entrarem
 * (ordem de integração: diário → metas → início).
 *
 * São de propósito pequenos e o aplicativo trata qualquer ausência —
 * rota inexistente (404), falha de rede ou resposta fora deste formato
 * — como "indisponível", sem mostrar zero nem progresso inventado.
 * Campos extras na resposta são ignorados. Se o pacote do diário ou o
 * de metas fechar outro formato, a integração ajusta ESTES schemas e o
 * adaptador do aplicativo num lugar só (declarado em docs/decisoes.md).
 */
export const resumoDiarioPacienteSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  refeicoesRegistradas: z.number().int().nonnegative(),
  /** Energia registrada no dia; null/ausente quando o diário não soma. */
  energiaKcal: z.number().finite().nonnegative().nullable().optional(),
});
export type ResumoDiarioPaciente = z.infer<typeof resumoDiarioPacienteSchema>;

export const resumoMetasPacienteSchema = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  total: z.number().int().nonnegative(),
  concluidas: z.number().int().nonnegative(),
  itens: z
    .array(
      z.object({
        titulo: z.string().min(1),
        concluida: z.boolean(),
      }),
    )
    .optional(),
});
export type ResumoMetasPaciente = z.infer<typeof resumoMetasPacienteSchema>;
