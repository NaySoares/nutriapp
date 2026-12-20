'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleAlert, Download, FileText, HeartPulse } from 'lucide-react';
import { toast } from 'sonner';
import {
  NIVEL_BEM_ESTAR_LABELS,
  ORIGEM_PONTO_EVOLUCAO_LABELS,
  TIPO_DOCUMENTO_PACIENTE_LABELS,
  coordenadasGraficoPeso,
  saudePacienteResponseSchema,
  type DocumentoPaciente,
  type RegistroSaude,
  type SaudePacienteResponse,
} from '@salgaapp/shared';
import { api, apiRequest } from '../../lib/api';
import { confirmarAcaoEmPersona } from '../../lib/persona';

/**
 * Aba "Saúde" da ficha (aplicativo do paciente, pacote 7 — ver
 * docs/decisoes.md), no padrão visual do site (globals.css: `.panel`,
 * `.section-title` 15px, `.section-subtitle` 11px, escala de texto
 * 11/12/13px, `mb-5` entre blocos) e na hierarquia da
 * revenue-centric-design (dashboards): o que importa num relance
 * primeiro — último peso, variação e gráfico com as duas origens —
 * depois as anotações recentes e os exames/documentos com download.
 * Somente leitura: quem anota e envia é o paciente, no aplicativo.
 */

const fmt = (valor: number, casas = 2) =>
  valor.toLocaleString('pt-BR', { maximumFractionDigits: casas });

