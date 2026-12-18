
import { DEFAULT_ACTIVITY_FACTORS, type CadastroNutricionista, type CadastroUpdate, type NutritionistCreate, type NutritionistUpdate } from "@salgaapp/shared";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "nutricionista">;

/** Linha de usuário para a área de admin (sem senha nem dados sensíveis). */
const adminUserSelect = {
  id: true,
  nome: true,
  prefixoNome: true,
  email: true,
  crn: true,
  papel: true,
  bloqueadoEm: true,
  bloqueioMotivo: true,
  deveTrocarSenhaEm: true,
  deletadoEm: true,
  apagadoDefinitivamenteEm: true,
  ultimoLoginEm: true,
  restauradaEm: true,
  criadoEm: true,
  atualizadoEm: true,
  assinatura: {
    select: {
      planoId: true,
      status: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
      cancelamentoMotivo: true,
      trialInicioEm: true,
      trialFimEm: true,
      atualizadoEm: true,
      // Cobrança vencida mais antiga: data do atraso para a
      // tolerância de 7 dias do bloqueio sem pagar.
      cobrancas: {
        where: { status: "vencida" },
        orderBy: { vencimento: "asc" },
        take: 1,
        select: { vencimento: true },
      },
    },
  },
} as const;

type AdminUserRowDb = Prisma.NutricionistaGetPayload<{
  select: typeof adminUserSelect;
}>;

export type AdminUserRow = {
  id: string;
  nome: string;
  /** Prefixo de exibição ("dr"/"dra"); null = nenhum. Busca e ordenação seguem pelo nome puro. */
  prefixoNome: "dr" | "dra" | null;
  email: string;
  crn: string | null;
  papel: "NUTRICIONISTA" | "ADMINISTRADOR";
  /** Bloqueio aplicado por um administrador (null quando não bloqueado). */
  bloqueadoEm: Date | null;
  bloqueioMotivo: string | null;
  /** Reset de senha pelo admin pendente de troca (null quando não há). */
  deveTrocarSenhaEm: Date | null;
  /** Conta deletada pelo usuário (soft-delete; null = conta ativa). */
  deletadoEm: Date | null;
  /**
   * Conta apagada de verdade pela retenção (lápide anonimizada;
   * null = ainda não). Opcional no tipo para os fixtures antigos;
   * o repositório sempre preenche.
   */
  apagadoDefinitivamenteEm?: Date | null;
  /** Último login com sucesso (null = nenhum registrado ainda). */
  ultimoLoginEm: Date | null;
  /** Conta restaurada/reiniciada após exclusão (null = nunca). */
  restauradaEm: Date | null;
  criadoEm: Date;
  atualizadoEm: Date;
  assinatura: {
    planoId: string;
    status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
    currentPeriodEnd: Date | null;
    /** Renovação cancelada (vale até o fim do período pago). */
    cancelAtPeriodEnd: boolean;
    /** Motivo do cancelamento feito por um administrador. */
    cancelamentoMotivo: string | null;
    /** Início/fim do teste gratuito (só quando status = teste). */
    trialInicioEm: Date | null;
    trialFimEm: Date | null;
    /** Última atualização da linha (reserva para datar o atraso). */
    atualizadoEm?: Date | null;
    /** Vencimento da cobrança vencida mais antiga, quando registrada. */
    cobrancaVencidaEm?: Date | null;
  } | null;
};

export type AdminUserFilters = {
  busca?: string;
  papel?: "NUTRICIONISTA" | "ADMINISTRADOR";
  statusPagamento?:
    | "sem_plano"
    | "ativa"
    | "inadimplente"
    | "cancelada"
    | "teste"
    | "vip";
};

