import type { FastifyReply, FastifyRequest } from "fastify";
import { foodIdSchema, foodUpdateSchema, foodCreateSchema } from "@salgaapp/shared";
import { requireSession } from "../middleware/authenticate.js";
import { personaAlvoId } from "../utils/personaHeader.js";
import type { FoodService } from "../services/foodService.js";
import { FoodFilters } from "../repositories/foodRepository.js";
import { FonteAlimento } from "@prisma/client/wasm";
import { sendErrorReply } from "../utils/errorReply.js";

export function createFoodController(service: FoodService) {
  return {
    list: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const filters = toFilter(request.query)
      const idsParam = (request.query as { ids?: string }).ids;

      if (idsParam) {
        const ids = validateIdsParam(idsParam, reply);

        if (!ids) return; // ids inválidos, já enviou resposta de erro
        const result = await service.listByIds(sessionId, ids as string[], personaAlvoId(request));

        if (!result.success) return sendErrorReply(result, reply);
        return reply.send(result.data);
      }

      const result = await service.list(sessionId, filters, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);
      return reply.send(result.data);
    },

    /**
     * Grupos (categorias) reais do catálogo, para o filtro da tela de
     * Alimentos. Rota estática antes de `/foods/:id` (não há GET por id,
     * mas a ordem deixa a intenção explícita).
     */
    listGrupos: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const result = await service.listGrupos(sessionId, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ grupos: result.data });
    },

    create: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      const input = foodCreateSchema.safeParse(request.body);

      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.create(sessionId, input.data, personaAlvoId(request));

      if (!result.success) return sendErrorReply(result, reply);
      return reply.status(201).send({
        alimento: result.data,
        ...(result.avisos && result.avisos.length > 0 ? { similares: result.avisos } : {}),
      });
    },

    update: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = foodIdSchema.safeParse((request.params as { id?: string }).id);
      const input = foodUpdateSchema.safeParse(request.body);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      if (!input.success) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, input.error.flatten());

      const result = await service.update(sessionId, id.data, input.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ alimento: result.data });
    },

    remove: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = foodIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const result = await service.remove(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ status: "ok" });
    },

    archive: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = foodIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const result = await service.archive(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ alimento: result.data });
    },

    restore: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = foodIdSchema.safeParse((request.params as { id?: string }).id);

      if (!id.success) return sendErrorReply({ success: false, reason: "NOT_FOUND" }, reply);
      const result = await service.restore(sessionId, id.data, personaAlvoId(request));
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ alimento: result.data });
    },

    /**
     * Mescla um duplicado no canônico (rota /admin: só administradores
     * passam pelo requireAdmin). Body: { paraId } — o alimento canônico.
     */
    merge: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);
      const id = foodIdSchema.safeParse((request.params as { id?: string }).id);
      const body = request.body as { paraId?: string };
      const paraId = typeof body?.paraId === "string"
        ? foodIdSchema.safeParse(body.paraId)
        : { success: false as const };

      if (!id.success || !paraId.success) {
        return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, {
          paraId: "Informe o alimento canônico para a mesclagem.",
        });
      }

      const result = await service.merge(sessionId, id.data, paraId.data);
      if (!result.success) return sendErrorReply(result, reply);

      return reply.send({ mesclagem: result.data });
    },

    /**
     * Importação em massa por CSV (rota /admin: só administradores passam
     * pelo requireAdmin). Recebe multipart/form-data com `arquivo` (.csv)
     * e `sobrescrever` ("true"/"false").
     */
    importFoods: async (request: FastifyRequest, reply: FastifyReply) => {
      const sessionId = requireSession(request);

      let csvText: string | null = null;
      let sobrescrever = false;
      for await (const part of request.parts()) {
        if (part.type === "file") {
          if (!part.filename.toLowerCase().endsWith(".csv")) {
            return sendErrorReply(
              { success: false, reason: "INVALID_INPUT" },
              reply,
              { arquivo: "Selecione um arquivo .csv." },
            );
          }
          // BusboyFileStream não tem toBuffer: coleta os chunks manualmente.
          const chunks: Buffer[] = [];
          for await (const chunk of part.file) {
            chunks.push(
              Buffer.isBuffer(chunk)
                ? chunk
                : Buffer.from(chunk as string | Uint8Array),
            );
          }
          csvText = Buffer.concat(chunks).toString("utf-8");
        } else if (part.fieldname === "sobrescrever") {
          sobrescrever = part.value === "true";
        }
      }

      if (csvText === null) {
        return sendErrorReply(
          { success: false, reason: "INVALID_INPUT" },
          reply,
          { arquivo: "Selecione um arquivo .csv." },
        );
      }

      const result = await service.importFoods(sessionId, { csvText, sobrescrever });
      if (!result.success) return sendErrorReply(result, reply);
      return reply.send({ importacao: result.data });
    }
  };
}

function toFilter(filters: unknown): FoodFilters {
  if (!filters || typeof filters !== "object") return {};
  const f = filters as Record<string, unknown>;
  const result: FoodFilters = {};
  if (typeof f.q === "string") result.q = f.q;
  if (typeof f.fonte === "string") result.fonte = f.fonte as FonteAlimento;
  if (typeof f.grupo === "string") result.grupo = f.grupo;
  if (typeof f.page === "string" && !isNaN(parseInt(f.page))) result.page = parseInt(f.page);
  if (typeof f.pageSize === "string" && !isNaN(parseInt(f.pageSize))) result.pageSize = parseInt(f.pageSize);
  if (f.incluirArquivados === "true") result.incluirArquivados = true;
  return result;
}

function validateIdsParam(idsParam: string, reply: FastifyReply) {
  const ids = idsParam.split(",").map(id => id.trim()).filter(id => id !== "");
  const invalidIds = ids.filter(id => !foodIdSchema.safeParse(id).success);

  if (ids.length === 0) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, "Informe pelo menos um ID válido para a busca." );

  if (invalidIds.length > 0) return sendErrorReply({ success: false, reason: "INVALID_INPUT" }, reply, { id: `Os seguintes IDs são inválidos: ${invalidIds.join(", ")}` });

  return ids;
}
