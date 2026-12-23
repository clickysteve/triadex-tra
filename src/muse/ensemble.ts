/**
 * Up to four Muses on one clock, as the Inter-Muse cable allowed, plus the two things only a
 * computer would add: each Muse may run at its own rate, and DRIFT may move the slides.
 *
 * Still pure and deterministic: the same programme and seed always play the same piece, from
 * START, on any machine. A unit is a quarter of a master beat, so that a Muse running at double
 * speed still has whole half beats.
 */
import { advance, interval, light, SLIDE_ACCENT, SLIDE_COLOUR, SLIDE_GLIDE, SLIDE_SKIP, startState, type MuseSettings, type MuseState } from './machine';
import { CLASSIC_ROWS, ROWS } from './rows';

export const UNITS_PER_BEAT = 4;

/** DRIFT moves the original's eight slides, never the touch slides. */
const DRIFTING = [0, 1, 2, 3, 4, 5, 6, 7] as const;

/** Units in one half beat of a Muse running at each rate. */
export const RATES = { 'x2': 1, 'x1': 2, '/2': 4, '/3': 6, '/4': 8 } as const;
export type Rate = keyof typeof RATES;

export interface Player extends MuseSettings {
  on: boolean;
  rate: Rate;
  /** slides DRIFT must leave alone */
  locks: readonly boolean[];
}

export interface Drift {
  /** 0 = never, 1 = every chance taken */
  amount: number;
  /** master beats between chances */
  every: number;
}

/**
 * A hand on the panel, remembered: at `unit`, slide `slide` of a Muse goes to `row`. With
 * slide = POKE it is a finger on a green lamp instead, and `row` is the register bit to flip.
 */
export interface Move {
  unit: number;
  player: number;
  slide: number;
  row: number;
}
export const POKE = -1;

export interface Programme {
  players: readonly Player[];
  drift: Drift;
  seed: number;
  /** a recorded performance, replayed from START; sorted by unit */
  take: readonly Move[];
}

export interface PlayerTick {
  player: number;
  /** this Muse's own beat count, and which half of it */
  beat: number;
  half: 0 | 1;
  /** interval number, 0..31 */
  value: number;
  accent: boolean;
  glide: boolean;
  colour: boolean;
  skip: boolean;
  register: number;
}

export interface Tick {
  unit: number;
  /** only the Muses whose clock moved */
  players: PlayerTick[];
  /** true when DRIFT moved a slide just now */
  drifted: boolean;
}