function adminWhere(filters: AdminUserFilters): Prisma.NutricionistaWhereInput {
  // Contas deletadas têm lista própria no admin (contas apagadas) e
  // não entram na listagem de usuários.
  const where: Prisma.NutricionistaWhereInput = { deletadoEm: null };
  if (filters.busca) {
    where.OR = [
      { nome: { contains: filters.busca, mode: "insensitive" } },
      { email: { contains: filters.busca, mode: "insensitive" } },
    ];
  }
  if (filters.papel) where.papel = filters.papel;
  if (filters.statusPagamento === "sem_plano") {
    where.assinatura = { is: null };
  } else if (filters.statusPagamento) {
    where.assinatura = { is: { status: filters.statusPagamento } };
  }
  return where;
}

function toAdminUserRow(row: AdminUserRowDb): AdminUserRow {
  return {
    id: row.id,
    nome: row.nome,
    prefixoNome: row.prefixoNome,
    email: row.email,
    crn: row.crn,
    papel: row.papel,
    bloqueadoEm: row.bloqueadoEm,
    bloqueioMotivo: row.bloqueioMotivo,
    deveTrocarSenhaEm: row.deveTrocarSenhaEm,
    deletadoEm: row.deletadoEm,
    apagadoDefinitivamenteEm: row.apagadoDefinitivamenteEm,
    ultimoLoginEm: row.ultimoLoginEm,
    restauradaEm: row.restauradaEm,
    criadoEm: row.criadoEm,
    atualizadoEm: row.atualizadoEm,
    assinatura: row.assinatura
      ? {
          planoId: row.assinatura.planoId,
          status: row.assinatura.status,
          currentPeriodEnd: row.assinatura.currentPeriodEnd,
          cancelAtPeriodEnd: row.assinatura.cancelAtPeriodEnd,
          cancelamentoMotivo: row.assinatura.cancelamentoMotivo,
          trialInicioEm: row.assinatura.trialInicioEm,
          trialFimEm: row.assinatura.trialFimEm,
          atualizadoEm: row.assinatura.atualizadoEm,
          cobrancaVencidaEm: row.assinatura.cobrancas?.[0]?.vencimento ?? null,
        }
      : null,
  };
}

const profileSelect = {
  id: true,
  email: true,
  nome: true,
  prefixoNome: true,
  crn: true,
  logoPath: true,
  papel: true,
  // Conta deletada/restaurada: a persona e a troca de e-mail recusam
  // conta deletada; o `toUser` do perfil não expõe estes campos.
  deletadoEm: true,
  restauradaEm: true,
} as const;

/** Dados de cadastro (CPF, nascimento, telefone, endereço): select
 * próprio, fora do perfil — CPF não circula no GET /me, no admin nem
 * em persona; só o dono lê/altera, nas rotas /me/cadastro. */
const cadastroSelect = {
  cpf: true,
  anoNascimento: true,
  telefone: true,
  enderecoCep: true,
  enderecoRua: true,
  enderecoNumero: true,
  enderecoComplemento: true,
  enderecoBairro: true,
  enderecoCidade: true,
  enderecoUf: true,
} as const;

const createSelect = {
  id: true,
  nome: true,
  email: true,
} as const

export type NutritionistRepository = ReturnType<typeof createNutritionistRepository>;

