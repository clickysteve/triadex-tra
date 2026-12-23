import { beforeEach, describe, expect, it } from 'vitest';
import { Player, type Sink } from '../src/app/player';
import type { PlayEvent } from '../src/app/perform';
import { newPiece, tempoFor, type Piece } from '../src/app/piece';
import { slidesFrom } from '../src/app/compose';
import { MidiNotes, defaultMidiOut } from '../src/midi/notes';

const SCALE = 'C1 C2 C4 OFF OFF OFF OFF OFF';
const piece = (bpm: number, more: Partial<Piece> = {}): Piece => {
  const p = { ...newPiece(), tempo: tempoFor(bpm), ...more };
  p.parts = p.parts.map((x, i) => (i ? x : { ...x, slides: slidesFrom(SCALE) }));
  return p;
};

let time = 1000;
let played: { e: PlayEvent; ms: number }[] = [];
let clock: { status: number; ms: number }[] = [];
let silences = 0;
const sink: Sink = { play: (e, ms) => played.push({ e, ms }), silence: () => silences++, clock: (status, ms) => clock.push({ status, ms }) };
const make = (p: Piece) => new Player(p, [sink], () => time);
/** Let time pass, waking unevenly as browsers do. */
const pass = (p: Player, ms: number, each: (t: number) => void = () => {}) => {
  const end = time + ms;
  for (let i = 0; time < end; i++) {
    time = Math.min(end, time + [7, 13, 31, 12][i % 4]!);
    each(time);
    p.wake();
  }
};
beforeEach(() => {
  time = 1000;
  played = [];
  clock = [];
  silences = 0;
});

describe('Player', () => {
  it('puts beats exactly where the tempo says, however unevenly it is woken', () => {
    const p = make(piece(300));
    p.start();
    pass(p, 4000);
    const t0 = played[0]!.ms;
    played.forEach((x, i) => expect(x.ms).toBeCloseTo(t0 + i * 200, 6));
    expect(played.length).toBeGreaterThan(19);
  });
  it('changes tempo without a jump', () => {
    const p = make(piece(300));
    p.start();
    pass(p, 1000);
    const n = played.length;
    p.setPiece(piece(600));
    pass(p, 1000);
    const gaps = played.slice(1).map((x, i) => x.ms - played[i]!.ms);
    expect(gaps.slice(0, n - 1).every((g) => Math.abs(g - 200) < 1e-6)).toBe(true);
    expect(gaps.slice(n + 1).every((g) => Math.abs(g - 100) < 1e-6)).toBe(true);
    expect(Math.min(...gaps)).toBeGreaterThan(99);
  });
  it('HOLD keeps the note, STEP moves one beat, AUTO goes on from there', () => {
    const p = make(piece(300));
    p.start();
    pass(p, 900);
    const n = played.length;
    p.hold();
    pass(p, 2000);
    expect(played).toHaveLength(n);
    expect(silences).toBe(1); // only START's
    p.step();
    p.step();
    expect(played).toHaveLength(n + 2);
    p.auto();
    pass(p, 500);
    const pitches = played.map((x) => (x.e.type === 'on' ? x.e.hz : 0));
    const scale = pitches.slice(0, 8);
    pitches.forEach((hz, i) => expect(hz).toBeCloseTo(scale[i % 8]!, 6));
  });
  it('OFF silences and forgets; START begins again', () => {
    const p = make(piece(300));
    p.start();
    pass(p, 900);
    p.off();
    expect(p.unit).toBe(0);
    const first = played[0]!.e;
    played = [];
    p.auto();
    expect(played[0]!.e).toEqual(first);
  });
  it('sends 24 clocks to a quarter note, with Start and Stop', () => {
    const p = make(piece(240)); // 2 beats a quarter: 120 bpm
    p.start();
    pass(p, 4020);
    p.hold();
    expect(clock[0]!.status).toBe(0xfa);
    expect(clock.at(-1)!.status).toBe(0xfc);
    const f8 = clock.filter((c) => c.status === 0xf8);
    f8.forEach((c, i) => expect(c.ms).toBeCloseTo(f8[0]!.ms + (i * 500) / 24, 6));
    expect(f8.length).toBeGreaterThanOrEqual(192);
  });
  it('after the computer sleeps it carries on, without a rush of notes', () => {
    const p = make(piece(300));
    p.start();
    pass(p, 500);
    const n = played.length;
    time += 60_000;
    p.wake();
    expect(played.length - n).toBeLessThanOrEqual(2);
  });
  it('shows each frame when it is heard, not when it is planned', () => {
    const p = make(piece(300));
    p.start();
    expect(p.frames.length).toBeGreaterThan(0);
    for (const f of p.due(time + 30)) expect(f.ms).toBeLessThanOrEqual(time + 30);
    expect(p.frames.every((f) => f.ms > time + 30)).toBe(true);
  });
});

