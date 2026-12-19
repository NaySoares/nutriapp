import "fastify";
import type { readAccessToken } from "../controllers/authController.js";

declare module "fastify" {
  interface FastifyRequest {
    authSession: NonNullable<ReturnType<typeof readAccessToken>> | null;
    /** Id da sessão do paciente no aplicativo (Bearer), quando autenticado pelo guard do paciente. */
    pacienteSession: string | null;
  }
}