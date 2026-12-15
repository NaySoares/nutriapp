import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "@salgaapp/shared";
import type { AdminUserRow } from "../repositories/nutritionistRepository.js";
import type { NotificacaoParaEmail } from "../repositories/notificationRepository.js";
import {
  createNotificationEmailService,
  emailHabilitadoPara,
  montarEmailNotificacao,
  NOTIFICATION_EMAIL_TYPES,
} from "./notificationEmailService.js";

const NUTRI_ID = "nutri-id";

function adminRow(overrides: Partial<AdminUserRow> = {}): AdminUserRow {
  return {
    id: NUTRI_ID,
    nome: "Ana Souza",
    prefixoNome: null,
    email: "ana@example.com",
    crn: null,
    papel: "NUTRICIONISTA",
    bloqueadoEm: null,
    bloqueioMotivo: null,
    deletadoEm: null,
    ultimoLoginEm: null,
    restauradaEm: null,
    deveTrocarSenhaEm: null,
    criadoEm: new Date("2026-12-01T10:00:00.000Z"),
    atualizadoEm: new Date("2026-12-01T10:00:00.000Z"),
    assinatura: null,
    ...overrides,
  };
}

function settingsCom(
  lembretes: Partial<Settings["lembretes"]>
): Settings {
  return {
    ...DEFAULT_SETTINGS,
    lembretes: { ...DEFAULT_SETTINGS.lembretes, ...lembretes },
  };
}

function pendente(
  overrides: Partial<NotificacaoParaEmail> = {}
): NotificacaoParaEmail {
  return {
    id: "notificacao-id",
    tipo: "retorno",
    titulo: "Consulta de retorno amanhã com Maria Silva",
    mensagem: "Consulta de retorno amanhã, às 09:00.",
    link: "/app/agenda",
    criadoEm: new Date(),
    ...overrides,
  };
}

function montarServico({
  pendentes = [pendente()],
  settings = settingsCom({
    retorno: { ativo: true, canal: "ambos", antecedenciaHoras: 24 },
  }),
  enviarEmail = vi.fn(async () => undefined),
  emailConfigurado = () => true,
}: {
  pendentes?: NotificacaoParaEmail[];
  settings?: Settings | null;
  enviarEmail?: ReturnType<typeof vi.fn>;
  emailConfigurado?: () => boolean;
} = {}) {
  const marcarEmailEnviado = vi.fn(async () => true);
  const listarPendentesDeEmail = vi.fn(async () => pendentes);
  const service = createNotificationEmailService({
    notificacoes: { listarPendentesDeEmail, marcarEmailEnviado },
    settings: { findSettings: vi.fn(async () => settings) },
    nutritionists: { findAllWithSubscription: vi.fn(async () => [adminRow()]) },
    enviarEmail,
    emailConfigurado,
    urlApp: () => "https://app.salgaapp.exemplo",
    log: { error: vi.fn() },
  });
  return { service, enviarEmail, marcarEmailEnviado, listarPendentesDeEmail };
}

