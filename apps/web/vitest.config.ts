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
    // asyncUtilTimeout de 5s para as esperas findBy*/waitFor de toda a
    // suíte (ver vitest.setup.ts): o padrão de 1s estourava de forma
    // intermitente em runner de CI carregado.
    setupFiles: ["./vitest.setup.ts"],
    // Timeout maior que o padrão (5s): telas pesadas (ex.: página do
    // paciente, planos do paciente) levam vários segundos sob carga —
    // o teste web mais lento mediu 7,4s localmente, e cada teste faz
    // várias esperas em sequência. 30s dá folga sem mascarar
    // travamento real (mesmo teto já usado nos testes pesados da api).
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
