import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNotificationScheduler,
  NOTIFICATION_SCHEDULER_INTERVAL_MS,
} from "./notificationScheduler.js";

describe("NOTIFICATION_SCHEDULER_INTERVAL_MS", () => {
  it("acorda a cada 5 minutos", () => {
    expect(NOTIFICATION_SCHEDULER_INTERVAL_MS).toBe(5 * 60 * 1000);
  });
});

describe("createNotificationScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function servicoMock() {
    return {
      rodarRegrasParaTodos: vi.fn().mockResolvedValue(undefined),
      enviarEmailsPendentes: vi
        .fn()
        .mockResolvedValue({ enviados: 0, ignorados: 0, falhas: 0 }),
    };
  }

  it("roda o motor a cada intervalo e para ao desligar", async () => {
    const servico = servicoMock();
    const scheduler = createNotificationScheduler(servico, {
      intervalMs: 1000,
    });
    scheduler.start();
    expect(servico.rodarRegrasParaTodos).not.toHaveBeenCalled();
    expect(servico.enviarEmailsPendentes).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    expect(servico.enviarEmailsPendentes).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(3);
    expect(servico.enviarEmailsPendentes).toHaveBeenCalledTimes(3);
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(3);
    expect(servico.enviarEmailsPendentes).toHaveBeenCalledTimes(3);
  });

  it("envia os e-mails depois do motor, no mesmo tick", async () => {
    const servico = servicoMock();
    const ordem: string[] = [];
    servico.rodarRegrasParaTodos.mockImplementation(async () => {
      ordem.push("regras");
    });
    servico.enviarEmailsPendentes.mockImplementation(async () => {
      ordem.push("emails");
      return { enviados: 0, ignorados: 0, falhas: 0 };
    });
    const scheduler = createNotificationScheduler(servico, {
      intervalMs: 1000,
    });
    await scheduler.runOnce();
    expect(ordem).toEqual(["regras", "emails"]);
  });

  it("start duas vezes não cria dois laços", async () => {
    const servico = servicoMock();
    const scheduler = createNotificationScheduler(servico, {
      intervalMs: 1000,
    });
    scheduler.start();
    scheduler.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    expect(servico.enviarEmailsPendentes).toHaveBeenCalledTimes(1);
    scheduler.stop();
  });

  it("não acumula execuções quando o motor demora mais que o intervalo", async () => {
    let resolvers: Array<() => void> = [];
    const servico = servicoMock();
    servico.rodarRegrasParaTodos = vi.fn(
      () => new Promise<void>((resolve) => resolvers.push(resolve))
    );
    const scheduler = createNotificationScheduler(servico, {
      intervalMs: 1000,
    });
    scheduler.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    // O tick seguinte acontece com o motor ainda rodando: é pulado.
    await vi.advanceTimersByTimeAsync(1000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    resolvers.forEach((resolve) => resolve());
    resolvers = [];
    await vi.advanceTimersByTimeAsync(1000);
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it("runOnce executa uma passada imediata e registra o erro sem lançar", async () => {
    const servico = servicoMock();
    servico.rodarRegrasParaTodos = vi
      .fn()
      .mockRejectedValueOnce(new Error("banco fora do ar"));
    const log = { error: vi.fn() };
    const scheduler = createNotificationScheduler(servico, { log });
    await expect(scheduler.runOnce()).resolves.toBeUndefined();
    expect(servico.rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("banco fora do ar")
    );
  });

  it("stop sem start não faz nada", () => {
    const scheduler = createNotificationScheduler(servicoMock());
    expect(() => scheduler.stop()).not.toThrow();
  });
});
