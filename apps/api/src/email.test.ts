import { afterEach, describe, expect, it } from "vitest";
import { emailSuporte } from "./email.js";

describe("emailSuporte", () => {
  const previous = process.env.EMAIL_SUPORTE;

  afterEach(() => {
    if (previous === undefined) delete process.env.EMAIL_SUPORTE;
    else process.env.EMAIL_SUPORTE = previous;
  });

  it("usa o endereço real como padrão sem a variável", () => {
    delete process.env.EMAIL_SUPORTE;
    expect(emailSuporte()).toBe("suporte@axioslab.com.br");
  });

  it("usa EMAIL_SUPORTE quando definida", () => {
    process.env.EMAIL_SUPORTE = "ajuda@example.com";
    expect(emailSuporte()).toBe("ajuda@example.com");
  });

  it("volta ao padrão com a variável vazia", () => {
    process.env.EMAIL_SUPORTE = "  ";
    expect(emailSuporte()).toBe("suporte@axioslab.com.br");
  });
});

import { vi } from "vitest";

// Captura o comando enviado ao SES sem chamar a AWS.
const { sesSend } = vi.hoisted(() => ({
  sesSend: vi.fn<(command: unknown) => Promise<Record<string, never>>>(
    async () => ({})
  ),
}));
vi.mock("@aws-sdk/client-sesv2", () => ({
  SESv2Client: class {
    send = sesSend;
  },
  SendEmailCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
}));

import {
  montarEmailAdmin,
  montarEmailPlanoAlimentar,
  montarEmailRaw,
  montarEmailAvisoContaExistente,
  montarEmailAvisoTroca,
  montarEmailConfirmacaoTroca,
  montarEmailRedefinicaoSenha,
  montarEmailVerificacao,
  remetenteComNome,
  sendEmail,
  sendSimpleEmail,
  sendVerificationEmail,
} from "./email.js";

const SUPORTE = "suporte@axioslab.com.br";

describe("transacionais de conta no template padrão (E1)", () => {
  it("verificação: mesmo assunto, link, prazo e botão", () => {
    const email = montarEmailVerificacao(
      "https://app.exemplo.com/verificar-email?token=tok",
      SUPORTE
    );
    expect(email.subject).toBe("Confirme seu e-mail — SalgaApp");
    expect(email.html).toContain(">Confirmar e-mail</a>");
    expect(email.html).toContain(
      "https://app.exemplo.com/verificar-email?token=tok"
    );
    expect(email.text).toContain(
      "Confirmar e-mail: https://app.exemplo.com/verificar-email?token=tok"
    );
    expect(email.text).toContain("O link expira em 1 hora.");
    expect(email.html).toContain(SUPORTE);
  });

  it("aviso ao dono (conta já existente): botão de login + link de recuperação, sem token", () => {
    const email = montarEmailAvisoContaExistente(
      "https://app.exemplo.com/login",
      "https://app.exemplo.com/recuperar-senha",
      SUPORTE
    );
    expect(email.subject).toBe(
      "Tentativa de cadastro com seu e-mail — SalgaApp"
    );
    expect(email.html).toContain(">Entrar na sua conta</a>");
    expect(email.html).toContain("Esqueceu a senha? Recupere aqui");
    expect(email.text).toContain("Nenhuma conta nova foi criada");
    expect(email.text).toContain("Se não foi você, ignore este e-mail.");
    expect(email.html).not.toContain("token=");
  });

  it("redefinição de senha: mesmo assunto, link e prazo", () => {
    const email = montarEmailRedefinicaoSenha(
      "https://app.exemplo.com/redefinir-senha?token=tok",
      SUPORTE
    );
    expect(email.subject).toBe("Redefinição de senha — SalgaApp");
    expect(email.html).toContain(">Redefinir senha</a>");
    expect(email.text).toContain("O link expira em 1 hora.");
  });

  it("confirmação de troca: mesmo assunto, link e prazo", () => {
    const email = montarEmailConfirmacaoTroca(
      "https://app.exemplo.com/confirmar-email?token=tok",
      SUPORTE
    );
    expect(email.subject).toBe("Confirme seu novo e-mail — SalgaApp");
    expect(email.html).toContain(">Confirmar novo e-mail</a>");
    expect(email.text).toContain("nada muda na sua conta");
  });

  it("aviso ao endereço antigo: botão 'Não fui eu', prazo de 24h e novo e-mail escapado", () => {
    const email = montarEmailAvisoTroca(
      'novo<script>@exemplo.com',
      "https://app.exemplo.com/cancelar-troca-email?token=tok",
      SUPORTE
    );
    expect(email.subject).toBe("Seu e-mail no SalgaApp foi trocado");
    expect(email.html).toContain("Não fui eu — cancelar a troca");
    expect(email.html).toContain("novo&lt;script&gt;@exemplo.com");
    expect(email.html).not.toContain("novo<script>");
    expect(email.text).toContain("vale por 24 horas");
    expect(email.text).toContain(`fale com o suporte: ${SUPORTE}`);
  });

  it("todos levam a moldura (marca, fundo, rodapé com motivo e suporte)", () => {
    const emails = [
      montarEmailVerificacao("https://app.exemplo.com/v?token=t", SUPORTE),
      montarEmailAvisoContaExistente(
        "https://app.exemplo.com/login",
        "https://app.exemplo.com/recuperar-senha",
        SUPORTE
      ),
      montarEmailRedefinicaoSenha("https://app.exemplo.com/r?token=t", SUPORTE),
      montarEmailConfirmacaoTroca("https://app.exemplo.com/c?token=t", SUPORTE),
      montarEmailAvisoTroca(
        "novo@exemplo.com",
        "https://app.exemplo.com/x?token=t",
        SUPORTE
      ),
    ];
    for (const email of emails) {
      expect(email.html).toContain('lang="pt-BR"');
      expect(email.html).toContain("max-width:560px");
      expect(email.html).toContain("Você recebeu este e-mail porque");
      expect(email.html).toContain(`mailto:${SUPORTE}`);
      expect(email.text).toContain("Você recebeu este e-mail porque");
      expect(email.text).toContain(SUPORTE);
    }
  });
});

