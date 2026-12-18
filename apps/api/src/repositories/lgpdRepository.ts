import type { PrismaClient } from "@prisma/client";

type Db = Pick<
  PrismaClient,
  | "consentimento"
  | "pedidoLgpd"
  | "nutricionista"
  | "paciente"
  | "agendamento"
  | "lancamentoFinanceiro"
  | "despesaRecorrente"
  | "lembrete"
  | "alimento"
  | "refeicao"
  | "plano"
  | "medidaCaseira"
  | "assinatura"
  | "cobrancaAssinatura"
  | "configuracaoNutricionista"
>;

export type LgpdRepository = ReturnType<typeof createLgpdRepository>;

/**
 * Consentimento e pedidos de direitos LGPD (ver docs/decisoes.md).
 * O consentimento usa a tabela `consentimentos` que já existia
 * (versão do termo, data/hora e IP) — sem migração para ele. Os
 * pedidos vivem em `pedidos_lgpd` (migração desta PR).
 */
export function createLgpdRepository(db: Db) {
  return {
    /** Aceite mais recente da versão pedida, ou null sem aceite nela. */
    findConsentimento: (nutricionistaId: string, versaoTermo: string) =>
      db.consentimento.findFirst({
        where: { nutricionistaId, versaoTermo },
        orderBy: { aceitoEm: "desc" },
        select: { versaoTermo: true, aceitoEm: true, ip: true },
      }),

    /** Aceite mais recente em qualquer versão (para a aba mostrar). */
    findUltimoConsentimento: (nutricionistaId: string) =>
      db.consentimento.findFirst({
        where: { nutricionistaId },
        orderBy: { aceitoEm: "desc" },
        select: { versaoTermo: true, aceitoEm: true, ip: true },
      }),

    createConsentimento: (data: {
      nutricionistaId: string;
      versaoTermo: string;
      aceitoEm: Date;
      ip: string;
    }) =>
      db.consentimento.create({
        data,
        select: { versaoTermo: true, aceitoEm: true, ip: true },
      }),

    /** Pedido pendente do mesmo tipo, para não duplicar a fila do admin. */
    findPedidoPendente: (
      nutricionistaId: string,
      tipo: "exclusao" | "exportacao",
    ) =>
      db.pedidoLgpd.findFirst({
        where: { nutricionistaId, tipo, status: "pendente" },
        orderBy: { criadoEm: "desc" },
      }),

    createPedido: (data: {
      nutricionistaId: string;
      tipo: "exclusao" | "exportacao";
    }) => db.pedidoLgpd.create({ data }),

    listPedidosDoUsuario: (nutricionistaId: string) =>
      db.pedidoLgpd.findMany({
        where: { nutricionistaId },
        orderBy: { criadoEm: "desc" },
        take: 50,
      }),

    /** Fila do admin: pendentes primeiro, depois os avaliados recentes. */
    listPedidosAdmin: () =>
      db.pedidoLgpd.findMany({
        orderBy: [{ status: "asc" }, { criadoEm: "desc" }],
        take: 200,
        include: {
          nutricionista: {
            select: { id: true, nome: true, email: true, deletadoEm: true },
          },
        },
      }),

    findPedido: (id: string) =>
      db.pedidoLgpd.findUnique({
        where: { id },
        include: {
          nutricionista: {
            select: { id: true, nome: true, email: true, deletadoEm: true },
          },
        },
      }),

    /**
     * Registra a avaliação só se o pedido ainda está pendente (dois
     * admins avaliando ao mesmo tempo: só o primeiro vence). Devolve
     * o pedido atualizado, ou null quando já tinha sido avaliado.
     */
    async avaliarPedido(
      id: string,
      data: {
        status: "confirmado" | "recusado";
        avaliadoEm: Date;
        avaliadoPorId: string;
        observacaoAvaliacao: string | null;
      },
    ) {
      const resultado = await db.pedidoLgpd.updateMany({
        where: { id, status: "pendente" },
        data,
      });
      if (resultado.count !== 1) return null;
      return db.pedidoLgpd.findUnique({
        where: { id },
        include: {
          nutricionista: {
            select: { id: true, nome: true, email: true, deletadoEm: true },
          },
        },
      });
    },

    /**
     * Dados do usuário para a exportação confirmada: conta (sem
     * senha/hash nem tokens), pacientes com prontuário, medições e
     * planos, agenda, financeiro, catálogo criado por ele,
     * assinatura/cobranças, consentimentos e pedidos. Tudo filtrado
     * pelo dono — nunca dado de outro nutricionista.
     */
    async exportarDados(nutricionistaId: string) {
      const [
        conta,
        pacientes,
        agendamentos,
        lancamentos,
        despesasRecorrentes,
        lembretes,
        alimentosCriados,
        refeicoesCriadas,
        planosModeloCriados,
        medidasCaseiras,
        assinatura,
        cobrancas,
        configuracao,
        consentimentos,
        pedidos,
      ] = await Promise.all([
        db.nutricionista.findUnique({
          where: { id: nutricionistaId },
          select: {
            id: true,
            nome: true,
            prefixoNome: true,
            email: true,
            crn: true,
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
            papel: true,
            criadoEm: true,
            atualizadoEm: true,
          },
        }),
        db.paciente.findMany({
          where: { nutricionistaId },
          orderBy: { criadoEm: "asc" },
          include: {
            prontuario: true,
            medicoes: { orderBy: { data: "asc" } },
            planos: {
              orderBy: { criadoEm: "asc" },
              include: {
                refeicaoPlanos: {
                  orderBy: { ordem: "asc" },
                  include: { itens: { orderBy: { ordem: "asc" } } },
                },
              },
            },
          },
        }),
        db.agendamento.findMany({
          where: { nutricionistaId },
          orderBy: { data: "asc" },
        }),
        db.lancamentoFinanceiro.findMany({
          where: { nutricionistaId },
          orderBy: { criadoEm: "asc" },
        }),
        db.despesaRecorrente.findMany({
          where: { nutricionistaId },
          orderBy: { criadoEm: "asc" },
        }),
        db.lembrete.findMany({
          where: { nutricionistaId },
          orderBy: { criadoEm: "asc" },
        }),
        db.alimento.findMany({
          where: { criadoPor: nutricionistaId },
          orderBy: { criadoEm: "asc" },
        }),
        db.refeicao.findMany({
          where: { criadoPor: nutricionistaId },
          orderBy: { criadoEm: "asc" },
          include: { itens: true },
        }),
        db.plano.findMany({
          where: { criadoPor: nutricionistaId, modelo: true },
          orderBy: { criadoEm: "asc" },
          include: {
            refeicaoPlanos: {
              orderBy: { ordem: "asc" },
              include: { itens: { orderBy: { ordem: "asc" } } },
            },
          },
        }),
        db.medidaCaseira.findMany({
          where: { criadoPor: nutricionistaId },
          orderBy: { criadoEm: "asc" },
        }),
        db.assinatura.findUnique({
          where: { nutricionistaId },
          select: {
            planoId: true,
            status: true,
            currentPeriodEnd: true,
            cancelAtPeriodEnd: true,
            trialInicioEm: true,
            trialFimEm: true,
            criadoEm: true,
            atualizadoEm: true,
          },
        }),
        db.cobrancaAssinatura.findMany({
          where: { assinatura: { nutricionistaId } },
          orderBy: { criadoEm: "asc" },
          select: {
            valor: true,
            status: true,
            vencimento: true,
            pagoEm: true,
            formaPagamento: true,
            criadoEm: true,
          },
        }),
        db.configuracaoNutricionista.findUnique({
          where: { nutricionistaId },
        }),
        db.consentimento.findMany({
          where: { nutricionistaId },
          orderBy: { aceitoEm: "asc" },
          select: { versaoTermo: true, aceitoEm: true, ip: true },
        }),
        db.pedidoLgpd.findMany({
          where: { nutricionistaId },
          orderBy: { criadoEm: "asc" },
        }),
      ]);

      return {
        geradoEm: new Date().toISOString(),
        conta,
        configuracao,
        assinatura,
        cobrancas,
        consentimentos,
        pedidosLgpd: pedidos,
        pacientes,
        agendamentos,
        lancamentosFinanceiros: lancamentos,
        despesasRecorrentes,
        lembretes,
        alimentosCriados,
        refeicoesCriadas,
        planosModeloCriados,
        medidasCaseiras,
      };
    },
  };
}
