import type { PrismaClient } from "@prisma/client";
import { sessionCreatedAfter } from "../sessionPolicy.js";

type Db = Pick<
  PrismaClient,
  | "contaPaciente"
  | "sessaoPaciente"
  | "sessaoPacienteRefreshTokenAnterior"
  | "consentimentoPaciente"
  | "$transaction"
>;

/**
 * Conta do paciente no aplicativo (ver docs/decisoes.md): conta 1:1
 * com a ficha, sessões próprias (refresh com hash, rotação e reuso no
 * padrão web) e consentimento LGPD. O `include` padrão traz a ficha e
 * a nutricionista vinculada — é dele que saem nome do paciente,
 * arquivamento e bloqueio/exclusão da nutricionista, sem consulta
 * extra nos serviços.
 */
const contaInclude = {
  paciente: {
    select: {
      id: true,
      nome: true,
      email: true,
      contato: true,
      // Conta e direitos (pacote 11): dados pessoais da ficha que o
      // próprio paciente vê no aplicativo.
      telefone: true,
      dataNascimento: true,
      arquivadoEm: true,
      nutricionistaId: true,
      nutricionista: {
        select: {
          id: true,
          nome: true,
          prefixoNome: true,
          bloqueadoEm: true,
          deletadoEm: true,
          // Vínculo/permissões (pacote 3): o estado do atendimento do
          // paciente deriva da assinatura dela (ver
          // services/atendimentoPaciente.ts) — mesmo recorte que a
          // somente-leitura da web lê, incluindo a cobrança vencida
          // mais antiga para a carência de 7 dias do atraso.
          papel: true,
          restauradaEm: true,
          assinatura: {
            select: {
              status: true,
              currentPeriodEnd: true,
              trialFimEm: true,
              cancelAtPeriodEnd: true,
              atualizadoEm: true,
              cobrancas: {
                where: { status: "vencida" as const },
                orderBy: { vencimento: "asc" as const },
                take: 1,
                select: { vencimento: true },
              },
            },
          },
        },
      },
    },
  },
} as const;

export type ContaPacienteComVinculo = {
  id: string;
  pacienteId: string;
  email: string;
  senhaHash: string;
  deveTrocarSenhaEm: Date | null;
  liberadoEm: Date;
  revogadoEm: Date | null;
  ultimoLoginEm: Date | null;
  paciente: {
    id: string;
    nome: string;
    email: string | null;
    /** Contato da ficha; opcional no tipo para fixtures antigos. */
    contato?: string;
    /**
     * Dados da ficha para a tela de conta (pacote 11). Opcionais no
     * tipo para os fixtures antigos; o repositório sempre preenche.
     */
    telefone?: string | null;
    dataNascimento?: string | null;
    arquivadoEm: Date | null;
    nutricionistaId: string;
    nutricionista: {
      id: string;
      nome: string;
      prefixoNome: "dr" | "dra" | null;
      bloqueadoEm: Date | null;
      deletadoEm: Date | null;
      /**
       * Estado da assinatura dela para o atendimento do paciente.
       * Opcionais no tipo para os fixtures antigos; o repositório
       * sempre preenche (ver contaInclude).
       */
      papel?: "NUTRICIONISTA" | "ADMINISTRADOR";
      restauradaEm?: Date | null;
      assinatura?: {
        status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
        currentPeriodEnd: Date | null;
        trialFimEm: Date | null;
        cancelAtPeriodEnd: boolean;
        atualizadoEm: Date;
        cobrancas: Array<{ vencimento: Date }>;
      } | null;
    };
  };
};

export type SessaoPacienteValida = {
  id: string;
  contaPacienteId: string;
  criadoEm: Date;
  contaPaciente: ContaPacienteComVinculo;
};

export type ContaPacienteRepository = ReturnType<
  typeof createContaPacienteRepository
>;

