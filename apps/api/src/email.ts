import { randomUUID } from "node:crypto";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { montarEmailTemplate } from "./emailTemplate.js";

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

export type EmailAttachment = {
  filename: string;
  contentType: string;
  content: Buffer;
};

export type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Reply-To explícito; sem ele, responde para o suporte. */
  replyTo?: string;
  /** Anexos: com anexo o envio sai em formato Raw (MIME). */
  attachments?: EmailAttachment[];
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

/**
 * Remetente com nome de exibição "SalgaApp" (a caixa de entrada mostra
 * "SalgaApp" em vez do noreply cru). Se SES_FROM já vier no formato
 * "Nome <endereço>", ele é usado como está.
 */
export function remetenteComNome(): string {
  const from = sesFrom().trim();
  return from.includes("<") ? from : `SalgaApp <${from}>`;
}

/**
 * Envio genérico via SES (texto + HTML). Remetente com nome de
 * exibição "SalgaApp" e ReplyTo no suporte (EMAIL_SUPORTE), para a
 * resposta de quem recebe não cair no noreply. Vale para todos os
 * envios que passam por aqui — transacionais de conta (PR E1),
 * lembretes e broadcast/individual do admin (layout na PR E2).
 */
function codificarCabecalho(valor: string): string {
  // Cabeçalho MIME com acento (assunto/remetente) vai em encoded-word
  // UTF-8; ASCII puro segue como está.
  return /^[ -~]*$/.test(valor)
    ? valor
    : `=?UTF-8?B?${Buffer.from(valor, "utf8").toString("base64")}?=`;
}

function base64Quebrado(buffer: Buffer): string {
  return buffer.toString("base64").replace(/(.{76})/g, "$1\r\n");
}

function nomeAnexoSeguro(filename: string): string {
  const limpo = filename.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return limpo || "anexo.pdf";
}

/**
 * Monta a mensagem MIME completa (multipart/mixed com alternativa
 * texto+HTML e anexos em base64) para o envio Raw do SES — o formato
 * Simple não aceita anexo. Exportado para teste sem SES.
 */
export function montarEmailRaw(input: SendEmailInput & { from: string; replyTo: string }): Buffer {
  const fronteiraMista = `salgaapp-mixed-${randomUUID()}`;
  const fronteiraAlt = `salgaapp-alt-${randomUUID()}`;
  const linhas: string[] = [
    `From: ${codificarCabecalho(input.from)}`,
    `To: ${input.to}`,
    `Reply-To: ${input.replyTo}`,
    `Subject: ${codificarCabecalho(input.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${fronteiraMista}"`,
    "",
    `--${fronteiraMista}`,
    `Content-Type: multipart/alternative; boundary="${fronteiraAlt}"`,
    "",
    `--${fronteiraAlt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Quebrado(Buffer.from(input.text, "utf8")),
    `--${fronteiraAlt}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Quebrado(Buffer.from(input.html, "utf8")),
    `--${fronteiraAlt}--`,
  ];
  for (const anexo of input.attachments ?? []) {
    const nome = nomeAnexoSeguro(anexo.filename);
    linhas.push(
      `--${fronteiraMista}`,
      `Content-Type: ${anexo.contentType}; name="${nome}"`,
      "Content-Transfer-Encoding: base64",
      `Content-Disposition: attachment; filename="${nome}"`,
      "",
      base64Quebrado(anexo.content),
    );
  }
  linhas.push(`--${fronteiraMista}--`, "");
  return Buffer.from(linhas.join("\r\n"), "utf8");
}

