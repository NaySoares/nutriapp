import argon2 from "argon2";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TERMO_VERSAO_ATUAL } from "@salgaapp/shared";
import type {
  ContaPacienteComVinculo,
  ContaPacienteRepository,
} from "../repositories/contaPacienteRepository.js";
import { createAcessoPacienteService } from "./acessoPacienteService.js";
import { createPacienteAuthService } from "./pacienteAuthService.js";
import { createPatientService } from "./patientService.js";
import { tokenHash } from "./authService.js";

process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ??
  "segredo-de-teste-com-mais-de-32-caracteres!!";

const NUTRI_A = "00000000-0000-4000-8000-0000000000a1";
const NUTRI_B = "00000000-0000-4000-8000-0000000000b1";
const PACIENTE_A = "00000000-0000-4000-8000-0000000000a2";
const PACIENTE_B = "00000000-0000-4000-8000-0000000000b2";
const SESSAO_A = "00000000-0000-4000-8000-0000000000a3";
const SESSAO_B = "00000000-0000-4000-8000-0000000000b3";
const SENHA_PADRAO = "padrao-do-sistema-1!";

type PacienteFake = {
  id: string;
  nutricionistaId: string;
  nome: string;
  email: string | null;
  telefone?: string | null;
  dataNascimento?: string | null;
  arquivadoEm: Date | null;
  /** Estado da nutricionista vinculada (vínculo/permissões, pacote 3). */
  nutricionistaDeletadoEm?: Date | null;
  assinaturaNutricionista?:
    | {
        status: "ativa" | "inadimplente" | "cancelada" | "teste" | "vip";
        currentPeriodEnd: Date | null;
        trialFimEm: Date | null;
        cancelAtPeriodEnd: boolean;
        atualizadoEm: Date;
        cobrancas: Array<{ vencimento: Date }>;
      }
    | null;
};

let pacientes: PacienteFake[];
let contas: ContaPacienteComVinculo[];
let sessoesPaciente: Array<{
  id: string;
  contaPacienteId: string;
  refreshTokenHash: string;
  expiraEm: Date;
  revogadaEm: Date | null;
  criadoEm: Date;
}>;
let refreshAnteriores: Array<{ sessaoId: string; tokenHash: string }>;
let consentimentos: Array<{
  contaPacienteId: string;
  versaoTermo: string;
  aceitoEm: Date;
  ip: string;
}>;
let senhaPadrao: string | null;
let auditoria: Array<Record<string, unknown>>;
let seq: number;

function vinculo(conta: ContaPacienteComVinculo): ContaPacienteComVinculo {
  const paciente = pacientes.find((p) => p.id === conta.pacienteId)!;
  return {
    ...conta,
    paciente: {
      id: paciente.id,
      nome: paciente.nome,
      email: paciente.email,
      telefone: paciente.telefone ?? null,
      dataNascimento: paciente.dataNascimento ?? null,
      arquivadoEm: paciente.arquivadoEm,
      nutricionistaId: paciente.nutricionistaId,
      nutricionista: {
        id: paciente.nutricionistaId,
        nome:
          paciente.nutricionistaId === NUTRI_A ? "Ana Souza" : "Beatriz Lima",
        prefixoNome: "dra",
        bloqueadoEm: null,
        deletadoEm: paciente.nutricionistaDeletadoEm ?? null,
        papel: "NUTRICIONISTA" as const,
        restauradaEm: null,
        assinatura:
          paciente.assinaturaNutricionista === undefined
            ? {
                status: "ativa" as const,
                currentPeriodEnd: new Date(Date.now() + 20 * 86400000),
                trialFimEm: null,
                cancelAtPeriodEnd: false,
                atualizadoEm: new Date(),
                cobrancas: [],
              }
            : paciente.assinaturaNutricionista,
      },
    },
  };
}

