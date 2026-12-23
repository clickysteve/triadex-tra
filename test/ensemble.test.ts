import { describe, expect, it } from 'vitest';
import { CLASSIC_ROWS, Ensemble, parseRow, parseSlides, POKE, sequence, SLIDES, type Player, type Programme } from '../src/muse';

const player = (slides: string, more: Partial<Player> = {}): Player => {
  const s = parseSlides(slides);
  return { slides: Array.from({ length: SLIDES }, (_, i) => s[i] ?? 0), locks: Array(SLIDES).fill(false), gate: 'even', start: 0, on: true, rate: 'x1', ...more };
};
const programme = (players: Player[], more: Partial<Programme> = {}): Programme => ({ players, drift: { amount: 0, every: 4 }, seed: 1, take: [], ...more });
const WALTZ = 'B10 B8 B7 OFF ON C4 B1 B2';

/** values a player says at the start of each of its beats */
const run = (p: Programme, units: number, who = 0) => {
  const e = new Ensemble(p);
  const out: number[] = [];
  for (let i = 0; i < units; i++) for (const t of e.next().players) if (t.player === who && t.half === 0) out.push(t.value);
  return out;
};

describe('Ensemble', () => {
  it('plays one Muse exactly as the machine does', () => {
    expect(run(programme([player(WALTZ)]), 400)).toEqual(sequence({ slides: parseSlides(WALTZ), gate: 'even', start: 0 }, 100));
  });
  it('rates change when, never what', () => {
    const at = (rate: Player['rate'], units: number) => run(programme([player(WALTZ), player(WALTZ, { rate })]), units, 1);
    const plain = at('x1', 160);
    expect(plain).toHaveLength(40);
    expect(at('x2', 80)).toEqual(plain);
    expect(at('/2', 320)).toEqual(plain);
    expect(at('/3', 480)).toEqual(plain);
  });
  it('the manual\'s canon: INTERVAL slides eight rows lower play the tune eight beats later', () => {
    const theme = 'B3 B7 OFF C4';
    const e = programme([player(`B1 B4 B6 OFF ${theme}`), player(`B9 B12 B14 OFF ${theme}`)]);
    const [a, b] = [run(e, 400, 0), run(e, 400, 1)];
    expect(b.slice(8 + 6)).toEqual(a.slice(6, a.length - 8));
  });
  it('N rows read the neighbour as it was before the beat, so order cannot matter', () => {
    const p = programme([player('B1 OFF OFF OFF N1 OFF OFF OFF'), player('B1 OFF OFF OFF N1 C2 OFF OFF')]);
    const swapped = programme([p.players[1]!, p.players[0]!]);
    expect(run(p, 200, 0)).toEqual(run(swapped, 200, 1));
    expect(run(p, 200, 1)).toEqual(run(swapped, 200, 0));
  });
  it('moving a slide while running leaves counters and register alone', () => {
    const p = programme([player(WALTZ)]);
    const e = new Ensemble(p);
    for (let i = 0; i < 30; i++) e.next();
    const before = { ...e.states[0]! };
    e.setProgramme(programme([player('B1 B8 B7 OFF ON C4 B1 B2')]));
    expect(e.states[0]).toEqual(before);
    expect(e.live[0]![0]).toBe(parseRow('B1'));
  });
  it('drift is the same every time, keeps off locked slides and stays on the panel', () => {
    const locks = Array(SLIDES).fill(false).map((_, i) => i === 2);
    const p = programme([player(WALTZ, { locks })], { drift: { amount: 1, every: 1 }, seed: 77 });
    const walk = () => {
      const e = new Ensemble(p);
      const seen: string[] = [];
      for (let i = 0; i < 2000; i++) {
        e.next();
        seen.push(e.live[0]!.join());
        expect(e.live[0]![2]).toBe(parseRow('B7'));
        expect(Math.max(...e.live[0]!)).toBeLessThan(CLASSIC_ROWS);
        expect(e.live[0]!.slice(8).every((r) => r === 0)).toBe(true);
      }
      return seen;
    };
    const first = walk();
    expect(new Set(first).size).toBeGreaterThan(100);
    expect(walk()).toEqual(first);
    const other = new Ensemble({ ...p, seed: 78 });
    for (let i = 0; i < 2000; i++) other.next();
    expect(other.live[0]!.join()).not.toBe(first.at(-1));
  });
  it('START after drift gives your own settings back; turning drift off does too', () => {
    const p = programme([player(WALTZ)], { drift: { amount: 1, every: 1 } });
    const e = new Ensemble(p);
    for (let i = 0; i < 200; i++) e.next();
    expect(e.live[0]).not.toEqual(p.players[0]!.slides);
    const f = e.fork();
    e.reset();
    expect(e.live[0]).toEqual(p.players[0]!.slides);
    f.setProgramme(programme([player(WALTZ)]));
    expect(f.live[0]).toEqual(p.players[0]!.slides);
  });
  it('a take replays moves and pokes as they were made', () => {
    const base = programme([player(WALTZ)]);
    const hand = new Ensemble(base);
    const played: number[] = [];
    const take: Programme['take'] = [{ unit: 9, player: 0, slide: 0, row: 12 }, { unit: 21, player: 0, slide: POKE, row: 3 }, { unit: 21, player: 0, slide: 1, row: 3 }];
    for (let u = 0; u < 300; u++) {
      for (const m of take) if (m.unit === u) hand.move(m.player, m.slide, m.row);
      for (const t of hand.next().players) played.push(t.value);
    }
    const e = new Ensemble({ ...base, take });
    const again: number[] = [];
    for (let u = 0; u < 300; u++) for (const t of e.next().players) again.push(t.value);
    expect(again).toEqual(played);
    expect(e.states[0]).toEqual(hand.states[0]);
  });
  it('a fork runs ahead without disturbing the original', () => {
    const e = new Ensemble(programme([player(WALTZ)], { drift: { amount: 1, every: 2 } }));
    for (let i = 0; i < 50; i++) e.next();
    const f = e.fork();
    const ahead = Array.from({ length: 100 }, () => f.next());
    expect(Array.from({ length: 100 }, () => e.next())).toEqual(ahead);
  });
});
