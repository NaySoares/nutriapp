import {
  PREFERENCIAS_NOTIFICACAO_PADRAO,
  decidirEnvioNotificacao,
  dentroDoSilencio,
  hojeNoFuso,
  horaNoFuso,
  minutosDoHorario,
  somarDiasData,
  type NotificacoesPacienteResponse,
  type PreferenciasNotificacaoPaciente,
  type RegistrarDispositivoPacienteInput,
  type TipoNotificacaoPaciente,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  ContaLembreteRow,
  NotificacaoPacienteRepository,
} from "../repositories/notificacaoPacienteRepository.js";

/**
 * Notificações do paciente no aplicativo (pacote 10 — ver
 * docs/decisoes.md).
 *
 * Três frentes, sem fingir superfície que ainda não existe:
 * - Preferências e aparelho: o paciente liga/desliga cada tipo,
 *   escolhe o horário de silêncio e registra o aparelho (token do
 *   Expo) depois de aceitar a permissão do sistema.
 * - Lembretes derivados das superfícies que já existem, rodados pelo
 *   agendador da API: consulta marcada (véspera às 18h e 2h antes,
 *   lido da agenda), refeição (hora escolhida, só se o almoço de
 *   hoje ainda não foi registrado no diário) e metas (hora
 *   escolhida, só se há meta ativa no conjunto). Cada envio grava a
 *   chave única — passada repetida do agendador não duplica aviso.
 * - Gancho `notificarPaciente`: ponto único para avisar o paciente
 *   de um fato de outro pacote — já ligado à caixa de correios
 *   (pacote 9: resposta da nutricionista avisa o paciente) e
 *   declarado para remarcação/cancelamento pela nutricionista na
 *   agenda da web (o paciente não avisa a si mesmo no pacote 8).
 *   Preferência desligada ou
 *   silêncio seguram o aviso sem fila: o fato continua esperando no
 *   aplicativo (mensagem na caixa, consulta na agenda) e o paciente
 *   vê ao abrir — aviso segurado não vira aviso atrasado de madrugada.
 *
 * Push é o serviço do Expo (`exp.host`): sem credencial nossa no
 * código — quem assina para Apple/Google é o EAS do projeto quando
 * o aplicativo for publicado (pacotes 12–14). Até lá o registro de
 * token e as preferências já funcionam e o envio responde ao que o
 * Expo devolver, aparelho a aparelho: `DeviceNotRegistered` revoga
 * o registro, erro passageiro não grava envio e a próxima passada
 * tenta de novo. O texto do aviso nunca carrega conteúdo clínico
 * nem o texto da mensagem — só chama para abrir o aplicativo.
 * Atendimento pausado não bloqueia lembrete de consulta já marcada,
 * refeição nem metas (são do paciente, decisão de 2026-12-19);
 * encerrado/revogado/arquivado não recebe nada (filtro no
 * repositório e guard de sessão nas rotas).
 */

export type NotificacoesPacienteResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason: "UNAUTHORIZED" | "INVALID_INPUT";
      mensagem?: string;
    };

export type ResultadoEnvioPush = {
  enviados: number;
  /** Aparelhos que o Expo disse não existirem mais (revogados). */
  revogados: number;
  /** Segurado por preferência/silêncio/sem aparelho, sem enviar. */
  segurado: "tipo_desligado" | "silencio" | "sem_aparelho" | null;
};

type FetchPush = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
  },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

type Dependencies = {
  notificacoes: NotificacaoPacienteRepository;
  contasPaciente: Pick<ContaPacienteRepository, "findSessaoValidaById">;
  /** Injetável para teste; o padrão é o fetch do Node. */
  fetchPush?: FetchPush;
  agora?: () => Date;
  log?: { error: (message: string) => void };
};

