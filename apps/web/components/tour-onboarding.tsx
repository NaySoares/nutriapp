'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { tourVistoResponseSchema } from '@salgaapp/shared';
import { apiRequest } from '../lib/api';

/**
 * Tour de boas-vindas (onboarding, ver docs/decisoes.md): passeio
 * curto sobre a tela real — destaca o item do menu de cada área sem
 * navegar nem quebrar o layout. Se o elemento não está visível na
 * tela atual (ex.: menu fechado no celular), o passo vira um cartão
 * simples, embaixo no celular e centralizado no computador.
 *
 * Visual no padrão do site (globals.css: `.panel`, `.section-title`
 * 15px, `.section-subtitle` 11px, escala 11/12/13px, `mb-5` entre
 * blocos) e um botão principal por passo, com o progresso visível —
 * a pessoa sempre sabe onde está e qual é a próxima ação.
 *
 * Pular, concluir, ESC e clicar fora gravam o "já vi" no servidor
 * (por usuário) e fecham: o tour não repete sozinho e nunca prende
 * quem está somente-leitura ou bloqueado. Se gravar falhar, fecha
 * do mesmo jeito — na próxima entrada ele é oferecido de novo.
 * Rever é manual, em Configurações > Conta ("Ver tour de novo").
 */

type PassoTour = {
  titulo: string;
  texto: string;
  /** `data-tour` do item do menu destacado; null = cartão simples. */
  alvo: string | null;
};

export const PASSOS_TOUR: PassoTour[] = [
  {
    titulo: 'Boas-vindas ao SalgaApp',
    texto:
      'Um passeio rápido pelas áreas principais do seu consultório digital. Você pode pular agora e rever quando quiser em Configurações > Conta.',
    alvo: null,
  },
  {
    titulo: 'Visão geral',
    texto:
      'Aqui você vê o resumo do dia: consultas, pacientes e os números do consultório em um só lugar.',
    alvo: 'visao-geral',
  },
  {
    titulo: 'Pacientes',
    texto:
      'Cadastre cada paciente aqui e abra a ficha para registrar medições, anamnese e a evolução.',
    alvo: 'pacientes',
  },
  {
    titulo: 'Planos alimentares',
    texto:
      'Monte o plano alimentar do paciente com alimentos e medidas caseiras, e envie a versão em PDF para ele.',
    alvo: 'planos',
  },
  {
    titulo: 'Agenda',
    texto:
      'Marque consultas e retornos e veja os horários livres do seu expediente.',
    alvo: 'agenda',
  },
  {
    titulo: 'Financeiro',
    texto:
      'Acompanhe cobranças, pagamentos recebidos e pendentes do consultório.',
    alvo: 'financeiro',
  },
];

type Retangulo = { top: number; left: number; width: number; height: number };

function retanguloVisivel(alvo: string | null): Retangulo | null {
  if (!alvo || typeof document === 'undefined') return null;
  const elemento = document.querySelector(`[data-tour="${alvo}"]`);
  if (!elemento) return null;
  const rect = elemento.getBoundingClientRect();
  const visivel =
    rect.width > 0 &&
    rect.height > 0 &&
    rect.right > 0 &&
    rect.left < window.innerWidth &&
    rect.bottom > 0 &&
    rect.top < window.innerHeight;
  if (!visivel) return null;
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  };
}

