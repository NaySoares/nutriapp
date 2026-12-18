// Papéis de quem usa o sistema. O papel vive no banco (coluna `papel` da
// tabela `nutricionistas`, enum PapelNutricionista); na API e no web ele
// circula como `role` (ver `User` em types.ts). Só ADMINISTRADOR acessa
// as rotas /admin/* e a tela de auditoria.
export const PAPEL_NUTRICIONISTA = "NUTRICIONISTA" as const;
export const PAPEL_ADMINISTRADOR = "ADMINISTRADOR" as const;

export const PAPEIS = [PAPEL_NUTRICIONISTA, PAPEL_ADMINISTRADOR] as const;

export type Papel = (typeof PAPEIS)[number];

// Prefixo de tratamento exibido antes do nome (Configurações > Conta):
// "dr" vira "Dr." e "dra" vira "Dra."; null é "Nenhum". Guardado
// separado do nome (coluna `prefixo_nome`, enum PrefixoNome) para a
// pessoa não precisar escrever no nome — e quem já escreveu "Dr."/"Dra."
// no nome não ganha o prefixo duplicado (ver `nomeComPrefixo`). Não há
// cadastro de sexo do nutricionista: a escolha é da pessoa.
export const PREFIXO_DR = "dr" as const;
export const PREFIXO_DRA = "dra" as const;

export const PREFIXOS_NOME = [PREFIXO_DR, PREFIXO_DRA] as const;

export type PrefixoNome = (typeof PREFIXOS_NOME)[number];

export const PREFIXO_NOME_LABELS: Record<PrefixoNome, string> = {
  dr: "Dr.",
  dra: "Dra.",
};

// UFs do endereço de cadastro (Configurações > Conta), na ordem em que
// a tela mostra no seletor. Guardadas como sigla maiúscula de 2 letras.
export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
] as const;

export type Uf = (typeof UFS)[number];