describe("emailHabilitadoPara", () => {
  it("retorno amanhã e retorno vencido usam o lembrete de retorno", () => {
    const comEmail = settingsCom({
      retorno: { ativo: true, canal: "email", antecedenciaHoras: 24 },
    });
    expect(emailHabilitadoPara(comEmail, "retorno")).toBe(true);
    expect(emailHabilitadoPara(comEmail, "retorno_vencido")).toBe(true);

    const soSistema = settingsCom({
      retorno: { ativo: true, canal: "sistema", antecedenciaHoras: 24 },
    });
    expect(emailHabilitadoPara(soSistema, "retorno")).toBe(false);
    expect(emailHabilitadoPara(soSistema, "retorno_vencido")).toBe(false);

    const inativo = settingsCom({
      retorno: { ativo: false, canal: "ambos", antecedenciaHoras: 24 },
    });
    expect(emailHabilitadoPara(inativo, "retorno")).toBe(false);
  });

  it("pagamento vencido usa o lembrete de fechamento do mês", () => {
    const comEmail = settingsCom({
      fechamentoMes: { ativo: true, canal: "ambos" },
    });
    expect(emailHabilitadoPara(comEmail, "pagamento_vencido")).toBe(true);
    const soSistema = settingsCom({
      fechamentoMes: { ativo: true, canal: "sistema" },
    });
    expect(emailHabilitadoPara(soSistema, "pagamento_vencido")).toBe(false);
  });

  it("dados faltando usa a preferência geral de e-mail", () => {
    // Nenhum lembrete com e-mail: não envia.
    expect(emailHabilitadoPara(DEFAULT_SETTINGS, "dados_faltando")).toBe(false);
    // Basta um lembrete com e-mail ligado.
    const comEmail = settingsCom({
      consulta: { ativo: true, canal: "email", antecedenciaHoras: 24 },
    });
    expect(emailHabilitadoPara(comEmail, "dados_faltando")).toBe(true);
  });

  it("tipos sem envio por e-mail nunca habilitam", () => {
    const comEmail = settingsCom({
      retorno: { ativo: true, canal: "ambos", antecedenciaHoras: 24 },
      consulta: { ativo: true, canal: "ambos", antecedenciaHoras: 24 },
      fechamentoMes: { ativo: true, canal: "ambos" },
    });
    expect(emailHabilitadoPara(comEmail, "consulta")).toBe(false);
    expect(emailHabilitadoPara(comEmail, "consulta_vencida")).toBe(false);
    expect(emailHabilitadoPara(comEmail, "pagamento")).toBe(false);
    expect(emailHabilitadoPara(comEmail, "aviso")).toBe(false);
  });
});

describe("montarEmailNotificacao", () => {
  it("usa o título como assunto e o link do aviso com APP_URL", () => {
    const email = montarEmailNotificacao(
      pendente(),
      "https://app.salgaapp.exemplo"
    );
    expect(email.assunto).toBe(
      "Consulta de retorno amanhã com Maria Silva — SalgaApp"
    );
    expect(email.texto).toContain("Consulta de retorno amanhã, às 09:00.");
    expect(email.texto).toContain(
      "https://app.salgaapp.exemplo/app/agenda"
    );
    expect(email.html).toContain(
      'href="https://app.salgaapp.exemplo/app/agenda"'
    );
  });

  it("escapa HTML do título e da mensagem", () => {
    const email = montarEmailNotificacao(
      pendente({
        titulo: "<script>alert(1)</script>",
        mensagem: "A & B < C",
      }),
      "https://app.salgaapp.exemplo"
    );
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("A &amp; B &lt; C");
  });

  it("entra na moldura do template: marca, botão, URL alternativa, preheader e rodapé", () => {
    const email = montarEmailNotificacao(
      pendente(),
      "https://app.salgaapp.exemplo",
      "suporte@axioslab.com.br"
    );
    expect(email.html).toContain('lang="pt-BR"');
    expect(email.html).toContain("max-width:560px");
    expect(email.html).toContain(">SalgaApp</p>");
    // Botão verde + URL alternativa em texto pequeno abaixo.
    expect(email.html).toContain(">Abrir no SalgaApp</a>");
    expect(email.html).toContain("Se o botão não funcionar");
    expect(
      email.html.split("https://app.salgaapp.exemplo/app/agenda").length - 1
    ).toBeGreaterThanOrEqual(2);
    // Preheader oculto com a mensagem.
    expect(email.html).toContain("display:none");
    // Rodapé com motivo + suporte.
    expect(email.html).toContain(
      "Você recebeu este e-mail porque ativou os lembretes por e-mail"
    );
    expect(email.html).toContain("mailto:suporte@axioslab.com.br");
    // Texto puro mantido: título, mensagem, link cru e rodapé.
    expect(email.texto).toContain(
      "Consulta de retorno amanhã com Maria Silva"
    );
    expect(email.texto).toContain(
      "Abrir no SalgaApp: https://app.salgaapp.exemplo/app/agenda"
    );
    expect(email.texto).toContain("suporte@axioslab.com.br");
  });

  it("sem link no aviso, o botão aponta para a raiz do app", () => {
    const email = montarEmailNotificacao(
      pendente({ link: null }),
      "https://app.salgaapp.exemplo",
      "suporte@axioslab.com.br"
    );
    expect(email.html).toContain('href="https://app.salgaapp.exemplo"');
    expect(email.texto).toContain(
      "Abrir no SalgaApp: https://app.salgaapp.exemplo"
    );
  });

  it("preserva quebras de linha da mensagem no HTML", () => {
    const email = montarEmailNotificacao(
      pendente({ mensagem: "Linha um.\nLinha dois." }),
      "https://app.salgaapp.exemplo",
      "suporte@axioslab.com.br"
    );
    expect(email.html).toContain("Linha um.<br>Linha dois.");
    expect(email.texto).toContain("Linha um.\nLinha dois.");
  });
});

