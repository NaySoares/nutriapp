import { describe, expect, it } from 'vitest';
import { groupByDay } from './appointments-by-day';

describe('groupByDay', () => {
  it('groups date-only API values under the same ISO date used by the calendar', () => {
    const appointment = {
      id: 'b772f179-2c54-4837-9ff6-3d9758a8c481',
      data: '2026-11-13',
      horario: '14:00',
    };

    expect(groupByDay([appointment]).get('2026-11-13')).toEqual([appointment]);
  });

  it('sorts appointments chronologically within each day', () => {
    const appointments = [
      { data: '2026-11-13', horario: '14:00' },
      { data: '2026-11-13', horario: '09:30' },
    ];

    expect(groupByDay(appointments).get('2026-11-13')).toEqual([
      appointments[1],
      appointments[0],
    ]);
  });

  it('returns an empty map for an empty list', () => {
    expect(groupByDay([]).size).toBe(0);
  });

  it('groups appointments of different days separately', () => {
    const appointments = [
      { data: '2026-11-13', horario: '14:00' },
      { data: '2026-11-14', horario: '09:00' },
      { data: '2026-11-13', horario: '10:00' },
    ];

    const grouped = groupByDay(appointments);
    expect([...grouped.keys()]).toEqual(['2026-11-13', '2026-11-14']);
    expect(grouped.get('2026-11-13')).toEqual([
      appointments[2],
      appointments[0],
    ]);
    expect(grouped.get('2026-11-14')).toEqual([appointments[1]]);
  });

  it('keeps appointments with the same time in their original order', () => {
    const appointments = [
      { data: '2026-11-13', horario: '10:00', id: 'a' },
      { data: '2026-11-13', horario: '10:00', id: 'b' },
    ];

    expect(groupByDay(appointments).get('2026-11-13')).toEqual(appointments);
  });

  it('does not reorder the input list', () => {
    const appointments = [
      { data: '2026-11-13', horario: '14:00' },
      { data: '2026-11-13', horario: '09:30' },
    ];

    groupByDay(appointments);
    expect(appointments).toEqual([
      { data: '2026-11-13', horario: '14:00' },
      { data: '2026-11-13', horario: '09:30' },
    ]);
  });
});
