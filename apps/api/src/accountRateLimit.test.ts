import { describe, expect, it } from "vitest";
import {
  AccountRateLimiter,
  EMAIL_ACCOUNT_LIMIT,
  LOGIN_ACCOUNT_LIMIT,
} from "./accountRateLimit.js";

// Relógio manual: nenhum teste depende de tempo real ou de timers.
function relogioManual(inicio = 1_000_000) {
  let agora = inicio;
  return {
    agora: () => agora,
    avancar: (ms: number) => {
      agora += ms;
    },
  };
}

const MINUTO = 60_000;

describe("AccountRateLimiter — login (contador mantido após bloqueio)", () => {
  it("bloqueia após 5 falhas, por 1 minuto", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora);

    for (let i = 0; i < 4; i++) limiter.registrarTentativa("maria@example.com");
    expect(limiter.verificar("maria@example.com")).toEqual({ bloqueado: false });

    limiter.registrarTentativa("maria@example.com");
    expect(limiter.verificar("maria@example.com")).toEqual({
      bloqueado: true,
      retryAfterMs: MINUTO,
    });

    relogio.avancar(MINUTO - 1);
    expect(limiter.verificar("maria@example.com")).toEqual({
      bloqueado: true,
      retryAfterMs: 1,
    });
    relogio.avancar(1);
    expect(limiter.verificar("maria@example.com")).toEqual({ bloqueado: false });
  });

  it("o bloqueio é progressivo: cada nova falha após o fim dobra a duração, até o teto de 60 min", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora);
    const chave = "maria@example.com";

    for (let i = 0; i < 5; i++) limiter.registrarTentativa(chave);
    // Bloqueios esperados: 1, 2, 4, 8, 16, 32, 60 (teto), 60 minutos.
    for (const minutos of [1, 2, 4, 8, 16, 32, 60, 60]) {
      expect(limiter.verificar(chave)).toEqual({
        bloqueado: true,
        retryAfterMs: minutos * MINUTO,
      });
      relogio.avancar(minutos * MINUTO);
      expect(limiter.verificar(chave)).toEqual({ bloqueado: false });
      // Uma única falha nova já rebloqueia, dobrado.
      limiter.registrarTentativa(chave);
    }
  });

  it("tentativas durante o bloqueio não estendem o prazo", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora);
    const chave = "maria@example.com";

    for (let i = 0; i < 5; i++) limiter.registrarTentativa(chave);
    relogio.avancar(30_000);
    for (let i = 0; i < 20; i++) limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({
      bloqueado: true,
      retryAfterMs: 30_000,
    });
    relogio.avancar(30_000);
    expect(limiter.verificar(chave)).toEqual({ bloqueado: false });
  });

  it("sucesso apaga o histórico: são necessárias 5 falhas novas para bloquear de novo", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora);
    const chave = "maria@example.com";

    for (let i = 0; i < 5; i++) limiter.registrarTentativa(chave);
    relogio.avancar(MINUTO);
    limiter.registrarSucesso(chave);

    for (let i = 0; i < 4; i++) limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({ bloqueado: false });
    limiter.registrarTentativa(chave);
    // Nível também zerou: o bloqueio volta a ser o de 1 minuto.
    expect(limiter.verificar(chave)).toEqual({
      bloqueado: true,
      retryAfterMs: MINUTO,
    });
  });

  it("sem atividade pela janela (1 h), o histórico é esquecido", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora);
    const chave = "maria@example.com";

    for (let i = 0; i < 5; i++) limiter.registrarTentativa(chave);
    relogio.avancar(MINUTO);
    limiter.registrarTentativa(chave); // rebloqueio de 2 min (nível 1)
    relogio.avancar(2 * MINUTO + 60 * MINUTO + 1);

    for (let i = 0; i < 4; i++) limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({ bloqueado: false });
    limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({
      bloqueado: true,
      retryAfterMs: MINUTO,
    });
  });

  it("o balde é por conta: bloquear uma não afeta outra", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(LOGIN_ACCOUNT_LIMIT, relogio.agora);

    for (let i = 0; i < 5; i++) limiter.registrarTentativa("maria@example.com");
    expect(limiter.verificar("maria@example.com").bloqueado).toBe(true);
    expect(limiter.verificar("joao@example.com")).toEqual({ bloqueado: false });
  });
});

describe("AccountRateLimiter — e-mail (contador zera ao bloquear)", () => {
  it("bloqueia após 3 pedidos por 15 min; depois permite 3 novos antes do bloqueio dobrado", () => {
    const relogio = relogioManual();
    const limiter = new AccountRateLimiter(EMAIL_ACCOUNT_LIMIT, relogio.agora);
    const chave = "maria@example.com";

    for (let i = 0; i < 3; i++) limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({
      bloqueado: true,
      retryAfterMs: 15 * MINUTO,
    });

    relogio.avancar(15 * MINUTO);
    for (let i = 0; i < 2; i++) limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({ bloqueado: false });
    limiter.registrarTentativa(chave);
    expect(limiter.verificar(chave)).toEqual({
      bloqueado: true,
      retryAfterMs: 30 * MINUTO,
    });
  });
});
