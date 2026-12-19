import { DEFAULT_ACTIVITY_FACTORS } from "@salgaapp/shared";
import type { PrismaClient } from "@prisma/client";
import type { AssinaturaEstadoUpdate } from "../services/contaEstadoAssinatura.js";
import { enfileirarArquivosDaConta } from "./arquivosPendentes.js";

type Db = Pick<
  PrismaClient,
  | "nutricionista"
  | "assinatura"
  | "sessao"
  | "resetSenha"
  | "verificacaoEmail"
  | "trocaEmail"
  | "restauracaoConta"
  | "paciente"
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
  | "configuracaoNutricionista"
  | "documentoPaciente"
  | "registroDiario"
  | "arquivoPendenteExclusao"
  | "$transaction"
>;

export type ContaRepository = ReturnType<typeof createContaRepository>;

/**
 * Transações da conta deletada/restaurada/reiniciada e o token de
 * restauração (ver docs/decisoes.md). Cada transição grava tudo numa
 * transação só: nunca conta deletada com sessão viva, nem conta
 * restaurada com a senha antiga, nem limpeza pela metade.
 */
export function createContaRepository(db: Db) {
  return {
    /** Novo token de restauração; invalida os pendentes anteriores. */
    async createRestauracao(data: {
      nutricionistaId: string;
      tokenHash: string;
      expiraEm: Date;
    }) {
      return db.$transaction(async (tx) => {
        await tx.restauracaoConta.updateMany({
          where: { nutricionistaId: data.nutricionistaId, usadoEm: null },
          data: { usadoEm: new Date() },
        });
        return tx.restauracaoConta.create({ data });
      });
    },

    findValidRestauracao: (tokenHash: string) =>
      db.restauracaoConta.findFirst({
        where: { tokenHash, usadoEm: null, expiraEm: { gt: new Date() } },
        select: { id: true, nutricionistaId: true },
      }),

    /** Consome o token (uso único): 1 quando esta chamada venceu. */
    claimRestauracao: (id: string, tokenHash: string, usadoEm: Date) =>
      db.restauracaoConta
        .updateMany({
          where: { id, tokenHash, usadoEm: null },
          data: { usadoEm },
        })
        .then((result) => result.count),

    /**
     * Deleta a conta (soft-delete): marca `deletadoEm`, aplica o
     * estado da assinatura (renovação cancelada), revoga TODAS as
     * sessões e apaga os tokens pendentes (reset, verificação, troca
     * de e-mail e restauração). Nenhum dado do consultório é apagado.
     */
    async deletarConta(
      nutricionistaId: string,
      assinatura: AssinaturaEstadoUpdate | null,
    ) {
      const agora = new Date();
      await db.$transaction(async (tx) => {
        await tx.nutricionista.update({
          where: { id: nutricionistaId },
          data: { deletadoEm: agora },
        });
        if (assinatura) {
          await tx.assinatura.updateMany({
            where: { nutricionistaId },
            data: assinatura,
          });
        }
        await tx.sessao.updateMany({
          where: { nutricionistaId, revogadaEm: null },
          data: { revogadaEm: agora },
        });
        await tx.resetSenha.deleteMany({ where: { nutricionistaId } });
        await tx.verificacaoEmail.deleteMany({ where: { nutricionistaId } });
        await tx.trocaEmail.deleteMany({ where: { nutricionistaId } });
        await tx.restauracaoConta.deleteMany({ where: { nutricionistaId } });
      });
    },

    /**
     * Restaura a conta como estava, com a senha NOVA (a antiga não
     * volta): limpa `deletadoEm`, marca `restauradaEm`, confirma o
     * e-mail (a posse foi provada pelo link), revoga as sessões
     * antigas e apaga os tokens pendentes. Os dados ficam intactos.
     */
    async restaurarConta(
      nutricionistaId: string,
      senhaHash: string,
      assinatura: AssinaturaEstadoUpdate | null,
    ) {
      const agora = new Date();
      await db.$transaction(async (tx) => {
        await tx.nutricionista.update({
          where: { id: nutricionistaId },
          data: {
            deletadoEm: null,
            restauradaEm: agora,
            senhaHash,
            emailVerificadoEm: agora,
            deveTrocarSenhaEm: null,
            // Marco de atividade: a restauração prova posse do e-mail
            // e define senha — a conta não nasce "inativa" na lista
            // do admin só porque ficou deletada por meses.
            ultimoLoginEm: agora,
          },
        });
        if (assinatura) {
          await tx.assinatura.updateMany({
            where: { nutricionistaId },
            data: assinatura,
          });
        }
        await tx.sessao.updateMany({
          where: { nutricionistaId, revogadaEm: null },
          data: { revogadaEm: agora },
        });
        await tx.resetSenha.deleteMany({ where: { nutricionistaId } });
        await tx.verificacaoEmail.deleteMany({ where: { nutricionistaId } });
        await tx.trocaEmail.deleteMany({ where: { nutricionistaId } });
        await tx.restauracaoConta.deleteMany({ where: { nutricionistaId } });
      });
    },

    /**
     * Começar do zero: limpa os dados da conta de forma irreversível
     * e enfileira os arquivos do bucket (exames/documentos e fotos
     * do diário dos pacientes, mais a logo) em
     * `arquivos_pendentes_exclusao`, na mesma transação — a rotina
     * diária de retenção remove os objetos com nova tentativa se o
     * bucket falhar (ver arquivosPendentes.ts). Devolve quantos
     * arquivos foram enfileirados.
     *
     * Apaga: pacientes (com medições, prontuários e planos deles),
     * agendamentos, lançamentos e despesas recorrentes, lembretes,
     * notificações, sessões e tokens; configurações voltam ao
     * padrão; nome/senha são os novos; CRN, prefixo, logo e dados de
     * cadastro (CPF, nascimento, telefone, endereço) são limpos;
     * `criadoEm` recomeça (conta nova).
     *
     * Mantém, por auditoria/fiscal: a linha da conta (id e e-mail),
     * a auditoria, os consentimentos, a assinatura (cancelada, sem
     * novo teste) com o histórico de cobranças, os registros de
     * broadcast de e-mail e um eventual bloqueio do admin (começar
     * do zero não é atalho para escapar de bloqueio).
     *
     * Alimentos, alérgicos, refeições e planos modelo criados pela
     * conta são do catálogo COMPARTILHADO: ficam sem dono
     * (`criadoPor = null`, como os itens da TACO) em vez de sumirem
     * para os outros nutricionistas que já os usam.
     */
    async reiniciarConta(
      nutricionistaId: string,
      input: { nome: string; senhaHash: string },
      assinatura: AssinaturaEstadoUpdate | null,
    ): Promise<{ arquivosEnfileirados: number }> {
      const agora = new Date();
      return db.$transaction(async (tx) => {
        const atual = await tx.nutricionista.findUnique({
          where: { id: nutricionistaId },
          select: { logoPath: true },
        });

        await tx.notificacao.deleteMany({ where: { nutricionistaId } });
        await tx.notificacaoDispensada.deleteMany({
          where: { nutricionistaId },
        });
        await tx.lembrete.deleteMany({ where: { nutricionistaId } });
        await tx.lancamentoFinanceiro.deleteMany({
          where: { nutricionistaId },
        });
        await tx.despesaRecorrente.deleteMany({ where: { nutricionistaId } });
        await tx.agendamento.deleteMany({ where: { nutricionistaId } });
        // Arquivos do bucket primeiro: enfileira as chaves dos
        // exames/fotos dos pacientes (e da logo) antes de apagar os
        // pacientes — depois não restaria linha apontando para eles.
        const arquivosEnfileirados = await enfileirarArquivosDaConta(
          tx,
          nutricionistaId,
          atual?.logoPath ?? null,
        );
        // Pacientes levam junto medições, prontuário, planos, diário
        // e documentos deles (cascade do schema).
        await tx.paciente.deleteMany({ where: { nutricionistaId } });

        // Catálogo compartilhado: sem dono, não apagado.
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

        await tx.configuracaoNutricionista.deleteMany({
          where: { nutricionistaId },
        });
        await tx.configuracaoNutricionista.create({
          data: {
            nutricionistaId,
            timezone: "America/Sao_Paulo",
            formulaPadrao: "mifflin",
            fatoresAtividade: DEFAULT_ACTIVITY_FACTORS,
          },
        });

        await tx.sessao.deleteMany({ where: { nutricionistaId } });
        await tx.resetSenha.deleteMany({ where: { nutricionistaId } });
        await tx.verificacaoEmail.deleteMany({ where: { nutricionistaId } });
        await tx.trocaEmail.deleteMany({ where: { nutricionistaId } });
        await tx.restauracaoConta.deleteMany({ where: { nutricionistaId } });

        if (assinatura) {
          await tx.assinatura.updateMany({
            where: { nutricionistaId },
            data: assinatura,
          });
        }

        await tx.nutricionista.update({
          where: { id: nutricionistaId },
          data: {
            nome: input.nome,
            senhaHash: input.senhaHash,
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
            deletadoEm: null,
            restauradaEm: agora,
            emailVerificadoEm: agora,
            deveTrocarSenhaEm: null,
            // Começar do zero é um primeiro uso de novo: o tour de
            // boas-vindas volta a ser oferecido (depois do consentimento).
            tourVistoEm: null,
            ultimoLoginEm: agora,
            criadoEm: agora,
          },
        });

        return { arquivosEnfileirados };
      });
    },
  };
}
