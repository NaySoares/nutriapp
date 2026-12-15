import { describe, expect, it } from "vitest";
import {
  EMAIL_DEMO_COMPLETA,
  ID_NUTRICIONISTA_DEMO_COMPLETA,
  montarDadosDemo,
  resolveSenhaDemoCompleta,
  validarAmbienteSeedDemoCompleta,
  validarArgumentos,
} from "./seed-demo-completa.js";

/**
 * Testes da seed demo completa TEMPORÁRIA, sem banco: guardas,
 * contagens mínimas, coerência dos dados montados e IDs
 * determinísticos. A gravação em si (upserts/--limpar) só é exercitada
 * rodando a seed contra um banco local de desenvolvimento.
 */

const HOJE = new Date("2026-12-15T12:00:00.000Z");
const DIA_MS = 24 * 60 * 60 * 1000;

describe("guardas da seed demo completa", () => {
  it("recusa sem ALLOW_SEED=true", () => {
    expect(() =>
      validarAmbienteSeedDemoCompleta({ NODE_ENV: "development" }),
    ).toThrow(/ALLOW_SEED=true/);
    expect(() =>
      validarAmbienteSeedDemoCompleta({
        ALLOW_SEED: "false",
        NODE_ENV: "development",
      }),
    ).toThrow(/ALLOW_SEED=true/);
  });

  it("recusa em produção, em outro NODE_ENV e com NODE_ENV ausente", () => {
    expect(() =>
      validarAmbienteSeedDemoCompleta({
        ALLOW_SEED: "true",
        NODE_ENV: "production",
      }),
    ).toThrow(/NODE_ENV/);
    expect(() =>
      validarAmbienteSeedDemoCompleta({
        ALLOW_SEED: "true",
        NODE_ENV: "staging",
      }),
    ).toThrow(/NODE_ENV/);
    expect(() =>
      validarAmbienteSeedDemoCompleta({ ALLOW_SEED: "true" }),
    ).toThrow(/NODE_ENV/);
  });

  it("permite development/test com ALLOW_SEED=true", () => {
    expect(
      validarAmbienteSeedDemoCompleta({
        ALLOW_SEED: "true",
        NODE_ENV: "development",
        SEED_DEMO_COMPLETA_PASSWORD: "senha-demo-completa-123",
      }),
    ).toEqual({ senha: "senha-demo-completa-123", doAmbiente: true });
    expect(() =>
      validarAmbienteSeedDemoCompleta({
        ALLOW_SEED: "true",
        NODE_ENV: "test",
      }),
    ).not.toThrow();
  });

  it("senha do ambiente precisa de pelo menos 12 caracteres", () => {
    expect(() =>
      resolveSenhaDemoCompleta({ SEED_DEMO_COMPLETA_PASSWORD: "curta" }),
    ).toThrow(/SEED_DEMO_COMPLETA_PASSWORD/);
  });

  it("sem senha no ambiente, gera aleatória (sem valor fixo no código)", () => {
    const gerada = resolveSenhaDemoCompleta({}, () => "gerada-aleatoria-123");
    expect(gerada).toEqual({ senha: "gerada-aleatoria-123", doAmbiente: false });
    const vazia = resolveSenhaDemoCompleta(
      { SEED_DEMO_COMPLETA_PASSWORD: "   " },
      () => "gerada-aleatoria-456",
    );
    expect(vazia.doAmbiente).toBe(false);
  });

  it("argumentos: só --limpar é aceito", () => {
    expect(validarArgumentos([])).toEqual({ limpar: false });
    expect(validarArgumentos(["--limpar"])).toEqual({ limpar: true });
    expect(() => validarArgumentos(["--forcar"])).toThrow(/desconhecido/);
  });
});

