import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  hojeNoFuso,
} from '@salgaapp/shared';
import { DAYS_SHORT, getMonthDates } from '../../utils/date';
import { useSettingsStore } from '../../stores/settings-store';

/** Soma meses a um mês AAAA-MM (atravessa a virada de ano). */
export function addMonths(mes: string, meses: number): string {
  const [ano, mesNum] = mes.split('-').map(Number);
  if (!ano || !mesNum) return mes;
  const total = ano * 12 + (mesNum - 1) + meses;
  const novoAno = Math.floor(total / 12);
  const novoMes = (total % 12) + 1;
  return `${novoAno}-${String(novoMes).padStart(2, '0')}`;
}

/** Rótulo em pt-BR, ex.: "Dezembro de 2026". */
export function rotuloMes(mes: string): string {
  const [ano, mesNum] = mes.split('-').map(Number);
  if (!ano || !mesNum) return '';
  const rotulo = new Date(ano, mesNum - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
  return rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
}

export function useMonthNavigation() {
  // "Hoje" só existe no cliente: avaliar new Date() no render gravaria a
  // data do build (exportação estática) e divergiria na hidratação. O
  // estado começa neutro e a data real é definida após a montagem.
  // O "hoje" do mês usa o fuso das Configurações (hojeNoFuso); a navegação
  // de semana mantém o "hoje" local do navegador, como já era — não mudado
  // nesta PR. Na prática os dois coincidem quando o navegador está no fuso
  // do consultório.
  const [today, setToday] = useState<string | null>(null);
  const [monthOffset, setMonthOffset] = useState(0);

  const timezone = useSettingsStore(
    (state) => state.settings?.timezone ?? DEFAULT_SETTINGS.timezone,
  );
  const primeiroDiaSemana = useSettingsStore(
    (state) => state.settings?.primeiroDiaSemana ?? 'domingo',
  );
  const loadSettings = useSettingsStore((state) => state.loadSettings);
  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    setToday(hojeNoFuso(timezone));
  }, [timezone]);

  const displayedMonth = useMemo(
    () => (today ? addMonths(today.slice(0, 7), monthOffset) : null),
    [today, monthOffset],
  );

  // Estável entre renders: só muda quando o mês muda. Sem "hoje" ainda
  // (primeiro render), a grade fica vazia até a montagem.
  const monthWeeks = useMemo(
    () =>
      displayedMonth
        ? getMonthDates(`${displayedMonth}-01`, primeiroDiaSemana)
        : [],
    [displayedMonth, primeiroDiaSemana],
  );

  const monthLabel = useMemo(
    () => (displayedMonth ? rotuloMes(displayedMonth) : ''),
    [displayedMonth],
  );

  // Cabeçalho da grade na ordem do primeiro dia configurado.
  const weekdayHeaders = useMemo(
    () =>
      primeiroDiaSemana === 'segunda'
        ? [...DAYS_SHORT.slice(1), DAYS_SHORT[0]!]
        : DAYS_SHORT,
    [primeiroDiaSemana],
  );

  const goToPreviousMonth = useCallback(
    () => setMonthOffset((current) => current - 1),
    [],
  );
  const goToNextMonth = useCallback(
    () => setMonthOffset((current) => current + 1),
    [],
  );
  const goToToday = useCallback(() => setMonthOffset(0), []);

  return {
    today,
    displayedMonth,
    monthWeeks,
    monthLabel,
    weekdayHeaders,
    primeiroDiaSemana,
    goToPreviousMonth,
    goToNextMonth,
    goToToday,
  };
}
