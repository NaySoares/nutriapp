export const formatDayLabel = (date: string) => {
  // Sem data ainda (primeiro render, antes da montagem): não há rótulo.
  if (!date) return '';
  return new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
};