import { z } from "zod";
import { PREFIXOS_NOME } from "./constants.js";

/** Prefixo de tratamento do nome: "dr"/"dra", ou null para nenhum. */
export const prefixoNomeSchema = z.enum(PREFIXOS_NOME).nullable();

export const nutritionistCreateSchema = z.object({
  email: z.string().email("Informe um email válido."),
  nome: z.string().trim().min(1, "Informe o nome.").max(120),
  senhaHash: z.string(),
  crn: z.string().trim().optional(),
});

/**
 * Atualização de perfil (PATCH /me): nome, prefixo (Dr./Dra./nenhum) e CRN. E-mail e senha têm
 * fluxos próprios — a troca de e-mail não existe (decisão de produto) e a
 * senha muda por POST /me/password com a senha atual. Aceitar `email` ou
 * `senhaHash` aqui seria uma brecha (troca de identidade / hash cru).
 */
export const nutritionistUpdateSchema = z
  .object({
    nome: z.string().trim().min(1, "Informe o nome.").max(120),
    prefixoNome: prefixoNomeSchema,
    crn: z.string().trim().max(60).nullable().optional(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo para atualizar.",
  });
