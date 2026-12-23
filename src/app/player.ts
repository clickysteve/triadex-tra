/**
 * The transport: OFF / ON / START and AUTO / HOLD / STEP. It turns units into real time a little
 * ahead of need and hands each step to the sound and MIDI with exact times, so the timing does
 * not depend on when JavaScript happens to run. It knows sound and MIDI only as `Sink`s, and the
 * clock only as a function, so tests drive it with neither.
 */
import { UNITS_PER_BEAT, type MuseState, type PlayerTick } from '../muse';
import { ClockFollower } from '../midi/follow';
import { Performer, type PlayEvent, type Step } from './perform';
import { beatsPerMinute, secondsPerUnit, type Piece } from './piece';

export interface Sink {
  play(e: PlayEvent, ms: number, unitMs: number): void;
  tick?(t: PlayerTick, ms: number): void;
  silence(ms: number): void;
  /** MIDI clock and transport bytes */
  clock?(status: number, ms: number): void;
}

/** What the panel should show from `ms` on. */
export interface Frame {
  ms: number;
  unit: number;
  states: MuseState[];
  live: number[][];
  ticks: PlayerTick[];
  events: PlayEvent[];
}

export type Status = 'off' | 'auto' | 'hold' | 'waiting';

export const LOOKAHEAD_MS = 90;

export class Player {
  performer: Performer;
  running: 'off' | 'auto' | 'hold' = 'off';
  /** EXTERNAL: beats come from MIDI clock */
  external = false;
  /** Muse beats to a quarter note, for MIDI clock both ways */
  perQuarter = 2;
  frames: Frame[] = [];
  onStep: (s: Step) => void = () => {};
  readonly follower = new ClockFollower();
  private waiting = false;
  private unit0 = 0;
  private ms0 = 0;
  private unitMs: number;
  private pulse = 0;

  constructor(private piece: Piece, private sinks: Sink[], private now: () => number = () => performance.now()) {
    this.performer = new Performer(piece);
    this.unitMs = secondsPerUnit(beatsPerMinute(piece.tempo)) * 1000;
    this.snap(now());
  }

  get status(): Status {
    return this.running === 'auto' && this.waiting ? 'waiting' : this.running;
  }
  get unit(): number {
    return this.performer.ensemble.unit;
  }
  get beatMs(): number {
    return this.unitMs * UNITS_PER_BEAT;
  }

  private timeOf(unit: number): number {
    return this.ms0 + (unit - this.unit0) * this.unitMs;
  }

  private setUnitMs(ms: number): void {
    if (ms === this.unitMs) return;
    const at = this.timeOf(this.unit);
    this.ms0 = at;
    this.unit0 = this.unit;
    // Clock pulses already sent stay sent; the next one keeps its place in the music.
    this.unitMs = ms;
  }

  setPiece(piece: Piece): void {
    this.piece = piece;
    this.performer.setPiece(piece);
    if (!this.external) this.setUnitMs(secondsPerUnit(beatsPerMinute(piece.tempo)) * 1000);
    if (this.running !== 'auto') this.snap(this.now());
  }

  setExternal(on: boolean): void {
    this.external = on;
    this.waiting = on && this.running === 'auto';
    if (on) this.follower.start();
    else {
      this.setUnitMs(secondsPerUnit(beatsPerMinute(this.piece.tempo)) * 1000);
      if (this.running === 'auto') this.resume(this.now());
    }
  }

  /** Back to the beginning: counters and registers cleared. Plays, unless it is on HOLD. */
  start(at = this.now()): void {
    this.quiet(at);
    this.performer.start();
    this.frames = [];
    this.pulse = 0;
    const hold = this.running === 'hold';
    if (this.running === 'off') this.running = 'auto';
    if (this.external && !hold) {
      this.waiting = true;
      this.follower.start();
      this.snap(at);
      return;
    }
    if (hold) return this.step();
    this.begin(at + 20);
  }

  private begin(ms: number): void {
    this.waiting = false;
    this.unit0 = this.unit;
    this.ms0 = ms;
    if (!this.external) this.clock(this.unit === 0 ? 0xfa : 0xfb, ms);
    this.wake();
  }

  private resume(at: number): void {
    this.pulse = Math.ceil(this.unit * this.pulsesPerUnit());
    this.begin(at + 10);
  }

  off(): void {
    const was = this.running;
    this.running = 'off';
    this.waiting = false;
    const at = this.now();
    this.quiet(at);
    if (was === 'auto' && !this.external) this.clock(0xfc, at);
    this.performer.start();
    this.frames = [];
    this.snap(at);
  }

  /** Stop the clock. A held note goes on sounding, as it did. */
  hold(): void {
    if (this.running === 'hold') return;
    const was = this.running;
    this.running = 'hold';
    this.waiting = false;
    if (was === 'auto' && !this.external) this.clock(0xfc, this.now());
    if (was === 'off') this.snap(this.now());
  }

  auto(): void {
    if (this.running === 'auto') return;
    if (this.running === 'off') return this.start();
    this.running = 'auto';
    if (this.external) {
      this.waiting = true;
      return;
    }
    this.resume(this.now());
  }

