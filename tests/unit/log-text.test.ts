import { describe, expect, it } from 'vitest';
import type { Shown, Totals } from '../../src/log/book';
import { byYear, changesIn, facts, fieldsOf, longTime, summary, title, totalsText } from '../../src/ui/log-text';

const HOUR = 3_600_000;
const DEPARTED = Date.UTC(2026, 11, 14, 14, 7);
const ARRIVED = Date.UTC(2027, 0, 3, 6, 20);
const voyage = (change: Partial<Shown> = {}): Shown => ({
  id: 1, from: 'Houston', to: 'Rotterdam', departed: DEPARTED, arrived: ARRIVED, span: [DEPARTED, ARRIVED], miles: 5240.4, hours: (ARRIVED - DEPARTED) / HOUR - 30, averageKn: 12.62, unseen: 0, crossings: [], ...change,
});
const NOW = ARRIVED + 30 * HOUR;

describe('a voyage in the list', () => {
  it('has the ports as its title', () => {
    expect(title(voyage())).toBe('Houston to Rotterdam');
    expect(title(voyage({ from: null }))).toBe('To Rotterdam');
    expect(title(voyage({ to: null }))).toBe('From Houston');
    expect(title(voyage({ to: null, from: null }))).toBe('At sea');
  });

  it('has the port that the ship is bound for while it is under way', () => {
    const open = voyage({ to: null, arrived: null });
    expect(title(open, 'Rotterdam')).toBe('Houston to Rotterdam');
    expect(title(open)).toBe('From Houston');
    expect(title(voyage(), 'Santos')).toBe('Houston to Rotterdam');
  });

  it('has dates, miles, days and the average', () => {
    expect(summary(voyage(), NOW)).toEqual({ dates: '14 Dec to 3 Jan', miles: '5,240 nm', pace: '20 days, 12.6 kn' });
    expect(summary(voyage({ arrived: DEPARTED + 9.6 * HOUR, miles: 98 }), NOW)).toEqual({ dates: '14 Dec', miles: '98 nm', pace: '9 h, 12.6 kn' });
    expect(summary(voyage({ arrived: DEPARTED + 82 * HOUR }), NOW).pace).toBe('3.4 days, 12.6 kn');
    expect(summary(voyage({ arrived: DEPARTED + 24.5 * HOUR }), NOW).pace).toBe('1 day, 12.6 kn');
    expect(summary(voyage({ arrived: null, to: null }), DEPARTED + 7.1 * 24 * HOUR)).toMatchObject({ dates: 'Under way since 14 Dec', pace: '7.1 days, 12.6 kn' });
  });

  it('stands under the year in which it began', () => {
    const list = [voyage({ id: 3, departed: Date.UTC(2027, 5, 1) }), voyage({ id: 2, departed: Date.UTC(2027, 0, 5) }), voyage()];
    expect(byYear(list).map(({ year, voyages }) => [year, voyages.map((v) => v.id)])).toEqual([[2027, [3, 2]], [2026, [1]]]);
  });
});

describe('a voyage in full', () => {
  it('has both moments, and the time under way when the ship lay still for a while', () => {
    expect(facts(voyage())).toEqual([
      ['Departed', 'Mon 14 Dec, 14:07 UTC'],
      ['Arrived', 'Sun 3 Jan, 06:20 UTC'],
      ['Under way', '18 days 10 h'],
      ['Lay still', '1 day 6 h'],
    ]);
    const straight = voyage({ hours: (ARRIVED - DEPARTED) / HOUR - 1 });
    expect(facts(straight).map(([name]) => name)).toEqual(['Departed', 'Arrived']);
    expect(facts(voyage({ arrived: null, to: null })).map(([name]) => name)).toEqual(['Departed']);
  });

  it('has the lines, the stop, and what nobody has seen', () => {
    const crossings = [{ what: 'equator' as const, ms: Date.UTC(2026, 11, 20, 3, 20) }, { what: 'date line' as const, ms: Date.UTC(2026, 11, 22, 23, 1) }];
    expect(facts(voyage({ crossings, stop: 'Algeciras', unseen: 52, hours: 400 })).slice(4)).toEqual([
      ['Equator', 'Sun 20 Dec, 03:20 UTC'],
      ['Date line', 'Tue 22 Dec, 23:01 UTC'],
      ['Stop', 'Algeciras'],
      ['No GPS for', '2 days 4 h. There the miles are in a straight line.'],
    ]);
  });

  it('counts in days and hours', () => {
    expect([0.4, 1, 23.4, 24, 25.2, 48, 100].map((h) => longTime(h * HOUR))).toEqual(['0 h', '1 h', '23 h', '1 day', '1 day 1 h', '2 days', '4 days 4 h']);
  });
});

