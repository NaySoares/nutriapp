import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

export type PasswordResetEmail = {
  to: string;
  token: string;
};

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/** URL pública do web (usada nos links dos e-mails). */
export function appUrl(): string {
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

function sesRegion(): string | undefined {
  return process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION;
}

/** SES configurado (remetente + região): sem ele nenhum e-mail é enviado. */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.SES_FROM) && Boolean(sesRegion());
}

/** Envio genérico via SES (texto + HTML). */
export async function sendEmail({
  to,
  subject,
  text,
  html,
}: SendEmailInput): Promise<void> {
  const client = new SESv2Client({ region: sesRegion() });
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: sesFrom(),
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: "UTF-8" },
          Body: {
            Text: { Data: text, Charset: "UTF-8" },
            Html: { Data: html, Charset: "UTF-8" },
          },
        },
      },
    })
  );
}

export async function sendPasswordResetEmail({
  to,
  token,
}: PasswordResetEmail): Promise<void> {
  const link = `${appUrl()}/redefinir-senha?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to,
    subject: "Redefinição de senha — SalgaApp",
    text: `Solicitamos a redefinição da sua senha. Acesse: ${link}\n\nO link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail.`,
    html: `<p>Solicitamos a redefinição da sua senha.</p><p><a href="${link}">Redefinir senha</a></p><p>O link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail.</p>`,
  });
}