function fakeContasRepo(): ContaPacienteRepository {
  const revogarSessoes = async (contaId: string, except?: string) => {
    let count = 0;
    for (const sessao of sessoesPaciente) {
      if (
        sessao.contaPacienteId === contaId &&
        !sessao.revogadaEm &&
        sessao.id !== except
      ) {
        sessao.revogadaEm = new Date();
        count += 1;
      }
    }
    return count;
  };
  const sessaoValida = (sessao: (typeof sessoesPaciente)[number]) =>
    !sessao.revogadaEm && sessao.expiraEm > new Date()
      ? {
          id: sessao.id,
          contaPacienteId: sessao.contaPacienteId,
          criadoEm: sessao.criadoEm,
          contaPaciente: vinculo(
            contas.find((c) => c.id === sessao.contaPacienteId)!,
          ),
        }
      : null;

  return {
    findByPacienteId: async (pacienteId: string) => {
      const conta = contas.find((c) => c.pacienteId === pacienteId);
      return conta ? vinculo(conta) : null;
    },
    findAtivaByEmail: async (email: string) => {
      const conta = contas.find((c) => c.email === email && !c.revogadoEm);
      return conta ? vinculo(conta) : null;
    },
    create: async (data: { pacienteId: string; email: string; senhaHash: string; deveTrocarSenhaEm: Date; liberadoEm: Date; liberadoPorId: string }) => {
      const conta = {
        id: `conta-${++seq}`,
        pacienteId: data.pacienteId,
        email: data.email,
        senhaHash: data.senhaHash,
        deveTrocarSenhaEm: data.deveTrocarSenhaEm,
        liberadoEm: data.liberadoEm,
        revogadoEm: null,
        ultimoLoginEm: null,
      } as ContaPacienteComVinculo;
      contas.push(conta);
      return vinculo(conta);
    },
    reativar: async (id: string, data: { email: string; senhaHash: string; deveTrocarSenhaEm: Date; liberadoEm: Date; liberadoPorId: string }) => {
      const conta = contas.find((c) => c.id === id)!;
      Object.assign(conta, data, { revogadoEm: null });
      return vinculo(conta);
    },
    revogarEEncerrarSessoes: async (id: string) => {
      const conta = contas.find((c) => c.id === id)!;
      if (conta.revogadoEm) return 0;
      conta.revogadoEm = new Date();
      await revogarSessoes(id);
      return 1;
    },
    revogarPorPaciente: async (pacienteId: string) => {
      const conta = contas.find((c) => c.pacienteId === pacienteId);
      if (!conta || conta.revogadoEm) return false;
      conta.revogadoEm = new Date();
      await revogarSessoes(conta.id);
      return true;
    },
    resetSenhaEEncerrarSessoes: async (id: string, senhaHash: string) => {
      const conta = contas.find((c) => c.id === id)!;
      conta.senhaHash = senhaHash;
      conta.deveTrocarSenhaEm = new Date();
      await revogarSessoes(id);
    },
    updateSenha: async (id: string, senhaHash: string) => {
      const conta = contas.find((c) => c.id === id)!;
      conta.senhaHash = senhaHash;
      conta.deveTrocarSenhaEm = null;
      return { id };
    },
    registrarUltimoLogin: async (id: string) => {
      contas.find((c) => c.id === id)!.ultimoLoginEm = new Date();
      return { id };
    },
    createSessao: async (data: { contaPacienteId: string; refreshTokenHash: string; expiraEm: Date }) => {
      const sessao = {
        id: `sessao-paciente-${++seq}`,
        ...data,
        revogadaEm: null,
        criadoEm: new Date(),
      };
      sessoesPaciente.push(sessao);
      return { id: sessao.id };
    },
    findSessaoValidaByRefreshHash: async (hash: string) => {
      const sessao = sessoesPaciente.find(
        (s) => s.refreshTokenHash === hash,
      );
      return sessao ? sessaoValida(sessao) : null;
    },
    findSessaoValidaById: async (id: string) => {
      const sessao = sessoesPaciente.find((s) => s.id === id);
      return sessao ? sessaoValida(sessao) : null;
    },
    rotateSessao: async (id: string, hash: string, novoHash: string, expiraEm: Date) => {
      const sessao = sessoesPaciente.find(
        (s) => s.id === id && s.refreshTokenHash === hash && !s.revogadaEm,
      );
      if (!sessao) return 0;
      sessao.refreshTokenHash = novoHash;
      sessao.expiraEm = expiraEm;
      refreshAnteriores.push({ sessaoId: id, tokenHash: hash });
      return 1;
    },
    findRefreshAnterior: async (hash: string) => {
      const anterior = refreshAnteriores.find((a) => a.tokenHash === hash);
      if (!anterior) return null;
      const sessao = sessoesPaciente.find((s) => s.id === anterior.sessaoId)!;
      const conta = contas.find((c) => c.id === sessao.contaPacienteId)!;
      return {
        sessaoId: anterior.sessaoId,
        contaPacienteId: conta.id,
        nutricionistaId: vinculo(conta).paciente.nutricionistaId,
      };
    },
    revokeSessao: async (id: string) => {
      const sessao = sessoesPaciente.find((s) => s.id === id);
      if (!sessao || sessao.revogadaEm) return 0;
      sessao.revogadaEm = new Date();
      return 1;
    },
    revokeSessoes: revogarSessoes,
    findConsentimento: async (contaId: string, versao: string) =>
      consentimentos.find(
        (c) => c.contaPacienteId === contaId && c.versaoTermo === versao,
      ) ?? null,
    findUltimoConsentimento: async (contaId: string) =>
      [...consentimentos]
        .filter((c) => c.contaPacienteId === contaId)
        .sort((a, b) => +b.aceitoEm - +a.aceitoEm)[0] ?? null,
    createConsentimento: async (data: { contaPacienteId: string; versaoTermo: string; aceitoEm: Date; ip: string }) => {
      consentimentos.push(data);
      return data;
    },
  } as unknown as ContaPacienteRepository;
}