export async function sendEmail(input: SendEmailInput): Promise<void> {
  const { to, subject, text, html } = input;
  const replyTo = input.replyTo?.trim() || emailSuporte();
  const client = new SESv2Client({ region: sesRegion() });
  if (input.attachments && input.attachments.length > 0) {
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: remetenteComNome(),
        ReplyToAddresses: [replyTo],
        Destination: { ToAddresses: [to] },
        Content: {
          Raw: {
            Data: montarEmailRaw({ ...input, from: remetenteComNome(), replyTo }),
          },
        },
      })
    );
    return;
  }
  await client.send(
    new SendEmailCommand({
      FromEmailAddress: remetenteComNome(),
      ReplyToAddresses: [replyTo],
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

/** Assunto + corpo montados de um transacional (texto + HTML). */
export type EmailTransacionalMontado = {
  subject: string;
  text: string;
  html: string;
};

/**
 * Verificação de e-mail no template padrão (PR E1). Assunto, link,
 * prazo (1 hora) e semântica são os mesmos de antes — só a montagem
 * mudou, e a montagem manual do SES acabou: tudo passa pelo
 * `sendEmail` genérico.
 */
export function montarEmailVerificacao(
  link: string,
  suporte: string
): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: "Confirme seu e-mail",
    preheader:
      "Confirme seu e-mail para entrar no SalgaApp. O link expira em 1 hora.",
    paragrafos: ["Bem-vindo ao SalgaApp! Confirme seu e-mail para entrar."],
    acao: { rotulo: "Confirmar e-mail", url: link },
    paragrafosFinais: [
      "O link expira em 1 hora. Se você não criou esta conta, ignore este e-mail.",
    ],
    motivo:
      "Você recebeu este e-mail porque uma conta foi criada no SalgaApp com este endereço.",
    suporte,
  });
  return { subject: "Confirme seu e-mail — SalgaApp", text: texto, html };
}

export async function sendVerificationEmail({
  to,
  token,
}: VerificationEmail): Promise<void> {
  const link = `${appUrl()}/verificar-email?token=${encodeURIComponent(token)}`;
  await sendEmail({ to, ...montarEmailVerificacao(link, emailSuporte()) });
}

/**
 * Aviso ao dono de um e-mail que já tem conta (segurança A2) no
 * template padrão. Sem token e sem revelar nada a quem tentou o
 * cadastro: assunto, links (login e recuperação) e texto são os
 * mesmos de antes.
 */
export function montarEmailAvisoContaExistente(
  loginLink: string,
  resetLink: string,
  suporte: string
): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: "Tentativa de cadastro com seu e-mail",
    preheader:
      "Alguém tentou criar uma conta com este e-mail. Nenhuma conta nova foi criada.",
    paragrafos: [
      "Alguém tentou criar uma conta no SalgaApp com este e-mail, mas já existe uma conta com ele. Nenhuma conta nova foi criada e sua senha não mudou.",
      "Se foi você, entre na sua conta pelo botão abaixo.",
    ],
    acao: { rotulo: "Entrar na sua conta", url: loginLink },
    linksAdicionais: [
      { rotulo: "Esqueceu a senha? Recupere aqui", url: resetLink },
    ],
    paragrafosFinais: ["Se não foi você, ignore este e-mail."],
    motivo:
      "Você recebeu este e-mail porque alguém tentou criar uma conta no SalgaApp com este endereço, que já tem conta.",
    suporte,
  });
  return {
    subject: "Tentativa de cadastro com seu e-mail — SalgaApp",
    text: texto,
    html,
  };
}

export async function sendExistingAccountNoticeEmail({
  to,
}: ExistingAccountNoticeEmail): Promise<void> {
  const loginLink = `${appUrl()}/login`;
  const resetLink = `${appUrl()}/recuperar-senha`;
  await sendEmail({
    to,
    ...montarEmailAvisoContaExistente(loginLink, resetLink, emailSuporte()),
  });
}

/**
 * E-mail do admin (broadcast/individual) na moldura do template
 * padrão (PR E2; decisão do usuário em 2026-12-14: broadcast com
 * moldura SalgaApp, não texto pelado). O assunto livre do admin vira
 * o título e o texto livre vira parágrafos: linha em branco separa
 * parágrafo, quebra de linha simples é preservada dentro do
 * parágrafo, e nada é interpretado como HTML — o texto é escapado
 * na montagem. Sem botão (não há ação única); o rodapé indica o
 * envio pela equipe SalgaApp e traz o suporte. A versão em texto
 * puro mantém assunto, texto e rodapé.
 */
