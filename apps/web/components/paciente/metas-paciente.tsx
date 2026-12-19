'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CircleAlert, Target } from 'lucide-react';
import { toast } from 'sonner';
import {
  CATEGORIA_META_LABELS,
  metasFichaResponseSchema,
  validarAlvoMeta,
  type CategoriaMeta,
  type EstadoProgressoMeta,
  type MetaCatalogoItem,
  type MetaPaciente,
  type MetasFichaResponse,
} from '@salgaapp/shared';
import { apiRequest } from '../../lib/api';
import { confirmarAcaoEmPersona } from '../../lib/persona';

/**
 * Aba "Metas" da ficha (pacote 6 — ver docs/decisoes.md), no padrão
 * visual do site (globals.css: `.panel`, `.section-title` 15px,
 * `.section-subtitle` 11px, escala de texto 11/12/13px, `mb-5` entre
 * blocos) e na hierarquia da revenue-centric-design: o conjunto
 * atual e o progresso de hoje primeiro (o que importa num relance),
 * o catálogo para montar/ajustar depois, uma ação primária (salvar
 * o conjunto). Conjunto pequeno de propósito: no máximo 6 metas.
 *
 * As metas do plano chegam com o alvo sugerido calculado do plano
 * atual; a nutricionista ajusta antes de salvar. Nenhum controle
 * morto: no limite, as metas não escolhidas ficam desabilitadas com
 * o motivo visível; salvar sem mudança fica desabilitado dizendo
 * por quê; a validação roda antes de qualquer loading.
 */

type Selecao = {
  alvoValor: string;
  alvoMin: string;
  alvoMax: string;
  observacao: string;
};

const PROGRESSO_LABELS: Record<EstadoProgressoMeta, string> = {
  ainda_nao_anotado: 'Ainda não anotou hoje',
  em_andamento: 'Em andamento hoje',
  alcancada: 'Alcançada hoje',
  acima_da_faixa: 'Acima da faixa hoje',
  consulta_mantida: 'Consulta mantida',
  consulta_faltou: 'Faltou à última consulta',
  sem_consulta: 'Sem consulta marcada',
};

function selecaoDaMeta(meta: MetaPaciente): Selecao {
  return {
    alvoValor: meta.alvoValor != null ? String(meta.alvoValor) : '',
    alvoMin: meta.alvoMin != null ? String(meta.alvoMin) : '',
    alvoMax: meta.alvoMax != null ? String(meta.alvoMax) : '',
    observacao: meta.observacao ?? '',
  };
}

function selecaoInicial(item: MetaCatalogoItem): Selecao {
  return {
    alvoValor: String(
      item.sugestao?.alvoValor ?? item.alvoPadrao ?? '',
    ),
    alvoMin: String(item.sugestao?.alvoMin ?? item.faixaPadrao?.min ?? ''),
    alvoMax: String(item.sugestao?.alvoMax ?? item.faixaPadrao?.max ?? ''),
    observacao: '',
  };
}

function numero(valor: string): number | null {
  const convertido = Number(valor.replace(',', '.'));
  return valor.trim() === '' || Number.isNaN(convertido) ? null : convertido;
}

const campoClasse =
  'w-24 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50';
const rotuloClasse = 'mb-1 block text-[11px] font-semibold text-[var(--ink)]';

