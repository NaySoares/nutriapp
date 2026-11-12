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
});
