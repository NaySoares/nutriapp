'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, CircleAlert, NotebookPen } from 'lucide-react';
import {
  CATEGORIA_DIARIO_LABELS,
  ORIGEM_ITEM_DIARIO_LABELS,
  diarioCalendarioResponseSchema,
  diarioDiaResponseSchema,
  type DiarioCalendarioResponse,
  type DiarioDiaResponse,
} from '@salgaapp/shared';
import { api, apiRequest } from '../../lib/api';

/**
 * Aba "Diário" da ficha (aplicativo do paciente, pacote 5 — ver
 * docs/decisoes.md), no padrão visual do site (globals.css: `.panel`,
 * `.section-title` 15px, `.section-subtitle` 11px, escala de texto
 * 11/12/13px, `mb-5` entre blocos; hierarquia/escaneabilidade da
 * revenue-centric-design): o dia em destaque no topo (total e
 * refeições), calendário do mês ao lado para navegar no histórico e
 * observação/sintomas visíveis sem abrir nada. Somente leitura — quem
 * registra é o paciente, no aplicativo. A foto da refeição (quando
 * ele envia) aparece no cartão, servida só pela rota autenticada.
 */

const pad = (valor: number) => String(valor).padStart(2, '0');

function hojeISO(): string {
  const agora = new Date();
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}

function somarDiasISO(data: string, dias: number): string {
  const [ano, mes, dia] = data.split('-').map(Number);
  const resultado = new Date(ano!, mes! - 1, dia! + dias);
  return `${resultado.getFullYear()}-${pad(resultado.getMonth() + 1)}-${pad(resultado.getDate())}`;
}

function somarMesesISO(mes: string, meses: number): string {
  const [ano, mesNumero] = mes.split('-').map(Number);
  const resultado = new Date(ano!, mesNumero! - 1 + meses, 1);
  return `${resultado.getFullYear()}-${pad(resultado.getMonth() + 1)}`;
}

const fmt = (valor: number, casas = 0) =>
  valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  });

