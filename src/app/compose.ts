/**
 * MUTATE, SHUFFLE, CANON and HARMONY. Every choice comes from a seed, so a lucky find can be
 * found again.
 */
import { B1, CLASSIC_ROWS, findCycle, hash, parseSlides, REGISTER_BITS, ROWS, sequence, SLIDES, THEME } from '../muse';
import type { Part, Piece } from './piece';

const LAST_B = B1 + REGISTER_BITS - 1;

/** Move one to three unlocked slides a little way. */
export function mutate(part: Part, seed: number): Part {
  const free = Array.from({ length: 8 }, (_, i) => i).filter((s) => !part.locks[s]);
  if (!free.length) return part;
  const slides = [...part.slides];
  const count = 1 + Math.floor(hash(seed, 11) * 3);
  for (let i = 0; i < count; i++) {
    const s = free[Math.floor(hash(seed, 12, i) * free.length)]!;
    const from = slides[s]!;
    const last = from >= CLASSIC_ROWS ? ROWS - 1 : CLASSIC_ROWS - 1;
    const by = 1 + Math.floor(hash(seed, 13, i) * 4);
    const to = hash(seed, 14, i) < 0.5 ? from - by : from + by;
    slides[s] = to < 0 || to > last ? 2 * from - to : to;
  }
  return { ...part, slides };
}

/** Is this worth hearing? Enough different notes, and a loop that is neither a hiccup nor stuck. */
export function interesting(slides: readonly number[]): boolean {
  const m = { slides, gate: 'even' as const, start: 0 };
  const seq = sequence(m, 96).slice(32);
  const distinct = new Set(seq).size;
  let same = 0;
  let leaps = 0;
  for (let i = 1; i < seq.length; i++) {
    const d = Math.abs(seq[i]! - seq[i - 1]!);
    if (d === 0) same++;
    if (d > 9) leaps++;
  }
  if (distinct < 5 || same > 24 || leaps > 14) return false;
  const c = findCycle(m, 20_000);
  return c === null || c.period >= 16;
}

/**
 * New positions for the unlocked slides. Drawn the way the manuals suggest: INTERVAL slides near
 * each other among the B rows (so that melodies move by step and echo themselves), now and then a
 * counter for form; THEME from two or three B rows and perhaps a counter.
 */
export function shuffle(part: Part, seed: number): Part {
  let best = part;
  for (let attempt = 0; attempt < 60; attempt++) {
    const r = (k: number) => hash(seed, 21, attempt, k);
    const b = (n: number) => Math.min(LAST_B, B1 + Math.floor(n));
    const base = r(0) * 12;
    const wanted = [
      r(1) < 0.18 ? 3 + Math.floor(r(2) * 6) : b(base + r(3) * 5),
      r(4) < 0.1 ? 4 + Math.floor(r(5) * 3) : b(base + r(6) * 7),
      r(7) < 0.1 ? 5 : b(base + r(8) * 9),
      r(9) < 0.3 ? 0 : r(10) < 0.45 ? 5 + Math.floor(r(11) * 4) : b(r(12) * 31),
      r(13) < 0.5 ? 0 : r(14) < 0.4 ? 3 + Math.floor(r(15) * 6) : b(r(16) * 31),
      r(17) < 0.3 ? 0 : b(r(18) * 12),
      b(r(19) * 31),
      b(8 + r(20) * 23),
    ];
    const slides = part.slides.map((old, s) => (s >= 8 || part.locks[s] ? old : wanted[s]!));
    best = { ...part, slides };
    if (interesting(slides)) break;
  }
  return best;
}

const down = (row: number, by: number): number => (row >= B1 && row <= LAST_B ? Math.min(LAST_B, row + by) : row);

/**
 * CANON, from the manual's page on playing two Muses: the same THEME, with the INTERVAL slides
 * lower down the register, so the second Muse plays the first one's tune `by` beats later.
 */
export function canon(from: Part, into: Part, by = 8): Part {
  return { ...into, on: true, gate: from.gate, start: from.start, rate: from.rate, slides: from.slides.map((r, s) => (s < 4 || s >= 8 ? down(r, by) : r)) };
}

/** HARMONY, from the same page: the same THEME, with the INTERVAL slides paired differently. */
export function harmony(from: Part, into: Part): Part {
  const s = from.slides;
  const turned = [s[1]!, s[2]!, s[0]!, s[3]!];
  return { ...into, on: true, gate: from.gate, start: from.start, rate: from.rate, slides: s.map((r, i) => (i < THEME ? turned[i]! : r)) };
}

/** Slides from their printed names, filled out to thirteen. */
export function slidesFrom(text: string): number[] {
  const s = parseSlides(text);
  return Array.from({ length: SLIDES }, (_, i) => s[i] ?? 0);
}

export const withPart = (p: Piece, i: number, part: Part): Piece => ({ ...p, parts: p.parts.map((x, k) => (k === i ? part : x)) });
