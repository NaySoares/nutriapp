import type { createRetencaoService } from "./retencaoService.js";

/**
 * Agendador da retenção de dados (ver retencaoService.ts): um laço
 * diário dentro da própria API, no mesmo padrão do agendador de
 * notificações (start/stop/unref, sem acumular execuções). Retenção
 * não precisa do ritmo de 5 min das notificações: uma passada por
 * dia basta para prazos de meses/anos.
 *
 * A primeira passada roda logo na subida (assíncrona, sem travar o
 * boot): assim reinícios frequentes não adiam o apagamento para
 * sempre, e uma janela perdida com o sistema desligado é coberta na
 * volta. A rotina é idempotente, então rodar a mais não muda nada.
 *
 * Como o de notificações, NÃO inicia sozinho: o `buildApp` só o liga
 * junto com a opção `notificationScheduler.enabled` (o `server.ts`
 * liga; os testes não passam a opção, então nenhum timer existe
 * neles).
 */
export const RETENCAO_SCHEDULER_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type RetencaoScheduler = ReturnType<typeof createRetencaoScheduler>;

export function createRetencaoScheduler(
  service: Pick<ReturnType<typeof createRetencaoService>, "executarRetencao">,
  options: {
    intervalMs?: number;
    log?: { error: (message: string) => void };
  } = {},
) {
  const intervalMs = options.intervalMs ?? RETENCAO_SCHEDULER_INTERVAL_MS;
  let timer: NodeJS.Timeout | null = null;
  let emExecucao = false;

  async function tick(): Promise<void> {
    // Nunca acumula execuções: se a anterior ainda roda, pula o tick.
    if (emExecucao) return;
    emExecucao = true;
    try {
      await service.executarRetencao();
    } catch (error) {
      options.log?.error(
        `Agendador de retenção de dados falhou: ${
          error instanceof Error ? error.message : "erro desconhecido"
        }`,
      );
    } finally {
      emExecucao = false;
    }
  }

  return {
    start(): void {
      if (timer) return;
      // Primeira passada imediata (ver o comentário do módulo).
      void tick();
      timer = setInterval(() => {
        void tick();
      }, intervalMs);
      // Não segura o processo aberto sozinho (ex.: testes, shutdown).
      if (typeof timer.unref === "function") timer.unref();
    },

    stop(): void {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },

    /** Uma passada imediata (uso em testes e na inicialização manual). */
    async runOnce(): Promise<void> {
      await tick();
    },
  };
}
