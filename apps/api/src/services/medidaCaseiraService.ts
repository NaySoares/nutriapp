import type {
  ArchiveMedidaCaseiraResult,
  CreateMedidaCaseiraResult,
  ListMedidasCaseirasResult,
  MedidaCaseiraCreateInput,
  MedidaCaseiraPromoverInput,
  MedidaCaseiraRecord,
  MedidaCaseiraUpdateInput,
  PromoverMedidaCaseiraResult,
  UpdateMedidaCaseiraResult,
} from "@salgaapp/shared";
import { montarDescricaoMedida } from "@salgaapp/shared";
import type { SessionRepository } from "../repositories/sessionRepository.js";
import type { MedidaCaseiraRepository } from "../repositories/medidaCaseiraRepository.js";
import type { NutritionistRepository } from "../repositories/nutritionistRepository.js";
import type { AuditRecorder } from "./auditService.js";
import { resolvePersonaOwner, comDetalhesPersona } from "./personaService.js";

/**
 * Governança das medidas caseiras (decisão do usuário, 2026-12-15):
 * - pessoal: cada nutricionista cria as suas para qualquer alimento
 *   (inclusive TACO, sem editar o alimento) e só ela as vê;
 * - padrão do sistema (`criadoPor` nulo): visível para todas, só o
 *   admin edita/arquiva;
 * - "Tornar padrão" do admin COPIA a pessoal (com renomeação opcional,
 *   para a medida "outra" de texto livre ganhar nome curado) — a
 *   original continua pessoal e uma não altera a outra;
 * - planos/receitas já feitos guardam snapshot e nunca mudam.
 * Em modo persona, a dona efetiva é a nutricionista-alvo (mesma regra
 * dos alimentos): o privilégio de admin não vale dentro do espelho.
 */
type MedidaCaseiraServiceDependencies = {
  sessions: SessionRepository;
  medidas: MedidaCaseiraRepository;
  nutritionists: NutritionistRepository;
  audit?: AuditRecorder;
};