export function TourOnboarding({ onFechar }: { onFechar: () => void }) {
  const [passo, setPasso] = useState(0);
  const [retangulo, setRetangulo] = useState<Retangulo | null>(null);
  const [fechando, setFechando] = useState(false);
  const botaoPrincipalRef = useRef<HTMLButtonElement>(null);
  const atual = PASSOS_TOUR[passo] ?? PASSOS_TOUR[0] ?? { titulo: '', texto: '', alvo: null };
  const ultimo = passo === PASSOS_TOUR.length - 1;

  const fechar = useCallback(async () => {
    if (fechando) return;
    setFechando(true);
    try {
      await apiRequest('/me/tour/visto', {
        method: 'POST',
        data: {},
        schema: tourVistoResponseSchema,
        skipPersona: true,
      });
    } catch {
      // Não prender a pessoa no tour por uma falha de rede: fecha e
      // o passeio é oferecido de novo na próxima entrada.
    } finally {
      onFechar();
    }
  }, [fechando, onFechar]);

  // ESC fecha como pular (regra dos modais), gravando o "já vi".
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') void fechar();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fechar]);

  // Mede o elemento do passo e acompanha rolagem/redimensionamento.
  // `prefers-reduced-motion`: sem rolagem animada até o item.
  useEffect(() => {
    const elemento = atual.alvo
      ? document.querySelector(`[data-tour="${atual.alvo}"]`)
      : null;
    const reduzirMovimento =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    elemento?.scrollIntoView?.({
      block: 'nearest',
      behavior: reduzirMovimento ? 'auto' : 'smooth',
    });
    const medir = () => setRetangulo(retanguloVisivel(atual.alvo));
    medir();
    const quadro = requestAnimationFrame(medir);
    window.addEventListener('resize', medir);
    window.addEventListener('scroll', medir, true);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener('resize', medir);
      window.removeEventListener('scroll', medir, true);
    };
  }, [atual.alvo]);

  useEffect(() => {
    botaoPrincipalRef.current?.focus();
  }, [passo]);

  const noCelular =
    typeof window !== 'undefined' && window.innerWidth <= 800;
  // Cartão ao lado do item destacado no computador; embaixo no
  // celular; centralizado quando não há elemento para destacar.
  const estiloCartao: React.CSSProperties =
    retangulo && !noCelular
      ? {
          position: 'fixed',
          left: Math.min(retangulo.left + retangulo.width + 16, window.innerWidth - 356),
          top: Math.max(16, Math.min(retangulo.top, window.innerHeight - 300)),
          width: 340,
        }
      : noCelular
        ? {
            position: 'fixed',
            left: 12,
            right: 12,
            bottom: 12,
          }
        : {
            position: 'fixed',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: 340,
            maxWidth: 'calc(100vw - 32px)',
          };

  return (
    <div className="fixed inset-0 z-[70]">
      {/* Fundo: clicar fora é pular (grava e fecha). Com destaque, o
          escurecimento vem da sombra do anel, que deixa o item do
          menu visível no recorte. */}
      <button
        type="button"
        aria-label="Pular o tour"
        onClick={() => void fechar()}
        className={`absolute inset-0 h-full w-full cursor-default ${
          retangulo ? 'bg-transparent' : 'bg-[#17251d]/35'
        }`}
      />
      {retangulo && (
        <div
          aria-hidden="true"
          className="tour-destaque pointer-events-none fixed rounded-[10px]"
          style={{
            top: retangulo.top - 4,
            left: retangulo.left - 4,
            width: retangulo.width + 8,
            height: retangulo.height + 8,
          }}
        />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tour de boas-vindas"
        className="panel tour-cartao p-5"
        style={estiloCartao}
      >
        <div className="mb-5">
          <p className="section-subtitle" style={{ marginTop: 0 }}>
            Passo {passo + 1} de {PASSOS_TOUR.length}
          </p>
          <h2 className="section-title" style={{ marginTop: 5 }}>
            {atual.titulo}
          </h2>
          <p className="mt-2 text-[12px] leading-5 text-[var(--ink-soft)]">
            {atual.texto}
          </p>
        </div>

        <div className="mb-5 flex gap-1.5" aria-hidden="true">
          {PASSOS_TOUR.map((item, indice) => (
            <span
              key={item.titulo}
              className="h-1.5 rounded-full"
              style={{
                width: indice === passo ? 18 : 6,
                background:
                  indice <= passo ? 'var(--green)' : 'var(--line)',
              }}
            />
          ))}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => void fechar()}
            disabled={fechando}
            className="btn-secondary disabled:cursor-not-allowed disabled:opacity-50"
          >
            Pular
          </button>
          <button
            type="button"
            ref={botaoPrincipalRef}
            onClick={() => (ultimo ? void fechar() : setPasso(passo + 1))}
            disabled={fechando}
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {ultimo ? 'Concluir' : 'Próximo'}
          </button>
        </div>
      </div>
    </div>
  );
}
