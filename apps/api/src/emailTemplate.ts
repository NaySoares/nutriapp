/**
 * Template único de e-mail do SalgaApp (categoria layout PDF +
 * e-mails, PR E1): moldura em tabela HTML com CSS inline (compatível
 * com Gmail, Outlook e Apple Mail), largura máxima de 560px, fundo
 * #f6f8f5, cartão branco, marca "SalgaApp" em texto verde #287653
 * (sem imagem e sem logo do consultório — decisão do usuário em
 * 2026-12-14), título, parágrafos, botão verde de ação com a URL
 * alternativa em texto pequeno abaixo, rodapé com o motivo do envio
 * e o e-mail de suporte, e preheader oculto (texto de prévia na
 * caixa de entrada). A versão em texto puro sai da mesma montagem,
 * com o mesmo conteúdo e o mesmo rodapé.
 *
 * Quem usa: os transacionais de conta (verificação, aviso ao dono,
 * redefinição de senha, confirmação e aviso de troca de e-mail, PR
 * E1) e, desde a PR E2, os lembretes/notificações e o
 * broadcast/individual do admin — todos na mesma moldura.
 */

export type EmailTemplateAction = {
  rotulo: string;
  url: string;
};

export type EmailTemplateInput = {
  /** Título curto exibido no corpo (não é o assunto). */
  titulo: string;
  /** Texto de prévia oculto na caixa de entrada. */
  preheader: string;
  /** Parágrafos em texto puro (escapados na montagem do HTML). */
  paragrafos: string[];
  /** Ação principal: vira o botão verde + URL alternativa. */
  acao?: EmailTemplateAction;
  /** Links secundários, exibidos depois do botão. */
  linksAdicionais?: EmailTemplateAction[];
  /** Parágrafos depois da ação (ex.: prazo e "ignore se não foi você"). */
  paragrafosFinais?: string[];
  /** Motivo do envio, exibido no rodapé ("Você recebeu este e-mail porque…"). */
  motivo: string;
  /** E-mail de suporte exibido no rodapé (EMAIL_SUPORTE). */
  suporte: string;
};

export type EmailMontado = {
  html: string;
  texto: string;
};

/**
 * Escape de HTML usado em todos os e-mails (antes duplicado em
 * email.ts e notificationEmailService.ts). Escapa também aspas
 * simples para uso seguro dentro de atributos.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const FONTE = "Arial, Helvetica, sans-serif";
const VERDE = "#287653";
const VERDE_ESCURO = "#1e5c40";
const FUNDO = "#f6f8f5";
const TINTA = "#1f2a22";
const SUAVE = "#627368";
const LINHA = "#dfe7df";

function paragrafoHtml(texto: string): string {
  return `<p style="margin:0 0 16px 0;font-family:${FONTE};font-size:15px;line-height:1.6;color:${TINTA};">${escapeHtml(texto).replace(/\n/g, "<br>")}</p>`;
}

function botaoHtml(acao: EmailTemplateAction): string {
  const url = escapeHtml(acao.url);
  return [
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px 0;">`,
    `<tr><td align="center" bgcolor="${VERDE}" style="border-radius:8px;border:1px solid ${VERDE_ESCURO};">`,
    `<a href="${url}" target="_blank" style="display:inline-block;padding:12px 28px;font-family:${FONTE};font-size:15px;font-weight:bold;line-height:1.4;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(acao.rotulo)}</a>`,
    `</td></tr></table>`,
    `<p style="margin:0 0 16px 0;font-family:${FONTE};font-size:12px;line-height:1.6;color:${SUAVE};">Se o botão não funcionar, copie e cole este endereço no navegador:<br><a href="${url}" target="_blank" style="color:${VERDE_ESCURO};text-decoration:underline;word-break:break-all;">${url}</a></p>`,
  ].join("");
}

function linkAdicionalHtml(link: EmailTemplateAction): string {
  const url = escapeHtml(link.url);
  return `<p style="margin:0 0 16px 0;font-family:${FONTE};font-size:15px;line-height:1.6;color:${TINTA};"><a href="${url}" target="_blank" style="color:${VERDE_ESCURO};text-decoration:underline;">${escapeHtml(link.rotulo)}</a></p>`;
}

/** Monta o HTML e o texto puro de um e-mail na moldura padrão. */
export function montarEmailTemplate(input: EmailTemplateInput): EmailMontado {
  const suporte = escapeHtml(input.suporte);
  const corpoHtml = [
    ...input.paragrafos.map(paragrafoHtml),
    ...(input.acao ? [botaoHtml(input.acao)] : []),
    ...(input.linksAdicionais ?? []).map(linkAdicionalHtml),
    ...(input.paragrafosFinais ?? []).map(paragrafoHtml),
  ].join("");

  const html = [
    `<!DOCTYPE html>`,
    `<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml">`,
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(input.titulo)} — SalgaApp</title></head>`,
    `<body style="margin:0;padding:0;background-color:${FUNDO};">`,
    `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(input.preheader)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${FUNDO}" style="background-color:${FUNDO};">`,
    `<tr><td align="center" style="padding:32px 16px;">`,
    `<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">`,
    `<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid ${LINHA};border-top:4px solid ${VERDE};border-radius:12px;padding:32px;">`,
    `<p style="margin:0 0 24px 0;font-family:${FONTE};font-size:20px;font-weight:bold;line-height:1.3;color:${VERDE};">SalgaApp</p>`,
    `<h1 style="margin:0 0 16px 0;font-family:${FONTE};font-size:20px;line-height:1.35;color:${TINTA};">${escapeHtml(input.titulo)}</h1>`,
    corpoHtml,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;border-top:1px solid ${LINHA};">`,
    `<tr><td style="padding-top:16px;font-family:${FONTE};font-size:12px;line-height:1.6;color:${SUAVE};">`,
    `${escapeHtml(input.motivo)}<br>`,
    `Precisa de ajuda? Fale com o suporte: <a href="mailto:${suporte}" style="color:${VERDE_ESCURO};text-decoration:underline;">${suporte}</a><br>`,
    `SalgaApp`,
    `</td></tr></table>`,
    `</td></tr></table>`,
    `</td></tr></table>`,
    `</body></html>`,
  ].join("");

  const partesTexto = [
    input.titulo,
    ...input.paragrafos,
    ...(input.acao ? [`${input.acao.rotulo}: ${input.acao.url}`] : []),
    ...(input.linksAdicionais ?? []).map((link) => `${link.rotulo}: ${link.url}`),
    ...(input.paragrafosFinais ?? []),
    `---\n${input.motivo}\nPrecisa de ajuda? Fale com o suporte: ${input.suporte}\nSalgaApp`,
  ];

  return { html, texto: partesTexto.join("\n\n") };
}
