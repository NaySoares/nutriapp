import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRetencaoScheduler,
  RETENCAO_SCHEDULER_INTERVAL_MS,
} from "./retencaoScheduler.js";

describe("RETENCAO_SCHEDULER_INTERVAL_MS", () => {
  it("acorda uma vez por dia", () => {
    expect(RETENCAO_SCHEDULER_INTERVAL_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe("createRetencaoScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("roda na subida e depois a cada intervalo; para ao desligar", async () => {
    const executarRetencao = vi.fn(async () => undefined);
    const scheduler = createRetencaoScheduler(
      { executarRetencao: executarRetencao as never },
      { intervalMs: 1000 },
    );
    scheduler.start();
    // Primeira passada imediata: reinício não adia o apagamento.
    await vi.advanceTimersByTimeAsync(0);
    expect(executarRetencao).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(executarRetencao).toHaveBeenCalledTimes(3);
    scheduler.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(executarRetencao).toHaveBeenCalledTimes(3);
  });

  it("start duas vezes não cria dois laços", async () => {
    const executarRetencao = vi.fn(async () => undefined);
    const scheduler = createRetencaoScheduler(
      { executarRetencao: executarRetencao as never },
      { intervalMs: 1000 },
    );
    scheduler.start();
    scheduler.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(executarRetencao).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it("falha da passada vira log e não derruba o laço", async () => {
    const executarRetencao = vi
      .fn()
      .mockRejectedValueOnce(new Error("banco fora do ar"))
      .mockResolvedValue(undefined);
    const log = { error: vi.fn() };
    const scheduler = createRetencaoScheduler(
      { executarRetencao: executarRetencao as never },
      { intervalMs: 1000, log },
    );
    await scheduler.runOnce();
    expect(log.error).toHaveBeenCalledWith(
      expect.stringContaining("banco fora do ar"),
    );
    await scheduler.runOnce();
    expect(executarRetencao).toHaveBeenCalledTimes(2);
  });
});