function montarServicos() {
  const contasRepo = fakeContasRepo();
  const audit = {
    record: vi.fn(async (input: Record<string, unknown>) => {
      auditoria.push(input);
    }),
  };
  const sessions = {
    findSessionOwner: async (sessionId: string) =>
      sessionId === SESSAO_A ? NUTRI_A : sessionId === SESSAO_B ? NUTRI_B : null,
  };
  const patients = {
    findPatient: async (nutricionistaId: string, pacienteId: string) => {
      const paciente = pacientes.find(
        (p) => p.id === pacienteId && p.nutricionistaId === nutricionistaId,
      );
      return paciente
        ? { ...paciente, arquivadoEm: paciente.arquivadoEm }
        : null;
    },
  };
  const configuracoesSistema = {
    getSenhaPadrao: async () => senhaPadrao,
    updateSenhaPadrao: async (valor: string) => valor,
  };
  const acesso = createAcessoPacienteService({
    sessions: sessions as never,
    patients: patients as never,
    contasPaciente: contasRepo,
    configuracoesSistema,
    audit,
  });
  const pacienteAuth = createPacienteAuthService({
    contasPaciente: contasRepo,
    configuracoesSistema,
    audit,
    cobrancaConfigurada: true,
    suporteEmail: "suporte@axioslab.com.br",
  });
  return { acesso, pacienteAuth, contasRepo, audit };
}

beforeEach(() => {
  pacientes = [
    {
      id: PACIENTE_A,
      nutricionistaId: NUTRI_A,
      nome: "Maria Silva",
      email: "Maria@Example.com",
      telefone: "(91) 99999-0000",
      dataNascimento: "01/01/1990",
      arquivadoEm: null,
    },
    {
      id: PACIENTE_B,
      nutricionistaId: NUTRI_B,
      nome: "João Santos",
      email: "joao@example.com",
      arquivadoEm: null,
    },
  ];
  contas = [];
  sessoesPaciente = [];
  refreshAnteriores = [];
  consentimentos = [];
  senhaPadrao = SENHA_PADRAO;
  auditoria = [];
  seq = 0;
});