export function createMedidaCaseiraService({
  sessions,
  medidas,
  nutritionists,
  audit,
}: MedidaCaseiraServiceDependencies) {
  const isAdmin = async (ownerId: string): Promise<boolean> => {
    const profile = await nutritionists.findProfile(ownerId);
    return profile?.papel === "ADMINISTRADOR";
  };

  /** Editar/arquivar/restaurar: a dona ou o admin; padrão, só o admin. */
  const podeGerenciar = async (
    medida: MedidaCaseiraRecord,
    ownerId: string,
  ): Promise<boolean> => {
    if (medida.criadoPor && medida.criadoPor === ownerId) return true;
    return isAdmin(ownerId);
  };

  const mensagemSemPermissao = (medida: MedidaCaseiraRecord): string =>
    medida.padrao
      ? "Medida padrão do sistema: só um administrador pode alterá-la."
      : "Apenas a nutricionista que criou ou um administrador pode alterar essa medida.";

  return {
    /** Medidas utilizáveis do alimento: padrão + pessoais da dona. */
    async list(
      sessionId: string,
      alimentoId: string,
      personaAlvoId?: string | null,
    ): Promise<ListMedidasCaseirasResult> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;
      const data = await medidas.listVisiveis(alimentoId, dono.ownerId);
      return { success: true, data };
    },

    /** Curadoria do admin: todos os cadastros, agrupáveis por alimento. */
    async listTodas(
      sessionId: string,
      incluirArquivadas: boolean,
      personaAlvoId?: string | null,
    ): Promise<ListMedidasCaseirasResult | { success: false; reason: "FORBIDDEN" }> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;
      if (!(await isAdmin(dono.ownerId))) {
        return { success: false, reason: "FORBIDDEN" };
      }
      const data = await medidas.listTodas(incluirArquivadas);
      return { success: true, data };
    },

    /** Cria medida pessoal da dona efetiva (admin também cria pessoal). */
    async create(
      sessionId: string,
      alimentoId: string,
      input: MedidaCaseiraCreateInput,
      personaAlvoId?: string | null,
    ): Promise<CreateMedidaCaseiraResult> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;

      const alimento = await medidas.findAlimento(alimentoId);
      if (!alimento) return { success: false, reason: "NOT_FOUND" };
      if (alimento.arquivadoEm) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Este alimento está arquivado. Restaure-o para cadastrar medidas nele.",
        };
      }

      const descricao = montarDescricaoMedida(input);
      if (!descricao) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Descreva a medida (ex.: “escumadeira de servir”).",
        };
      }
      const duplicada = await medidas.existeEquivalente({
        alimentoId,
        descricao,
        gramas: input.gramas,
        ownerId: dono.ownerId,
        escopo: "visiveis",
      });
      if (duplicada) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Já existe uma medida “${descricao}” de ${input.gramas} g para este alimento entre as padrão do sistema e as suas.`,
        };
      }

      const result = await medidas.create({
        alimentoId,
        descricao,
        gramas: input.gramas,
        criadoPor: dono.ownerId,
      });
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDIDA_CASEIRA_CRIADA",
        entidade: "medida_caseira",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(
          dono,
          `“${descricao}” (${input.gramas} g) em “${alimento.nome}”`,
        ),
      });
      return { success: true, data: result };
    },

    async update(
      sessionId: string,
      medidaId: string,
      input: MedidaCaseiraUpdateInput,
      personaAlvoId?: string | null,
    ): Promise<UpdateMedidaCaseiraResult> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;

      const existing = await medidas.find(medidaId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, dono.ownerId))) {
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem: mensagemSemPermissao(existing),
        };
      }

      const descricao = montarDescricaoMedida(input);
      if (!descricao) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Descreva a medida (ex.: “escumadeira de servir”).",
        };
      }
      const duplicada = await medidas.existeEquivalente({
        alimentoId: existing.alimentoId,
        descricao,
        gramas: input.gramas,
        // Pessoal compara com o que a dona dela enxerga; padrão, só
        // com as outras padrão.
        ownerId: existing.criadoPor ?? dono.ownerId,
        escopo: existing.padrao ? "padrao" : "visiveis",
        ignorarId: existing.id,
      });
      if (duplicada) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Já existe uma medida “${descricao}” de ${input.gramas} g para este alimento.`,
        };
      }

      const result = await medidas.update(medidaId, {
        descricao,
        gramas: input.gramas,
      });
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDIDA_CASEIRA_ATUALIZADA",
        entidade: "medida_caseira",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(
          dono,
          `“${existing.descricao}” (${existing.gramas} g) → “${descricao}” (${input.gramas} g) em “${existing.alimentoNome ?? ""}”`,
        ),
      });
      return { success: true, data: result };
    },

    async archive(
      sessionId: string,
      medidaId: string,
      personaAlvoId?: string | null,
    ): Promise<ArchiveMedidaCaseiraResult> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;

      const existing = await medidas.find(medidaId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, dono.ownerId))) {
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem: mensagemSemPermissao(existing),
        };
      }

      const result = await medidas.archive(medidaId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDIDA_CASEIRA_ARQUIVADA",
        entidade: "medida_caseira",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(
          dono,
          `“${existing.descricao}” em “${existing.alimentoNome ?? ""}”`,
        ),
      });
      return { success: true, data: result };
    },

    async restore(
      sessionId: string,
      medidaId: string,
      personaAlvoId?: string | null,
    ): Promise<ArchiveMedidaCaseiraResult> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;

      const existing = await medidas.find(medidaId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (!(await podeGerenciar(existing, dono.ownerId))) {
        return {
          success: false,
          reason: "FORBIDDEN",
          mensagem: mensagemSemPermissao(existing),
        };
      }

      const result = await medidas.restore(medidaId);
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDIDA_CASEIRA_RESTAURADA",
        entidade: "medida_caseira",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(
          dono,
          `“${existing.descricao}” em “${existing.alimentoNome ?? ""}”`,
        ),
      });
      return { success: true, data: result };
    },

    /**
     * "Tornar padrão" (só admin): COPIA a medida pessoal como padrão do
     * sistema, com renomeação opcional. A original continua pessoal —
     * editar/arquivar a original depois não altera a padrão, e vice-versa.
     */
    async promover(
      sessionId: string,
      medidaId: string,
      input: MedidaCaseiraPromoverInput,
      personaAlvoId?: string | null,
    ): Promise<PromoverMedidaCaseiraResult> {
      const dono = await resolvePersonaOwner(
        { sessions, nutritionists },
        sessionId,
        personaAlvoId,
      );
      if (!dono.success) return dono;
      if (!(await isAdmin(dono.ownerId))) {
        return { success: false, reason: "FORBIDDEN" };
      }

      const existing = await medidas.find(medidaId);
      if (!existing) return { success: false, reason: "NOT_FOUND" };
      if (existing.padrao) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: "Esta medida já é padrão do sistema.",
        };
      }
      if (existing.arquivadoEm) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem:
            "Esta medida está arquivada. Restaure-a antes de torná-la padrão.",
        };
      }

      const descricao = input.descricao?.trim() || existing.descricao;
      const duplicada = await medidas.existeEquivalente({
        alimentoId: existing.alimentoId,
        descricao,
        gramas: existing.gramas,
        ownerId: dono.ownerId,
        escopo: "padrao",
      });
      if (duplicada) {
        return {
          success: false,
          reason: "INVALID_INPUT",
          mensagem: `Já existe uma medida padrão “${descricao}” de ${existing.gramas} g para este alimento.`,
        };
      }

      const result = await medidas.create({
        alimentoId: existing.alimentoId,
        descricao,
        gramas: existing.gramas,
        criadoPor: null,
      });
      await audit?.record({
        nutricionistaId: dono.auditId,
        acao: "MEDIDA_CASEIRA_PROMOVIDA",
        entidade: "medida_caseira",
        entidadeId: result.id,
        detalhes: comDetalhesPersona(
          dono,
          `“${existing.descricao}” de ${existing.criadoPorNome ?? "nutricionista"} virou padrão como “${descricao}” (${existing.gramas} g) em “${existing.alimentoNome ?? ""}”`,
        ),
      });
      return { success: true, data: result };
    },
  };
}

