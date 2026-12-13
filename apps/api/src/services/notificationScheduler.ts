import type { createNotificationService } from "./notificationService.js";

/**
 * Agendador das notificações: um laço dentro da própria API que acorda
 * a cada intervalo, roda o motor de regras para todos os
 * nutricionistas e, em seguida, envia por e-mail os avisos novos dos
 * tipos elegíveis (ver notificationEmailService.ts). Funciona
 * localmente enquanto o sistema estiver rodando (containers no ar) e
 * igual em produção depois, sem mudar nada.
 *
 * A criação é idempotente (chave única por aviso), então rodar duas vezes
 * — ou perder uma janela com o sistema desligado — não duplica nada: a
 * derivação na leitura (`GET /notifications`) cobre as janelas perdidas.
 * O e-mail também não duplica: cada aviso é marcado com `emailEnviadoEm`
 * no envio, e só avisos das últimas 24h são enviados.
 *
 * O agendador NÃO inicia sozinho: `buildApp` só o liga quando a opção
 * `notificationScheduler.enabled` é passada (o `server.ts` liga; os
 * testes não passam a opção, então nenhum timer existe neles).
 */
export const NOTIFICATION_SCHEDULER_INTERVAL_MS = 5 * 60 * 1000;

export type NotificationScheduler = ReturnType<
  typeof createNotificationScheduler
>;

export function createNotificationScheduler(
  service: Pick<
    ReturnType<typeof createNotificationService>,
    "rodarRegrasParaTodos" | "enviarEmailsPendentes"
  >,
  options: {
    intervalMs?: number;
    log?: { error: (message: string) => void };
  } = {}
) {
  const intervalMs = options.intervalMs ?? NOTIFICATION_SCHEDULER_INTERVAL_MS;
  let timer: NodeJS.Timeout | null = null;
  let emExecucao = false;

  async function tick(): Promise<void> {
    // Nunca acumula execuções: se a anterior ainda roda, pula o tick.
    if (emExecucao) return;
    emExecucao = true;
    try {
      await service.rodarRegrasParaTodos();
      // O envio por e-mail roda depois das regras, no mesmo tick: os
      // avisos criados agora (e os das janelas perdidas, derivados na
      // leitura anterior) vão por e-mail sem esperar o próximo ciclo.
      await service.enviarEmailsPendentes();
    } catch (error) {
      options.log?.error(
        `Agendador de notificações falhou: ${
          error instanceof Error ? error.message : "erro desconhecido"
        }`
      );
    } finally {
      emExecucao = false;
    }
  }

  return {
    start(): void {
      if (timer) return;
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
