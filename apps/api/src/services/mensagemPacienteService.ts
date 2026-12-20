import {
  MENSAGENS_LIMITE_LISTA,
  type AutorMensagem,
  type MensagemInput,
  type MensagemPaciente,
  type MensagensResponse,
  type NotificationCreateInput,
} from "@salgaapp/shared";
import type { ContaPacienteRepository } from "../repositories/contaPacienteRepository.js";
import type {
  MensagemPacienteRepository,
  MensagemPacienteRow,
} from "../repositories/mensagemPacienteRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { PatientRepository } from "../repositories/patientRepository.js";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { comDetalhesPersona, resolvePersonaOwner } from "./personaService.js";

/**
 * Mensagens paciente–nutricionista (pacote 9 — ver docs/decisoes.md).
 * Caixa de correios, não conversa em tempo real: sem assunto, sem
 * anexo, sem edição/exclusão e com aviso de que não é urgência nas
 * duas telas.
 *
 * Permissões próprias:
 * - Nutricionista (web): lê e responde só na ficha dos próprios
 *   pacientes (outra nutricionista recebe "paciente não
 *   encontrado"); admin em persona segue o padrão dos dados do
 *   paciente, com auditoria. Responder é mutação da ficha: com a
 *   conta somente-leitura o guard geral recusa, como as outras
 *   mutações — a leitura do histórico continua liberada.
 * - Paciente (aplicativo): lê o histórico e escreve só na própria
 *   caixa, atrás do guard de sessão do paciente. Enviar mensagem
 *   nova liga o guard de permissão (`enviarMensagem`, pacote 3):
 *   com o atendimento PAUSADO o envio é recusado com o aviso
 *   acolhedor, mas o histórico continua legível — a pausa não
 *   apaga nem esconde o que já foi conversado.
 *
 * Abrir a caixa marca as mensagens do outro lado como lidas
 * (`lidaEm`), e a resposta traz quantas do outro lado ainda não
 * foram lidas antes dessa abertura, para o selo de novidade.
 *
 * Mensagem nova do paciente avisa a nutricionista no sino da web
 * (tipo `mensagem_paciente`, link para a aba Mensagens da ficha),
 * best-effort: falhar o aviso nunca quebra o envio. O texto da
 * mensagem não vai para a notificação, para a auditoria nem para
 * log — é conversa do acompanhamento.
 *
 * Resposta da nutricionista avisa o paciente no aplicativo pelo
 * gancho do pacote 10 (`avisarPaciente`, ligado em app.ts ao
 * `notificarPaciente`): tipo `mensagens`, sem o texto, respeitando
 * preferência e horário de silêncio lá dentro, também best-effort.
 */

/** Resumo da caixa para o modal da listagem, sem abrir a caixa. */
export type ResumoMensagensPaciente = {
  naoLidas: number;
  total: number;
  ultimaEm: string | null;
  ultimoAutor: AutorMensagem | null;
};

export type MensagensResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      reason: "UNAUTHORIZED" | "PERSONA_INVALIDA" | "PATIENT_NOT_FOUND";
      mensagem?: string;
    };

type Dependencies = {
  sessions: SessionRepository;
  patients: PatientRepository;
  mensagens: MensagemPacienteRepository;
  contasPaciente: ContaPacienteRepository;
  nutritionists?: NutritionistRepository;
  audit?: AuditRecorder;
  notificacoes?: {
    criar(input: NotificationCreateInput): Promise<void>;
  };
  /** Gancho do pacote 10: push ao paciente (resposta da nutricionista). */
  avisarPaciente?: (input: {
    contaPacienteId: string;
    tipo: "mensagens";
    titulo: string;
    corpo: string;
    chave: string;
  }) => Promise<unknown>;
  agora?: () => Date;
};

