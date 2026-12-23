/**
 * The Muse itself: counters, a 31-bit shift register, a parity gate and the slides that tap
 * them. Pure and deterministic: no clock, sound, MIDI or interface, and no imports outside
 * src/muse. See docs/THE-ORIGINAL-MUSE.md for where every rule comes from.
 *
 * Time. The Muse's tempo clock is a square wave, low for the first half of a beat and high for
 * the second; its falling edge moves the counters and shifts the register. So the machine moves
 * in half beats. `advance()` is one half beat.
 */
import { B1, C_HALF, halfPeriod, neighbourBit, ON, REGISTER_MASK, ROWS } from './rows';

/** How the four THEME bits decide the next B1. The original has only EVEN (exclusive NOR). */
export type Gate = 'even' | 'odd' | 'most' | 'any';
export const GATES: readonly Gate[] = ['even', 'odd', 'most', 'any'];

/** Slide order. The first eight are the original's; E and P Q R S are extensions. */
export const SLIDE_NAMES = ['A', 'B', 'C', 'D', 'W', 'X', 'Y', 'Z', 'E', 'P', 'Q', 'R', 'S'] as const;
export const SLIDES = SLIDE_NAMES.length;
export const CLASSIC_SLIDES = 8;
export const THEME = 4;
export const SLIDE_E = 8;
export const SLIDE_ACCENT = 9;
export const SLIDE_GLIDE = 10;
export const SLIDE_COLOUR = 11;
export const SLIDE_SKIP = 12;

export interface MuseSettings {
  /** row of each slide, in SLIDE_NAMES order */
  slides: readonly number[];
  gate: Gate;
  /** register contents at START, bit 0 = B1 (the original always starts empty) */
  start: number;
}

export interface MuseState {
  /** beats since START; 0 is the reset state itself */
  beat: number;
  /** 0 = first half of the beat (clock low), 1 = second half */
  half: 0 | 1;
  /** the shift register, bit 0 = B1 ... bit 30 = B31 */
  register: number;
}

export const startState = (s: Pick<MuseSettings, 'start'>): MuseState => ({ beat: 0, half: 0, register: s.start & REGISTER_MASK });

/** The light at the end of a row: 0 or 1. `neighbour` is the previous Muse's register. */
export function light(row: number, s: MuseState, neighbour = 0): 0 | 1 {
  if (row >= B1 && row < B1 + 31) return ((s.register >>> (row - B1)) & 1) as 0 | 1;
  if (row === ON) return 1;
  if (row === C_HALF) return s.half;
  const half = halfPeriod(row);
  if (half) return (Math.floor(s.beat / half) & 1) as 0 | 1;
  const n = neighbourBit(row);
  return n ? (((neighbour >>> (n - 1)) & 1) as 0 | 1) : 0;
}

/** Every light, top to bottom. */
export const lights = (s: MuseState, neighbour = 0): (0 | 1)[] => Array.from({ length: ROWS }, (_, r) => light(r, s, neighbour));

/** What the THEME slides will put into B1 at the next beat. */
export function nextBit(m: MuseSettings, s: MuseState, neighbour = 0): 0 | 1 {
  let ones = 0;
  for (let i = THEME; i < THEME + 4; i++) ones += light(m.slides[i] ?? 0, s, neighbour);
  switch (m.gate) {
    case 'even': return ones % 2 === 0 ? 1 : 0;
    case 'odd': return ones % 2 === 1 ? 1 : 0;
    case 'most': return ones >= 2 ? 1 : 0;
    case 'any': return ones > 0 ? 1 : 0;
  }
}

/** One half beat later. The register shifts as a beat begins, using the lights just before it. */
export function advance(m: MuseSettings, s: MuseState, neighbour = 0): MuseState {
  if (s.half === 0) return { ...s, half: 1 };
  return { beat: s.beat + 1, half: 0, register: ((s.register << 1) | nextBit(m, s, neighbour)) & REGISTER_MASK };
}

/** The interval number, 0..15 (0..31 with E): A = 1, B = 2, C = 4, D = 8, E = 16. */
export function interval(m: MuseSettings, s: MuseState, neighbour = 0): number {
  const bit = (i: number) => light(m.slides[i] ?? 0, s, neighbour);
  return bit(0) | (bit(1) << 1) | (bit(2) << 2) | (bit(3) << 3) | (bit(SLIDE_E) << 4);
}

/** Do any slides that make sound stand on C½, so that the second half of a beat can differ? */
export const usesHalfBeat = (m: MuseSettings): boolean => m.slides.some((r, i) => r === C_HALF && (i < THEME || i >= SLIDE_E));

/** The interval numbers of the first `beats` beats after START, one per beat, from the reset state (beat 0). */
export function sequence(m: MuseSettings, beats: number): number[] {
  const out: number[] = [];
  let s = startState(m);
  for (let i = 0; i < beats; i++) {
    out.push(interval(m, s));
    s = advance(m, advance(m, s));
  }
  return out;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

export interface Cycle {
  /** beats before the repeating part begins */
  leadIn: number;
  /** beats in the repeating part */
  period: number;
}

/**
 * How long the piece lasts before it repeats, measured by running it. Null when that is longer
 * than `limit` beats, or when a slide listens to another Muse. Brent's algorithm on the register plus the phase
 * of whichever counters are in use.
 */
export function findCycle(m: MuseSettings, limit = 200_000): Cycle | null {
  if (m.slides.some((r) => neighbourBit(r))) return null;
  let phase = 1;
  let themePhase = 1;
  let deepest = 0;
  m.slides.forEach((r, i) => {
    const h = halfPeriod(r) * 2;
    if (h) {
      phase = lcm(phase, h);
      if (i >= THEME && i < THEME + 4) themePhase = lcm(themePhase, h);
    }
    if (r >= B1 && r < B1 + 31) deepest = Math.max(deepest, r - B1 + 1);
  });
  // Only the bits down to the deepest tap can ever be heard or fed back.
  const mask = deepest === 31 ? REGISTER_MASK : (1 << deepest) - 1;
  const theme = m.slides.slice(THEME, THEME + 4);
  const taps = theme.filter((r) => r >= B1 && r < B1 + 31).map((r) => r - B1);
  const counts = theme.map(halfPeriod).filter(Boolean);
  const ons = theme.filter((r) => r === ON || r === C_HALF).length;
  const step = (reg: number, beat: number): number => {
    let ones = ons;
    for (const t of taps) ones += (reg >>> t) & 1;
    for (const h of counts) ones += Math.floor(beat / h) & 1;
    const bit = m.gate === 'even' ? 1 - (ones & 1) : m.gate === 'odd' ? ones & 1 : m.gate === 'most' ? +(ones >= 2) : +(ones > 0);
    return ((reg << 1) | bit) & mask;
  };
  const first = m.start & mask;
  let power = 1;
  let lam = 1;
  let tortoise = first;
  let tBeat = 0;
  let hare = step(first, 0);
  let hBeat = 1;
  while (!(tortoise === hare && (hBeat - tBeat) % themePhase === 0)) {
    if (power === lam) {
      tortoise = hare;
      tBeat = hBeat;
      power *= 2;
      lam = 0;
    }
    hare = step(hare, hBeat++);
    lam++;
    if (hBeat > limit) return null;
  }
  // The register repeats every lam beats; the tune repeats when the interval counters agree too.
  let a = first;
  let b = first;
  for (let i = 0; i < lam; i++) b = step(b, i);
  let mu = 0;
  while (a !== b) {
    a = step(a, mu);
    b = step(b, mu + lam);
    mu++;
  }
  return { leadIn: mu, period: lcm(lam, phase) };
}
