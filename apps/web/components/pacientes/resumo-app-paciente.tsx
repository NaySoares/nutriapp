'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CircleAlert,
  ClipboardList,
  HeartPulse,
  MessageCircle,
  Smartphone,
  Target,
} from 'lucide-react';
import {
  resumoAppPacienteResponseSchema,
  type ResumoAppPaciente,
} from '@salgaapp/shared';
import { apiRequest } from '../../lib/api';

/**
 * Resumo rápido do aplicativo no modal do paciente da listagem
 * (decisão de 2026-12-20): diário, metas, saúde e mensagens num
 * relance, com os mesmos dados reais das abas da ficha
 * (`GET /patients/:id/resumo-app`, somente leitura — não marca
 * mensagem como lida). Cada cartão abre a aba correspondente na
 * ficha. Padrão visual do site (globals.css: escala de texto
 * 11/12/13px, `.section-subtitle` 11px) e hierarquia da
 * revenue-centric-design: o número que importa primeiro, detalhe
 * depois, estado vazio honesto.
 */

export type AbaAppPaciente = 'Diário' | 'Metas' | 'Saúde' | 'Mensagens';

const fmt = (valor: number, casas = 0) =>
  valor.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: casas,
  });

function formatarData(data: string): string {
  return new Date(`${data}T00:00:00`).toLocaleDateString('pt-BR');
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function linhasDiario(resumo: ResumoAppPaciente): [string, string] {
  const { diario } = resumo;
  if (diario.registrosHoje > 0) {
    return [
      `${diario.registrosHoje} ${diario.registrosHoje === 1 ? 'refeição hoje' : 'refeições hoje'} · ${fmt(diario.energiaKcalHoje)} kcal`,
      'Registrado no aplicativo hoje.',
    ];
  }
  return [
    'Nenhuma refeição hoje',
    diario.ultimaData
      ? `Último registro em ${formatarData(diario.ultimaData)}.`
      : 'Sem registros no diário ainda.',
  ];
}

function linhasMetas(resumo: ResumoAppPaciente): [string, string] {
  const { metas } = resumo;
  if (metas.total === 0) {
    return [
      'Nenhuma meta definida',
      'Monte o conjunto na aba Metas da ficha.',
    ];
  }
  return [
    `${metas.alcancadas} de ${metas.total} ${metas.total === 1 ? 'meta alcançada' : 'metas alcançadas'}`,
    metas.emAndamento > 0
      ? `${metas.emAndamento} em andamento no período.`
      : 'Nenhuma em andamento no período.',
  ];
}

function linhasSaude(resumo: ResumoAppPaciente): [string, string] {
  const { saude } = resumo;
  const documentos =
    saude.totalDocumentos === 0
      ? 'Nenhum exame/documento enviado.'
      : `${saude.totalDocumentos} ${saude.totalDocumentos === 1 ? 'exame/documento enviado' : 'exames/documentos enviados'}.`;
  if (saude.ultimoPesoKg !== null && saude.ultimaDataPeso) {
    return [
      `Último peso ${fmt(saude.ultimoPesoKg, 1)} kg`,
      `Em ${formatarData(saude.ultimaDataPeso)}. ${documentos}`,
    ];
  }
  return [
    'Sem peso anotado',
    saude.ultimaAnotacaoData
      ? `Última anotação em ${formatarData(saude.ultimaAnotacaoData)}. ${documentos}`
      : `Sem anotações de saúde ainda. ${documentos}`,
  ];
}

function linhasMensagens(resumo: ResumoAppPaciente): [string, string] {
  const { mensagens } = resumo;
  if (mensagens.total === 0) {
    return ['Nenhuma mensagem ainda', 'A caixa com o paciente está vazia.'];
  }
  return [
    mensagens.naoLidas > 0
      ? `${mensagens.naoLidas} ${mensagens.naoLidas === 1 ? 'mensagem nova' : 'mensagens novas'}`
      : 'Nenhuma mensagem nova',
    mensagens.ultimaEm
      ? `Última ${mensagens.ultimoAutor === 'paciente' ? 'do paciente' : 'sua'} em ${formatarDataHora(mensagens.ultimaEm)}.`
      : `${mensagens.total} mensagens na caixa.`,
  ];
}

export function ResumoAppPacienteModal({
  pacienteId,
  onAbrirAba,
}: {
  pacienteId: string;
  onAbrirAba: (aba: AbaAppPaciente) => void;
}) {
  const [resumo, setResumo] = useState<ResumoAppPaciente | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const resposta = await apiRequest(`/patients/${pacienteId}/resumo-app`, {
        schema: resumoAppPacienteResponseSchema,
      });
      setResumo(resposta.resumo);
    } catch (reason) {
      setErro(
        reason instanceof Error
          ? reason.message
          : 'Não foi possível carregar o resumo do aplicativo.',
      );
    } finally {
      setCarregando(false);
    }
  }, [pacienteId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const cartoes: Array<{
    aba: AbaAppPaciente;
    icone: typeof ClipboardList;
    titulo: string;
    linhas: [string, string] | null;
  }> = [
    {
      aba: 'Diário',
      icone: ClipboardList,
      titulo: 'Diário',
      linhas: resumo ? linhasDiario(resumo) : null,
    },
    {
      aba: 'Metas',
      icone: Target,
      titulo: 'Metas',
      linhas: resumo ? linhasMetas(resumo) : null,
    },
    {
      aba: 'Saúde',
      icone: HeartPulse,
      titulo: 'Saúde',
      linhas: resumo ? linhasSaude(resumo) : null,
    },
    {
      aba: 'Mensagens',
      icone: MessageCircle,
      titulo: 'Mensagens',
      linhas: resumo ? linhasMensagens(resumo) : null,
    },
  ];

  return (
    <div className="mt-5">
      <div className="flex items-center gap-2">
        <Smartphone size={14} className="text-[var(--green-text)]" />
        <h3 className="text-[13px] font-bold text-[var(--ink)]">
          Aplicativo do paciente
        </h3>
      </div>
      <p className="section-subtitle">
        Resumo rápido do que ele registra no aplicativo. Toque num cartão
        para abrir a aba na ficha.
      </p>

      {erro ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="flex items-center gap-2 text-[12px] leading-5 text-[var(--red-text)]">
            <CircleAlert size={14} />
            {erro}
          </p>
          <button
            className="btn-secondary"
            onClick={() => void carregar()}
            type="button"
          >
            Tentar de novo
          </button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {cartoes.map(({ aba, icone: Icone, titulo, linhas }) => (
            <button
              aria-label={`Abrir aba ${titulo} na ficha`}
              className="rounded-xl bg-[var(--panel-soft)] p-3 text-left transition hover:bg-[var(--green-soft)] disabled:opacity-60"
              disabled={carregando || !linhas}
              key={aba}
              onClick={() => onAbrirAba(aba)}
              type="button"
            >
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                <Icone size={13} className="text-[var(--green-text)]" />
                {titulo}
              </span>
              <span className="mt-1 block text-[12px] font-semibold leading-5 text-[var(--ink)]">
                {carregando || !linhas ? 'Carregando…' : linhas[0]}
              </span>
              {linhas && !carregando && (
                <span className="block text-[11px] leading-5 text-[var(--muted)]">
                  {linhas[1]}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
