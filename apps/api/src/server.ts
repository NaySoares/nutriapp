import "dotenv/config";
import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "0.0.0.0";

// Sem top-level await: o pacote é CommonJS (sem `"type": "module"`) e o
// `tsc` rejeita `await` no topo do arquivo.
async function main(): Promise<void> {
  // O agendador de notificações roda junto com a API (laço de 5 min).
  const app = await buildApp(undefined, undefined, {
    notificationScheduler: { enabled: true },
  });
  try {
    await app.listen({ port, host });
  } catch (error: unknown) {
    app.log.error(error);
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