export function montarEmailAdmin(
  subject: string,
  text: string,
  suporte: string
): EmailTransacionalMontado {
  const paragrafos = text
    .replace(/\r\n/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((paragrafo) => paragrafo.trim())
    .filter((paragrafo) => paragrafo.length > 0);
  const primeiraLinha =
    paragrafos[0]?.split("\n")[0]?.trim() ?? subject;
  const { html, texto } = montarEmailTemplate({
    titulo: subject,
    preheader:
      primeiraLinha.length > 140
        ? `${primeiraLinha.slice(0, 137)}...`
        : primeiraLinha,
    paragrafos: paragrafos.length > 0 ? paragrafos : [""],
    motivo:
      "Você recebeu este e-mail porque a equipe SalgaApp enviou esta mensagem para a sua conta.",
    suporte,
  });
  return { subject, text: texto, html };
}

/**
 * Envio simples (broadcast/individual do admin): assunto e texto
 * livres do admin, montados na moldura padrão por
 * `montarEmailAdmin` e enviados pelo `sendEmail` genérico
 * (remetente "SalgaApp" + ReplyTo no suporte, da PR E1).
 */
export async function sendSimpleEmail({
  to,
  subject,
  text,
}: SimpleEmail): Promise<void> {
  await sendEmail({
    to,
    ...montarEmailAdmin(subject, text, emailSuporte()),
  });
}

/** Redefinição de senha no template padrão (mesmo assunto/link/prazo). */
export function montarEmailRedefinicaoSenha(
  link: string,
  suporte: string
): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: "Redefinição de senha",
    preheader:
      "Use o link para redefinir sua senha do SalgaApp. Ele expira em 1 hora.",
    paragrafos: ["Solicitamos a redefinição da sua senha."],
    acao: { rotulo: "Redefinir senha", url: link },
    paragrafosFinais: [
      "O link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail.",
    ],
    motivo:
      "Você recebeu este e-mail porque foi solicitada a redefinição da senha da conta SalgaApp deste endereço.",
    suporte,
  });
  return { subject: "Redefinição de senha — SalgaApp", text: texto, html };
}

export async function sendPasswordResetEmail({
  to,
  token,
}: PasswordResetEmail): Promise<void> {
  const link = `${appUrl()}/redefinir-senha?token=${encodeURIComponent(token)}`;
  await sendEmail({ to, ...montarEmailRedefinicaoSenha(link, emailSuporte()) });
}

/**
 * Confirmação da troca de e-mail (vai para o endereço NOVO) no
 * template padrão. Mesmo assunto, link e prazo (1 hora) de antes;
 * a montagem manual do SES acabou.
 */
export function montarEmailConfirmacaoTroca(
  link: string,
  suporte: string
): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: "Confirme seu novo e-mail",
    preheader:
      "Confirme a troca do e-mail da sua conta SalgaApp. O link expira em 1 hora.",
    paragrafos: [
      "Você pediu para trocar o e-mail da sua conta SalgaApp para este endereço.",
    ],
    acao: { rotulo: "Confirmar novo e-mail", url: link },
    paragrafosFinais: [
      "O link expira em 1 hora. Se você não fez esta solicitação, ignore este e-mail — nada muda na sua conta.",
    ],
    motivo:
      "Você recebeu este e-mail porque foi pedida a troca do e-mail de uma conta SalgaApp para este endereço.",
    suporte,
  });
  return {
    subject: "Confirme seu novo e-mail — SalgaApp",
    text: texto,
    html,
  };
}

export async function sendEmailChangeConfirmationEmail({
  to,
  token,
}: EmailChangeConfirmationEmail): Promise<void> {
  const link = `${appUrl()}/confirmar-email?token=${encodeURIComponent(token)}`;
  await sendEmail({ to, ...montarEmailConfirmacaoTroca(link, emailSuporte()) });
}

/**
 * Aviso ao endereço ANTIGO de que a troca foi confirmada, no template
 * padrão. O botão é o "Não fui eu" — o link de cancelamento, válido
 * por 24h, que desfaz a troca (modelo 2, ver docs/decisoes.md).
 * Assunto, link, prazo e suporte são os mesmos de antes.
 */
export function montarEmailAvisoTroca(
  novoEmail: string,
  link: string,
  suporte: string
): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: "Seu e-mail no SalgaApp foi trocado",
    preheader:
      "O e-mail da sua conta foi trocado. Se não foi você, cancele em até 24 horas.",
    paragrafos: [
      `O e-mail da sua conta SalgaApp foi trocado para ${novoEmail}.`,
      "Se não foi você, cancele a troca pelo botão abaixo — o link vale por 24 horas.",
    ],
    acao: { rotulo: "Não fui eu — cancelar a troca", url: link },
    paragrafosFinais: [
      `Depois desse prazo, ou se precisar de ajuda, fale com o suporte: ${suporte}.`,
    ],
    motivo:
      "Você recebeu este e-mail porque o e-mail da conta SalgaApp deste endereço foi trocado.",
    suporte,
  });
  return {
    subject: "Seu e-mail no SalgaApp foi trocado",
    text: texto,
    html,
  };
}

