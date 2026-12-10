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

  it("roda o motor a cada intervalo e para ao desligar", async () => {
    const rodarRegrasParaTodos = vi.fn().mockResolvedValue(undefined);
    const scheduler = createNotificationScheduler(
      { rodarRegrasParaTodos },
      { intervalMs: 1000 }
    );
    scheduler.start();
    expect(rodarRegrasParaTodos).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(3);
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(3);
  });

  it("start duas vezes não cria dois laços", async () => {
    const rodarRegrasParaTodos = vi.fn().mockResolvedValue(undefined);
    const scheduler = createNotificationScheduler(
      { rodarRegrasParaTodos },
      { intervalMs: 1000 }
    );
    scheduler.start();
    scheduler.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    scheduler.stop();
  });

  it("não acumula execuções quando o motor demora mais que o intervalo", async () => {
    let resolvers: Array<() => void> = [];
    const rodarRegrasParaTodos = vi.fn(
      () => new Promise<void>((resolve) => resolvers.push(resolve))
    );
    const scheduler = createNotificationScheduler(
      { rodarRegrasParaTodos },
      { intervalMs: 1000 }
    );
    scheduler.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    // O tick seguinte acontece com o motor ainda rodando: é pulado.
    await vi.advanceTimersByTimeAsync(1000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    resolvers.forEach((resolve) => resolve());
    resolvers = [];
    await vi.advanceTimersByTimeAsync(1000);
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it("runOnce executa uma passada imediata e registra o erro sem lançar", async () => {
    const rodarRegrasParaTodos = vi
      .fn()
      .mockRejectedValueOnce(new Error("banco fora do ar"));
    const log = { error: vi.fn() };
    const scheduler = createNotificationScheduler(
      { rodarRegrasParaTodos },
      { log }
    );
    await expect(scheduler.runOnce()).resolves.toBeUndefined();
    expect(rodarRegrasParaTodos).toHaveBeenCalledTimes(1);
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("banco fora do ar")
    );
  });

  it("stop sem start não faz nada", () => {
    const scheduler = createNotificationScheduler({
      rodarRegrasParaTodos: vi.fn().mockResolvedValue(undefined),
    });
    expect(() => scheduler.stop()).not.toThrow();
  });
});