export type MedidaCaseiraService = ReturnType<typeof createMedidaCaseiraService>;

/** Item de plano/receita que pode carregar uma medida caseira. */
export type ItemComMedida = {
  alimentoId?: string | null;
  medidaId?: string | null;
  medidaDescricao?: string | null;
};

/**
 * Valida o uso de medidas nos itens que o cliente envia (plano do
 * paciente, modelo e receita) e completa o snapshot da descrição:
 * - medida inexistente, de outro alimento ou pessoal de outra
 *   nutricionista é recusada (a pessoal alheia nem existe para quem
 *   envia — usar o id dela não pode vazar nem prescrever);
 * - medida arquivada continua aceita: ela pode já estar prescrita no
 *   plano/receita sendo editado, e arquivar não pode travar a edição;
 * - sem descrição no item, o snapshot nasce da descrição atual da
 *   medida; com descrição, ela é mantida como está (snapshot da
 *   prescrição — renomear a medida depois não reescreve o plano).
 * As gramas do item são a verdade dos macros e não são recalculadas
 * aqui: a conversão quantidade × gramas da medida acontece na tela ao
 * escolher a medida (shared `converterMedidaParaGramas`).
 * Retorna a mensagem de erro, ou null quando está tudo válido.
 * Muta os itens recebidos apenas preenchendo `medidaDescricao` ausente.
 */
export async function validarUsoMedidas(
  medidas: Pick<MedidaCaseiraRepository, "find">,
  ownerId: string,
  itens: ItemComMedida[],
): Promise<string | null> {
  const cache = new Map<string, MedidaCaseiraRecord | null>();
  for (const item of itens) {
    if (!item.medidaId) continue;
    if (!cache.has(item.medidaId)) {
      cache.set(item.medidaId, await medidas.find(item.medidaId));
    }
    const medida = cache.get(item.medidaId) ?? null;
    if (!medida || (item.alimentoId && medida.alimentoId !== item.alimentoId)) {
      return "Uma das medidas caseiras informadas não pertence ao alimento do item. Recarregue a tela e escolha a medida novamente.";
    }
    if (medida.criadoPor !== null && medida.criadoPor !== ownerId) {
      return "Uma das medidas caseiras informadas não está disponível para você. Recarregue a tela e escolha a medida novamente.";
    }
    if (!item.medidaDescricao?.trim()) {
      item.medidaDescricao = medida.descricao;
    }
  }
  return null;
}

/** Item de plano que pode carregar substitutos e "alimento especial". */
export type ItemPlanoComMedida = ItemComMedida & {
  substitutos?: ItemComMedida[] | null;
  refeicaoEspecial?: { itens?: ItemComMedida[] | null } | null;
};

/**
 * Itens de todas as refeições de um plano (modelo ou do paciente),
 * incluindo os substitutos de cada item e os alimentos de dentro de
 * um "alimento especial": eles também carregam medida caseira, então
 * passam pela mesma validação de uso (medida de outro alimento ou
 * pessoal de outra nutricionista é recusada em qualquer nível).
 */
export function itensDasRefeicoes(
  refeicoes: { itens?: ItemPlanoComMedida[] | null }[],
): ItemComMedida[] {
  return refeicoes.flatMap((refeicao) =>
    (refeicao.itens ?? []).flatMap((item) => [
      item,
      ...(item.substitutos ?? []),
      ...(item.refeicaoEspecial?.itens ?? []),
    ]),
  );
}
