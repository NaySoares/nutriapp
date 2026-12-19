import { defineConfig } from "vitest/config";

// Timeout maior que o padrão (5s): testes que fazem hash argon2 de verdade
// (ex.: rateLimit, que cadastra/loga várias contas em sequência) levam
// vários segundos sob carga — o mais lento mediu 10,7s localmente e
// outros passam de 5s sem timeout próprio. 30s, o mesmo teto já usado
// nos testes pesados individuais, dá folga sem mascarar travamento real.
export default defineConfig({
  test: {
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