export function createContaPacienteRepository(db: Db) {
  const revogarSessoesDaConta = (
    contaPacienteId: string,
    exceptSessionId?: string,
  ) =>
    db.sessaoPaciente
      .updateMany({
        where: {
          contaPacienteId,
          revogadaEm: null,
          ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
        },
        data: { revogadaEm: new Date() },
      })
      .then((result) => result.count);

  return {
    findByPacienteId: (pacienteId: string) =>
      db.contaPaciente.findUnique({
        where: { pacienteId },
        include: contaInclude,
      }) as Promise<ContaPacienteComVinculo | null>,

    /** Conta ativa (não revogada) pelo e-mail de login normalizado. */
    findAtivaByEmail: (email: string) =>
      db.contaPaciente.findFirst({
        where: { email, revogadoEm: null },
        include: contaInclude,
      }) as Promise<ContaPacienteComVinculo | null>,

    create: (data: {
      pacienteId: string;
      email: string;
      senhaHash: string;
      deveTrocarSenhaEm: Date;
      liberadoEm: Date;
      liberadoPorId: string;
    }) =>
      db.contaPaciente.create({
        data,
        include: contaInclude,
      }) as Promise<ContaPacienteComVinculo>,

    /**
     * Libera de novo uma conta revogada: volta com o e-mail atual da
     * ficha, a senha padrão e a troca obrigatória. O consentimento já
     * dado continua valendo (é da pessoa, não da liberação) — se a
     * versão do termo mudou, a pendência volta pelo guard.
     */
    reativar: (
      id: string,
      data: {
        email: string;
        senhaHash: string;
        deveTrocarSenhaEm: Date;
        liberadoEm: Date;
        liberadoPorId: string;
      },
    ) =>
      db.contaPaciente.update({
        where: { id },
        data: { ...data, revogadoEm: null, revogadoPorId: null },
        include: contaInclude,
      }) as Promise<ContaPacienteComVinculo>,

    /**
     * Revoga o acesso e encerra todas as sessões na mesma transação:
     * revogar sem derrubar a sessão aberta deixaria o aplicativo
     * funcionando até o access token vencer.
     */
    revogarEEncerrarSessoes: async (
      id: string,
      revogadoPorId: string | null,
    ): Promise<number> =>
      db.$transaction(async (tx) => {
        const updated = await tx.contaPaciente.updateMany({
          where: { id, revogadoEm: null },
          data: { revogadoEm: new Date(), revogadoPorId },
        });
        if (updated.count !== 1) return 0;
        await tx.sessaoPaciente.updateMany({
          where: { contaPacienteId: id, revogadaEm: null },
          data: { revogadaEm: new Date() },
        });
        return 1;
      }),

    /**
     * Arquivamento da ficha derruba o acesso (ver docs/decisoes.md):
     * revoga a conta ativa do paciente e encerra as sessões.
     * Devolve true só quando havia acesso ativo para revogar.
     */
    revogarPorPaciente: async (
      pacienteId: string,
      revogadoPorId: string | null,
    ): Promise<boolean> =>
      db.$transaction(async (tx) => {
        const conta = await tx.contaPaciente.findUnique({
          where: { pacienteId },
          select: { id: true, revogadoEm: true },
        });
        if (!conta || conta.revogadoEm) return false;
        await tx.contaPaciente.update({
          where: { id: conta.id },
          data: { revogadoEm: new Date(), revogadoPorId },
        });
        await tx.sessaoPaciente.updateMany({
          where: { contaPacienteId: conta.id, revogadaEm: null },
          data: { revogadaEm: new Date() },
        });
        return true;
      }),

    /**
     * Reset para a senha padrão pela nutricionista: troca obrigatória
     * de novo e todas as sessões encerradas (quem estava logado com a
     * senha antiga sai na hora).
     */
    resetSenhaEEncerrarSessoes: async (
      id: string,
      senhaHash: string,
    ): Promise<void> => {
      await db.$transaction(async (tx) => {
        await tx.contaPaciente.update({
          where: { id },
          data: { senhaHash, deveTrocarSenhaEm: new Date() },
        });
        await tx.sessaoPaciente.updateMany({
          where: { contaPacienteId: id, revogadaEm: null },
          data: { revogadaEm: new Date() },
        });
      });
    },

    /** Troca de senha pelo próprio paciente: limpa a troca obrigatória. */
    updateSenha: (id: string, senhaHash: string) =>
      db.contaPaciente.update({
        where: { id },
        data: { senhaHash, deveTrocarSenhaEm: null },
        select: { id: true },
      }),

    registrarUltimoLogin: (id: string) =>
      db.contaPaciente.update({
        where: { id },
        data: { ultimoLoginEm: new Date() },
        select: { id: true },
      }),

    // --- Sessões (padrão web: hash, rotação, validade absoluta) ---

    createSessao: (data: {
      contaPacienteId: string;
      refreshTokenHash: string;
      expiraEm: Date;
    }) => db.sessaoPaciente.create({ data, select: { id: true } }),

    findSessaoValidaByRefreshHash: (refreshTokenHash: string) =>
      db.sessaoPaciente.findFirst({
        where: {
          refreshTokenHash,
          revogadaEm: null,
          expiraEm: { gt: new Date() },
          criadoEm: { gt: sessionCreatedAfter() },
        },
        select: {
          id: true,
          contaPacienteId: true,
          criadoEm: true,
          contaPaciente: { include: contaInclude },
        },
      }) as Promise<SessaoPacienteValida | null>,

    /** Sessão pelo id do access token (guard/perfil), dentro da validade. */
    findSessaoValidaById: (id: string) =>
      db.sessaoPaciente.findUnique({
        where: {
          id,
          revogadaEm: null,
          expiraEm: { gt: new Date() },
          criadoEm: { gt: sessionCreatedAfter() },
        },
        select: {
          id: true,
          contaPacienteId: true,
          criadoEm: true,
          contaPaciente: { include: contaInclude },
        },
      }) as Promise<SessaoPacienteValida | null>,

    rotateSessao: (
      id: string,
      refreshTokenHash: string,
      newRefreshTokenHash: string,
      expiraEm: Date,
    ) =>
      db.$transaction(async (tx) => {
        const now = new Date();
        const updated = await tx.sessaoPaciente.updateMany({
          where: {
            id,
            refreshTokenHash,
            revogadaEm: null,
            expiraEm: { gt: now },
            criadoEm: { gt: sessionCreatedAfter(now) },
          },
          data: { refreshTokenHash: newRefreshTokenHash, expiraEm },
        });
        if (updated.count !== 1) return 0;
        await tx.sessaoPacienteRefreshTokenAnterior.create({
          data: { sessaoId: id, tokenHash: refreshTokenHash },
        });
        return 1;
      }),

    findRefreshAnterior: (tokenHash: string) =>
      db.sessaoPacienteRefreshTokenAnterior
        .findUnique({
          where: { tokenHash },
          select: {
            sessaoId: true,
            sessao: {
              select: {
                contaPacienteId: true,
                contaPaciente: {
                  select: {
                    paciente: { select: { nutricionistaId: true } },
                  },
                },
              },
            },
          },
        })
        .then((anterior) =>
          anterior
            ? {
                sessaoId: anterior.sessaoId,
                contaPacienteId: anterior.sessao.contaPacienteId,
                nutricionistaId:
                  anterior.sessao.contaPaciente.paciente.nutricionistaId,
              }
            : null,
        ),

    revokeSessao: (id: string) =>
      db.sessaoPaciente
        .updateMany({
          where: { id, revogadaEm: null },
          data: { revogadaEm: new Date() },
        })
        .then((result) => result.count),

    revokeSessoes: revogarSessoesDaConta,

    // --- Consentimento LGPD do paciente ---

    findConsentimento: (contaPacienteId: string, versaoTermo: string) =>
      db.consentimentoPaciente.findFirst({
        where: { contaPacienteId, versaoTermo },
        orderBy: { aceitoEm: "desc" },
        select: { versaoTermo: true, aceitoEm: true, ip: true },
      }),

    /** Aceite mais recente, de qualquer versão (termo assinado, pacote 11). */
    findUltimoConsentimento: (contaPacienteId: string) =>
      db.consentimentoPaciente.findFirst({
        where: { contaPacienteId },
        orderBy: { aceitoEm: "desc" },
        select: { versaoTermo: true, aceitoEm: true, ip: true },
      }),

    createConsentimento: (data: {
      contaPacienteId: string;
      versaoTermo: string;
      aceitoEm: Date;
      ip: string;
    }) =>
      db.consentimentoPaciente.create({
        data,
        select: { versaoTermo: true, aceitoEm: true, ip: true },
      }),
  };
}