export function createMensagemPacienteService({
  sessions,
  patients,
  mensagens,
  contasPaciente,
  nutritionists,
  audit,
  notificacoes,
  avisarPaciente,
  agora = () => new Date(),
}: Dependencies) {
  /**
   * Caixa de um lado: conta as não lidas do outro lado, marca como
   * lidas (abrir a caixa é ler) e devolve o histórico cronológico.
   */
  async function caixa(
    pacienteId: string,
    lado: AutorMensagem,
  ): Promise<MensagensResponse> {
    const outroLado: AutorMensagem =
      lado === "paciente" ? "nutricionista" : "paciente";
    const naoLidas = await mensagens.contarNaoLidas(pacienteId, outroLado);
    if (naoLidas > 0) {
      await mensagens.marcarLidas(pacienteId, outroLado, agora());
    }
    const historico = await mensagens.listByPacienteId(
      pacienteId,
      MENSAGENS_LIMITE_LISTA,
    );
    return { mensagens: historico.map(toMensagem), naoLidas };
  }

  async function pacienteDoDono(
    sessionId: string,
    pacienteId: string,
    personaAlvoId?: string | null,
  ) {
    const dono = await resolvePersonaOwner(
      { sessions, nutritionists },
      sessionId,
      personaAlvoId,
    );
    if (!dono.success) return dono;
    const paciente = await patients.findPatientOwner(dono.ownerId, pacienteId);
    if (!paciente) {
      return { success: false, reason: "PATIENT_NOT_FOUND" } as const;
    }
    return { success: true, dono, paciente } as const;
  }

  /** Paciente da sessão do aplicativo (guard já validou a sessão). */
  async function pacienteDaSessao(sessaoPacienteId: string) {
    const sessao = await contasPaciente.findSessaoValidaById(sessaoPacienteId);
    if (!sessao) return null;
    return {
      contaId: sessao.contaPaciente.id,
      pacienteId: sessao.contaPaciente.paciente.id,
      pacienteNome: sessao.contaPaciente.paciente.nome,
      nutricionistaId: sessao.contaPaciente.paciente.nutricionistaId,
    };
  }

  return {
    /** Ficha (web): histórico da caixa, marcando as do paciente como lidas. */
    async listarNaFicha(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<MensagensResult<MensagensResponse>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      return { success: true, data: await caixa(pacienteId, "nutricionista") };
    },

    /**
     * Resumo rápido da caixa (modal da listagem): contagens e última
     * mensagem SEM marcar nada como lido — abrir a caixa na aba
     * Mensagens é que marca. Sem o texto da mensagem.
     */
    async resumoNaFicha(
      sessionId: string,
      pacienteId: string,
      personaAlvoId?: string | null,
    ): Promise<MensagensResult<ResumoMensagensPaciente>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      const [naoLidas, total, ultima] = await Promise.all([
        mensagens.contarNaoLidas(pacienteId, "paciente"),
        mensagens.contarTodas(pacienteId),
        mensagens.ultimaByPacienteId(pacienteId),
      ]);
      return {
        success: true,
        data: {
          naoLidas,
          total,
          ultimaEm: ultima ? ultima.criadoEm.toISOString() : null,
          ultimoAutor: ultima ? ultima.autor : null,
        },
      };
    },

    /** Ficha (web): a nutricionista responde na caixa do paciente. */
    async responderNaFicha(
      sessionId: string,
      pacienteId: string,
      input: MensagemInput,
      personaAlvoId?: string | null,
    ): Promise<MensagensResult<MensagensResponse>> {
      const dono = await pacienteDoDono(sessionId, pacienteId, personaAlvoId);
      if (!dono.success) return dono;
      const mensagem = await mensagens.criar({
        pacienteId,
        autor: "nutricionista",
        autorId: dono.dono.auditId,
        texto: input.texto,
      });
      await audit?.record({
        nutricionistaId: dono.dono.auditId,
        acao: "MENSAGEM_PACIENTE_ENVIADA",
        entidade: "mensagem_paciente",
        entidadeId: pacienteId,
        detalhes: comDetalhesPersona(
          dono.dono,
          `${dono.paciente.nome} — resposta enviada na caixa de mensagens`,
        ),
      });
      // Push ao paciente (pacote 10), sem o texto da mensagem e
      // best-effort: preferência/silêncio decidem no serviço de
      // notificações; falhar aqui nunca quebra a resposta gravada.
      if (avisarPaciente) {
        try {
          const conta = await contasPaciente.findByPacienteId(pacienteId);
          if (conta && !conta.revogadoEm) {
            await avisarPaciente({
              contaPacienteId: conta.id,
              tipo: "mensagens",
              titulo: "Mensagem nova",
              corpo: "Sua nutricionista te enviou uma mensagem no SalgaApp.",
              chave: `mensagens:${mensagem.id}`,
            });
          }
        } catch {
          // Aviso é cortesia; a mensagem já está na caixa.
        }
      }
      return { success: true, data: await caixa(pacienteId, "nutricionista") };
    },

    /**
     * Aplicativo: histórico da própria caixa. Vale também com o
     * atendimento pausado — ler o que já foi conversado continua.
     */
    async listarDoPaciente(
      sessaoPacienteId: string,
    ): Promise<MensagensResult<MensagensResponse>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      return {
        success: true,
        data: await caixa(paciente.pacienteId, "paciente"),
      };
    },

    /**
     * Aplicativo: o paciente escreve para a nutricionista. A pausa
     * do atendimento é recusada antes, no guard de permissão da
     * rota (`enviarMensagem`) — aqui a mensagem já pode entrar.
     */
    async enviarDoPaciente(
      sessaoPacienteId: string,
      input: MensagemInput,
    ): Promise<MensagensResult<MensagensResponse>> {
      const paciente = await pacienteDaSessao(sessaoPacienteId);
      if (!paciente) return { success: false, reason: "UNAUTHORIZED" };
      const mensagem = await mensagens.criar({
        pacienteId: paciente.pacienteId,
        autor: "paciente",
        autorId: paciente.contaId,
        texto: input.texto,
      });
      // Aviso no sino da web, sem o texto da mensagem. Best-effort:
      // o serviço de notificações já não lança, e mesmo assim o
      // envio não depende dele.
      await notificacoes?.criar({
        nutricionistaId: paciente.nutricionistaId,
        tipo: "mensagem_paciente",
        titulo: "Mensagem nova do paciente",
        mensagem: `${paciente.pacienteNome} enviou uma mensagem pelo aplicativo.`,
        link: `/app/paciente?id=${paciente.pacienteId}&aba=Mensagens`,
        pacienteId: paciente.pacienteId,
        chave: `mensagem-paciente:${mensagem.id}`,
      });
      return {
        success: true,
        data: await caixa(paciente.pacienteId, "paciente"),
      };
    },
  };
}

export type MensagemPacienteService = ReturnType<
  typeof createMensagemPacienteService
>;

function toMensagem(row: MensagemPacienteRow): MensagemPaciente {
  return {
    id: row.id,
    autor: row.autor,
    texto: row.texto,
    lidaEm: row.lidaEm ? row.lidaEm.toISOString() : null,
    criadoEm: row.criadoEm.toISOString(),
  };
}
