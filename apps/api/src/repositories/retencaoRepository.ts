import type { PrismaClient } from "@prisma/client";
import { enfileirarArquivosDaConta } from "./arquivosPendentes.js";

type Db = Pick<
  PrismaClient,
  | "nutricionista"
  | "assinatura"
  | "cobrancaAssinatura"
  | "auditoriaAcesso"
  | "consentimento"
  | "sessao"
  | "resetSenha"
  | "verificacaoEmail"
  | "trocaEmail"
  | "restauracaoConta"
  | "paciente"
  | "medicao"
  | "agendamento"
  | "lancamentoFinanceiro"
  | "despesaRecorrente"
  | "lembrete"
  | "notificacao"
  | "notificacaoDispensada"
  | "alimento"
  | "alergico"
  | "refeicao"
  | "plano"
  | "medidaCaseira"
  | "configuracaoNutricionista"
  | "configuracaoSistema"
  | "broadcastEmail"
  | "broadcastEmailDestinatario"
  | "emailAssinatura"
  | "documentoPaciente"
  | "registroDiario"
  | "arquivoPendenteExclusao"
  | "$transaction"
>;

export type RetencaoRepository = ReturnType<typeof createRetencaoRepository>;

/**
 * Persistência da retenção de dados (decisão de 2026-12-18, ver
 * docs/decisoes.md e retencaoService.ts para os prazos). Cada conta é
 * tratada numa transação só: nunca apagamento pela metade — ou a
 * conta vira lápide anonimizada inteira, ou nada muda e a próxima
 * passada tenta de novo.
 */
