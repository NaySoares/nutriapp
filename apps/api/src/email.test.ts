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
  montarEmailAvisoContaExistente,
  montarEmailAvisoTroca,
  montarEmailConfirmacaoTroca,
  montarEmailRedefinicaoSenha,
  montarEmailVerificacao,
  remetenteComNome,
  sendEmail,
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
