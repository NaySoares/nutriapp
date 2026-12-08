// Papéis de quem usa o sistema. O papel vive no banco (coluna `papel` da
// tabela `nutricionistas`, enum PapelNutricionista); na API e no web ele
// circula como `role` (ver `User` em types.ts). Só ADMINISTRADOR acessa
// as rotas /admin/* e a tela de auditoria.
export const PAPEL_NUTRICIONISTA = "NUTRICIONISTA" as const;
export const PAPEL_ADMINISTRADOR = "ADMINISTRADOR" as const;

export const PAPEIS = [PAPEL_NUTRICIONISTA, PAPEL_ADMINISTRADOR] as const;

export type Papel = (typeof PAPEIS)[number];
