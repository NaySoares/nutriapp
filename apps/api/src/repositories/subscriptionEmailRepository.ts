import type { Prisma, PrismaClient } from "@prisma/client";

type Db = Pick<PrismaClient, "emailAssinatura">;

export type TipoEmailAssinatura =
  | "cobranca_gerada"
  | "pagamento_confirmado"
  | "cobranca_vencida"
  | "assinatura_cancelada"
  | "fim_teste"
  | "fim_tolerancia";

export type EmailAssinaturaRow = {
  id: string;
  nutricionistaId: string;
  tipo: TipoEmailAssinatura;
  chave: string;
  /** Corpo montado, só enquanto pendente (null depois do envio). */
  assunto: string | null;
  texto: string | null;
  html: string | null;
  tentativaEm: Date | null;
  enviadoEm: Date | null;
  criadoEm: Date;
};

export type EmailAssinaturaCreate = {
  nutricionistaId: string;
  tipo: TipoEmailAssinatura;
  chave: string;
  assunto: string;
  texto: string;
  html: string;
};

const emailAssinaturaSelect = {
  id: true,
  nutricionistaId: true,
  tipo: true,
  chave: true,
  assunto: true,
  texto: true,
  html: true,
  tentativaEm: true,
  enviadoEm: true,
  criadoEm: true,
} as const;

type EmailAssinaturaRowDb = Prisma.EmailAssinaturaGetPayload<{
  select: typeof emailAssinaturaSelect;
}>;

function toRow(row: EmailAssinaturaRowDb): EmailAssinaturaRow {
  return { ...row };
}

export type SubscriptionEmailRepository = ReturnType<
  typeof createSubscriptionEmailRepository
>;

export function createSubscriptionEmailRepository(db: Db) {
  return {
    /**
     * Registra o e-mail do evento se a chave ainda não existe e
     * devolve a linha (nova ou a que já existia). É a idempotência:
     * webhook repetido encontra a mesma linha — se `enviadoEm` já
     * está preenchido, nada é enviado de novo; se está pendente, o
     * corpo guardado é o da primeira montagem.
     */
    registrarSeNovo: async (
      data: EmailAssinaturaCreate,
    ): Promise<EmailAssinaturaRow> => {
      const row = await db.emailAssinatura.upsert({
        where: { chave: data.chave },
        create: data,
        update: {},
        select: emailAssinaturaSelect,
      });
      return toRow(row);
    },

    /**
     * Reivindica o envio de um e-mail pendente: só um chamador por
     * vez consegue (webhook repetido em paralelo não duplica). Uma
     * reivindicação mais velha que `reivindicacaoExpiradaAntesDe`
     * pode ser tomada de novo — cobre o processo que caiu no meio do
     * envio. Devolve true para quem ficou com o envio.
     */
    reivindicarEnvio: async (
      id: string,
      agora: Date,
      reivindicacaoExpiradaAntesDe: Date,
    ): Promise<boolean> => {
      const { count } = await db.emailAssinatura.updateMany({
        where: {
          id,
          enviadoEm: null,
          OR: [
            { tentativaEm: null },
            { tentativaEm: { lt: reivindicacaoExpiradaAntesDe } },
          ],
        },
        data: { tentativaEm: agora },
      });
      return count === 1;
    },

    /**
     * Marca o envio e apaga o corpo guardado: depois de enviado, a
     * linha é só o marcador de que o evento já foi avisado.
     */
    marcarEnviado: async (id: string, enviadoEm: Date): Promise<void> => {
      await db.emailAssinatura.update({
        where: { id },
        data: { enviadoEm, assunto: null, texto: null, html: null },
      });
    },

    /**
     * E-mails pendentes criados a partir de `desde` (janela de
     * reenvio: pendência velha não é reenviada — um aviso de cobrança
     * de meses atrás não faz mais sentido), mais antigos primeiro.
     */
    listarPendentes: async (
      desde: Date,
      limit = 50,
    ): Promise<EmailAssinaturaRow[]> => {
      const rows = await db.emailAssinatura.findMany({
        where: { enviadoEm: null, criadoEm: { gte: desde } },
        orderBy: { criadoEm: "asc" },
        take: limit,
        select: emailAssinaturaSelect,
      });
      return rows.map(toRow);
    },
  };
}