export function createNutritionistRepository(db: Db) {
  return {
    async create(data: NutritionistCreate) {
      const row = db.nutricionista.create({
        data: {
          nome: data.nome,
          email: data.email,
          senhaHash: data.senhaHash,
          crn: data.crn,
          configuracaoNutricionista: {
            create: {
              timezone: "America/Sao_Paulo",
              formulaPadrao: "mifflin",
              fatoresAtividade: DEFAULT_ACTIVITY_FACTORS,
            },
          },
        },
        select: createSelect,
      })

      return row;
    },

    // Login: além das credenciais, o bloqueio e o status da assinatura
    // decidem o que o login devolve (ver docs/decisoes.md).
    findNutritionistByEmail: async (email: string) =>
      db.nutricionista.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          nome: true,
          prefixoNome: true,
          senhaHash: true,
          papel: true,
          bloqueadoEm: true,
          bloqueioMotivo: true,
          deveTrocarSenhaEm: true,
          emailVerificadoEm: true,
          deletadoEm: true,
          restauradaEm: true,
          assinatura: {
            select: {
              status: true,
              currentPeriodEnd: true,
              trialFimEm: true,
              cancelAtPeriodEnd: true,
              atualizadoEm: true,
              cobrancas: {
                where: { status: "vencida" },
                orderBy: { vencimento: "asc" },
                take: 1,
                select: { vencimento: true },
              },
            },
          },
        },
      }),

    /** Hash da senha (só para verificação na troca de senha; nunca vai para a API). */
    findSenhaHash: async (id: string) =>
      db.nutricionista.findUnique({
        where: { id },
        select: { id: true, senhaHash: true },
      }),

    updatePassword: async (id: string, senhaHash: string) =>
      db.nutricionista.update({
        where: { id },
        data: { senhaHash },
        // Só o id: a linha inteira traria senhaHash e CPF à toa.
        select: { id: true },
      }),

    /** Troca de e-mail confirmada (PR 2 — B7): só chamada depois de o token ser confirmado no endereço novo. */
    updateEmail: async (id: string, email: string) =>
      db.nutricionista.update({
        where: { id },
        data: { email },
        select: profileSelect,
      }),

    /**
     * Reset de senha pelo admin (ver docs/decisoes.md): grava o hash da
     * senha padrão e marca a troca obrigatória no próximo login, numa
     * só escrita — nunca um sem o outro.
     */
    resetPasswordToDefault: async (
      id: string,
      senhaHash: string
    ): Promise<AdminUserRow> => {
      const row = await db.nutricionista.update({
        where: { id },
        data: { senhaHash, deveTrocarSenhaEm: new Date() },
        select: adminUserSelect,
      });
      return toAdminUserRow(row);
    },

    /** Limpa a troca obrigatória (troca de senha bem-sucedida ou redefinição por token). */
    clearDeveTrocarSenha: async (id: string) =>
      db.nutricionista.update({
        where: { id },
        data: { deveTrocarSenhaEm: null },
        select: { id: true },
      }),

    /** Marca o e-mail como verificado (confirmação do link de verificação). */
    markEmailVerified: async (id: string) =>
      db.nutricionista.update({
        where: { id },
        data: { emailVerificadoEm: new Date() },
        select: { id: true },
      }),

    findProfile: async (id: string) =>
      db.nutricionista.findUnique({
        where: { id },
        select: profileSelect,
      }),

    updateProfile: async (id: string, data: NutritionistUpdate) => {
      const row = db.nutricionista.update({
        where: { id },
        data,
        select: profileSelect,
      })

      return row;
    },

    /** Dados de cadastro do próprio nutricionista (null se não existe). */
    findCadastro: async (
      id: string
    ): Promise<CadastroNutricionista | null> =>
      db.nutricionista.findUnique({
        where: { id },
        select: cadastroSelect,
      }),

    /** Atualiza os dados de cadastro (parcial; null limpa o campo). */
    updateCadastro: async (
      id: string,
      data: CadastroUpdate
    ): Promise<CadastroNutricionista> =>
      db.nutricionista.update({
        where: { id },
        data,
        select: cadastroSelect,
      }),

    /** Grava a chave da logo no S3 (null remove a logo). */
    updateLogoPath: async (id: string, logoPath: string | null) =>
      db.nutricionista.update({
        where: { id },
        data: { logoPath },
        select: profileSelect,
      }),

    /** Usuários para a área de admin, com a assinatura (paginado). */
    listAllWithSubscription: async (
      filters: AdminUserFilters,
      skip: number,
      take: number
    ): Promise<AdminUserRow[]> => {
      const rows = await db.nutricionista.findMany({
        where: adminWhere(filters),
        select: adminUserSelect,
        orderBy: { criadoEm: "desc" },
        skip,
        take,
      });
      return rows.map(toAdminUserRow);
    },

    countAllWithSubscription: async (filters: AdminUserFilters) =>
      db.nutricionista.count({ where: adminWhere(filters) }),

    /**
     * Todos os usuários com assinatura (agregação das métricas de
     * admin, notificações e broadcast). Contas deletadas ficam fora:
     * não recebem aviso nem contam como usuários ativos.
     */
    findAllWithSubscription: async (): Promise<AdminUserRow[]> => {
      const rows = await db.nutricionista.findMany({
        where: { deletadoEm: null },
        select: adminUserSelect,
        orderBy: { criadoEm: "desc" },
      });
      return rows.map(toAdminUserRow);
    },

    /** Um usuário com assinatura (null quando não existe). */
    findWithSubscription: async (id: string): Promise<AdminUserRow | null> => {
      const row = await db.nutricionista.findUnique({
        where: { id },
        select: adminUserSelect,
      });
      return row ? toAdminUserRow(row) : null;
    },

    /** Nutricionistas ativos (papel NUTRICIONISTA e sem bloqueio) para
     * broadcast de e-mail: só id, nome e e-mail. */
    findAtivos: async (): Promise<
      { id: string; nome: string; email: string }[]
    > => {
      return db.nutricionista.findMany({
        where: { papel: "NUTRICIONISTA", bloqueadoEm: null, deletadoEm: null },
        select: { id: true, nome: true, email: true },
        orderBy: { nome: "asc" },
      });
    },

    /** Registra o login com sucesso (lista de contas inativas). */
    registrarUltimoLogin: async (id: string) =>
      db.nutricionista.update({
        where: { id },
        data: { ultimoLoginEm: new Date() },
        select: { id: true },
      }),

    /**
     * Contas apagadas para o admin, da exclusão mais recente para a
     * mais antiga: só as ainda restauráveis (dentro do ano da
     * retenção). A lápide anonimizada sai da lista — não há mais
     * pessoa para conferir, só o placeholder.
     */
    listContasApagadas: async (): Promise<AdminUserRow[]> => {
      const rows = await db.nutricionista.findMany({
        where: {
          deletadoEm: { not: null },
          apagadoDefinitivamenteEm: null,
        },
        select: adminUserSelect,
        orderBy: { deletadoEm: "desc" },
      });
      return rows.map(toAdminUserRow);
    },

    /**
     * Contas inativas para o admin: nutricionistas (admin não entra)
     * sem login desde `limite` — pelo último login registrado ou,
     * sem ele (contas de antes da coluna), pela data de cadastro.
     * Contas apagadas ficam fora (têm lista própria).
     */
    listContasInativas: async (limite: Date): Promise<AdminUserRow[]> => {
      const rows = await db.nutricionista.findMany({
        where: {
          papel: "NUTRICIONISTA",
          deletadoEm: null,
          OR: [
            { ultimoLoginEm: { lte: limite } },
            { ultimoLoginEm: null, criadoEm: { lte: limite } },
          ],
        },
        select: adminUserSelect,
      });
      return rows.map(toAdminUserRow);
    },

    /** Quantos administradores existem (trava do último admin). */
    countAdmins: async () =>
      db.nutricionista.count({ where: { papel: "ADMINISTRADOR", deletadoEm: null } }),

    /** Altera o papel de um usuário (conceder/revogar administrador). */
    updatePapel: async (
      id: string,
      papel: "NUTRICIONISTA" | "ADMINISTRADOR"
    ): Promise<AdminUserRow> => {
      const row = await db.nutricionista.update({
        where: { id },
        data: { papel },
        select: adminUserSelect,
      });
      return toAdminUserRow(row);
    },

    /** Bloqueia um usuário: marca a data e o motivo do bloqueio. */
    bloquear: async (id: string, motivo: string): Promise<AdminUserRow> => {
      const row = await db.nutricionista.update({
        where: { id },
        data: { bloqueadoEm: new Date(), bloqueioMotivo: motivo },
        select: adminUserSelect,
      });
      return toAdminUserRow(row);
    },

    /** Desbloqueia um usuário: limpa a data e o motivo do bloqueio. */
    desbloquear: async (id: string): Promise<AdminUserRow> => {
      const row = await db.nutricionista.update({
        where: { id },
        data: { bloqueadoEm: null, bloqueioMotivo: null },
        select: adminUserSelect,
      });
      return toAdminUserRow(row);
    },
  };
}
