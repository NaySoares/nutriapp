import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

export type PasswordResetEmail = {
  to: string;
  token: string;
};

/** Um e-mail simples (texto): assunto + corpo em texto plano. */
export type SimpleEmail = {
  to: string;
  subject: string;
  text: string;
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendEmail({
  to,
  subject,
  text,
  html,
}: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const client = new SESv2Client({
    region: process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION,
  });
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

/** Envio genérico via SES (mesma identidade remetente do reset de
 * senha). O corpo em texto plano vira HTML só com quebras de linha —
 * sem interpretar marcação do remetente. */
export async function sendSimpleEmail({
  to,
  subject,
  text,
}: SimpleEmail): Promise<void> {
  await sendEmail({
    to,
    subject,
    text,
    html: escapeHtml(text).replace(/\n/g, "<br>"),
  });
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
