import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

export type PasswordResetEmail = {
  to: string;
  token: string;
};

/** Confirmação da troca de e-mail: vai para o endereço NOVO. */
export type EmailChangeConfirmationEmail = {
  to: string;
  token: string;
};

/** Aviso ao endereço ANTIGO de que o e-mail da conta foi trocado. */
export type EmailChangedNotificationEmail = {
  to: string;
  novoEmail: string;
};

function appUrl(): string {
  const value = process.env.APP_URL;
  if (!value || !/^https?:\/\/[^/\s]+(?:\/[^/\s]*)?$/.test(value)) {
    throw new Error("APP_URL deve ser uma URL HTTP(S) válida.");
  }
  return value.replace(/\/$/, "");
}

function sesFrom(): string {
  const value = process.env.SES_FROM;
  if (!value) throw new Error("SES_FROM não configurado.");
  return value;
}

export async function sendPasswordResetEmail({ to, token }: PasswordResetEmail): Promise<void> {
  const client = new SESv2Client({ region: process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION });
  const link = `${appUrl()}/redefinir-senha?token=${encodeURIComponent(token)}`;
  await client.send(new SendEmailCommand({
    FromEmailAddress: sesFrom(),
    Destination: { ToAddresses: [to] },
    Content: {
      Simple: {
        Subject: { Data: "Redefinição de senha — SalgaApp", Charset: "UTF-8" },
        Body: {
          Text: {
            Data: `Solicitamos a redefinição da sua senha. Acesse: ${link}\n\nO link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail.`,
            Charset: "UTF-8"
          },
          Html: {
            Data: `<p>Solicitamos a redefinição da sua senha.</p><p><a href="${link}">Redefinir senha</a></p><p>O link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail.</p>`,
            Charset: "UTF-8"
          }
        }
      }
    }
  }));
}

/**
 * Confirmação da troca de e-mail (PR 2 — B7): o link vai para o
 * endereço NOVO e só ele confirma a troca. Mesmo padrão do reset de
 * senha (SESv2, expiração de 1 hora, token na URL).
 */
export async function sendEmailChangeConfirmationEmail({ to, token }: EmailChangeConfirmationEmail): Promise<void> {
  const client = new SESv2Client({ region: process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION });
  const link = `${appUrl()}/confirmar-email?token=${encodeURIComponent(token)}`;
  await client.send(new SendEmailCommand({
    FromEmailAddress: sesFrom(),
    Destination: { ToAddresses: [to] },
    Content: {
      Simple: {
        Subject: { Data: "Confirme seu novo e-mail — SalgaApp", Charset: "UTF-8" },
        Body: {
          Text: {
            Data: `Você pediu para trocar o e-mail da sua conta SalgaApp para este endereço. Confirme a troca acessando: ${link}\n\nO link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail — nada muda na sua conta.`,
            Charset: "UTF-8"
          },
          Html: {
            Data: `<p>Você pediu para trocar o e-mail da sua conta SalgaApp para este endereço.</p><p><a href="${link}">Confirmar novo e-mail</a></p><p>O link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail — nada muda na sua conta.</p>`,
            Charset: "UTF-8"
          }
        }
      }
    }
  }));
}

/**
 * Aviso ao endereço ANTIGO de que a troca foi confirmada. É
 * best-effort (o serviço ignora a falha): o aviso não pode desfazer
 * uma troca já confirmada.
 */
export async function sendEmailChangedNotificationEmail({ to, novoEmail }: EmailChangedNotificationEmail): Promise<void> {
  const client = new SESv2Client({ region: process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION });
  await client.send(new SendEmailCommand({
    FromEmailAddress: sesFrom(),
    Destination: { ToAddresses: [to] },
    Content: {
      Simple: {
        Subject: { Data: "Seu e-mail no SalgaApp foi trocado", Charset: "UTF-8" },
        Body: {
          Text: {
            Data: `O e-mail da sua conta SalgaApp foi trocado para ${novoEmail}. Se não foi você, entre em contato com o administrador do sistema o quanto antes.`,
            Charset: "UTF-8"
          },
          Html: {
            Data: `<p>O e-mail da sua conta SalgaApp foi trocado para ${novoEmail}.</p><p>Se não foi você, entre em contato com o administrador do sistema o quanto antes.</p>`,
            Charset: "UTF-8"
          }
        }
      }
    }
  }));
}