describe("liberação do acesso pela nutricionista", () => {
  it("libera com e-mail da ficha normalizado, senha padrão com hash e troca obrigatória", async () => {
    const { acesso } = montarServicos();
    const result = await acesso.liberar(SESSAO_A, PACIENTE_A);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({
      status: "liberado",
      emailLogin: "maria@example.com",
      deveTrocarSenha: true,
      consentimentoPendente: true,
      senhaPadraoConfigurada: true,
    });
    expect(JSON.stringify(result.data)).not.toContain(SENHA_PADRAO);
    const conta = contas[0]!;
    expect(conta.senhaHash).not.toContain(SENHA_PADRAO);
    await expect(argon2.verify(conta.senhaHash, SENHA_PADRAO)).resolves.toBe(
      true,
    );
    expect(auditoria.map((a) => a.acao)).toContain("PACIENTE_ACESSO_LIBERADO");
    expect(JSON.stringify(auditoria)).not.toContain(SENHA_PADRAO);
  });

  it("nutricionista B não vê nem libera paciente da A", async () => {
    const { acesso } = montarServicos();
    await expect(acesso.getEstado(SESSAO_B, PACIENTE_A)).resolves.toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
    await expect(acesso.liberar(SESSAO_B, PACIENTE_A)).resolves.toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
    await expect(acesso.revogar(SESSAO_B, PACIENTE_A)).resolves.toEqual({
      success: false,
      reason: "NOT_FOUND",
    });
    expect(contas).toHaveLength(0);
  });

  it("recusa sem e-mail na ficha e sem senha padrão definida, com orientação", async () => {
    const { acesso } = montarServicos();
    pacientes[0]!.email = null;
    const semEmail = await acesso.liberar(SESSAO_A, PACIENTE_A);
    expect(semEmail).toMatchObject({
      success: false,
      reason: "PACIENTE_SEM_EMAIL",
    });

    pacientes[0]!.email = "maria@example.com";
    senhaPadrao = null;
    const semPadrao = await acesso.liberar(SESSAO_A, PACIENTE_A);
    expect(semPadrao.success).toBe(false);
    if (!semPadrao.success) {
      expect(semPadrao.reason).toBe("SENHA_PADRAO_NAO_CONFIGURADA");
      expect(semPadrao.mensagem).toContain("administrador");
    }
    const estado = await acesso.getEstado(SESSAO_A, PACIENTE_A);
    expect(estado.success && estado.data.senhaPadraoConfigurada).toBe(false);
  });

  it("e-mail já liberado em outra ficha recusa sem vazar de quem é", async () => {
    const { acesso } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    pacientes[1]!.email = "maria@example.com";
    const result = await acesso.liberar(SESSAO_B, PACIENTE_B);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.reason).toBe("EMAIL_EM_USO_NO_APP");
      expect(result.mensagem).not.toContain("Maria");
      expect(result.mensagem).not.toContain("Ana");
    }
  });

  it("liberar de novo quem já está liberado não reseta a senha trocada", async () => {
    const { acesso, pacienteAuth } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    const login = await pacienteAuth.login({
      email: "maria@example.com",
      senha: SENHA_PADRAO,
    });
    expect(login && !("limitado" in login)).toBe(true);
    const hashAntes = contas[0]!.senhaHash;
    const deNovo = await acesso.liberar(SESSAO_A, PACIENTE_A);
    expect(deNovo.success).toBe(true);
    expect(contas[0]!.senhaHash).toBe(hashAntes);
  });
});

