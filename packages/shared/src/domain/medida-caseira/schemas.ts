import { z } from "zod";
import {
  UTENSILIOS_MEDIDA_CASEIRA,
  UTENSILIO_OUTRA,
  montarDescricaoMedida,
} from "./constants.js";

const utensilioSchema = z.enum([
  ...UTENSILIOS_MEDIDA_CASEIRA,
  UTENSILIO_OUTRA,
]);

/**
 * Cadastro estruturado da medida caseira: utensílio da lista fixa (ou
 * "outra", texto livre que nasce só pessoal), qualificador opcional
 * curto ("cheia", "rasa", "média"...) e gramas livres. A descrição
 * gravada é montada no servidor com `montarDescricaoMedida` — o cliente
 * nunca manda a descrição pronta, para a lista fixa valer de verdade.
 */
const medidaCaseiraBaseSchema = z.object({
  utensilio: utensilioSchema,
  qualificador: z.string().trim().max(40).nullable().optional(),
  descricaoLivre: z.string().trim().max(120).nullable().optional(),
  gramas: z
    .number()
    .finite()
    .positive("Informe quantos gramas tem a medida.")
    .max(999999.99),
});

function validarDescricao(
  data: z.infer<typeof medidaCaseiraBaseSchema>,
  ctx: z.RefinementCtx,
) {
  if (data.utensilio === UTENSILIO_OUTRA && !data.descricaoLivre?.trim()) {
    ctx.addIssue({
      code: "custom",
      path: ["descricaoLivre"],
      message: "Descreva a medida (ex.: “escumadeira de servir”).",
    });
  }
  if (data.utensilio !== UTENSILIO_OUTRA && data.descricaoLivre?.trim()) {
    ctx.addIssue({
      code: "custom",
      path: ["descricaoLivre"],
      message:
        "Texto livre só na opção “outra”; nos utensílios da lista use o qualificador.",
    });
  }
  const descricao = montarDescricaoMedida(data);
  if (descricao && descricao.length > 255) {
    ctx.addIssue({
      code: "custom",
      path: ["qualificador"],
      message: "A descrição da medida ficou longa demais.",
    });
  }
}

export const medidaCaseiraCreateSchema =
  medidaCaseiraBaseSchema.superRefine(validarDescricao);

/** Edição troca o cadastro inteiro (utensílio, qualificador e gramas). */
export const medidaCaseiraUpdateSchema =
  medidaCaseiraBaseSchema.superRefine(validarDescricao);

/**
 * "Tornar padrão" (admin): promove copiando. `descricao` opcional
 * renomeia a cópia padrão — é assim que uma medida "outra" de texto
 * livre ganha um nome curado ao virar padrão do sistema.
 */
export const medidaCaseiraPromoverSchema = z.object({
  descricao: z.string().trim().min(1).max(255).nullable().optional(),
});

export const medidaCaseiraIdSchema = z.string().uuid();