/** A keyed hash, so a random choice depends only on what it is for, never on what came before. */
export function hash(...keys: number[]): number {
  let h = 0x811c9dc5;
  for (const k of keys) {
    h = Math.imul(h ^ (k | 0), 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export class Ensemble {
  /** units since START */
  unit = 0;
  /** where the slides are now: the programme's, unless DRIFT has moved them */
  live: number[][] = [];
  states: MuseState[] = [];
  private programme: Programme;
  private fresh = true;
  private taken = 0;

  constructor(programme: Programme) {
    this.programme = programme;
    this.reset();
  }

  /** START: counters to zero, registers to their start contents, slides back where you put them. */
  reset(): void {
    this.unit = 0;
    this.fresh = true;
    this.taken = 0;
    this.live = this.programme.players.map((p) => [...p.slides]);
    this.states = this.programme.players.map(startState);
  }

  /**
   * Take new settings without disturbing the counters or registers, as when a slide is moved on
   * a running Muse. A slide you move is where you put it; others stay where DRIFT or the take
   * left them. With neither, the panel is simply what the programme says.
   */
  setProgramme(next: Programme): void {
    const prev = this.programme;
    this.programme = next;
    if (next.take !== prev.take) while (this.taken < next.take.length && next.take[this.taken]!.unit < this.unit) this.taken++;
    const still = next.drift.amount === 0 && next.take.length === 0;
    next.players.forEach((p, i) => {
      const old = prev.players[i];
      const live = this.live[i];
      if (!old || !live || still) {
        this.live[i] = [...p.slides];
        this.states[i] ??= startState(p);
        return;
      }
      p.slides.forEach((row, s) => {
        if (old.slides[s] !== row || p.locks[s]) live[s] = row;
      });
    });
    this.live.length = this.states.length = next.players.length;
  }

  /** Move a slide on the panel only, leaving the programme as it is (a take being recorded). */
  move(player: number, slide: number, row: number): void {
    if (slide === POKE) this.poke(player, row);
    else if (this.live[player]) this.live[player]![slide] = row;
  }

  /** Flip one bit of a running register: a finger on a green lamp. */
  poke(player: number, bit: number): void {
    const s = this.states[player];
    if (s) this.states[player] = { ...s, register: s.register ^ (1 << bit) };
  }

  /** The register a Muse's N rows listen to: the previous Muse's, round the chain. */
  neighbour(player: number): number {
    const n = this.states.length;
    return n > 1 ? this.states[(player + n - 1) % n]!.register : 0;
  }

  settings(player: number): MuseSettings {
    const p = this.programme.players[player]!;
    return { slides: this.live[player]!, gate: p.gate, start: p.start };
  }

  /** What every Muse says at this moment, whether or not its clock has just moved. */
  read(player: number): PlayerTick {
    const s = this.states[player]!;
    const m = this.settings(player);
    const n = this.neighbour(player);
    const on = (slide: number) => light(m.slides[slide] ?? 0, s, n) === 1;
    return {
      player, beat: s.beat, half: s.half, value: interval(m, s, n), register: s.register,
      accent: on(SLIDE_ACCENT), glide: on(SLIDE_GLIDE), colour: on(SLIDE_COLOUR), skip: on(SLIDE_SKIP),
    };
  }

  /**
   * Play one unit and move on. The first call after START gives the reset state itself, which
   * sounds for the whole first beat.
   */
  next(): Tick {
    const { players, drift } = this.programme;
    const unit = this.unit;
    const moved: number[] = [];
    let drifted = false;
    const { take } = this.programme;
    for (; this.taken < take.length && take[this.taken]!.unit <= unit; this.taken++) {
      const m = take[this.taken]!;
      this.move(m.player, m.slide, m.row);
    }
    if (this.fresh) {
      this.fresh = false;
      players.forEach((_, i) => moved.push(i));
    } else {
      if (drift.amount > 0 && unit % (Math.max(1, drift.every) * UNITS_PER_BEAT) === 0) drifted = this.drift(unit);
      // Every Muse looks at its neighbour as it was before this instant, so order cannot matter.
      const before = players.map((_, i) => this.neighbour(i));
      const after = this.states.map((s, i) => {
        if (unit % RATES[players[i]!.rate] !== 0) return s;
        moved.push(i);
        return advance(this.settings(i), s, before[i]);
      });
      this.states = after;
    }
    this.unit++;
    return { unit, drifted, players: moved.map((i) => this.read(i)) };
  }

  private drift(unit: number): boolean {
    const { players, drift, seed } = this.programme;
    let any = false;
    players.forEach((p, i) => {
      if (!p.on || hash(seed, 1, i, unit) >= drift.amount) return;
      const free = DRIFTING.filter((s) => !p.locks[s]);
      if (!free.length) return;
      const slide = free[Math.floor(hash(seed, 2, i, unit) * free.length)]!;
      const from = this.live[i]![slide]!;
      const home = p.slides[slide]!;
      const kind = hash(seed, 3, i, unit);
      const size = 1 + Math.floor(hash(seed, 4, i, unit) * 3);
      // Mostly a nudge of a row or three; sometimes back home; rarely somewhere else altogether.
      let to = kind < 0.3 && from !== home ? home : kind < 0.93 ? from + (hash(seed, 5, i, unit) < 0.5 ? -size : size) : 2 + Math.floor(hash(seed, 6, i, unit) * (CLASSIC_ROWS - 2));
      const last = from >= CLASSIC_ROWS || home >= CLASSIC_ROWS ? ROWS - 1 : CLASSIC_ROWS - 1;
      if (to < 0 || to > last) to = 2 * from - to;
      to = Math.max(0, Math.min(last, to));
      if (to === from) return;
      this.live[i]![slide] = to;
      any = true;
    });
    return any;
  }

  /** An independent copy that can be run ahead (the score's future, an export). */
  fork(): Ensemble {
    const e = new Ensemble(this.programme);
    e.unit = this.unit;
    e.fresh = this.fresh;
    e.taken = this.taken;
    e.live = this.live.map((l) => [...l]);
    e.states = [...this.states];
    return e;
  }
}
