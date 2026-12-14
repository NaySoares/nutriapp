import { defineConfig } from "vitest/config";

// Timeout maior que o padrão (5s): testes que fazem hash argon2 de verdade
// (ex.: rateLimit > limita o cadastro, que cadastra várias contas em
// sequência) estouram os 5s em runner de CI carregado e falham de forma
// intermitente, mesmo com o código correto. 15s dá folga sem mascarar
// travamento real.
export default defineConfig({
  test: {
    testTimeout: 15_000,
  },
});