describe("login e primeiro acesso do paciente", () => {
  async function liberarELogar() {
    const servicos = montarServicos();
    await servicos.acesso.liberar(SESSAO_A, PACIENTE_A);
    const login = await servicos.pacienteAuth.login({
      email: "MARIA@example.com",
      senha: SENHA_PADRAO,
    });
    if (!login || "limitado" in login) throw new Error("login falhou");
    return { ...servicos, login };
  }

  it("login devolve tokens Bearer, vínculo e pendências", async () => {
    const { login } = await liberarELogar();
    expect(login.accessToken).toBeTruthy();
    expect(login.refreshToken).toBeTruthy();
    expect(login.paciente.nome).toBe("Maria Silva");
    expect(login.nutricionista.nome).toBe("Ana Souza");
    expect(login.pendencias).toEqual({
      deveTrocarSenha: true,
      consentimentoPendente: true,
      versaoTermoAtual: TERMO_VERSAO_ATUAL,
    });
    // Refresh guardado só como hash.
    expect(sessoesPaciente[0]!.refreshTokenHash).toBe(
      tokenHash(login.refreshToken),
    );
  });

  it("erro genérico igual para e-mail desconhecido, senha errada e acesso revogado", async () => {
    const { acesso, pacienteAuth } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    await expect(
      pacienteAuth.login({ email: "ninguem@example.com", senha: SENHA_PADRAO }),
    ).resolves.toBeNull();
    await expect(
      pacienteAuth.login({ email: "maria@example.com", senha: "errada-123!" }),
    ).resolves.toBeNull();
    await acesso.revogar(SESSAO_A, PACIENTE_A);
    await expect(
      pacienteAuth.login({ email: "maria@example.com", senha: SENHA_PADRAO }),
    ).resolves.toBeNull();
    // Auditoria de falha sem e-mail cru.
    expect(JSON.stringify(auditoria)).not.toContain("maria@example.com");
  });

  it("troca obrigatória: recusa igual à atual/padrão e limpa a pendência", async () => {
    const { pacienteAuth, login } = await liberarELogar();
    const sessaoId = sessoesPaciente[0]!.id;
    expect(login.pendencias.deveTrocarSenha).toBe(true);

    await expect(
      pacienteAuth.trocarSenha(sessaoId, {
        senhaAtual: "errada",
        senhaNova: "minha-senha-42!",
      }),
    ).resolves.toMatchObject({ reason: "SENHA_ATUAL_INVALIDA" });
    await expect(
      pacienteAuth.trocarSenha(sessaoId, {
        senhaAtual: SENHA_PADRAO,
        senhaNova: SENHA_PADRAO,
      }),
    ).resolves.toMatchObject({ success: false, reason: "INVALID_INPUT" });

    const trocada = await pacienteAuth.trocarSenha(sessaoId, {
      senhaAtual: SENHA_PADRAO,
      senhaNova: "minha-senha-42!",
    });
    expect(trocada.success).toBe(true);
    if (trocada.success) {
      expect(trocada.pendencias.deveTrocarSenha).toBe(false);
      expect(trocada.pendencias.consentimentoPendente).toBe(true);
    }
    // Senha padrão não entra mais; a nova entra.
    await expect(
      pacienteAuth.login({ email: "maria@example.com", senha: SENHA_PADRAO }),
    ).resolves.toBeNull();
    const relogin = await pacienteAuth.login({
      email: "maria@example.com",
      senha: "minha-senha-42!",
    });
    expect(relogin && !("limitado" in relogin)).toBe(true);
  });

  it("consentimento registra versão/IP e é idempotente; versão velha recusa", async () => {
    const { pacienteAuth } = await liberarELogar();
    const sessaoId = sessoesPaciente[0]!.id;
    await expect(
      pacienteAuth.consentir(
        sessaoId,
        { versaoTermo: "0", aceito: true },
        "203.0.113.10",
      ),
    ).resolves.toMatchObject({ success: false, reason: "INVALID_INPUT" });

    const aceite = await pacienteAuth.consentir(
      sessaoId,
      { versaoTermo: TERMO_VERSAO_ATUAL, aceito: true },
      "203.0.113.10",
    );
    expect(aceite.success).toBe(true);
    expect(consentimentos).toHaveLength(1);
    expect(consentimentos[0]).toMatchObject({
      versaoTermo: TERMO_VERSAO_ATUAL,
      ip: "203.0.113.10",
    });
    await pacienteAuth.consentir(
      sessaoId,
      { versaoTermo: TERMO_VERSAO_ATUAL, aceito: true },
      "203.0.113.11",
    );
    expect(consentimentos).toHaveLength(1);
    const perfil = await pacienteAuth.perfil(sessaoId);
    expect(perfil?.pendencias.consentimentoPendente).toBe(false);
  });

  it("refresh rotaciona e reuso do token antigo revoga todas as sessões", async () => {
    const { pacienteAuth, login } = await liberarELogar();
    const renovado = await pacienteAuth.refresh(login.refreshToken);
    expect(renovado).not.toBeNull();
    expect(renovado!.refreshToken).not.toBe(login.refreshToken);

    // Reapresentar o refresh já rotacionado = sinal de roubo.
    await expect(pacienteAuth.refresh(login.refreshToken)).resolves.toBeNull();
    expect(sessoesPaciente.every((s) => s.revogadaEm)).toBe(true);
    await expect(
      pacienteAuth.refresh(renovado!.refreshToken),
    ).resolves.toBeNull();
    expect(auditoria.map((a) => a.acao)).toContain(
      "PACIENTE_REFRESH_REUTILIZADO",
    );
  });

  it("revogar derruba a sessão aberta e o login; resetar idem com troca obrigatória", async () => {
    const { acesso, pacienteAuth, login } = await liberarELogar();
    const sessaoId = sessoesPaciente[0]!.id;
    await acesso.revogar(SESSAO_A, PACIENTE_A);
    await expect(pacienteAuth.perfil(sessaoId)).resolves.toBeNull();
    await expect(pacienteAuth.refresh(login.refreshToken)).resolves.toBeNull();

    // Liberar de novo reativa com a senha padrão.
    const reliberado = await acesso.liberar(SESSAO_A, PACIENTE_A);
    expect(reliberado.success && reliberado.data.status).toBe("liberado");
    const login2 = await pacienteAuth.login({
      email: "maria@example.com",
      senha: SENHA_PADRAO,
    });
    expect(login2 && !("limitado" in login2)).toBe(true);

    const resetado = await acesso.resetarSenha(SESSAO_A, PACIENTE_A);
    expect(resetado.success && resetado.data.deveTrocarSenha).toBe(true);
    expect(sessoesPaciente.every((s) => s.revogadaEm)).toBe(true);
  });

  it("paciente só enxerga o próprio perfil", async () => {
    const { acesso, pacienteAuth } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    await acesso.liberar(SESSAO_B, PACIENTE_B);
    const loginB = await pacienteAuth.login({
      email: "joao@example.com",
      senha: SENHA_PADRAO,
    });
    if (!loginB || "limitado" in loginB) throw new Error("login falhou");
    const sessaoB = sessoesPaciente.find(
      (s) => s.refreshTokenHash === tokenHash(loginB.refreshToken),
    )!;
    const perfil = await pacienteAuth.perfil(sessaoB.id);
    expect(perfil?.paciente).toMatchObject({
      id: PACIENTE_B,
      nome: "João Santos",
    });
    expect(perfil?.nutricionista.nome).toBe("Beatriz Lima");
  });
});