/**
 * Aviso ao endereço antigo: é best-effort (o serviço ignora a
 * falha) — o aviso não pode desfazer uma troca já confirmada.
 */
export async function sendEmailChangedNotificationEmail({
  to,
  novoEmail,
  cancelToken,
}: EmailChangedNotificationEmail): Promise<void> {
  const link = `${appUrl()}/cancelar-troca-email?token=${encodeURIComponent(cancelToken)}`;
  await sendEmail({
    to,
    ...montarEmailAvisoTroca(novoEmail, link, emailSuporte()),
  });
}

/** Plano alimentar enviado ao paciente, com o PDF em anexo. */
export type PlanoAlimentarEmail = {
  to: string;
  pacienteNome: string;
  /** Nome de exibição do nutricionista, já com prefixo Dr./Dra. */
  nutricionistaNome: string;
  planoNome: string;
  pdf: Buffer;
  filename: string;
  /** Reply-To: o e-mail do nutricionista (quem atende o paciente). */
  replyTo: string;
};

/**
 * E-mail do plano alimentar no template padrão (marca SalgaApp em
 * texto, decisão de 2026-12-14): identifica nutricionista e paciente
 * e avisa que o PDF vai em anexo. Sem botão — não há link de ação
 * para o paciente.
 */
export function montarEmailPlanoAlimentar(
  input: Omit<PlanoAlimentarEmail, "to" | "pdf" | "filename" | "replyTo">,
  suporte: string
): EmailTransacionalMontado {
  const primeiroNome = input.pacienteNome.trim().split(/\s+/)[0] ?? "";
  const { html, texto } = montarEmailTemplate({
    titulo: "Seu plano alimentar",
    preheader: `${input.nutricionistaNome} enviou seu plano alimentar em PDF.`,
    paragrafos: [
      `Olá, ${primeiroNome}!`,
      `${input.nutricionistaNome} preparou o plano alimentar "${input.planoNome}" para você. O documento completo está em anexo neste e-mail, em PDF.`,
      "Guarde o arquivo e siga as orientações combinadas na consulta. Se tiver alguma dúvida sobre o plano, responda este e-mail para falar com seu nutricionista.",
    ],
    paragrafosFinais: [
      "Se você não é o paciente indicado e isso foi um engano, por favor ignore.",
    ],
    motivo: `Você recebeu este e-mail porque ${input.nutricionistaNome} enviou seu plano alimentar pelo SalgaApp.`,
    suporte,
  });
  return {
    subject: `Seu plano alimentar — ${input.nutricionistaNome}`,
    text: texto,
    html,
  };
}

export async function sendPlanoAlimentarEmail(
  input: PlanoAlimentarEmail
): Promise<void> {
  await sendEmail({
    to: input.to,
    ...montarEmailPlanoAlimentar(input, emailSuporte()),
    replyTo: input.replyTo,
    attachments: [
      {
        filename: input.filename,
        contentType: "application/pdf",
        content: input.pdf,
      },
    ],
  });
}

/** Encerramento da conta deletada pelo usuário: vai para o e-mail da conta. */
export type AccountDeletedEmail = {
  to: string;
  nome: string;
  /** Fim do período já pago, quando havia assinatura paga vigente. */
  periodoPagoAte: Date | null;
};

/**
 * E-mail de encerramento no template padrão: confirma a exclusão, o
 * cancelamento da renovação sem reembolso (quando havia assinatura
 * paga) e como voltar — cadastrar de novo com o mesmo e-mail oferece
 * restaurar como estava ou começar do zero, depois de provar a posse
 * do endereço pelo link enviado naquele cadastro.
 */