  /** One beat by hand. */
  step(): void {
    if (this.running !== 'hold') this.hold();
    const at = this.now() + 5;
    const said = new Map<number, PlayEvent>();
    const ticks: PlayerTick[] = [];
    let s: Step;
    do {
      s = this.performer.next();
      for (const e of s.events) said.set(e.part, e);
      ticks.push(...s.ticks);
      this.onStep(s);
    } while (s.unit % UNITS_PER_BEAT !== 0);
    for (const e of said.values()) for (const k of this.sinks) k.play(e, at, this.unitMs);
    for (const t of ticks) for (const k of this.sinks) k.tick?.(t, at);
    this.snap(at, ticks, [...said.values()]);
  }

  private quiet(at: number): void {
    for (const k of this.sinks) k.silence(at);
    this.performer.hush();
  }

  private clock(status: number, ms: number): void {
    for (const k of this.sinks) k.clock?.(status, ms);
  }

  private pulsesPerUnit(): number {
    return 24 / (UNITS_PER_BEAT * this.perQuarter);
  }

  private snap(ms: number, ticks: PlayerTick[] = [], events: PlayEvent[] = []): void {
    const e = this.performer.ensemble;
    this.frames.push({ ms, unit: e.unit, states: [...e.states], live: e.live.map((l) => [...l]), ticks, events });
    if (this.frames.length > 400) this.frames.splice(0, 200);
  }

  /** Plan everything up to the look-ahead. Called every few milliseconds by a timer. */
  wake(): void {
    if (this.running !== 'auto' || this.waiting) return;
    const now = this.now();
    if (this.external && !this.follower.present(now)) {
      // The master has gone quiet: stand still, silently, until it speaks again.
      this.waiting = true;
      this.quiet(now);
      return;
    }
    if (this.timeOf(this.unit) < now - 500) {
      // The computer slept. Carry on from here rather than cramming in what was missed.
      this.unit0 = this.unit;
      this.ms0 = now;
    }
    // Until the master's tempo is known, plan nothing that has not already happened.
    const horizon = this.external && !this.follower.steady ? now : now + LOOKAHEAD_MS;
    const ppu = this.pulsesPerUnit();
    while (this.timeOf(this.unit) < horizon) {
      const unit = this.unit;
      const ms = Math.max(now, this.timeOf(unit));
      if (!this.external) for (; this.pulse < (unit + 1) * ppu; this.pulse++) this.clock(0xf8, this.timeOf(this.pulse / ppu));
      const s = this.performer.next();
      for (const e of s.events) for (const k of this.sinks) k.play(e, ms, this.unitMs);
      for (const t of s.ticks) for (const k of this.sinks) k.tick?.(t, ms);
      this.snap(ms, s.ticks, s.events);
      this.onStep(s);
    }
  }

  /** MIDI real-time bytes from the master, when EXTERNAL. */
  receive(status: number, time: number): void {
    if (!this.external) return;
    if (status === 0xfa) {
      if (this.running === 'hold') this.running = 'auto';
      this.start(time);
    } else if (status === 0xfb) {
      if (this.running !== 'auto') this.running = 'auto';
      this.waiting = true;
    } else if (status === 0xfc) {
      if (this.running === 'auto') this.hold();
      this.quiet(time);
    } else if (status === 0xf8) {
      const quarters = (unit: number) => unit / (UNITS_PER_BEAT * this.perQuarter);
      const qpm = this.follower.pulse(time);
      if (this.running !== 'auto') return;
      if (this.waiting) {
        this.follower.pulses = Math.round(quarters(this.unit) * 24) + 1;
        this.begin(time);
      } else if (qpm) {
        const ours = quarters(this.unit0 + (time - this.ms0) / this.unitMs);
        this.setUnitMs(60000 / (this.follower.pull(qpm, ours) * UNITS_PER_BEAT * this.perQuarter));
      }
    }
  }

  /** The panel as it should look at `ms`, plus every frame that has come due since last asked. */
  due(ms: number): Frame[] {
    let n = 0;
    while (n < this.frames.length && this.frames[n]!.ms <= ms) n++;
    return this.frames.splice(0, n);
  }
}

const WORKER = 'let id;onmessage=e=>{clearInterval(id);if(e.data)id=setInterval(()=>postMessage(0),12)}';

/** A timer in a Worker, because browsers slow ordinary timers down in tabs you are not looking at. */
export function ticker(wake: () => void): (on: boolean) => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let worker: Worker | null = null;
  let alive = false;
  try {
    worker = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
    worker.onmessage = () => {
      alive = true;
      clearInterval(timer);
      wake();
    };
    worker.onerror = () => (worker = null);
  } catch {
    worker = null;
  }
  return (on) => {
    clearInterval(timer);
    worker?.postMessage(on);
    // Until the Worker has answered once, or for ever if it cannot run, use a plain timer.
    if (on && !(worker && alive)) timer = setInterval(wake, 12);
  };
}