describe("arquivar paciente derruba o acesso", () => {
  it("archive revoga a conta e encerra as sessões do paciente", async () => {
    const { acesso, pacienteAuth, contasRepo } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    const login = await pacienteAuth.login({
      email: "maria@example.com",
      senha: SENHA_PADRAO,
    });
    expect(login && !("limitado" in login)).toBe(true);

    const patientService = createPatientService({
      sessions: {
        findSessionOwner: async () => NUTRI_A,
      } as never,
      patients: {
        findPatient: async () => ({
          id: PACIENTE_A,
          nome: "Maria Silva",
          email: "maria@example.com",
          arquivadoEm: null,
        }),
        archivePatient: async () => {
          pacientes[0]!.arquivadoEm = new Date();
          return true;
        },
      } as never,
      appointments: {
        cancelUpcomingByPatient: async () => 0,
      } as never,
      settings: {
        findNutritionistSettings: async () => null,
      } as never,
      contasPaciente: contasRepo,
      audit: {
        record: async (input: Record<string, unknown>) => {
          auditoria.push(input);
        },
      },
    });
    const result = await patientService.archive(SESSAO_A, PACIENTE_A);
    expect(result.success).toBe(true);
    expect(contas[0]!.revogadoEm).not.toBeNull();
    expect(sessoesPaciente.every((s) => s.revogadaEm)).toBe(true);
    await expect(
      pacienteAuth.login({ email: "maria@example.com", senha: SENHA_PADRAO }),
    ).resolves.toBeNull();
    expect(auditoria.map((a) => a.acao)).toContain("PACIENTE_ACESSO_REVOGADO");
  });
});