function formatarData(data: string): string {
  return new Date(`${data}T00:00:00`).toLocaleDateString('pt-BR');
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${fmt(bytes / 1024, 1)} KB`;
  return `${fmt(bytes / (1024 * 1024), 1)} MB`;
}

function detalheRegistro(registro: RegistroSaude): string {
  const partes: string[] = [];
  if (registro.pesoKg !== null) partes.push(`${fmt(registro.pesoKg)} kg`);
  if (registro.cinturaCm !== null) {
    partes.push(`cintura ${fmt(registro.cinturaCm)} cm`);
  }
  if (registro.quadrilCm !== null) {
    partes.push(`quadril ${fmt(registro.quadrilCm)} cm`);
  }
  if (registro.bracoCm !== null) {
    partes.push(`braço ${fmt(registro.bracoCm)} cm`);
  }
  if (registro.coxaCm !== null) partes.push(`coxa ${fmt(registro.coxaCm)} cm`);
  if (registro.sonoHoras !== null) {
    partes.push(`sono ${fmt(registro.sonoHoras)} h`);
  }
  if (registro.qualidadeSono !== null) {
    partes.push(
      `qualidade do sono: ${NIVEL_BEM_ESTAR_LABELS[registro.qualidadeSono]?.toLowerCase()}`,
    );
  }
  if (registro.disposicao !== null) {
    partes.push(
      `disposição: ${NIVEL_BEM_ESTAR_LABELS[registro.disposicao]?.toLowerCase()}`,
    );
  }
  return partes.join(' · ');
}

export function SaudePacienteTab({ pacienteId }: { pacienteId: string }) {
  const [dados, setDados] = useState<SaudePacienteResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [baixandoId, setBaixandoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      setDados(
        await apiRequest(`/patients/${pacienteId}/saude`, {
          schema: saudePacienteResponseSchema,
        }),
      );
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar a saúde do paciente.',
      );
    } finally {
      setCarregando(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const coordenadas = useMemo(
    () => coordenadasGraficoPeso(dados?.evolucaoPeso ?? [], 640, 180, 28),
    [dados],
  );
  const linha = coordenadas.map(({ x, y }) => `${x},${y}`).join(' ');

  async function baixarDocumento(documento: DocumentoPaciente) {
    if (baixandoId) return;
    // Baixar exame é leitura de dado sensível: em persona, confirma
    // antes, no padrão das ações da ficha.
    const confirmado = await confirmarAcaoEmPersona(
      `baixar o documento “${documento.titulo}”`,
    );
    if (!confirmado) return;
    setBaixandoId(documento.id);
    try {
      const { data } = await api.get<Blob>(
        `/patients/${pacienteId}/saude/documentos/${documento.id}`,
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = documento.nomeArquivo;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(
        'Não foi possível baixar o documento agora. Tente novamente.',
      );
    } finally {
      setBaixandoId(null);
    }
  }

  if (carregando) {
    return (
      <section className="panel mb-5 p-5">
        <h2 className="section-title">Saúde e evolução</h2>
        <p className="section-subtitle">Carregando as anotações do paciente…</p>
      </section>
    );
  }

  if (erro || !dados) {
    return (
      <section className="panel mb-5 p-5">
        <h2 className="section-title">Saúde e evolução</h2>
        <p className="mt-3 flex items-center gap-2 text-[12px] text-[var(--ink-soft)]">
          <CircleAlert size={14} />
          {erro ?? 'Não foi possível carregar a saúde do paciente.'}
        </p>
        <button
          className="btn-secondary mt-4"
          onClick={() => void carregar()}
          type="button"
        >
          Tentar de novo
        </button>
      </section>
    );
  }

  const { resumo } = dados;

  return (
    <>
      <section className="panel mb-5 p-5">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="section-title flex items-center gap-2">
              <HeartPulse size={15} />
              Evolução do peso
            </h2>
            <p className="section-subtitle">
              Anotações do paciente no aplicativo e pesagens das consultas,
              cada ponto com a sua origem.
            </p>
          </div>
          {resumo.ultimoPesoKg !== null && resumo.ultimaData ? (
            <div className="text-right">
              <div className="text-[15px] font-bold text-[var(--ink)]">
                {fmt(resumo.ultimoPesoKg)} kg
              </div>
              <div className="text-[11px] text-[var(--muted)]">
                último peso em {formatarData(resumo.ultimaData)}
                {resumo.variacaoKg !== null && resumo.desdeData
                  ? ` · ${resumo.variacaoKg > 0 ? '+' : ''}${fmt(resumo.variacaoKg)} kg desde ${formatarData(resumo.desdeData)}`
                  : ''}
              </div>
              {dados.metaPesoKg !== null ? (
                <div className="text-[11px] text-[var(--muted)]">
                  Meta combinada: {fmt(dados.metaPesoKg)} kg
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {coordenadas.length === 0 ? (
          <p className="text-[12px] leading-5 text-[var(--ink-soft)]">
            Ainda não há peso anotado nem medição registrada. Quando o
            paciente anotar o peso no aplicativo — ou você registrar uma
            medição na aba Antropometria — a evolução aparece aqui.
          </p>
        ) : (
          <>
            <svg
              aria-label="Gráfico de evolução do peso do paciente"
              className="w-full"
              role="img"
              viewBox="0 0 640 180"
            >
              {coordenadas.length > 1 ? (
                <polyline
                  fill="none"
                  points={linha}
                  stroke="var(--green-text)"
                  strokeWidth="2"
                />
              ) : null}
              {coordenadas.map(({ x, y, ponto }, indice) => (
                <circle
                  cx={x}
                  cy={y}
                  fill={
                    ponto.origem === 'consulta'
                      ? 'var(--green-text)'
                      : 'var(--panel)'
                  }
                  key={`${ponto.data}-${ponto.origem}-${indice}`}
                  r="4"
                  stroke="var(--green-text)"
                  strokeWidth="2"
                >
                  <title>
                    {formatarData(ponto.data)} · {fmt(ponto.pesoKg)} kg ·{' '}
                    {ORIGEM_PONTO_EVOLUCAO_LABELS[ponto.origem] === 'Você anotou'
                      ? 'Anotado pelo paciente'
                      : 'Na consulta'}
                  </title>
                </circle>
              ))}
            </svg>
            <p className="mt-2 text-[11px] text-[var(--muted)]">
              Ponto cheio: pesagem na consulta · ponto vazado: anotado pelo
              paciente no aplicativo.
            </p>
          </>
        )}
      </section>

      <section className="panel mb-5 p-5">
        <h2 className="section-title">Anotações do paciente</h2>
        <p className="section-subtitle">
          Peso, medidas, sono, disposição e sintomas anotados no aplicativo.
        </p>
        {dados.registros.length === 0 ? (
          <p className="mt-4 text-[12px] leading-5 text-[var(--ink-soft)]">
            Nenhuma anotação ainda. Se o acesso ao aplicativo ainda não foi
            liberado, libere no botão “Liberar aplicativo”, no cabeçalho da
            ficha, para o paciente começar a anotar.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--line)]">
            {dados.registros.map((registro) => (
              <li className="py-3" key={registro.id}>
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-[13px] font-semibold text-[var(--ink)]">
                    {formatarData(registro.data)}
                  </span>
                  <span className="text-[12px] text-[var(--ink-soft)]">
                    {detalheRegistro(registro)}
                  </span>
                </div>
                {registro.sintomas ? (
                  <p className="mt-1 text-[12px] leading-5 text-[var(--ink-soft)]">
                    <span className="font-semibold text-[var(--ink)]">
                      Sintomas:
                    </span>{' '}
                    {registro.sintomas}
                  </p>
                ) : null}
                {registro.observacao ? (
                  <p className="mt-1 text-[12px] leading-5 text-[var(--ink-soft)]">
                    <span className="font-semibold text-[var(--ink)]">
                      Observação:
                    </span>{' '}
                    {registro.observacao}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel mb-5 p-5">
        <h2 className="section-title">Exames e documentos</h2>
        <p className="section-subtitle">
          Arquivos enviados pelo paciente pelo aplicativo, guardados com
          segurança. O download passa pela sua sessão.
        </p>
        {dados.documentos.length === 0 ? (
          <p className="mt-4 text-[12px] leading-5 text-[var(--ink-soft)]">
            Nenhum exame ou documento enviado ainda.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--line)]">
            {dados.documentos.map((documento) => (
              <li
                className="flex flex-wrap items-center gap-3 py-3"
                key={documento.id}
              >
                <FileText className="text-[var(--muted)]" size={16} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-[var(--ink)]">
                    {documento.titulo}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    {TIPO_DOCUMENTO_PACIENTE_LABELS[documento.tipo]}
                    {documento.dataDocumento
                      ? ` · ${formatarData(documento.dataDocumento)}`
                      : ''}{' '}
                    · enviado em {formatarData(documento.criadoEm.slice(0, 10))}{' '}
                    · {documento.nomeArquivo} ·{' '}
                    {formatarTamanho(documento.tamanhoBytes)}
                  </div>
                  {documento.observacao ? (
                    <p className="mt-1 text-[12px] leading-5 text-[var(--ink-soft)]">
                      {documento.observacao}
                    </p>
                  ) : null}
                </div>
                <button
                  className="btn-secondary"
                  disabled={baixandoId === documento.id}
                  onClick={() => void baixarDocumento(documento)}
                  type="button"
                >
                  <Download size={14} />
                  {baixandoId === documento.id ? 'Baixando…' : 'Baixar'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