describe("remetente e ReplyTo", () => {
  const previousFrom = process.env.SES_FROM;
  const previousSuporte = process.env.EMAIL_SUPORTE;
  const previousAppUrl = process.env.APP_URL;

  afterEach(() => {
    sesSend.mockClear();
    if (previousFrom === undefined) delete process.env.SES_FROM;
    else process.env.SES_FROM = previousFrom;
    if (previousSuporte === undefined) delete process.env.EMAIL_SUPORTE;
    else process.env.EMAIL_SUPORTE = previousSuporte;
    if (previousAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousAppUrl;
  });

  it("remetente ganha o nome de exibição SalgaApp", () => {
    process.env.SES_FROM = "noreply@axioslab.com.br";
    expect(remetenteComNome()).toBe("SalgaApp <noreply@axioslab.com.br>");
  });

  it("SES_FROM já com nome é usado como está", () => {
    process.env.SES_FROM = "Equipe <noreply@axioslab.com.br>";
    expect(remetenteComNome()).toBe("Equipe <noreply@axioslab.com.br>");
  });

  it("sendEmail envia From com nome e ReplyTo no suporte", async () => {
    process.env.SES_FROM = "noreply@axioslab.com.br";
    process.env.EMAIL_SUPORTE = SUPORTE;
    await sendEmail({
      to: "nutri@exemplo.com",
      subject: "Assunto",
      text: "texto",
      html: "<p>html</p>",
    });
    expect(sesSend).toHaveBeenCalledTimes(1);
    const command = sesSend.mock.calls[0]![0] as {
      input: Record<string, unknown>;
    };
    expect(command.input.FromEmailAddress).toBe(
      "SalgaApp <noreply@axioslab.com.br>"
    );
    expect(command.input.ReplyToAddresses).toEqual([SUPORTE]);
    expect(command.input.Destination).toEqual({
      ToAddresses: ["nutri@exemplo.com"],
    });
  });

  it("verificação passa pelo sendEmail genérico (sem montagem manual do SES)", async () => {
    process.env.SES_FROM = "noreply@axioslab.com.br";
    process.env.EMAIL_SUPORTE = SUPORTE;
    process.env.APP_URL = "https://app.exemplo.com";
    await sendVerificationEmail({ to: "nutri@exemplo.com", token: "tok 1" });
    expect(sesSend).toHaveBeenCalledTimes(1);
    const command = sesSend.mock.calls[0]![0] as {
      input: {
        FromEmailAddress: string;
        ReplyToAddresses: string[];
        Content: {
          Simple: {
            Subject: { Data: string };
            Body: { Text: { Data: string }; Html: { Data: string } };
          };
        };
      };
    };
    expect(command.input.FromEmailAddress).toBe(
      "SalgaApp <noreply@axioslab.com.br>"
    );
    expect(command.input.ReplyToAddresses).toEqual([SUPORTE]);
    expect(command.input.Content.Simple.Subject.Data).toBe(
      "Confirme seu e-mail — SalgaApp"
    );
    expect(command.input.Content.Simple.Body.Text.Data).toContain(
      "https://app.exemplo.com/verificar-email?token=tok%201"
    );
    expect(command.input.Content.Simple.Body.Html.Data).toContain(
      "max-width:560px"
    );
  });
});

describe("e-mail do admin na moldura (E2)", () => {
  it("assunto vira título, texto vira parágrafos, sem botão, rodapé da equipe + suporte", () => {
    const email = montarEmailAdmin(
      "Novidade no SalgaApp",
      "Olá!\nTemos uma novidade para você.\n\nEquipe SalgaApp",
      SUPORTE
    );
    expect(email.subject).toBe("Novidade no SalgaApp");
    expect(email.html).toContain('lang="pt-BR"');
    expect(email.html).toContain("max-width:560px");
    expect(email.html).toContain(">SalgaApp</p>");
    expect(email.html).toContain("Novidade no SalgaApp</h1>");
    // Quebra simples preservada dentro do parágrafo; linha em
    // branco separa parágrafo novo.
    expect(email.html).toContain("Olá!<br>Temos uma novidade para você.");
    expect(email.html).toContain("Equipe SalgaApp</p>");
    // Sem botão/ação.
    expect(email.html).not.toContain("Se o botão não funcionar");
    // Rodapé: envio pela equipe + suporte.
    expect(email.html).toContain(
      "Você recebeu este e-mail porque a equipe SalgaApp enviou esta mensagem"
    );
    expect(email.html).toContain(`mailto:${SUPORTE}`);
    // Texto puro mantido: assunto, texto e rodapé.
    expect(email.text).toContain("Novidade no SalgaApp");
    expect(email.text).toContain("Olá!\nTemos uma novidade para você.");
    expect(email.text).toContain("Equipe SalgaApp");
    expect(email.text).toContain(SUPORTE);
  });

  it("não interpreta HTML do texto livre do admin (escapa tudo)", () => {
    const email = montarEmailAdmin(
      "Aviso <b>importante</b>",
      'Clique <a href="https://exemplo.com">aqui</a> & confira <script>alert(1)</script>',
      SUPORTE
    );
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain('<a href="https://exemplo.com">');
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("&lt;b&gt;importante&lt;/b&gt;");
    expect(email.html).toContain("&amp; confira");
    // No texto puro o conteúdo vai como o admin escreveu.
    expect(email.text).toContain("<script>alert(1)</script>");
  });

  it("preheader é a primeira linha do texto", () => {
    const email = montarEmailAdmin(
      "Manutenção programada",
      "No domingo, das 2h às 4h, o SalgaApp ficará fora do ar.\n\nObrigado pela compreensão.",
      SUPORTE
    );
    expect(email.html).toContain("display:none");
    expect(email.html).toContain(
      "No domingo, das 2h às 4h, o SalgaApp ficará fora do ar.</div>"
    );
  });

  it("sendSimpleEmail envia na moldura pelo sendEmail genérico (remetente + ReplyTo)", async () => {
    const previousFrom = process.env.SES_FROM;
    const previousSuporte = process.env.EMAIL_SUPORTE;
    try {
      process.env.SES_FROM = "noreply@axioslab.com.br";
      process.env.EMAIL_SUPORTE = SUPORTE;
      sesSend.mockClear();
      await sendSimpleEmail({
        to: "nutri@exemplo.com",
        subject: "Novidade no SalgaApp",
        text: "Olá!\n\nEquipe SalgaApp",
      });
      expect(sesSend).toHaveBeenCalledTimes(1);
      const command = sesSend.mock.calls[0]![0] as {
        input: {
          FromEmailAddress: string;
          ReplyToAddresses: string[];
          Content: {
            Simple: {
              Subject: { Data: string };
              Body: { Text: { Data: string }; Html: { Data: string } };
            };
          };
        };
      };
      expect(command.input.FromEmailAddress).toBe(
        "SalgaApp <noreply@axioslab.com.br>"
      );
      expect(command.input.ReplyToAddresses).toEqual([SUPORTE]);
      expect(command.input.Content.Simple.Subject.Data).toBe(
        "Novidade no SalgaApp"
      );
      expect(command.input.Content.Simple.Body.Html.Data).toContain(
        "max-width:560px"
      );
      expect(command.input.Content.Simple.Body.Text.Data).toContain("Olá!");
    } finally {
      sesSend.mockClear();
      if (previousFrom === undefined) delete process.env.SES_FROM;
      else process.env.SES_FROM = previousFrom;
      if (previousSuporte === undefined) delete process.env.EMAIL_SUPORTE;
      else process.env.EMAIL_SUPORTE = previousSuporte;
    }
  });
});

describe("e-mail do plano alimentar com anexo", () => {
  it("monta no template padrão identificando nutricionista e paciente", () => {
    const email = montarEmailPlanoAlimentar(
      {
        pacienteNome: "Mariana Costa",
        nutricionistaNome: "Dra. Ana Souza",
        planoNome: "Emagrecimento — semana 1",
      },
      SUPORTE,
    );

    expect(email.subject).toContain("Dra. Ana Souza");
    expect(email.text).toContain("Olá, Mariana!");
    expect(email.text).toContain("Emagrecimento — semana 1");
    expect(email.text).toContain("em anexo");
    expect(email.html).toContain("SalgaApp");
    expect(email.html).toContain(SUPORTE);
    // Rodapé simples de engano, igual no texto e no HTML — sem o
    // texto antigo sobre informações de saúde/apagar e avisar.
    const rodape =
      "Se você não é o paciente indicado e isso foi um engano, por favor ignore.";
    expect(email.text).toContain(rodape);
    expect(email.html).toContain(rodape);
    expect(email.text).not.toContain("informações sobre a sua saúde");
    expect(email.html).not.toContain("informações sobre a sua saúde");
    expect(email.text).not.toContain("apague-a e avise o remetente");
    expect(email.html).not.toContain("apague-a e avise o remetente");
  });

  it("monta MIME Raw com texto, HTML e PDF em base64", () => {
    const pdf = Buffer.from("%PDF-1.4 conteudo-do-plano");
    const raw = montarEmailRaw({
      from: "SalgaApp <noreply@axioslab.com.br>",
      replyTo: "ana@consultorio.example",
      to: "mariana@example.com",
      subject: "Seu plano alimentar — Dra. Ana Souza",
      text: "Olá, Mariana!",
      html: "<p>Olá, Mariana!</p>",
      attachments: [
        {
          filename: "plano alimentar (1).pdf",
          contentType: "application/pdf",
          content: pdf,
        },
      ],
    }).toString("utf8");

    expect(raw).toContain("Reply-To: ana@consultorio.example");
    expect(raw).toContain("multipart/mixed");
    expect(raw).toContain("multipart/alternative");
    expect(raw).toContain('Content-Type: application/pdf; name="plano-alimentar-1-.pdf"');
    expect(raw).toContain(pdf.toString("base64"));
    // Assunto com acento vai em encoded-word, não cru no cabeçalho.
    expect(raw).toContain("Subject: =?UTF-8?B?");
  });
});