describe('the totals', () => {
  const totals = (change: Partial<Totals> = {}): Totals => ({ voyages: 12, miles: 34_210.4, hours: 142.2 * 24, equator: 0, dateLine: 0, ...change });

  it('are three numbers and a sentence', () => {
    expect(totalsText(totals())).toEqual({ numbers: [['34,210', 'sea miles'], ['142', 'days under way'], ['12', 'voyages']], more: 'On average 10.0 kn.' });
    expect(totalsText(totals({ voyages: 1, hours: 24, miles: 288 })).numbers).toEqual([['288', 'sea miles'], ['1', 'day under way'], ['1', 'voyage']]);
    expect(totalsText(totals({ hours: 30, miles: 360 })).numbers[1]).toEqual(['1.3', 'days under way']);
  });

  it('tell of the lines that the ship has crossed', () => {
    expect(totalsText(totals({ equator: 1 })).more).toBe('On average 10.0 kn. Crossed the equator once.');
    expect(totalsText(totals({ equator: 4, dateLine: 2 })).more).toBe('On average 10.0 kn. Crossed the equator 4 times and the date line twice.');
    expect(totalsText(totals({ dateLine: 1 })).more).toBe('On average 10.0 kn. Crossed the date line once.');
  });
});

describe('changing a voyage', () => {
  const now = NOW;
  const before = voyage();
  const typed = (change: Partial<ReturnType<typeof fieldsOf>> = {}): ReturnType<typeof changesIn> => changesIn({ ...fieldsOf(before), ...change }, before, now);

  it('begins with what the logbook has, to the minute and in UTC', () => {
    expect(fieldsOf(before)).toEqual({ from: 'Houston', to: 'Rotterdam', departed: '2026-12-14T14:07', arrived: '2027-01-03T06:20' });
    expect(fieldsOf(voyage({ from: null, to: null, arrived: null }))).toEqual({ from: '', to: '', departed: '2026-12-14T14:07', arrived: '' });
  });

  it('only changes what the owner has changed', () => {
    expect(changesIn(fieldsOf(voyage({ departed: DEPARTED + 12_345 })), voyage({ departed: DEPARTED + 12_345 }), now)).toEqual({});
    expect(typed({ from: ' Bayport ' })).toEqual({ from: 'Bayport' });
    expect(typed({ to: '', departed: '2026-12-14T12:00' })).toEqual({ to: '', departed: Date.UTC(2026, 11, 14, 12) });
    expect(typed({ arrived: '2027-01-02T23:59' })).toEqual({ arrived: Date.UTC(2027, 0, 2, 23, 59) });
  });

  it('says what is wrong', () => {
    expect(typed({ departed: '' })).toBe('When did it depart?');
    expect(typed({ arrived: '' })).toBe('When did it arrive?');
    expect(typed({ arrived: '2026-12-14T14:00' })).toBe('It arrived before it departed');
    expect(typed({ arrived: '2028-01-01T00:00' })).toBe('That is in the future');
    expect(changesIn({ from: 'A', to: '', departed: '2028-01-01T00:00', arrived: '' }, voyage({ arrived: null, to: null }), now)).toBe('That is in the future');
  });
});