describe("createNotificationEmailService", () => {
  it("envia o e-mail e marca o aviso como enviado", async () => {
    const { service, enviarEmail, marcarEmailEnviado } = montarServico();
    const resultado = await service.enviarPendentes();
    expect(resultado).toEqual({ enviados: 1, ignorados: 0, falhas: 0 });
    expect(enviarEmail).toHaveBeenCalledTimes(1);
    expect(enviarEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "ana@example.com",
        subject: "Consulta de retorno amanhã com Maria Silva — SalgaApp",
      })
    );
    expect(marcarEmailEnviado).toHaveBeenCalledWith(
      "notificacao-id",
      expect.any(Date)
    );
  });

  it("não envia quando o canal do lembrete é só sistema", async () => {
    const { service, enviarEmail, marcarEmailEnviado } = montarServico({
      settings: settingsCom({
        retorno: { ativo: true, canal: "sistema", antecedenciaHoras: 24 },
      }),
    });
    const resultado = await service.enviarPendentes();
    expect(resultado).toEqual({ enviados: 0, ignorados: 1, falhas: 0 });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(marcarEmailEnviado).not.toHaveBeenCalled();
  });

  it("não envia nada sem SES configurado", async () => {
    const { service, enviarEmail } = montarServico({
      emailConfigurado: () => false,
    });
    const resultado = await service.enviarPendentes();
    expect(resultado).toEqual({ enviados: 0, ignorados: 0, falhas: 0 });
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  it("não envia avisos criados há mais de 24h", async () => {
    const antigo = pendente({
      criadoEm: new Date(Date.now() - 25 * 60 * 60 * 1000),
    });
    const { service, enviarEmail, marcarEmailEnviado } = montarServico({
      pendentes: [antigo],
    });
    const resultado = await service.enviarPendentes();
    expect(resultado).toEqual({ enviados: 0, ignorados: 1, falhas: 0 });
    expect(enviarEmail).not.toHaveBeenCalled();
    expect(marcarEmailEnviado).not.toHaveBeenCalled();
  });

  it("falha de envio não marca e não impede os demais avisos", async () => {
    const primeiro = pendente({ id: "primeiro" });
    const segundo = pendente({
      id: "segundo",
      titulo: "Retorno vencido de João",
      tipo: "retorno_vencido",
    });
    const enviarEmail = vi
      .fn()
      .mockRejectedValueOnce(new Error("SES fora do ar"))
      .mockResolvedValue(undefined);
    const { service, marcarEmailEnviado } = montarServico({
      pendentes: [primeiro, segundo],
      enviarEmail,
    });
    const resultado = await service.enviarPendentes();
    expect(resultado).toEqual({ enviados: 1, ignorados: 0, falhas: 1 });
    expect(enviarEmail).toHaveBeenCalledTimes(2);
    expect(marcarEmailEnviado).toHaveBeenCalledTimes(1);
    expect(marcarEmailEnviado).toHaveBeenCalledWith(
      "segundo",
      expect.any(Date)
    );
  });

  it("só pede os tipos com envio por e-mail ao repositório", async () => {
    const { service, listarPendentesDeEmail } = montarServico({
      pendentes: [],
    });
    await service.enviarPendentes();
    expect(listarPendentesDeEmail).toHaveBeenCalledWith(
      NUTRI_ID,
      NOTIFICATION_EMAIL_TYPES
    );
    expect(NOTIFICATION_EMAIL_TYPES).toEqual([
      "retorno",
      "retorno_vencido",
      "pagamento_vencido",
      "dados_faltando",
    ]);
  });

  it("usa as configurações padrão quando o nutricionista nunca configurou", async () => {
    const { service, enviarEmail } = montarServico({ settings: null });
    const resultado = await service.enviarPendentes();
    // Padrão é canal "sistema" em tudo: nada vai por e-mail.
    expect(resultado).toEqual({ enviados: 0, ignorados: 1, falhas: 0 });
    expect(enviarEmail).not.toHaveBeenCalled();
  });
});
