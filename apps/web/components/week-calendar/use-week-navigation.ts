import { useCallback, useEffect, useMemo, useState } from 'react';
import { getWeekDates } from '../../utils/date';
import { useSettingsStore } from '../../stores/settings-store';

/** Soma dias a uma data YYYY-MM-DD usando UTC, sem depender de fuso nem de horário de verão. */
export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

const localToday = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD no fuso do navegador

const shortDate = (date: string, withYear = false) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' as const } : {}),
  });

export function useWeekNavigation() {
  // "Hoje" só existe no cliente: avaliar new Date() no render gravaria a
  // data do build (exportação estática) e divergiria na hidratação. O
  // estado começa neutro e a data real é definida após a montagem.
  const [today, setToday] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState('');

  useEffect(() => {
    const hoje = localToday();
    setToday(hoje);
    setSelectedDate((current) => current || hoje);
  }, []);

  // O primeiro dia da semana vem das configurações; sem elas, domingo.
  const primeiroDiaSemana = useSettingsStore(
    (state) => state.settings?.primeiroDiaSemana ?? 'domingo',
  );
  const loadSettings = useSettingsStore((state) => state.loadSettings);
  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Estável entre renders: só muda quando a semana muda. Sem "hoje" ainda
  // (primeiro render), a semana fica vazia até a montagem.
  const weekDates = useMemo(
    () =>
      today
        ? getWeekDates(addDays(today, weekOffset * 7), primeiroDiaSemana)
        : [],
    [today, weekOffset, primeiroDiaSemana],
  );

  const rangeLabel = useMemo(() => {
    const first = weekDates[0];
    const last = weekDates[6];
    if (!first || !last) return '';
    return `${shortDate(first)} – ${shortDate(last, true)}`;
  }, [weekDates]);

  // devolve no formato dd — dd mês, ano, ex: 19 — 23 out, 2026
  const rangeLabelMinimal = useMemo(() => {
    const first = weekDates[0];
    const last = weekDates[6];
    if (!first || !last) return '';
    return `${shortDate(first)} — ${shortDate(last, true)}`;
  }, [weekDates]);

  const shiftWeek = useCallback((direction: 1 | -1) => {
    setWeekOffset((current) => current + direction);
    setSelectedDate((current) =>
      current ? addDays(current, direction * 7) : current,
    );
  }, []);

  const goToToday = useCallback(() => {
    if (!today) return;
    setWeekOffset(0);
    setSelectedDate(today);
  }, [today]);

  return {
    today,
    weekDates,
    selectedDate,
    setSelectedDate,
    rangeLabel,
    rangeLabelMinimal,
    goToPreviousWeek: () => shiftWeek(-1),
    goToNextWeek: () => shiftWeek(1),
    goToToday,
  };
}