export function montarEmailContaDeletada(
  input: Omit<AccountDeletedEmail, "to">,
  cadastroLink: string,
  suporte: string
): EmailTransacionalMontado {
  const primeiroNome = input.nome.trim().split(/\s+/)[0] ?? "";
  const periodo = input.periodoPagoAte
    ? ` A renovação da sua assinatura foi cancelada e não haverá novas cobranças nem reembolso do período já pago, que vale até ${input.periodoPagoAte.toLocaleDateString("pt-BR")}.`
    : "";
  const { html, texto } = montarEmailTemplate({
    titulo: "Sua conta foi encerrada",
    preheader:
      "Sua conta no SalgaApp foi encerrada e suas sessões foram desconectadas.",
    paragrafos: [
      `Olá, ${primeiroNome}! Sua conta no SalgaApp foi encerrada a seu pedido e todas as sessões foram desconectadas.${periodo}`,
      "Seus dados não foram apagados neste momento. Você tem 1 ano para voltar: cadastre-se de novo com este mesmo e-mail e enviaremos um link para você escolher entre restaurar a conta como estava (com uma senha nova) ou começar do zero. Passado esse prazo, os dados são apagados de verdade e não há como restaurar.",
    ],
    acao: { rotulo: "Cadastrar de novo", url: cadastroLink },
    paragrafosFinais: [
      "Se você não pediu o encerramento, fale com o suporte o quanto antes.",
    ],
    motivo:
      "Você recebeu este e-mail porque a conta SalgaApp deste endereço foi encerrada.",
    suporte,
  });
  return {
    subject: "Sua conta no SalgaApp foi encerrada",
    text: texto,
    html,
  };
}

export async function sendAccountDeletedEmail(
  input: AccountDeletedEmail
): Promise<void> {
  const cadastroLink = `${appUrl()}/cadastro`;
  await sendEmail({
    to: input.to,
    ...montarEmailContaDeletada(input, cadastroLink, emailSuporte()),
  });
}

/**
 * Link de restauração: enviado ao dono do e-mail quando alguém se
 * cadastra com o endereço de uma conta deletada. A resposta do
 * cadastro continua genérica (sem enumeração) — só quem tem o e-mail
 * fica sabendo e escolhe restaurar ou começar do zero.
 */
export type AccountRestoreEmail = {
  to: string;
  token: string;
};

export function montarEmailRestauracaoConta(
  link: string,
  suporte: string
): EmailTransacionalMontado {
  const { html, texto } = montarEmailTemplate({
    titulo: "Restaurar sua conta",
    preheader:
      "Escolha restaurar sua conta encerrada ou começar do zero. O link expira em 1 hora.",
    paragrafos: [
      "Alguém tentou se cadastrar no SalgaApp com este e-mail, que pertence a uma conta encerrada. Nenhuma conta nova foi criada ainda.",
      "Se foi você, use o botão abaixo para escolher: restaurar a conta como estava (com uma senha nova) ou começar do zero, apagando os dados antigos.",
    ],
    acao: { rotulo: "Escolher como voltar", url: link },
    paragrafosFinais: [
      "O link expira em 1 hora. Se não foi você, ignore este e-mail — nada muda na sua conta encerrada.",
    ],
    motivo:
      "Você recebeu este e-mail porque alguém tentou criar uma conta no SalgaApp com este endereço, que tem uma conta encerrada.",
    suporte,
  });
  return {
    subject: "Restaurar sua conta no SalgaApp",
    text: texto,
    html,
  };
}

