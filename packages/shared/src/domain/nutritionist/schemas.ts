import { z } from "zod";
import { PREFIXOS_NOME, UFS } from "./constants.js";
import { cpfValido, somenteDigitosCadastro } from "./helpers.js";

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

/**
 * CPF do cadastro: aceita com ou sem máscara, valida os dígitos
 * verificadores e normaliza para só dígitos (é assim que ele é
 * guardado e enviado ao Asaas como `cpfCnpj`). Null limpa o campo —
 * mas sem CPF não dá para assinar (o checkout recusa com mensagem
 * apontando para Configurações > Conta).
 */
export const cpfSchema = z
  .string()
  .trim()
  .transform((valor) => somenteDigitosCadastro(valor))
  .refine((digitos) => cpfValido(digitos), "Informe um CPF válido.");

/** CEP do endereço: com ou sem máscara, guardado só com dígitos. */
export const cepSchema = z
  .string()
  .trim()
  .transform((valor) => somenteDigitosCadastro(valor))
  .refine((digitos) => digitos.length === 8, "Informe um CEP válido.");

/** Telefone (celular ou fixo, com DDD): guardado só com dígitos. */
export const telefoneCadastroSchema = z
  .string()
  .trim()
  .transform((valor) => somenteDigitosCadastro(valor))
  .refine(
    (digitos) => digitos.length === 10 || digitos.length === 11,
    "Informe um telefone válido, com DDD.",
  );

/**
 * Ano de nascimento: só o ano, como pedido — o Asaas não exige data de
 * nascimento do cliente, então pedir a data completa seria coletar
 * mais do que o necessário. O ano basta como dado básico de cadastro
 * (conferência de identidade e LGPD) sem virar data sensível completa.
 */
export const anoNascimentoSchema = z
  .number()
  .int("Informe o ano de nascimento.")
  .min(1900, "Informe um ano de nascimento válido.")
  .refine(
    (ano) => ano <= new Date().getFullYear(),
    "Informe um ano de nascimento válido.",
  );

/** UF do endereço: sigla maiúscula de uma das 27 unidades federativas. */
export const ufSchema = z
  .string()
  .trim()
  .transform((valor) => valor.toUpperCase())
  .refine(
    (valor): valor is (typeof UFS)[number] =>
      (UFS as readonly string[]).includes(valor),
    "Informe uma UF válida.",
  );

const textoCadastroSchema = (max: number) =>
  z.string().trim().min(1).max(max);

/**
 * Dados de cadastro do nutricionista (Configurações > Conta, bloco
 * "Dados de cadastro"): CPF, ano de nascimento, telefone e endereço.
 * Todos opcionais no cadastro geral — só o CPF é exigido, e só na hora
 * de assinar, porque o Asaas exige `cpfCnpj` para criar o cliente da
 * cobrança. Telefone e endereço vão junto para o cliente do Asaas
 * quando preenchidos (cobrança e nota). Ficam FORA do `User`/GET /me:
 * CPF não precisa circular em toda tela nem na auth-store do web, e o
 * modo persona não lê nem altera estes dados (rotas /me/cadastro
 * bloqueadas em persona).
 */
export const cadastroNutricionistaSchema = z.object({
  cpf: z.string().nullable(),
  anoNascimento: z.number().int().nullable(),
  telefone: z.string().nullable(),
  enderecoCep: z.string().nullable(),
  enderecoRua: z.string().nullable(),
  enderecoNumero: z.string().nullable(),
  enderecoComplemento: z.string().nullable(),
  enderecoBairro: z.string().nullable(),
  enderecoCidade: z.string().nullable(),
  enderecoUf: z.string().nullable(),
});

/** Resposta de GET/PATCH /me/cadastro. */
export const cadastroResponseSchema = z.object({
  cadastro: cadastroNutricionistaSchema,
});

/**
 * Atualização dos dados de cadastro (PATCH /me/cadastro): parcial, e
 * null limpa o campo. CPF/CEP/telefone chegam com ou sem máscara e
 * são normalizados para só dígitos pelos schemas acima.
 */
export const cadastroUpdateSchema = z
  .object({
    cpf: cpfSchema.nullable().optional(),
    anoNascimento: anoNascimentoSchema.nullable().optional(),
    telefone: telefoneCadastroSchema.nullable().optional(),
    enderecoCep: cepSchema.nullable().optional(),
    enderecoRua: textoCadastroSchema(160).nullable().optional(),
    enderecoNumero: textoCadastroSchema(20).nullable().optional(),
    enderecoComplemento: textoCadastroSchema(80).nullable().optional(),
    enderecoBairro: textoCadastroSchema(80).nullable().optional(),
    enderecoCidade: textoCadastroSchema(80).nullable().optional(),
    enderecoUf: ufSchema.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo para atualizar.",
  });