const URL_PUSH_EXPO = "https://exp.host/--/api/v2/push/send";
/** Hora local da véspera em que o lembrete de consulta pode sair. */
const HORA_VESPERA_CONSULTA = "18:00";
/** Antecedência do segundo lembrete de consulta, em minutos. */
const ANTECEDENCIA_CONSULTA_MIN = 120;

type TicketPush = {
  status?: string;
  details?: { error?: string };
};

export function createNotificacaoPacienteService({
  notificacoes,
  contasPaciente,
  fetchPush = (url, init) => fetch(url, init),
  agora = () => new Date(),
  log,
}: Dependencies) {
  async function contaDaSessao(sessaoPacienteId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessaoPacienteId);
    return sessao?.contaPaciente ?? null;
  }

  async function montarResposta(
    contaPacienteId: string,
  ): Promise<NotificacoesPacienteResponse> {
    const [preferencias, dispositivos] = await Promise.all([
      notificacoes.getPreferencias(contaPacienteId),
      notificacoes.listDispositivosAtivos(contaPacienteId),
    ]);
    return {
      preferencias: preferencias ?? { ...PREFERENCIAS_NOTIFICACAO_PADRAO },
      dispositivos: {
        total: dispositivos.length,
        plataformas: [...new Set(dispositivos.map((d) => d.plataforma))],
      },
    };
  }

  /**
   * Envia um aviso para os aparelhos da conta, respeitando tipo e
   * silêncio na hora local dela. `chaveBase` identifica o fato
   * (ex.: "consulta:<id>:vespera"); o dedupe é por aparelho.
   */
  async function enviarParaConta(
    conta: ContaLembreteRow,
    tipo: TipoNotificacaoPaciente,
    titulo: string,
    corpo: string,
    chaveBase: string,
    horaLocal: string,
  ): Promise<ResultadoEnvioPush> {
    const preferencias =
      conta.preferencias ?? PREFERENCIAS_NOTIFICACAO_PADRAO;
    const decisao = decidirEnvioNotificacao(preferencias, tipo, horaLocal);
    if (!decisao.enviar) {
      return { enviados: 0, revogados: 0, segurado: decisao.motivo };
    }
    if (conta.dispositivos.length === 0) {
      return { enviados: 0, revogados: 0, segurado: "sem_aparelho" };
    }

    const pendentes = [];
    for (const dispositivo of conta.dispositivos) {
      const chaveUnica = `${chaveBase}:${dispositivo.id}`;
      if (!(await notificacoes.envioJaRegistrado(chaveUnica))) {
        pendentes.push({ dispositivo, chaveUnica });
      }
    }
    if (pendentes.length === 0) {
      return { enviados: 0, revogados: 0, segurado: null };
    }

    const resposta = await fetchPush(URL_PUSH_EXPO, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        pendentes.map(({ dispositivo }) => ({
          to: dispositivo.token,
          title: titulo,
          body: corpo,
          sound: "default",
          channelId: "avisos",
          data: { tipo },
        })),
      ),
    });
    if (!resposta.ok) {
      // Erro do serviço de push: nada é gravado e a próxima passada
      // tenta de novo. Sem token nem corpo do aviso no log.
      throw new Error("Serviço de push do Expo respondeu com erro.");
    }
    const dados = (await resposta.json().catch(() => null)) as {
      data?: TicketPush[];
    } | null;
    const tickets = Array.isArray(dados?.data) ? dados.data : [];

    let enviados = 0;
    let revogados = 0;
    for (const [indice, pendente] of pendentes.entries()) {
      const ticket = tickets[indice];
      if (ticket?.status === "ok") {
        const gravou = await notificacoes.registrarEnvio({
          contaPacienteId: conta.contaPacienteId,
          dispositivoId: pendente.dispositivo.id,
          tipo,
          chaveUnica: pendente.chaveUnica,
        });
        if (gravou) enviados += 1;
      } else if (ticket?.details?.error === "DeviceNotRegistered") {
        await notificacoes.revogarDispositivo(pendente.dispositivo.id);
        revogados += 1;
      }
      // Outro erro do ticket: não grava envio; tenta na próxima passada.
    }
    return { enviados, revogados, segurado: null };
  }

  return {
    /** Preferências atuais (padrão quando nunca salvou) + aparelhos. */
    getPreferencias: async (
      sessaoPacienteId: string,
    ): Promise<NotificacoesPacienteResult<NotificacoesPacienteResponse>> => {
      const conta = await contaDaSessao(sessaoPacienteId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      return { success: true, data: await montarResposta(conta.id) };
    },

    salvarPreferencias: async (
      sessaoPacienteId: string,
      preferencias: PreferenciasNotificacaoPaciente,
    ): Promise<NotificacoesPacienteResult<NotificacoesPacienteResponse>> => {
      const conta = await contaDaSessao(sessaoPacienteId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      // Lembrete diário dentro do silêncio nunca sairia: recusar na
      // entrada, com o motivo, em vez de aceitar um horário morto.
      if (
        preferencias.refeicao &&
        dentroDoSilencio(preferencias, preferencias.horarioRefeicao)
      ) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O lembrete de refeição está dentro do horário de silêncio. Escolha outra hora ou ajuste o silêncio.",
        };
      }
      if (
        preferencias.metas &&
        dentroDoSilencio(preferencias, preferencias.horarioMetas)
      ) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "O lembrete de metas está dentro do horário de silêncio. Escolha outra hora ou ajuste o silêncio.",
        };
      }
      await notificacoes.salvarPreferencias(conta.id, preferencias);
      return { success: true, data: await montarResposta(conta.id) };
    },

    registrarDispositivo: async (
      sessaoPacienteId: string,
      input: RegistrarDispositivoPacienteInput,
    ): Promise<NotificacoesPacienteResult<NotificacoesPacienteResponse>> => {
      const conta = await contaDaSessao(sessaoPacienteId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      await notificacoes.registrarDispositivo(
        conta.id,
        input.token,
        input.plataforma,
      );
      return { success: true, data: await montarResposta(conta.id) };
    },

    removerDispositivo: async (
      sessaoPacienteId: string,
      token: string,
    ): Promise<NotificacoesPacienteResult<NotificacoesPacienteResponse>> => {
      const conta = await contaDaSessao(sessaoPacienteId);
      if (!conta) return { success: false, reason: "UNAUTHORIZED" };
      await notificacoes.removerDispositivo(conta.id, token);
      return { success: true, data: await montarResposta(conta.id) };
    },

    /**
     * GANCHO (pacotes 8 e 9): ponto único para avisar o paciente de
     * um fato que outro pacote acabou de gravar — mensagem nova da
     * nutricionista (pacote 9, já ligado em app.ts) ou consulta
     * remarcada/cancelada pela nutricionista. Quem chama passa a chave do
     * fato (ex.: "mensagens:<id da mensagem>") e texto sem conteúdo
     * clínico; preferência e silêncio decidem aqui dentro. Conta
     * encerrada/revogada ou sem aparelho simplesmente não recebe.
     */
    notificarPaciente: async (input: {
      contaPacienteId: string;
      tipo: TipoNotificacaoPaciente;
      titulo: string;
      corpo: string;
      chave: string;
    }): Promise<ResultadoEnvioPush> => {
      const conta = await notificacoes.findContaParaEnvio(
        input.contaPacienteId,
      );
      if (!conta) {
        return { enviados: 0, revogados: 0, segurado: "sem_aparelho" };
      }
      const timezone = await notificacoes.timezoneDaNutricionista(
        conta.nutricionistaId,
      );
      return enviarParaConta(
        conta,
        input.tipo,
        input.titulo,
        input.corpo,
        input.chave,
        horaNoFuso(timezone, agora()),
      );
    },

    /**
     * Passada do agendador: lembretes derivados de consulta,
     * refeição e metas para todas as contas com aparelho. Uma conta
     * que falha não derruba as outras. Rodar de novo na mesma janela
     * não duplica (chave única por fato e aparelho).
     */
    rodarLembretesPaciente: async (): Promise<{
      contas: number;
      enviados: number;
    }> => {
      const contas = await notificacoes.listContasParaLembretes();
      let enviados = 0;
      for (const conta of contas) {
        try {
          enviados += await lembretesDaConta(conta);
        } catch (error) {
          log?.error(
            `Lembretes do paciente falharam para uma conta: ${
              error instanceof Error ? error.message : "erro desconhecido"
            }`,
          );
        }
      }
      return { contas: contas.length, enviados };
    },
  };

  async function lembretesDaConta(conta: ContaLembreteRow): Promise<number> {
    const timezone = await notificacoes.timezoneDaNutricionista(
      conta.nutricionistaId,
    );
    const instante = agora();
    const hoje = hojeNoFuso(timezone, instante);
    const horaLocal = horaNoFuso(timezone, instante);
    const preferencias =
      conta.preferencias ?? PREFERENCIAS_NOTIFICACAO_PADRAO;
    let enviados = 0;

    // Consulta: véspera a partir das 18h e 2h antes no dia.
    if (preferencias.consulta) {
      const amanha = somarDiasData(hoje, 1);
      const consultas = await notificacoes.consultasNasDatas(
        conta.pacienteId,
        [hoje, amanha],
      );
      for (const consulta of consultas) {
        if (
          consulta.data === amanha &&
          minutosDoHorario(horaLocal) >=
            minutosDoHorario(HORA_VESPERA_CONSULTA)
        ) {
          const resultado = await enviarParaConta(
            conta,
            "consulta",
            "Consulta amanhã",
            `Você tem consulta amanhã às ${consulta.horario} com ${conta.nomeNutricionista}.`,
            `consulta:${consulta.id}:vespera`,
            horaLocal,
          );
          enviados += resultado.enviados;
        }
        if (consulta.data === hoje) {
          const faltam =
            minutosDoHorario(consulta.horario) - minutosDoHorario(horaLocal);
          if (faltam > 0 && faltam <= ANTECEDENCIA_CONSULTA_MIN) {
            const resultado = await enviarParaConta(
              conta,
              "consulta",
              "Consulta hoje",
              `Sua consulta com ${conta.nomeNutricionista} é hoje às ${consulta.horario}.`,
              `consulta:${consulta.id}:2h`,
              horaLocal,
            );
            enviados += resultado.enviados;
          }
        }
      }
    }

    // Refeição: na hora escolhida, só se o almoço de hoje ainda não
    // foi registrado — quem já registrou não recebe cobrança.
    if (
      preferencias.refeicao &&
      minutosDoHorario(horaLocal) >=
        minutosDoHorario(preferencias.horarioRefeicao) &&
      !(await notificacoes.registrouAlmocoEm(conta.pacienteId, hoje))
    ) {
      const resultado = await enviarParaConta(
        conta,
        "refeicao",
        "Como foi seu almoço?",
        "Registre sua refeição no diário para sua nutricionista acompanhar junto com você.",
        `refeicao:${hoje}`,
        horaLocal,
      );
      enviados += resultado.enviados;
    }

    // Metas: na hora escolhida, só com meta ativa no conjunto.
    if (
      preferencias.metas &&
      minutosDoHorario(horaLocal) >=
        minutosDoHorario(preferencias.horarioMetas) &&
      (await notificacoes.temMetaAtiva(conta.pacienteId))
    ) {
      const resultado = await enviarParaConta(
        conta,
        "metas",
        "Suas metas de hoje",
        "Anote o dia nas suas metas — cada passo conta, no seu ritmo.",
        `metas:${hoje}`,
        horaLocal,
      );
      enviados += resultado.enviados;
    }

    return enviados;
  }
}

export type NotificacaoPacienteService = ReturnType<
  typeof createNotificacaoPacienteService
>;
