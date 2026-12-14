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

export type VerificationEmail = {
  to: string;
  token: string;
};

/**
 * Aviso ao dono de um e-mail que já tem conta quando alguém tenta se
 * cadastrar com ele (segurança A2): a resposta do cadastro é genérica
 * e não revela a existência da conta, então quem fica sabendo da
 * tentativa é o dono, por este e-mail. Sem token: nada muda na conta.
 */
export type ExistingAccountNoticeEmail = {
  to: string;
};

/** Confirmação da troca de e-mail: vai para o endereço NOVO. */
export type EmailChangeConfirmationEmail = {
  to: string;
  token: string;
};

/**
 * Aviso ao endereço ANTIGO de que o e-mail da conta foi trocado.
 * Inclui o link de cancelamento do modelo 2 (ver docs/decisoes.md):
 * válido por 24h, desfaz a troca para este endereço.
 */
export type EmailChangedNotificationEmail = {
  to: string;
  novoEmail: string;
  cancelToken: string;
};

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/**
 * E-mail de suporte exibido nos e-mails transacionais (ex.: aviso de
 * troca de e-mail). Vem da variável de ambiente EMAIL_SUPORTE — trocar
 * o endereço no futuro é mudar só essa variável no .env. Sem a
 * variável, usa o endereço real atual, suporte@axioslab.com.br
 * (encaminhamento via SES confirmado em 2026-12-13), para quem já tem
 * um .env antigo continuar funcionando. No front, o equivalente é
 * NEXT_PUBLIC_EMAIL_SUPORTE (ver apps/web/lib/email-suporte.ts) —
 * manter os dois com o mesmo valor.
 */
export function emailSuporte(): string {
  return process.env.EMAIL_SUPORTE?.trim() || "suporte@axioslab.com.br";
}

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

export async function sendVerificationEmail({ to, token }: VerificationEmail): Promise<void> {
  const client = new SESv2Client({ region: process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION });
  const link = `${appUrl()}/verificar-email?token=${encodeURIComponent(token)}`;
  await client.send(new SendEmailCommand({
    FromEmailAddress: sesFrom(),
    Destination: { ToAddresses: [to] },
    Content: {
      Simple: {
        Subject: { Data: "Confirme seu e-mail — SalgaApp", Charset: "UTF-8" },
        Body: {
          Text: {
            Data: `Bem-vindo ao SalgaApp! Confirme seu e-mail para entrar: ${link}\n\nO link expira em 1 hora. Se você não criou esta conta, ignore este e-mail.`,
            Charset: "UTF-8"
          },
          Html: {
            Data: `<p>Bem-vindo ao SalgaApp! Confirme seu e-mail para entrar.</p><p><a href="${link}">Confirmar e-mail</a></p><p>O link expira em 1 hora. Se você não criou esta conta, ignore este e-mail.</p>`,
            Charset: "UTF-8"
          }
        }
      }
    }
  }));
}

export async function sendExistingAccountNoticeEmail({ to }: ExistingAccountNoticeEmail): Promise<void> {
  const loginLink = `${appUrl()}/login`;
  const resetLink = `${appUrl()}/recuperar-senha`;
  await sendEmail({
    to,
    subject: "Tentativa de cadastro com seu e-mail — SalgaApp",
    text: `Alguém tentou criar uma conta no SalgaApp com este e-mail, mas já existe uma conta com ele. Nenhuma conta nova foi criada e sua senha não mudou.\n\nSe foi você, entre na sua conta: ${loginLink}\nSe esqueceu a senha, recupere aqui: ${resetLink}\n\nSe não foi você, ignore este e-mail.`,
    html: `<p>Alguém tentou criar uma conta no SalgaApp com este e-mail, mas já existe uma conta com ele. Nenhuma conta nova foi criada e sua senha não mudou.</p><p>Se foi você, <a href="${loginLink}">entre na sua conta</a>. Se esqueceu a senha, <a href="${resetLink}">recupere aqui</a>.</p><p>Se não foi você, ignore este e-mail.</p>`,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Envio genérico via SES (mesma identidade remetente do reset de
 * senha). O corpo em texto plano vira HTML só com quebras de linha —
 * sem interpretar marcação do remetente. Usa o `sendEmail` genérico
 * da #105 (exportado, `SendEmailInput`). */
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
 * uma troca já confirmada. O aviso traz o botão "Não fui eu" — o link
 * de cancelamento, válido por 24h, que desfaz a troca (modelo 2, ver
 * docs/decisoes.md). Sem ele, o dono do endereço antigo só poderia
 * pedir ajuda ao suporte.
 */
export async function sendEmailChangedNotificationEmail({ to, novoEmail, cancelToken }: EmailChangedNotificationEmail): Promise<void> {
  const client = new SESv2Client({ region: process.env.SES_REGION ?? process.env.AWS_DEFAULT_REGION });
  const link = `${appUrl()}/cancelar-troca-email?token=${encodeURIComponent(cancelToken)}`;
  await client.send(new SendEmailCommand({
    FromEmailAddress: sesFrom(),
    Destination: { ToAddresses: [to] },
    Content: {
      Simple: {
        Subject: { Data: "Seu e-mail no SalgaApp foi trocado", Charset: "UTF-8" },
        Body: {
          Text: {
            Data: `O e-mail da sua conta SalgaApp foi trocado para ${novoEmail}.\n\nSe não foi você, cancele a troca aqui (vale por 24 horas): ${link}\n\nDepois desse prazo, ou se precisar de ajuda, fale com o suporte: ${emailSuporte()}.`,
            Charset: "UTF-8"
          },
          Html: {
            Data: `<p>O e-mail da sua conta SalgaApp foi trocado para ${novoEmail}.</p><p>Se não foi você, <a href="${link}">cancele a troca aqui</a> — o link vale por 24 horas.</p><p>Depois desse prazo, ou se precisar de ajuda, fale com o suporte: ${emailSuporte()}.</p>`,
            Charset: "UTF-8"
          }
        }
      }
    }
  }));
}
