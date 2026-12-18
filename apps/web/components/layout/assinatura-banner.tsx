'use client';

import { AlertTriangle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '../../stores/auth-store';

/** Data ISO -> DD/MM/AAAA pela parte da data (sem virar o dia pelo fuso). */
function formatarData(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  if (!ano || !mes || !dia) return null;
  return `${dia}/${mes}/${ano}`;
}

/**
 * Aviso permanente do estado da assinatura (bloqueio sem pagar,
 * decisão de 2026-12-18): aparece em todas as telas da área logada
 * enquanto a conta estiver em tolerância de atraso, somente para
 * conferência ou com a renovação cancelada valendo até o fim do
 * período. Estado, prazo restante e um único caminho de ação
 * (Configurações > Plano) — hierarquia e acionabilidade sem
 * interromper o uso na tolerância. Segue o padrão visual do site
 * (globals.css: faixa como a do modo persona, texto 12px, botão
 * 11px; `.assinatura-banner` desvia da sidebar fixa como
 * `.persona-banner`). Sem estado de aviso, não renderiza nada.
 */
export function AssinaturaBanner() {
  const router = useRouter();
  const acesso = useAuthStore((state) => state.acesso);

  if (!acesso) return null;
  const estado = acesso.acessoAssinatura ?? 'liberado';
  if (estado === 'liberado') return null;

  const dias = acesso.diasRestantesTolerancia;
  const toleranciaAte = formatarData(acesso.toleranciaAteEm);
  const acessoAte = formatarData(acesso.acessoAteEm);

  let titulo: string;
  let texto: string;
  let acao: string;
  if (estado === 'tolerancia') {
    titulo = 'Pagamento em atraso';
    texto =
      `Você ainda pode usar tudo normalmente por ${dias ?? 0} ` +
      `${dias === 1 ? 'dia' : 'dias'}` +
      (toleranciaAte ? ` (até ${toleranciaAte})` : '') +
      '. Depois desse prazo a conta fica somente para conferência até regularizar.';
    acao = 'Regularizar agora';
  } else if (estado === 'cancelamento_agendado') {
    titulo = 'Renovação cancelada';
    texto =
      'Você usa tudo normalmente' +
      (acessoAte ? ` até ${acessoAte}` : ' até o fim do período pago') +
      '. Depois a conta fica somente para conferência até assinar de novo.';
    acao = 'Ver assinatura';
  } else {
    titulo = 'Conta somente para conferência';
    texto =
      acesso.motivoSomenteLeitura === 'teste_expirado'
        ? 'Seu período de teste terminou. Você pode conferir seus dados, mas criar e editar só volta depois de assinar um plano.'
        : acesso.motivoSomenteLeitura === 'atraso'
          ? 'O pagamento está em atraso além do prazo de tolerância. Você pode conferir seus dados, mas criar e editar só volta depois de regularizar.'
          : acesso.motivoSomenteLeitura === 'cancelada'
            ? 'Sua assinatura foi cancelada. Você pode conferir seus dados, mas criar e editar só volta depois de assinar um plano.'
            : 'Não há um plano ativo. Você pode conferir seus dados, mas criar e editar só volta depois de assinar um plano.';
    acao =
      acesso.motivoSomenteLeitura === 'atraso'
        ? 'Regularizar agora'
        : 'Assinar um plano';
  }

  return (
    <div
      role="status"
      className="assinatura-banner flex flex-wrap items-center gap-2 bg-[var(--amber-soft)] px-4 py-2.5 text-[12px] leading-5 text-[var(--amber-text)] sm:px-6"
    >
      <AlertTriangle size={16} className="shrink-0" />
      <p>
        <span className="font-semibold">{titulo}:</span> {texto}
      </p>
      <button
        type="button"
        onClick={() => router.push('/app/configuracoes?aba=Plano')}
        className="ml-auto rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]"
      >
        {acao}
      </button>
    </div>
  );
}
