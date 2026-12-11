'use client';

import { UserCog } from 'lucide-react';
import { useEffect } from 'react';
import { usePersonaStore } from '../../stores/persona-store';
import { encerrarPersona } from '../../lib/persona';

/**
 * Indicação permanente do modo persona: aparece em todas as telas da
 * área logada enquanto o admin estiver agindo em nome de um
 * nutricionista (ver docs/decisoes.md). Sem persona, não renderiza
 * nada. A saída limpa o estado local e registra PERSONA_ENCERRADA
 * na API (best-effort, ver lib/persona.ts).
 */
export function PersonaBanner() {
  const persona = usePersonaStore((state) => state.persona);
  const initPersona = usePersonaStore((state) => state.initPersona);

  useEffect(() => {
    initPersona();
  }, [initPersona]);

  if (!persona) return null;

  return (
    <div
      role="status"
      className="persona-banner flex flex-wrap items-center gap-2 bg-[var(--amber-soft)] px-4 py-2.5 text-[12px] leading-5 text-[var(--amber-text)] sm:px-6"
    >
      <UserCog size={16} className="shrink-0" />
      <p>
        <span className="font-semibold">Modo persona:</span> você está
        agindo como <span className="font-semibold">{persona.nome}</span>{' '}
        ({persona.email}). As alterações feitas aqui são registradas em
        auditoria em seu nome.
      </p>
      <button
        onClick={() => void encerrarPersona()}
        className="ml-auto rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]"
      >
        Sair do modo persona
      </button>
    </div>
  );
}