export function MetasPacienteTab({ pacienteId }: { pacienteId: string }) {
  const [dados, setDados] = useState<MetasFichaResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [selecionadas, setSelecionadas] = useState<Record<string, Selecao>>(
    {},
  );
  const [salvando, setSalvando] = useState(false);

  const aplicarDados = useCallback((resposta: MetasFichaResponse) => {
    setDados(resposta);
    setSelecionadas(
      Object.fromEntries(
        resposta.metas.map((meta) => [meta.codigo, selecaoDaMeta(meta)]),
      ),
    );
  }, []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const resposta = await apiRequest(`/patients/${pacienteId}/metas`, {
        schema: metasFichaResponseSchema,
      });
      aplicarDados(resposta);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar as metas.',
      );
    } finally {
      setCarregando(false);
    }
  }, [pacienteId, aplicarDados]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const codigosSelecionados = useMemo(
    () =>
      (dados?.catalogo ?? [])
        .map((item) => item.codigo)
        .filter((codigo) => codigo in selecionadas),
    [dados, selecionadas],
  );
  const noLimite = dados
    ? codigosSelecionados.length >= dados.limite
    : false;

  const conjuntoAtual = useMemo(
    () =>
      JSON.stringify(
        (dados?.metas ?? []).map((meta) => [meta.codigo, selecaoDaMeta(meta)]),
      ),
    [dados],
  );
  const conjuntoEditado = JSON.stringify(
    codigosSelecionados.map((codigo) => [codigo, selecionadas[codigo]]),
  );
  const semMudanca = conjuntoAtual === conjuntoEditado;

  function alternar(item: MetaCatalogoItem, marcar: boolean) {
    setSelecionadas((atual) => {
      if (!marcar) {
        const { [item.codigo]: _removida, ...resto } = atual;
        return resto;
      }
      if (Object.keys(atual).length >= (dados?.limite ?? 6)) return atual;
      return { ...atual, [item.codigo]: selecaoInicial(item) };
    });
  }

  function atualizar(codigo: string, campo: keyof Selecao, valor: string) {
    setSelecionadas((atual) => ({
      ...atual,
      [codigo]: { ...atual[codigo]!, [campo]: valor },
    }));
  }

  async function salvar() {
    if (!dados || semMudanca) return;
    const metas = codigosSelecionados.map((codigo) => {
      const selecao = selecionadas[codigo]!;
      return {
        codigo,
        alvoValor: numero(selecao.alvoValor),
        alvoMin: numero(selecao.alvoMin),
        alvoMax: numero(selecao.alvoMax),
        observacao: selecao.observacao.trim() || null,
      };
    });
    // Validação antes do loading (mesma regra da API, no shared).
    for (const meta of metas) {
      const problema = validarAlvoMeta(meta);
      if (problema) {
        toast.error(problema);
        return;
      }
    }
    if (
      !(await confirmarAcaoEmPersona(
        'Esta alteração das metas altera os dados desse nutricionista',
      ))
    ) {
      return;
    }
    setSalvando(true);
    try {
      const resposta = await apiRequest(`/patients/${pacienteId}/metas`, {
        method: 'PUT',
        data: { metas },
        schema: metasFichaResponseSchema,
      });
      aplicarDados(resposta);
      toast.success(
        metas.length === 0
          ? 'Conjunto de metas esvaziado. O histórico de anotações foi preservado.'
          : 'Metas salvas. O paciente já vê o conjunto no aplicativo.',
      );
    } catch (reason) {
      toast.error(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível salvar as metas. Tente novamente.',
      );
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return (
      <section className="panel mb-5 p-4 sm:p-5">
        <h2 className="section-title">Metas do paciente</h2>
        <p className="section-subtitle">
          Carregando o catálogo e o conjunto atual…
        </p>
      </section>
    );
  }

  if (erro || !dados) {
    return (
      <section className="panel mb-5 p-4 sm:p-5">
        <h2 className="section-title">Metas do paciente</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="text-[12px] leading-5 text-[var(--red-text)]">
            {erro ?? 'Não foi possível carregar as metas.'}
          </p>
          <button className="btn-secondary" onClick={() => void carregar()}>
            Tentar de novo
          </button>
        </div>
      </section>
    );
  }

  const categorias = Object.keys(CATEGORIA_META_LABELS) as CategoriaMeta[];
  const metaAtualPorCodigo = new Map(
    dados.metas.map((meta) => [meta.codigo, meta]),
  );

  return (
    <>
      <section className="panel mb-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Metas do paciente</h2>
            <p className="section-subtitle">
              Monte um conjunto pequeno (até {dados.limite} metas) para o
              paciente acompanhar no aplicativo, sem cobrança nem ranking.
              {dados.planoBase
                ? ` As metas do plano vêm sugeridas de "${dados.planoBase.nome}" (${dados.planoBase.metaKcal} kcal).`
                : ' Sem plano com meta de calorias, defina os alvos do plano manualmente.'}
            </p>
          </div>
          <span className="pill bg-[var(--green-soft)] text-[var(--green-text)]">
            <Target size={11} />
            {codigosSelecionados.length} de {dados.limite} metas
          </span>
        </div>

        {dados.metas.length === 0 ? (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] p-3 text-[11px] leading-5 text-[var(--muted)]">
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            Nenhuma meta no conjunto ainda. Escolha abaixo as mais
            importantes para este paciente agora e salve — ele passa a ver
            e anotar o progresso do dia no aplicativo.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--line)]">
            {dados.metas.map((meta) => (
              <li
                key={meta.id}
                className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
              >
                <span className="font-semibold text-[var(--ink)]">
                  {meta.titulo}
                </span>
                {meta.progresso.valorAtual != null && meta.unidade && (
                  <span className="text-[var(--muted)]">
                    {meta.progresso.valorAtual} {meta.unidade}{' '}
                    {meta.fonte === 'diario'
                      ? 'somado do diário hoje'
                      : `anotado${meta.frequencia === 'semanal' ? ' na semana' : ' hoje'}`}
                    {meta.fonte === 'diario' &&
                    meta.progresso.diario &&
                    meta.progresso.diario.itensSemDados > 0
                      ? ` · ${meta.progresso.diario.itensSemDados} ${
                          meta.progresso.diario.itensSemDados === 1
                            ? 'item sem valores fora da soma'
                            : 'itens sem valores fora da soma'
                        }`
                      : ''}
                  </span>
                )}
                {meta.fonte === 'diario' &&
                  meta.progresso.valorAtual == null && (
                    <span className="text-[var(--muted)]">
                      automática do diário — sem registro hoje
                    </span>
                  )}
                <span
                  className={`pill ml-auto ${
                    meta.progresso.estado === 'alcancada' ||
                    meta.progresso.estado === 'consulta_mantida'
                      ? 'bg-[var(--green-soft)] text-[var(--green-text)]'
                      : 'bg-[var(--panel-soft)] text-[var(--muted)]'
                  }`}
                >
                  {(meta.progresso.estado === 'alcancada' ||
                    meta.progresso.estado === 'consulta_mantida') && (
                    <CheckCircle2 size={11} />
                  )}
                  {PROGRESSO_LABELS[meta.progresso.estado]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {categorias.map((categoria) => (
        <section key={categoria} className="panel mb-5 p-4 sm:p-5">
          <h2 className="section-title">{CATEGORIA_META_LABELS[categoria]}</h2>
          <p className="section-subtitle">
            {categoria === 'plano'
              ? 'Calculadas a partir do plano alimentar; ajuste o alvo se quiser. O progresso de calorias e proteína é a soma automática do diário do paciente — anotação livre sem valores não entra na soma.'
              : categoria === 'habito'
                ? 'Hábitos para o paciente anotar ao longo do dia.'
                : 'Acompanhamento entre uma consulta e outra.'}
          </p>
          <ul className="mt-3 divide-y divide-[var(--line)]">
            {dados.catalogo
              .filter((item) => item.categoria === categoria)
              .map((item) => {
                const selecao = selecionadas[item.codigo];
                const marcada = Boolean(selecao);
                const bloqueadaPeloLimite = !marcada && noLimite;
                return (
                  <li key={item.codigo} className="py-3">
                    <label
                      className={`flex items-start gap-3 ${
                        bloqueadaPeloLimite ? 'opacity-60' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={marcada}
                        disabled={bloqueadaPeloLimite || salvando}
                        onChange={(event) =>
                          alternar(item, event.target.checked)
                        }
                      />
                      <span>
                        <span className="block text-[12px] font-semibold text-[var(--ink)]">
                          {item.titulo}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-5 text-[var(--muted)]">
                          {item.orientacao}
                          {item.sugestao
                            ? ' Alvo sugerido pelo plano atual já preenchido.'
                            : ''}
                          {bloqueadaPeloLimite
                            ? ` Conjunto no limite de ${dados.limite} metas — desmarque uma para trocar.`
                            : ''}
                        </span>
                      </span>
                    </label>

                    {marcada && selecao && (
                      <div className="mt-3 flex flex-wrap items-end gap-3 pl-7">
                        {item.tipo === 'faixa' && (
                          <>
                            <div>
                              <label
                                className={rotuloClasse}
                                htmlFor={`meta-${item.codigo}-min`}
                              >
                                De ({item.unidade})
                              </label>
                              <input
                                id={`meta-${item.codigo}-min`}
                                className={campoClasse}
                                inputMode="numeric"
                                value={selecao.alvoMin}
                                disabled={salvando}
                                onChange={(event) =>
                                  atualizar(item.codigo, 'alvoMin', event.target.value)
                                }
                              />
                            </div>
                            <div>
                              <label
                                className={rotuloClasse}
                                htmlFor={`meta-${item.codigo}-max`}
                              >
                                Até ({item.unidade})
                              </label>
                              <input
                                id={`meta-${item.codigo}-max`}
                                className={campoClasse}
                                inputMode="numeric"
                                value={selecao.alvoMax}
                                disabled={salvando}
                                onChange={(event) =>
                                  atualizar(item.codigo, 'alvoMax', event.target.value)
                                }
                              />
                            </div>
                          </>
                        )}
                        {(item.tipo === 'minimo' ||
                          item.tipo === 'quantidade') && (
                          <div>
                            <label
                              className={rotuloClasse}
                              htmlFor={`meta-${item.codigo}-alvo`}
                            >
                              Alvo ({item.unidade})
                            </label>
                            <input
                              id={`meta-${item.codigo}-alvo`}
                              className={campoClasse}
                              inputMode="decimal"
                              value={selecao.alvoValor}
                              disabled={salvando}
                              onChange={(event) =>
                                atualizar(item.codigo, 'alvoValor', event.target.value)
                              }
                            />
                          </div>
                        )}
                        <div className="min-w-[220px] flex-1">
                          <label
                            className={rotuloClasse}
                            htmlFor={`meta-${item.codigo}-obs`}
                          >
                            Recado para o paciente (opcional)
                          </label>
                          <input
                            id={`meta-${item.codigo}-obs`}
                            className="w-full rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-2 text-[12px] text-[var(--ink)] outline-none focus:border-[var(--line-strong)] disabled:opacity-50"
                            maxLength={280}
                            placeholder="Ex.: comece com calma, um dia de cada vez"
                            value={selecao.observacao}
                            disabled={salvando}
                            onChange={(event) =>
                              atualizar(item.codigo, 'observacao', event.target.value)
                            }
                          />
                        </div>
                        {metaAtualPorCodigo.has(item.codigo) && (
                          <span className="text-[11px] text-[var(--muted)]">
                            Já está no conjunto
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
        </section>
      ))}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button
          className="btn-primary disabled:opacity-50"
          disabled={semMudanca || salvando}
          onClick={() => void salvar()}
        >
          <Target size={14} />
          {salvando ? 'Salvando…' : 'Salvar conjunto de metas'}
        </button>
        <span className="text-[11px] text-[var(--muted)]">
          {semMudanca
            ? 'Nenhuma mudança para salvar.'
            : 'Tirar uma meta do conjunto preserva o histórico de anotações.'}
        </span>
      </div>
    </>
  );
}