describe("montarDadosDemo (dados da nutricionista demo completa)", () => {
  const dados = montarDadosDemo(HOJE);

  it("conta fictícia completa, criada há ~8 meses, sem prefixo no nome", () => {
    expect(dados.nutricionista.email).toBe(EMAIL_DEMO_COMPLETA);
    expect(dados.nutricionista.id).toBe(ID_NUTRICIONISTA_DEMO_COMPLETA);
    expect(dados.nutricionista.nome).not.toMatch(/^Dra?\./);
    expect(dados.nutricionista.prefixoNome).toBe("dra");
    expect(dados.nutricionista.emailVerificadoEm).not.toBeNull();
    const diasDeConta =
      (HOJE.getTime() - dados.nutricionista.criadoEm.getTime()) / DIA_MS;
    expect(diasDeConta).toBeGreaterThan(220);
    expect(diasDeConta).toBeLessThan(260);
    expect(dados.configuracao.timezone).toBe("America/Sao_Paulo");
    expect(dados.configuracao.valorConsultaBase).toBeGreaterThan(0);
    expect(dados.configuracao.lembretes.consulta.canal).toBe("ambos");
    expect(dados.configuracao.lembretes.retorno.canal).toBe("email");
  });

  it("assinatura ativa do plano único a R$ 35, sem IDs do gateway", () => {
    expect(dados.assinatura.status).toBe("ativa");
    expect(dados.assinatura.planoId).toBe("unico");
    expect(dados.assinatura.asaasCustomerId).toBeNull();
    expect(dados.assinatura.asaasSubscriptionId).toBeNull();
    expect(dados.assinatura.currentPeriodEnd.getTime()).toBeGreaterThan(
      HOJE.getTime(),
    );
    const pagas = dados.cobrancas.filter((cobranca) => cobranca.status === "paga");
    const pendentes = dados.cobrancas.filter(
      (cobranca) => cobranca.status === "pendente",
    );
    expect(pagas.length).toBeGreaterThanOrEqual(6);
    expect(pendentes).toHaveLength(1);
    expect(pendentes[0]!.vencimento.getTime()).toBeGreaterThan(HOJE.getTime());
    for (const cobranca of dados.cobrancas) {
      expect(cobranca.valor).toBe(35);
      expect(cobranca.asaasPaymentId).toBeNull();
    }
    for (const cobranca of pagas) {
      expect(cobranca.pagoEm).not.toBeNull();
      expect(cobranca.vencimento.getTime()).toBeLessThan(HOJE.getTime());
    }
  });

  it("contagens mínimas por entidade", () => {
    expect(dados.contagens.pacientes).toBeGreaterThanOrEqual(10);
    expect(dados.contagens.prontuarios).toBeGreaterThanOrEqual(8);
    expect(dados.contagens.medicoes).toBeGreaterThanOrEqual(30);
    expect(dados.contagens.agendamentos).toBeGreaterThanOrEqual(25);
    expect(dados.contagens.alimentos).toBeGreaterThanOrEqual(12);
    expect(dados.contagens.medidasCaseiras).toBeGreaterThanOrEqual(12);
    expect(dados.contagens.alergicos).toBeGreaterThanOrEqual(2);
    expect(dados.contagens.receitas).toBeGreaterThanOrEqual(6);
    expect(dados.contagens.planos).toBeGreaterThanOrEqual(8);
    expect(dados.contagens.refeicoesPlano).toBeGreaterThanOrEqual(30);
    expect(dados.contagens.itensRefeicaoPlano).toBeGreaterThanOrEqual(80);
    expect(dados.contagens.lancamentosFinanceiros).toBeGreaterThanOrEqual(35);
    expect(dados.contagens.despesasRecorrentes).toBeGreaterThanOrEqual(2);
    expect(dados.contagens.notificacoes).toBeGreaterThanOrEqual(5);
    expect(dados.contagens.lembretes).toBeGreaterThanOrEqual(4);
    expect(dados.contagens.consentimentos).toBe(1);
    expect(dados.contagens.auditorias).toBeGreaterThanOrEqual(8);
  });

  it("pacientes variados: status, arquivado e pelo menos 2 sem e-mail", () => {
    const semEmail = dados.pacientes.filter((paciente) => paciente.email === null);
    expect(semEmail.length).toBeGreaterThanOrEqual(2);
    const comEmail = dados.pacientes.filter((paciente) => paciente.email !== null);
    for (const paciente of comEmail) {
      expect(paciente.email).toMatch(/@example\.local$/);
    }
    expect(dados.pacientes.some((p) => p.status === "ativo")).toBe(true);
    expect(dados.pacientes.some((p) => p.status === "retorno_pendente")).toBe(true);
    expect(dados.pacientes.some((p) => p.status === "inativo")).toBe(true);
    expect(dados.pacientes.some((p) => p.arquivadoEm !== null)).toBe(true);
    // CPF único por nutricionista (quando informado).
    const cpfs = dados.pacientes
      .map((paciente) => paciente.cpf)
      .filter((cpf) => cpf !== null);
    expect(new Set(cpfs).size).toBe(cpfs.length);
  });

  it("agenda com passados, futuros e agendamentos sem paciente", () => {
    const status = new Set(dados.agendamentos.map((a) => a.status));
    expect(status).toEqual(
      new Set([
        "concluida",
        "falta",
        "cancelada",
        "confirmada",
        "aguardando_confirmacao",
      ]),
    );
    expect(
      dados.agendamentos.some((a) => a.data.getTime() > HOJE.getTime()),
    ).toBe(true);
    expect(
      dados.agendamentos.some((a) => a.data.getTime() < HOJE.getTime()),
    ).toBe(true);
    expect(dados.agendamentos.some((a) => a.pacienteId === null)).toBe(true);
    expect(dados.agendamentos.some((a) => a.local === "online")).toBe(true);
    expect(dados.agendamentos.some((a) => a.local === "hospital")).toBe(true);
  });

  it("medições em série com evolução coerente e campos calculados", () => {
    const porPaciente = new Map<string, typeof dados.medicoes>();
    for (const medicao of dados.medicoes) {
      const lista = porPaciente.get(medicao.pacienteId) ?? [];
      lista.push(medicao);
      porPaciente.set(medicao.pacienteId, lista);
    }
    const seriesLongas = [...porPaciente.values()].filter(
      (serie) => serie.length >= 4,
    );
    expect(seriesLongas.length).toBeGreaterThanOrEqual(4);
    for (const medicao of dados.medicoes) {
      expect(medicao.imc).toBeGreaterThan(10);
      expect(medicao.tmbKcal).toBeGreaterThan(800);
      expect(medicao.getKcal).toBeGreaterThan(medicao.tmbKcal);
      expect(medicao.percentualGordura).toBeGreaterThan(3);
      expect(medicao.percentualGordura).toBeLessThan(60);
      expect(
        Math.abs(medicao.massaMagraKg + medicao.massaGordaKg - medicao.pesoKg),
      ).toBeLessThan(0.05);
      expect(medicao.data.getTime()).toBeLessThanOrEqual(HOJE.getTime());
    }
    // Helena (emagrecimento) perde peso; Ricardo (ganho) ganha.
    const helena = dados.pacientes[0]!;
    const ricardo = dados.pacientes[1]!;
    const serieHelena = porPaciente.get(helena.id)!;
    const serieRicardo = porPaciente.get(ricardo.id)!;
    expect(serieHelena.at(-1)!.pesoKg).toBeLessThan(serieHelena[0]!.pesoKg);
    expect(serieRicardo.at(-1)!.pesoKg).toBeGreaterThan(serieRicardo[0]!.pesoKg);
  });

  it("planos modelo publicados e planos de paciente com substitutos", () => {
    const modelos = dados.planos.filter((plano) => plano.modelo);
    const dePaciente = dados.planos.filter((plano) => !plano.modelo);
    expect(modelos.length).toBeGreaterThanOrEqual(1);
    expect(modelos.every((plano) => plano.publicado)).toBe(true);
    expect(modelos.every((plano) => plano.pacienteId === null)).toBe(true);
    expect(dePaciente.length).toBeGreaterThanOrEqual(6);
    for (const plano of dados.planos) {
      expect(plano.metaKcal).toBeGreaterThan(0);
      const macros = plano.distribuicaoMacros;
      expect(
        macros.carboidratoPct + macros.proteinaPct + macros.gorduraPct,
      ).toBe(100);
      expect(
        dados.refeicoesPlano.some((refeicao) => refeicao.planoId === plano.id),
      ).toBe(true);
    }
    const comSubstituto = dados.itensRefeicaoPlano.filter(
      (item) => item.substitutos.length > 0,
    );
    expect(comSubstituto.length).toBeGreaterThanOrEqual(6);
    // Snapshot de nutrientes coerente com o alimento (por 100 g).
    for (const item of dados.itensRefeicaoPlano) {
      const alimento = dados.alimentos.find((a) => a.id === item.alimentoId)!;
      expect(item.alimentoNome).toBe(alimento.nome);
      expect(item.energiaKcal).toBeCloseTo(
        (alimento.energiaKcal * item.gramas) / 100,
        1,
      );
    }
  });

  it("financeiro: vencido é derivado, nunca gravado", () => {
    for (const lancamento of dados.lancamentos) {
      expect(["pago", "pendente"]).toContain(lancamento.status);
    }
    const vencidosDerivados = dados.lancamentos.filter(
      (lancamento) =>
        lancamento.status === "pendente" &&
        lancamento.dataVencimento.getTime() < HOJE.getTime(),
    );
    expect(vencidosDerivados.length).toBeGreaterThanOrEqual(1);
    expect(
      dados.lancamentos.some(
        (l) => l.tipo === "receita" && l.status === "pago" && l.agendamentoId !== null,
      ),
    ).toBe(true);
    expect(
      dados.lancamentos.some((l) => l.tipo === "despesa" && l.recorrenciaId !== null),
    ).toBe(true);
    expect(dados.despesasRecorrentes.every((d) => d.ativa)).toBe(true);
    // Um lançamento por agendamento e por recorrência+mês (uniques do schema).
    const agendamentoIds = dados.lancamentos
      .map((l) => l.agendamentoId)
      .filter((id) => id !== null);
    expect(new Set(agendamentoIds).size).toBe(agendamentoIds.length);
    const recorrenciaDatas = dados.lancamentos
      .filter((l) => l.recorrenciaId !== null)
      .map((l) => `${l.recorrenciaId}:${l.data.toISOString()}`);
    expect(new Set(recorrenciaDatas).size).toBe(recorrenciaDatas.length);
  });

  it("notificações variadas, lidas e não lidas, com chave demo única", () => {
    const tipos = new Set(dados.notificacoes.map((n) => n.tipo));
    expect(tipos.has("retorno")).toBe(true);
    expect(tipos.has("pagamento_vencido")).toBe(true);
    expect(tipos.has("dados_faltando")).toBe(true);
    expect(tipos.has("aviso")).toBe(true);
    expect(dados.notificacoes.some((n) => n.lida)).toBe(true);
    expect(dados.notificacoes.some((n) => !n.lida)).toBe(true);
    const chaves = dados.notificacoes.map((n) => n.chave);
    expect(new Set(chaves).size).toBe(chaves.length);
    for (const chave of chaves) {
      expect(chave.startsWith("demo-completa:")).toBe(true);
    }
  });

  it("IDs únicos, determinísticos e no namespace próprio (prefixo d)", () => {
    const ids = [
      dados.nutricionista.id,
      dados.configuracao.id,
      dados.assinatura.id,
      ...dados.cobrancas.map((c) => c.id),
      ...dados.pacientes.map((p) => p.id),
      ...dados.prontuarios.map((p) => p.id),
      ...dados.medicoes.map((m) => m.id),
      ...dados.agendamentos.map((a) => a.id),
      ...dados.alimentos.map((a) => a.id),
      ...dados.medidasCaseiras.map((m) => m.id),
      ...dados.alergicos.map((a) => a.id),
      ...dados.receitas.map((r) => r.id),
      ...dados.itensReceita.map((i) => i.id),
      ...dados.planos.map((p) => p.id),
      ...dados.refeicoesPlano.map((r) => r.id),
      ...dados.itensRefeicaoPlano.map((i) => i.id),
      ...dados.lancamentos.map((l) => l.id),
      ...dados.despesasRecorrentes.map((d) => d.id),
      ...dados.notificacoes.map((n) => n.id),
      ...dados.lembretes.map((l) => l.id),
      ...dados.consentimentos.map((c) => c.id),
      ...dados.auditorias.map((a) => a.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      // Namespace próprio: sem colisão com os prefixos do seed.ts
      // (10000000–91000000 e b0000000).
      expect(id).toMatch(/^d[0-9]{7}-0000-4000-8000-[0-9]{12}$/);
    }
    // Determinístico: mesmo `hoje`, mesmos dados.
    expect(montarDadosDemo(HOJE)).toEqual(dados);
    // Datas relativas: outro `hoje`, datas deslocadas junto.
    const depois = montarDadosDemo(new Date(HOJE.getTime() + 30 * DIA_MS));
    expect(
      depois.nutricionista.criadoEm.getTime() -
        dados.nutricionista.criadoEm.getTime(),
    ).toBe(30 * DIA_MS);
  });

  it("catálogo próprio dela, com nomeBusca sem acento", () => {
    for (const alimento of dados.alimentos) {
      expect(alimento.fonte).toBe("manual");
      expect(alimento.criadoPor).toBe(dados.nutricionista.id);
      expect(alimento.nomeBusca).toBe(alimento.nomeBusca.toLowerCase());
      expect(alimento.nomeBusca.normalize("NFD")).not.toMatch(/[\u0300-\u036f]/);
    }
    for (const receita of dados.receitas) {
      expect(receita.criadoPor).toBe(dados.nutricionista.id);
      expect(
        dados.itensReceita.some((item) => item.refeicaoId === receita.id),
      ).toBe(true);
    }
    for (const alergico of dados.alergicos) {
      expect(alergico.criadoPor).toBe(dados.nutricionista.id);
    }
  });
});