describe('EXTERNAL', () => {
  it('waits for the master, then follows its jittery clock without drifting', () => {
    const p = make(piece(300));
    p.setExternal(true);
    p.start();
    pass(p, 500);
    expect(played).toHaveLength(0);
    expect(p.status).toBe('waiting');
    const pulseMs = 60000 / 100 / 24;
    let next = time + 20;
    let n = 0;
    const first = next;
    p.receive(0xfa, time);
    pass(p, 20_000, (t) => {
      for (; next <= t; next = first + ++n * pulseMs) p.receive(0xf8, next + (n % 3) - 1);
    });
    // 100 bpm, two Muse beats to the quarter: a beat every 300 ms.
    const errors = played.map((x, i) => x.ms - (first + i * 300));
    expect(played.length).toBeGreaterThan(60);
    expect(Math.max(...errors.map(Math.abs))).toBeLessThan(30);
    expect(Math.max(...errors.slice(-20).map(Math.abs))).toBeLessThan(8);
  });
  it('stands still when the clock is pulled out, and picks up where it was', () => {
    const p = make(piece(300));
    p.setExternal(true);
    p.start();
    let next = time;
    const feed = (t: number) => {
      for (; next <= t; next += 25) p.receive(0xf8, next);
    };
    pass(p, 2000, feed);
    pass(p, 1500);
    const n = played.length;
    expect(p.status).toBe('waiting');
    pass(p, 1000);
    expect(played).toHaveLength(n);
    next = time;
    pass(p, 1000, feed);
    expect(p.status).toBe('auto');
    expect(played.length).toBeGreaterThan(n);
  });
});

describe('MidiNotes', () => {
  const on = (note: number, more = {}): PlayEvent => ({ type: 'on', part: 0, unit: 0, hz: 1, note, accent: false, glide: false, legato: false, colour: false, voice: 'muse', length: null, ...more });
  it('never leaves a note on', () => {
    const sent: { d: number[]; t: number }[] = [];
    const m = new MidiNotes((d, t) => sent.push({ d, t }), defaultMidiOut());
    for (let i = 0; i < 200; i++) m.play(i % 17 === 0 ? { type: 'off', part: 0, unit: i } : on(60 + (i % 7), { legato: i % 3 === 0, length: i % 2 ? 2 : null, glide: i % 5 === 0 }), i * 10, 3);
    m.allOff(3000);
    const held = new Map<number, number>();
    for (const { d } of [...sent].sort((a, b) => a.t - b.t)) {
      if ((d[0]! & 0xf0) === 0x90) held.set(d[1]!, (held.get(d[1]!) ?? 0) + 1);
      if ((d[0]! & 0xf0) === 0x80) held.set(d[1]!, 0);
    }
    expect([...held.values()].every((v) => v === 0)).toBe(true);
  });
  it('sends microtones as pitch bend when asked', () => {
    const sent: number[][] = [];
    const m = new MidiNotes((d) => sent.push(d), { ...defaultMidiOut(), bend: 2 });
    m.play(on(60.5), 0, 1);
    expect(sent[0]![0]).toBe(0xe0);
    const v = sent[0]![1]! + sent[0]![2]! * 128;
    expect(Math.abs(v - 8192)).toBe(2048);
  });
  it('sends controllers only when they change', () => {
    const sent: number[][] = [];
    const m = new MidiNotes((d) => sent.push(d), { ...defaultMidiOut(), cc: [{ source: 'register', number: 20 }] });
    m.control(1, { register: 0b10000101, value: 0, colour: false }, 0);
    m.control(1, { register: 0b00000101, value: 0, colour: false }, 1);
    expect(sent).toEqual([[0xb1, 20, 5]]);
  });
});