export function createRetencaoRepository(db: Db) {
  return {
    /**
     * Contas deletadas (soft-delete) até o limite de 1 ano e ainda
     * não apagadas de verdade. Só id: nenhum dado pessoal sai daqui
     * para log.
     */
    listarContasParaApagar: (limite: Date) =>
      db.nutricionista.findMany({
        where: {
          deletadoEm: { not: null, lte: limite },
          apagadoDefinitivamenteEm: null,
        },
        select: { id: true },
        orderBy: { deletadoEm: "asc" },
      }),

    /** Lápides com mais de 5 anos, prontas para sair de vez. */
    listarLapidesParaRemover: (limite: Date) =>
      db.nutricionista.findMany({
        where: { apagadoDefinitivamenteEm: { not: null, lte: limite } },
        select: { id: true },
        orderBy: { apagadoDefinitivamenteEm: "asc" },
      }),

    /**
     * Apaga de verdade uma conta deletada há mais de 1 ano e
     * anonimiza o que fica por obrigação fiscal/auditoria:
     *
     * - Apaga: pacientes (medições, prontuários e planos deles por
     *   cascade), agendamentos, lançamentos e despesas do
     *   consultório, lembretes, notificações, configurações, sessões
     *   e tokens (reset, verificação, troca de e-mail, restauração —
     *   link de restauração antigo deixa de valer) e as medidas
     *   caseiras PESSOAIS (nunca foram compartilhadas; sem dono elas
     *   virariam "padrão do sistema", então saem — planos/receitas
     *   guardam snapshot de descrição + gramas).
     * - Catálogo compartilhado (alimentos, alérgicos, refeições,
     *   planos modelo) fica sem dono, como no começar do zero.
     * - Anonimiza a linha da conta (lápide): e-mail placeholder único
     *   e não-reversível (libera o original para cadastro novo), nome
     *   genérico, senha inutilizável e todo o cadastro nulo.
     * - Anonimiza assinatura/cobranças (saem os ids do Asaas e o
     *   motivo do cancelamento; ficam plano, status, valores e
     *   datas), a auditoria da conta — inclusive registros de OUTROS
     *   sobre ela (`entidadeId`), cujos detalhes podem citar nome ou
     *   motivo — e os consentimentos (IP anonimizado; ficam versão e
     *   data do aceite). Destinatário de broadcast perde o e-mail; o
     *   broadcast enviado pela conta continua apontando para a lápide
     *   e sai junto com ela aos 5 anos.
     *
     * Os arquivos do bucket (exames/documentos e fotos do diário dos
     * pacientes, mais a logo) são enfileirados em
     * `arquivos_pendentes_exclusao` nesta mesma transação — a
     * cascata do banco não alcança o bucket e objeto órfão sem
     * registro nunca sobra; a rotina drena a fila depois (ver
     * arquivosPendentes.ts). Os marcadores de e-mail de assinatura
     * (`emails_assinatura`) são apagados aqui, junto da
     * anonimização: antes reabriria o risco de e-mail duplicado,
     * depois guardaria a chave do evento além do prazo.
     *
     * Devolve quantos arquivos foram enfileirados, ou null quando a
     * conta já não é elegível (restaurada ou já apagada entre a
     * listagem e agora) — é o que torna a rotina idempotente.
     */
    async apagarContaDefinitivamente(
      nutricionistaId: string,
      input: {
        agora: Date;
        emailPlaceholder: string;
        senhaHashInutilizavel: string;
      },
    ): Promise<{ arquivosEnfileirados: number } | null> {
      return db.$transaction(async (tx) => {
        const atual = await tx.nutricionista.findUnique({
          where: { id: nutricionistaId },
          select: {
            logoPath: true,
            deletadoEm: true,
            apagadoDefinitivamenteEm: true,
          },
        });
        if (
          !atual ||
          !atual.deletadoEm ||
          atual.apagadoDefinitivamenteEm !== null
        ) {
          return null;
        }

        await tx.notificacao.deleteMany({ where: { nutricionistaId } });
        await tx.notificacaoDispensada.deleteMany({
          where: { nutricionistaId },
        });
        // Avisos que esta conta enviou para outros (broadcast do
        // admin): a cópia na caixa dos outros fica, sem remetente.
        await tx.notificacao.updateMany({
          where: { remetenteId: nutricionistaId },
          data: { remetenteId: null },
        });
        await tx.notificacaoDispensada.updateMany({
          where: { remetenteId: nutricionistaId },
          data: { remetenteId: null },
        });
        await tx.lembrete.deleteMany({ where: { nutricionistaId } });
        await tx.lancamentoFinanceiro.deleteMany({
          where: { nutricionistaId },
        });
        await tx.despesaRecorrente.deleteMany({ where: { nutricionistaId } });
        await tx.agendamento.deleteMany({ where: { nutricionistaId } });
        // Arquivos do bucket primeiro: coleta as chaves dos
        // exames/fotos dos pacientes (e da logo) e enfileira para a
        // rotina remover os objetos — depois do delete dos
        // pacientes não restaria linha apontando para eles.
        const arquivosEnfileirados = await enfileirarArquivosDaConta(
          tx,
          nutricionistaId,
          atual.logoPath,
        );
        // Pacientes levam junto medições, prontuário, planos, diário
        // e documentos deles (cascade do schema).
        await tx.paciente.deleteMany({ where: { nutricionistaId } });
        // Medições registradas por esta conta em pacientes de outros
        // (persona) ficam sem autor.
        await tx.medicao.updateMany({
          where: { registradoPorId: nutricionistaId },
          data: { registradoPorId: null },
        });

        // Catálogo compartilhado: sem dono, não apagado. Medida
        // caseira pessoal é exceção (ver o comentário do método).
        await tx.alimento.updateMany({
          where: { criadoPor: nutricionistaId },
          data: { criadoPor: null },
        });
        await tx.alergico.updateMany({
          where: { criadoPor: nutricionistaId },
          data: { criadoPor: null },
        });
        await tx.refeicao.updateMany({
          where: { criadoPor: nutricionistaId },
          data: { criadoPor: null },
        });
        await tx.plano.updateMany({
          where: { criadoPor: nutricionistaId },
          data: { criadoPor: null },
        });
        await tx.medidaCaseira.deleteMany({
          where: { criadoPor: nutricionistaId },
        });

        await tx.configuracaoNutricionista.deleteMany({
          where: { nutricionistaId },
        });
        await tx.configuracaoSistema.updateMany({
          where: { atualizadoPorId: nutricionistaId },
          data: { atualizadoPorId: null },
        });

        await tx.sessao.deleteMany({ where: { nutricionistaId } });
        await tx.resetSenha.deleteMany({ where: { nutricionistaId } });
        await tx.verificacaoEmail.deleteMany({ where: { nutricionistaId } });
        await tx.trocaEmail.deleteMany({ where: { nutricionistaId } });
        await tx.restauracaoConta.deleteMany({ where: { nutricionistaId } });

        // Financeiro da assinatura: fica o histórico sem os ids do
        // gateway (que ligariam de volta à pessoa no Asaas).
        await tx.cobrancaAssinatura.updateMany({
          where: { assinatura: { nutricionistaId } },
          data: { asaasPaymentId: null },
        });
        await tx.assinatura.updateMany({
          where: { nutricionistaId },
          data: {
            asaasCustomerId: null,
            asaasSubscriptionId: null,
            cancelamentoMotivo: null,
          },
        });

        // Auditoria: ficam ação/resultado/data; saem detalhes e o
        // vínculo com a entidade. Inclui registros de outros sobre
        // esta conta (admin bloqueou, resetou senha etc.).
        await tx.auditoriaAcesso.updateMany({
          where: { nutricionistaId },
          data: { detalhes: null, entidadeId: null },
        });
        await tx.auditoriaAcesso.updateMany({
          where: { entidadeId: nutricionistaId },
          data: { detalhes: null, entidadeId: null },
        });
        await tx.consentimento.updateMany({
          where: { nutricionistaId },
          data: { ip: "anonimizado" },
        });
        await tx.broadcastEmailDestinatario.updateMany({
          where: { nutricionistaId },
          data: { email: input.emailPlaceholder, erro: null },
        });
        // Marcadores de e-mail de assinatura: saem junto da
        // anonimização (não antes, para não reabrir e-mail duplicado
        // de um evento já avisado; não depois, para a chave do
        // evento não ficar guardada além do prazo).
        await tx.emailAssinatura.deleteMany({ where: { nutricionistaId } });

        await tx.nutricionista.update({
          where: { id: nutricionistaId },
          data: {
            email: input.emailPlaceholder,
            nome: "Conta apagada",
            senhaHash: input.senhaHashInutilizavel,
            prefixoNome: null,
            crn: null,
            cpf: null,
            anoNascimento: null,
            telefone: null,
            enderecoCep: null,
            enderecoRua: null,
            enderecoNumero: null,
            enderecoComplemento: null,
            enderecoBairro: null,
            enderecoCidade: null,
            enderecoUf: null,
            logoPath: null,
            papel: "NUTRICIONISTA",
            emailVerificadoEm: null,
            bloqueadoEm: null,
            bloqueioMotivo: null,
            deveTrocarSenhaEm: null,
            ultimoLoginEm: null,
            apagadoDefinitivamenteEm: input.agora,
          },
        });

        return { arquivosEnfileirados };
      });
    },

    /**
     * Remove a lápide e tudo que ela ainda segurava (assinatura,
     * cobranças, auditoria, consentimentos, broadcasts) quando o
     * prazo de 5 anos vence. A ordem respeita as FKs sem cascade
     * (consentimento, auditoria); o resto sairia por cascade, mas é
     * apagado explicitamente para a transação ser legível.
     * Devolve false se a lápide já não existe/não é lápide
     * (idempotência).
     */
    async removerLapide(nutricionistaId: string): Promise<boolean> {
      return db.$transaction(async (tx) => {
        const atual = await tx.nutricionista.findUnique({
          where: { id: nutricionistaId },
          select: { apagadoDefinitivamenteEm: true },
        });
        if (!atual || atual.apagadoDefinitivamenteEm === null) return false;

        await tx.cobrancaAssinatura.deleteMany({
          where: { assinatura: { nutricionistaId } },
        });
        await tx.assinatura.deleteMany({ where: { nutricionistaId } });
        await tx.consentimento.deleteMany({ where: { nutricionistaId } });
        await tx.auditoriaAcesso.deleteMany({ where: { nutricionistaId } });
        await tx.broadcastEmailDestinatario.deleteMany({
          where: { nutricionistaId },
        });
        // Broadcasts enviados pela conta: destinatários saem por
        // cascade do broadcast.
        await tx.broadcastEmail.deleteMany({
          where: { remetenteId: nutricionistaId },
        });
        // Marcadores de e-mail de assinatura já saíram na
        // anonimização; lápide antiga (anterior a essa regra) pode
        // ainda tê-los — saem aqui de qualquer forma.
        await tx.emailAssinatura.deleteMany({ where: { nutricionistaId } });
        await tx.nutricionista.delete({ where: { id: nutricionistaId } });
        return true;
      });
    },

    /**
     * Arquivos pendentes de exclusão no bucket, dos mais antigos
     * para os mais novos, até o limite da passada. Só id e chave: a
     * chave nunca vai para log (carrega o id do paciente no caminho).
     */
    listarArquivosPendentes: (limite: number) =>
      db.arquivoPendenteExclusao.findMany({
        select: { id: true, chave: true, origem: true },
        orderBy: { criadoEm: "asc" },
        take: limite,
      }),

    /** Tira da fila depois que o objeto saiu do bucket. */
    removerArquivoPendente: (id: string) =>
      db.arquivoPendenteExclusao
        .deleteMany({ where: { id } })
        .then((resultado) => resultado.count),

    /**
     * Logs de acesso com mais de 6 meses: sessões revogadas ou
     * expiradas até o limite (os hashes de refresh antigos saem por
     * cascade) e os registros de auditoria de acesso. Sessão viva
     * (nem revogada nem expirada) nunca é tocada, por mais antiga
     * que seja a criação.
     */
    async apagarLogsDeAcesso(
      limite: Date,
      acoesDeAcesso: readonly string[],
    ): Promise<{ sessoes: number; auditorias: number }> {
      const sessoes = await db.sessao.deleteMany({
        where: {
          OR: [{ revogadaEm: { lte: limite } }, { expiraEm: { lte: limite } }],
        },
      });
      const auditorias = await db.auditoriaAcesso.deleteMany({
        where: { acao: { in: [...acoesDeAcesso] }, ocorridoEm: { lte: limite } },
      });
      return { sessoes: sessoes.count, auditorias: auditorias.count };
    },
  };
}