describe("vínculo e permissões conforme a assinatura dela (pacote 3)", () => {
  it("somente-leitura dela: login/perfil/refresh vêm pausados, sem motivo financeiro", async () => {
    const { acesso, pacienteAuth } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    pacientes[0]!.assinaturaNutricionista = null; // sem plano = somente-leitura

    const login = await pacienteAuth.login({
      email: "maria@example.com",
      senha: SENHA_PADRAO,
    });
    if (!login || "limitado" in login) throw new Error("login falhou");
    expect(login.atendimento).toEqual({
      estado: "pausado",
      podeUsarDiarioPlanoHistorico: true,
      podeMarcarConsulta: false,
      podeEnviarMensagem: false,
      suporteEmail: "suporte@axioslab.com.br",
    });
    expect(JSON.stringify(login.atendimento)).not.toMatch(
      /assinatura|pagamento|atraso/i,
    );

    const sessaoId = sessoesPaciente[0]!.id;
    const perfil = await pacienteAuth.perfil(sessaoId);
    expect(perfil?.atendimento.estado).toBe("pausado");
    const renovado = await pacienteAuth.refresh(login.refreshToken);
    expect(renovado?.atendimento.estado).toBe("pausado");

    // Voltou a pagar: reabre na leitura, sem perda.
    pacientes[0]!.assinaturaNutricionista = {
      status: "ativa",
      currentPeriodEnd: new Date(Date.now() + 20 * 86400000),
      trialFimEm: null,
      cancelAtPeriodEnd: false,
      atualizadoEm: new Date(),
      cobrancas: [],
    };
    const perfil2 = await pacienteAuth.perfil(sessaoId);
    expect(perfil2?.atendimento).toMatchObject({
      estado: "ativo",
      podeMarcarConsulta: true,
      podeEnviarMensagem: true,
    });
  });

  it("nutricionista deletada: credencial correta abre sessão limitada ao aviso; errada segue genérica", async () => {
    const { acesso, pacienteAuth } = montarServicos();
    await acesso.liberar(SESSAO_A, PACIENTE_A);
    pacientes[0]!.nutricionistaDeletadoEm = new Date();

    await expect(
      pacienteAuth.login({ email: "maria@example.com", senha: "errada-123!" }),
    ).resolves.toBeNull();

    const login = await pacienteAuth.login({
      email: "maria@example.com",
      senha: SENHA_PADRAO,
    });
    if (!login || "limitado" in login) throw new Error("login falhou");
    expect(login.atendimento.estado).toBe("encerrado");
    expect(login.atendimento.suporteEmail).toBe("suporte@axioslab.com.br");

    const sessaoId = sessoesPaciente[0]!.id;
    const perfil = await pacienteAuth.perfil(sessaoId);
    expect(perfil?.atendimento.estado).toBe("encerrado");
    // Sessão limitada: troca de senha e consentimento não passam.
    await expect(
      pacienteAuth.trocarSenha(sessaoId, {
        senhaAtual: SENHA_PADRAO,
        senhaNova: "minha-senha-42!",
      }),
    ).resolves.toMatchObject({ success: false, reason: "UNAUTHORIZED" });
    await expect(
      pacienteAuth.consentir(
        sessaoId,
        { versaoTermo: TERMO_VERSAO_ATUAL, aceito: true },
        "203.0.113.10",
      ),
    ).resolves.toMatchObject({ success: false, reason: "UNAUTHORIZED" });
  });
});

