import { defineConfig } from "vitest/config";

// O Next compila JSX com o runtime automático (sem precisar importar React);
// sem esta configuração o vitest usaria o runtime clássico e os componentes
// .tsx falhariam com "React is not defined". O ambiente padrão continua
// sendo node; os testes de renderização pedem jsdom por arquivo com
// `// @vitest-environment jsdom`. `globals: true` permite que o
// @testing-library/react limpe o DOM automaticamente entre os testes.
export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  test: {
    globals: true,
    // Timeout maior que o padrão (5s): telas pesadas (ex.: página do
    // paciente) estouram os 5s em runner de CI carregado e falham de
    // forma intermitente, mesmo com o código correto. 15s dá folga sem
    // mascarar travamento real.
    testTimeout: 15_000,
  },
});