export async function sendAccountRestoreEmail({
  to,
  token,
}: AccountRestoreEmail): Promise<void> {
  const link = `${appUrl()}/restaurar-conta?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to,
    ...montarEmailRestauracaoConta(link, emailSuporte()),
  });
}

/**
 * Pedidos de direitos LGPD (ver docs/decisoes.md): o pedido aberto
 * na aba "Termos e direitos" avisa o admin no e-mail de suporte
 * (EMAIL_SUPORTE — o canal do encarregado AxiosLab) e a avaliação
 * responde ao e-mail cadastrado do usuário. A exportação confirmada
 * anexa os dados em JSON nesse mesmo e-mail de resposta.
 */
export type PedidoLgpdAdminEmail = {
  nome: string;
  email: string;
  tipo: "exclusao" | "exportacao";
};

const ROTULO_PEDIDO_LGPD: Record<PedidoLgpdAdminEmail["tipo"], string> = {
  exclusao: "exclusão da conta",
  exportacao: "resgate das informações",
};

export function montarEmailPedidoLgpdAdmin(
  input: PedidoLgpdAdminEmail,
  adminLink: string,
  suporte: string
): EmailTransacionalMontado {
  const rotulo = ROTULO_PEDIDO_LGPD[input.tipo];
  const { html, texto } = montarEmailTemplate({
    titulo: "Novo pedido LGPD para avaliar",
    preheader: `${input.nome} pediu ${rotulo} pelo SalgaApp.`,
    paragrafos: [
      `${input.nome} (${input.email}) abriu um pedido de ${rotulo} em Configurações > Termos e direitos.`,
      "Avalie o pedido na administração, aba Pedidos LGPD. A resposta será enviada ao e-mail cadastrado do usuário.",
    ],
    acao: { rotulo: "Abrir a administração", url: adminLink },
    motivo:
      "Você recebeu este e-mail porque um usuário abriu um pedido de direitos LGPD no SalgaApp e este é o e-mail de suporte/encarregado.",
    suporte,
  });
  return {
    subject: `Pedido LGPD de ${rotulo} — SalgaApp`,
    text: texto,
    html,
  };
}

export async function sendPedidoLgpdAdminEmail(
  input: PedidoLgpdAdminEmail
): Promise<void> {
  const adminLink = `${appUrl()}/app/admin`;
  await sendEmail({
    to: emailSuporte(),
    ...montarEmailPedidoLgpdAdmin(input, adminLink, emailSuporte()),
  });
}

export type PedidoLgpdRespostaEmail = {
  to: string;
  nome: string;
  tipo: "exclusao" | "exportacao";
  acao: "confirmar" | "recusar";
  observacao?: string | null;
  /** Dados exportados em JSON (só na exportação confirmada). */
  dadosExportados?: Buffer;
};

export function montarEmailPedidoLgpdResposta(
  input: Omit<PedidoLgpdRespostaEmail, "to" | "dadosExportados">,
  suporte: string
): EmailTransacionalMontado {
  const primeiroNome = input.nome.trim().split(/\s+/)[0] ?? "";
  const rotulo = ROTULO_PEDIDO_LGPD[input.tipo];
  const paragrafos =
    input.acao === "recusar"
      ? [
          `Olá, ${primeiroNome}! Avaliamos seu pedido de ${rotulo} e ele não foi confirmado.`,
          `Motivo: ${input.observacao ?? ""}`,
          "Se tiver dúvidas ou quiser fazer um novo pedido, fale com o suporte ou use Configurações > Termos e direitos.",
        ]
      : input.tipo === "exclusao"
        ? [
            `Olá, ${primeiroNome}! Seu pedido de exclusão foi confirmado e sua conta no SalgaApp foi encerrada, com todas as sessões desconectadas.`,
            "Seus dados ficam guardados por 1 ano para você poder restaurar a conta como estava, cadastrando-se de novo com este mesmo e-mail. Depois desse prazo, eles são apagados de verdade. Registros financeiros e de auditoria são mantidos por 5 anos de forma anonimizada.",
          ]
        : [
            `Olá, ${primeiroNome}! Seu pedido de resgate das informações foi confirmado.`,
            "Suas informações estão no arquivo em anexo neste e-mail, em formato JSON. Guarde o arquivo em local seguro: ele contém dados do seu consultório, inclusive de pacientes.",
          ];
  const { html, texto } = montarEmailTemplate({
    titulo:
      input.acao === "recusar"
        ? "Resposta ao seu pedido"
        : input.tipo === "exclusao"
          ? "Sua conta foi encerrada"
          : "Suas informações do SalgaApp",
    preheader:
      input.acao === "recusar"
        ? `Resposta ao seu pedido de ${rotulo}.`
        : input.tipo === "exclusao"
          ? "Sua conta no SalgaApp foi encerrada a seu pedido."
          : "Suas informações do SalgaApp estão em anexo.",
    paragrafos,
    motivo: `Você recebeu este e-mail porque pediu ${rotulo} em Configurações > Termos e direitos no SalgaApp.`,
    suporte,
  });
  return {
    subject:
      input.acao === "recusar"
        ? "Resposta ao seu pedido — SalgaApp"
        : input.tipo === "exclusao"
          ? "Sua conta no SalgaApp foi encerrada"
          : "Suas informações do SalgaApp",
    text: texto,
    html,
  };
}

export async function sendPedidoLgpdRespostaEmail(
  input: PedidoLgpdRespostaEmail
): Promise<void> {
  await sendEmail({
    to: input.to,
    ...montarEmailPedidoLgpdResposta(input, emailSuporte()),
    attachments: input.dadosExportados
      ? [
          {
            filename: "salgaapp-minhas-informacoes.json",
            contentType: "application/json",
            content: input.dadosExportados,
          },
        ]
      : undefined,
  });
}