describe("conta e direitos do paciente (pacote 11)", () => {
  async function liberarTrocarConsentir() {
    const servicos = montarServicos();
    await servicos.acesso.liberar(SESSAO_A, PACIENTE_A);
    const login = await servicos.pacienteAuth.login({
      email: "maria@example.com",
      senha: SENHA_PADRAO,
    });
    if (!login || "limitado" in login) throw new Error("login falhou");
    const sessaoId = sessoesPaciente[0]!.id;
    await servicos.pacienteAuth.trocarSenha(sessaoId, {
      senhaAtual: SENHA_PADRAO,
      senhaNova: "minha-senha-42!",
    });
    await servicos.pacienteAuth.consentir(
      sessaoId,
      { versaoTermo: TERMO_VERSAO_ATUAL, aceito: true },
      "203.0.113.10",
    );
    return { ...servicos, sessaoId };
  }

  it("devolve dados da ficha, acesso e termo aceito, sem IP nem senha", async () => {
    const { pacienteAuth, sessaoId } = await liberarTrocarConsentir();
    const conta = await pacienteAuth.conta(sessaoId);
    expect(conta?.paciente).toMatchObject({
      nome: "Maria Silva",
      email: "maria@example.com",
      telefone: "(91) 99999-0000",
      dataNascimento: "01/01/1990",
    });
    expect(conta?.nutricionista.nome).toBe("Ana Souza");
    expect(conta?.acesso.liberadoEm).toBeTruthy();
    expect(conta?.termos).toMatchObject({
      versaoAtual: TERMO_VERSAO_ATUAL,
      consentimentoPendente: false,
      aceite: { versaoTermo: TERMO_VERSAO_ATUAL },
    });
    expect(conta?.atendimento.suporteEmail).toBe("suporte@axioslab.com.br");
    expect(JSON.stringify(conta)).not.toContain("203.0.113.10");
    expect(JSON.stringify(conta)).not.toMatch(/senha/i);
  });

  it("pausado continua vendo a conta; encerrado não (só aviso/resgate)", async () => {
    const { pacienteAuth, sessaoId } = await liberarTrocarConsentir();
    pacientes[0]!.assinaturaNutricionista = null; // somente-leitura dela
    const pausada = await pacienteAuth.conta(sessaoId);
    expect(pausada?.atendimento.estado).toBe("pausado");
    expect(pausada?.paciente.nome).toBe("Maria Silva");

    pacientes[0]!.nutricionistaDeletadoEm = new Date();
    await expect(pacienteAuth.conta(sessaoId)).resolves.toBeNull();
  });

  it("troca de senha na conta exige a atual e revoga as outras sessões", async () => {
    const { pacienteAuth, sessaoId } = await liberarTrocarConsentir();
    // Segunda sessão (outro aparelho) com a senha vigente.
    const login2 = await pacienteAuth.login({
      email: "maria@example.com",
      senha: "minha-senha-42!",
    });
    expect(login2 && !("limitado" in login2)).toBe(true);
    expect(sessoesPaciente.filter((s) => !s.revogadaEm)).toHaveLength(2);

    await expect(
      pacienteAuth.trocarSenha(sessaoId, {
        senhaAtual: "errada-123!",
        senhaNova: "outra-senha-42!",
      }),
    ).resolves.toMatchObject({ reason: "SENHA_ATUAL_INVALIDA" });
    expect(sessoesPaciente.filter((s) => !s.revogadaEm)).toHaveLength(2);

    const trocada = await pacienteAuth.trocarSenha(sessaoId, {
      senhaAtual: "minha-senha-42!",
      senhaNova: "outra-senha-42!",
    });
    expect(trocada.success).toBe(true);
    // A sessão atual continua; a do outro aparelho foi revogada.
    const vivas = sessoesPaciente.filter((s) => !s.revogadaEm);
    expect(vivas).toHaveLength(1);
    expect(vivas[0]!.id).toBe(sessaoId);
    await expect(
      pacienteAuth.login({
        email: "maria@example.com",
        senha: "minha-senha-42!",
      }),
    ).resolves.toBeNull();
    const relogin = await pacienteAuth.login({
      email: "maria@example.com",
      senha: "outra-senha-42!",
    });
    expect(relogin && !("limitado" in relogin)).toBe(true);
  });
});