function formatarData(data: string): string {
  return new Date(`${data}T00:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function formatarMes(mes: string): string {
  const [ano, mesNumero] = mes.split('-').map(Number);
  return new Date(ano!, mesNumero! - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
}

function formatarPorcao(item: {
  gramas: number | null;
  medidaDescricao: string | null;
  quantidadeMedida: number | null;
}): string {
  if (item.medidaDescricao && item.quantidadeMedida !== null) {
    const base = `${fmt(item.quantidadeMedida, 2)} × ${item.medidaDescricao}`;
    return item.gramas !== null ? `${base} (${fmt(item.gramas)} g)` : base;
  }
  return item.gramas !== null ? `${fmt(item.gramas)} g` : '';
}

/**
 * Foto da refeição na ficha: busca os bytes pela rota autenticada
 * (`fotoUrl` relativa da API, com sessão/persona do cliente) e
 * mostra via object URL criado e revogado no mesmo efeito — nunca
 * URL pública da foto do paciente.
 */
function FotoRefeicao({ fotoUrl }: { fotoUrl: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let ativo = true;
    let objectUrl: string | null = null;
    api
      .get<Blob>(fotoUrl, { responseType: 'blob' })
      .then(({ data }) => {
        if (!ativo) return;
        objectUrl = URL.createObjectURL(data);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (ativo) setFalhou(true);
      });
    return () => {
      ativo = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fotoUrl]);

  if (falhou) {
    return (
      <p className="mt-2 text-[11px] text-[var(--muted)]">
        Não foi possível carregar a foto desta refeição agora.
      </p>
    );
  }
  if (!url) {
    return (
      <p className="mt-2 text-[11px] text-[var(--muted)]">
        Carregando a foto da refeição…
      </p>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- foto autenticada via object URL, sem otimizador
    <img
      alt="Foto da refeição registrada pelo paciente"
      className="mt-2 max-h-64 w-full rounded-xl border border-[var(--line)] object-cover"
      src={url}
    />
  );
}

export function DiarioPacienteTab({ pacienteId }: { pacienteId: string }) {
  const hoje = hojeISO();
  const [data, setData] = useState(hoje);
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [dia, setDia] = useState<DiarioDiaResponse | null>(null);
  const [calendario, setCalendario] =
    useState<DiarioCalendarioResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [diaResposta, calendarioResposta] = await Promise.all([
        apiRequest(`/patients/${pacienteId}/diario?data=${data}`, {
          schema: diarioDiaResponseSchema,
        }),
        apiRequest(`/patients/${pacienteId}/diario/calendario?mes=${mes}`, {
          schema: diarioCalendarioResponseSchema,
        }),
      ]);
      setDia(diaResposta);
      setCalendario(calendarioResposta);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar o diário. Tente novamente.',
      );
    } finally {
      setCarregando(false);
    }
  }, [pacienteId, data, mes]);

  useEffect(() => {
    void carregar();
  }, [carregar, tentativa]);

  function escolherData(novaData: string) {
    setData(novaData);
    setMes(novaData.slice(0, 7));
  }

  const diasComRegistro = new Map(
    (calendario?.dias ?? []).map((diaMes) => [diaMes.data, diaMes]),
  );
  const [anoMes, mesNumero] = mes.split('-').map(Number);
  const primeiroDiaSemana = new Date(anoMes!, mesNumero! - 1, 1).getDay();
  const diasNoMes = new Date(anoMes!, mesNumero!, 0).getDate();
  const mesFuturo = somarMesesISO(mes, 1) > hoje.slice(0, 7);

  return (
    <>
      <section className="panel mb-5 p-4 sm:p-5">
        <h2 className="section-title">Diário alimentar</h2>
        <p className="section-subtitle">
          O que o paciente registra no aplicativo, refeição a refeição —
          inclusive o que ficou fora do plano. Somente leitura: quem
          registra é ele.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            className="btn-secondary"
            onClick={() => escolherData(somarDiasISO(data, -1))}
            type="button"
          >
            Dia anterior
          </button>
          <span className="text-[13px] font-bold capitalize text-[var(--ink)]">
            {data === hoje ? `Hoje · ${formatarData(data)}` : formatarData(data)}
          </span>
          <button
            className="btn-secondary disabled:opacity-50"
            disabled={data >= hoje}
            onClick={() => escolherData(somarDiasISO(data, 1))}
            type="button"
          >
            Dia seguinte
          </button>
          {data !== hoje && (
            <button
              className="text-[11px] font-semibold text-[var(--green-text)] hover:text-[var(--green-dark)]"
              onClick={() => escolherData(hoje)}
              type="button"
            >
              Voltar para hoje
            </button>
          )}
        </div>

        {carregando ? (
          <p className="mt-4 text-[12px] text-[var(--muted)]">
            Carregando o diário…
          </p>
        ) : erro ? (
          <div className="mt-4">
            <p className="flex items-center gap-2 text-[12px] font-semibold text-[var(--red-text)]">
              <CircleAlert size={14} /> {erro}
            </p>
            <button
              className="btn-secondary mt-3"
              onClick={() => setTentativa((atual) => atual + 1)}
              type="button"
            >
              Tentar de novo
            </button>
          </div>
        ) : dia ? (
          <>
            <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-[24px] font-bold tracking-[-.8px] text-[var(--ink)]">
                {fmt(dia.totais.energiaKcal)} kcal
              </span>
              <span className="text-[11px] text-[var(--muted)]">
                Proteína {fmt(dia.totais.proteinaG, 1)} g · Carboidrato{' '}
                {fmt(dia.totais.carboidratoG, 1)} g · Gordura{' '}
                {fmt(dia.totais.lipidiosG, 1)} g · Fibra{' '}
                {fmt(dia.totais.fibraG, 1)} g · Sódio{' '}
                {fmt(dia.totais.sodioMg)} mg
              </span>
            </div>
            {dia.totais.itensSemNutrientes > 0 && (
              <p className="mt-1 text-[11px] text-[var(--muted)]">
                {dia.totais.itensSemNutrientes === 1
                  ? '1 item sem valores nutricionais não entrou no total.'
                  : `${dia.totais.itensSemNutrientes} itens sem valores nutricionais não entraram no total.`}
              </p>
            )}

            {dia.registros.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--panel-soft)] text-[var(--green-text)]">
                  <NotebookPen size={20} />
                </div>
                <h3 className="text-[14px] font-semibold text-[var(--ink)]">
                  Nenhuma refeição registrada neste dia
                </h3>
                <p className="mt-1 max-w-sm text-[12px] leading-5 text-[var(--muted)]">
                  Quando o paciente registrar no aplicativo, as refeições
                  aparecem aqui. Se ele ainda não tem acesso, libere no
                  botão “Liberar aplicativo”, no cabeçalho da ficha.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                {dia.registros.map((registro) => (
                  <article
                    className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3"
                    key={registro.id}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[12px] font-semibold text-[var(--ink)]">
                        {CATEGORIA_DIARIO_LABELS[registro.categoria]}
                        {registro.horario ? ` · ${registro.horario}` : ''}
                      </h3>
                      <span className="ml-auto text-[11px] font-semibold text-[var(--green-text)]">
                        {fmt(
                          registro.itens.reduce(
                            (soma, item) => soma + (item.energiaKcal ?? 0),
                            0,
                          ),
                        )}{' '}
                        kcal
                      </span>
                    </div>
                    {registro.fotoUrl && (
                      <FotoRefeicao fotoUrl={registro.fotoUrl} />
                    )}
                    <ul className="mt-2 divide-y divide-[var(--line)]">
                      {registro.itens.map((item) => (
                        <li
                          className="flex flex-wrap items-center gap-2 py-2 text-[12px]"
                          key={item.id}
                        >
                          <span className="font-semibold text-[var(--ink)]">
                            {item.alimentoNome}
                          </span>
                          <span className="text-[var(--muted)]">
                            {[
                              formatarPorcao(item),
                              item.energiaKcal !== null
                                ? `${fmt(item.energiaKcal)} kcal`
                                : 'sem valores nutricionais',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <span
                            className={`pill ml-auto ${
                              item.origem === 'plano'
                                ? 'bg-[var(--green-soft)] text-[var(--green-text)]'
                                : item.origem === 'busca'
                                  ? 'bg-[var(--blue-soft)] text-[var(--blue-text)]'
                                  : 'bg-[var(--amber-soft)] text-[var(--amber-text)]'
                            }`}
                          >
                            {ORIGEM_ITEM_DIARIO_LABELS[item.origem]}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {registro.observacao && (
                      <p className="mt-2 text-[12px] leading-5 text-[var(--ink-soft)]">
                        <span className="font-semibold">Observação:</span>{' '}
                        {registro.observacao}
                      </p>
                    )}
                    {registro.sintomas && (
                      <p className="mt-1 text-[12px] leading-5 text-[var(--amber-text)]">
                        <span className="font-semibold">Sintomas:</span>{' '}
                        {registro.sintomas}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        ) : null}
      </section>

      <section className="panel mb-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title">
              <CalendarDays size={14} className="mr-1.5 inline" />
              Histórico no calendário
            </h2>
            <p className="section-subtitle">
              Dias com registro no mês. Clique em um dia para ver as
              refeições.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              aria-label="Mês anterior"
              className="btn-secondary"
              onClick={() => setMes((atual) => somarMesesISO(atual, -1))}
              type="button"
            >
              ‹
            </button>
            <span className="min-w-36 text-center text-[12px] font-semibold capitalize text-[var(--ink)]">
              {formatarMes(mes)}
            </span>
            <button
              aria-label="Mês seguinte"
              className="btn-secondary disabled:opacity-50"
              disabled={mesFuturo}
              onClick={() => setMes((atual) => somarMesesISO(atual, 1))}
              type="button"
            >
              ›
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1">
          {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((letra, indice) => (
            <span
              className="py-1 text-center text-[11px] font-semibold text-[var(--muted)]"
              key={indice}
            >
              {letra}
            </span>
          ))}
          {Array.from({ length: primeiroDiaSemana }).map((_, indice) => (
            <span key={`vazio-${indice}`} />
          ))}
          {Array.from({ length: diasNoMes }).map((_, indice) => {
            const diaNumero = indice + 1;
            const dataCelula = `${mes}-${pad(diaNumero)}`;
            const registro = diasComRegistro.get(dataCelula);
            const futuro = dataCelula > hoje;
            const selecionado = dataCelula === data;
            return (
              <button
                aria-label={
                  registro
                    ? `${formatarData(dataCelula)}, ${registro.registros} refeições, ${fmt(registro.energiaKcal)} kcal`
                    : formatarData(dataCelula)
                }
                className={`flex min-h-12 flex-col items-center justify-center rounded-lg border text-[12px] transition disabled:opacity-40 ${
                  selecionado
                    ? 'border-[var(--line-strong)] bg-[var(--green-soft)] font-bold text-[var(--green-text)]'
                    : 'border-[var(--line)] bg-[var(--panel)] text-[var(--ink-soft)] hover:bg-[var(--panel-soft)]'
                }`}
                disabled={futuro}
                key={dataCelula}
                onClick={() => escolherData(dataCelula)}
                type="button"
              >
                <span>{diaNumero}</span>
                {registro ? (
                  <span className="text-[10px] font-semibold text-[var(--green-text)]">
                    {fmt(registro.energiaKcal)} kcal
                  </span>
                ) : (
                  <span className="text-[10px] text-transparent">·</span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </>
  );
}
