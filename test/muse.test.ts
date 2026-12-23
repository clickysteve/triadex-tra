import { describe, expect, it } from 'vitest';
import vectors from './vectors/muse.json';
import {
  advance, B1, findCycle, hash, interval, light, nextBit, parseRow, parseSlides, REGISTER_MASK, ROW_NAMES, sequence, startState, usesHalfBeat,
  type MuseSettings,
} from '../src/muse';

const muse = (slides: string, more: Partial<MuseSettings> = {}): MuseSettings => ({ slides: parseSlides(slides), gate: 'even', start: 0, ...more });

describe('sequences printed in the manuals', () => {
  for (const v of vectors.printed) {
    it(v.name, () => {
      const m = muse(v.slides);
      const got = sequence(m, v.from + v.values.length * 3);
      expect(got.slice(v.from, v.from + v.values.length)).toEqual(v.values);
      if (v.period) {
        expect(v.period).toBe(v.values.length);
        expect(got.slice(v.from + v.period, v.from + 2 * v.period)).toEqual(v.values);
        expect(findCycle(m)!.period).toBe(v.period);
      }
      if (v.b1) {
        let s = startState(m);
        const bits: number[] = [];
        for (let i = 0; i < v.b1.length; i++) {
          s = advance(m, advance(m, s));
          bits.push(light(B1, s));
        }
        expect(bits).toEqual(v.b1);
      }
    });
  }
  it("the waltz's lead-in is eleven low Cs", () => expect(sequence(muse('B10 B8 B7 OFF ON C4 B1 B2'), 11)).toEqual(Array(11).fill(0)));
});

describe('sequences recorded from this engine (they catch change, they do not prove history)', () => {
  it('has some', () => expect(vectors.recorded.length).toBeGreaterThan(10));
  for (const v of vectors.recorded as { name: string; slides: string; values: number[] }[]) {
    it(v.name, () => expect(sequence(muse(v.slides), v.values.length)).toEqual(v.values));
  }
});

describe('rows', () => {
  it('has the original forty in printed order, then eight more', () => {
    expect(ROW_NAMES.slice(0, 10)).toEqual(['OFF', 'ON', 'C½', 'C1', 'C2', 'C4', 'C8', 'C3', 'C6', 'B1']);
    expect(ROW_NAMES[39]).toBe('B31');
    expect(ROW_NAMES).toHaveLength(48);
  });
  it('reads names as the manuals print them', () => {
    expect(parseRow('B-7')).toBe(15);
    expect(parseRow('C 1/2')).toBe(2);
    expect(parseRow('b31')).toBe(39);
    expect(parseRow('B32')).toBeNull();
  });
  it('counters: C1 C2 C4 C8 halve, C3 and C6 divide by three first', () => {
    const over = (name: string, n: number) => Array.from({ length: n }, (_, beat) => light(parseRow(name)!, { beat, half: 0, register: 0 })).join('');
    expect(over('C1', 8)).toBe('01010101');
    expect(over('C2', 8)).toBe('00110011');
    expect(over('C4', 16)).toBe('0000111100001111');
    expect(over('C8', 17)).toBe('00000000111111110');
    expect(over('C3', 12)).toBe('000111000111');
    expect(over('C6', 13)).toBe('0000001111110');
    expect(over('C5', 11)).toBe('00000111110');
    expect(over('C16', 33)).toBe('0'.repeat(16) + '1'.repeat(16) + '0');
  });
  it('C½ is low for the first half of a beat and high for the second', () => {
    const m = muse('C1/2 OFF OFF OFF OFF OFF OFF OFF');
    let s = startState(m);
    const heard: number[] = [];
    for (let i = 0; i < 6; i++) {
      heard.push(interval(m, s));
      s = advance(m, s);
    }
    expect(heard).toEqual([0, 1, 0, 1, 0, 1]);
    expect(usesHalfBeat(m)).toBe(true);
    expect(usesHalfBeat(muse('OFF OFF OFF OFF C1/2 OFF OFF OFF'))).toBe(false);
  });
  it('a THEME slide on C½ always reads one, because the register shifts at the end of the beat', () => {
    expect(sequence(muse('B1 B2 B3 OFF C1/2 B3 OFF OFF'), 60)).toEqual(sequence(muse('B1 B2 B3 OFF ON B3 OFF OFF'), 60));
  });
  it('N rows read the previous Muse', () => {
    expect(light(parseRow('N5')!, startState({ start: 0 }), 0b10000)).toBe(1);
    expect(light(parseRow('N5')!, startState({ start: 0 }), 0b01111)).toBe(0);
  });
});

describe('the gate', () => {
  const at = (n: number, gate: MuseSettings['gate']) => {
    const slides = [0, 0, 0, 0, ...Array.from({ length: 4 }, (_, i) => (i < n ? 1 : 0))];
    return nextBit({ slides, gate, start: 0 }, { beat: 0, half: 1, register: 0 });
  };
  it('even: a one goes in for an even number of ones, none included', () => expect([0, 1, 2, 3, 4].map((n) => at(n, 'even'))).toEqual([1, 0, 1, 0, 1]));
  it('the three added gates', () => {
    expect([0, 1, 2, 3, 4].map((n) => at(n, 'odd'))).toEqual([0, 1, 0, 1, 0]);
    expect([0, 1, 2, 3, 4].map((n) => at(n, 'most'))).toEqual([0, 0, 1, 1, 1]);
    expect([0, 1, 2, 3, 4].map((n) => at(n, 'any'))).toEqual([0, 1, 1, 1, 1]);
  });
  it('all THEME slides at OFF fill the register with ones', () => {
    const m = muse('OFF OFF OFF OFF OFF OFF OFF OFF');
    let s = startState(m);
    for (let i = 0; i < 62; i++) s = advance(m, s);
    expect(s.register).toBe(REGISTER_MASK);
  });
});

describe('cycles', () => {
  /** The obvious slow way: look for the whole machine state coming round. */
  const slow = (m: MuseSettings, n: number) => {
    const seq = sequence(m, n);
    return (lead: number, period: number) => seq.slice(lead, n - period).every((v, i) => v === seq[lead + i + period]);
  };
  it('agree with listening', () => {
    for (let k = 0; k < 60; k++) {
      const slides = Array.from({ length: 8 }, (_, i) => Math.floor(hash(k, i) * 26));
      const m: MuseSettings = { slides, gate: (['even', 'odd', 'most', 'any'] as const)[k % 4]!, start: k % 3 ? 0 : Math.floor(hash(k, 99) * 2 ** 31) };
      const c = findCycle(m, 5000);
      if (c && c.leadIn + c.period * 2 < 6000) expect(slow(m, 6000)(c.leadIn, c.period)).toBe(true);
    }
  });
  it('finds the longest one on a register of nine', () => expect(findCycle(muse('B1 B5 B9 OFF B5 B9 OFF OFF'))!.period).toBe(511));
  it('gives up politely', () => {
    expect(findCycle(muse('B1 B2 B3 OFF B28 B31 OFF OFF'), 1000)).toBeNull();
    expect(findCycle(muse('B1 OFF OFF OFF N1 B3 OFF OFF'))).toBeNull();
  });
});
