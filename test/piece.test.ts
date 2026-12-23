import { describe, expect, it } from 'vitest';
import { BOOKLET, entryNamed } from '../src/app/booklet';
import { canon, harmony, interesting, mutate, shuffle } from '../src/app/compose';
import { notesOf, Performer } from '../src/app/perform';
import {
  beatsPerMinute, FINE_CENTRE, heard, hzToMidi, MIDDLE_C, newPart, newPiece, pieceFromFile, pieceFromLink, pieceToFile, pieceToLink, pitchFor, repairPiece, tempoFor, TEMPO_CHART, tonicHz,
} from '../src/app/piece';
import { centsOf, DIVISORS, parseSlides, ROWS, scaleById, SCALES, TUNINGS, tuningById } from '../src/muse';

describe('pitch', () => {
  const major = scaleById('major');
  it('ABC count up a major scale, 7 is the octave, D is another octave', () => {
    const equal = tuningById('equal');
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => centsOf(v, major, equal) / 100)).toEqual([0, 2, 4, 5, 7, 9, 11, 12, 12, 14]);
    expect(centsOf(16, major, equal)).toBe(2400);
    expect(centsOf(0, major, equal, -1)).toBe(-100);
  });
  it('the divider is whole 8-bit divisors within 3 cents of equal temperament', () => {
    const d = tuningById('divider');
    for (let v = 0; v < 8; v++) {
      expect(centsOf(v, major, d)).toBeCloseTo(1200 * Math.log2(DIVISORS[0]! / DIVISORS[v]!), 6);
      expect(Math.abs(centsOf(v, major, d) - centsOf(v, major, tuningById('equal')))).toBeLessThan(3);
    }
    expect(DIVISORS.every((x) => Number.isInteger(x) && x < 256)).toBe(true);
    expect(DIVISORS[0]).toBe(2 * DIVISORS[7]!);
  });
  it('every scale rises in every tuning', () => {
    for (const s of SCALES) for (const t of TUNINGS) for (let v = 1; v < 8; v++) expect(centsOf(v, s, t), `${s.id} ${t.id}`).toBeGreaterThan(centsOf(v - 1, s, t));
  });
});

describe('the Conductor', () => {
  it('TEMPO passes through every number in the manual\'s chart', () => {
    TEMPO_CHART.forEach((b, i) => {
      expect(beatsPerMinute(i)).toBeCloseTo(b, 6);
      expect(tempoFor(b)).toBeCloseTo(i, 6);
    });
    for (let t = 0; t <= 8; t += 0.1) expect(tempoFor(beatsPerMinute(t))).toBeCloseTo(t, 6);
  });
  it('PITCH reaches 32 Hz and 4500 Hz, with concert pitch near 4.5', () => {
    const at = (pitch: number) => tonicHz({ pitch, fine: FINE_CENTRE, tuned: false });
    expect(at(0)).toBeCloseTo(32, 1);
    expect(at(8) * 4).toBeGreaterThan(4500 * 0.95);
    expect(at(8) * 4).toBeLessThan(4500 * 1.05);
    expect(Math.abs(hzToMidi(at(4.5)) - hzToMidi(MIDDLE_C))).toBeLessThan(0.2);
  });
  it('FINE PITCH spans 416 to 476 Hz around A = 440', () => {
    const a = (fine: number) => (440 * tonicHz({ pitch: 4.5, fine, tuned: false })) / tonicHz({ pitch: 4.5, fine: FINE_CENTRE, tuned: false });
    expect(a(0)).toBeCloseTo(416, 1);
    expect(a(8)).toBeCloseTo(476, 1);
  });
  it('tuned, PITCH lands on semitones', () => {
    for (let n = 24; n <= 84; n++) expect(hzToMidi(tonicHz({ pitch: pitchFor(n), fine: 4, tuned: true }))).toBeCloseTo(n, 6);
  });
});

describe('notes', () => {
  const one = (slides: string, more = {}, piece = {}) => {
    const p = { ...newPiece(), ...piece };
    p.parts = p.parts.map((x, i) => (i ? x : { ...x, slides: [...parseSlides(slides), 0, 0, 0, 0, 0], ...more }));
    return p;
  };
  it('at HOLD, repeated notes are one unbroken note', () => {
    const notes = notesOf(one('OFF OFF OFF OFF OFF OFF OFF OFF'), 80);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ start: 0, end: 80 });
  });
  it('shorter than HOLD, every beat is struck', () => {
    const notes = notesOf(one('OFF OFF OFF OFF OFF OFF OFF OFF', { length: 4 }), 80);
    expect(notes).toHaveLength(20);
    expect(notes[1]).toMatchObject({ start: 4, end: 6 });
  });
  it('REST silences only the lowest note', () => {
    const notes = notesOf(one('C1 OFF OFF OFF OFF OFF OFF OFF', { rest: true }), 32);
    expect(notes.map((n) => [n.start, n.end])).toEqual([[4, 8], [12, 16], [20, 24], [28, 32]]);
  });
  it('C½ halves the beat', () => expect(notesOf(one('C1/2 OFF OFF OFF OFF OFF OFF OFF'), 16).map((n) => n.start)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]));
  it('a silenced Muse still runs, so it comes back where it would have been', () => {
    const p = one('B1 B2 B3 OFF C3 B5 OFF OFF');
    const q = { ...p, parts: p.parts.map((x) => ({ ...x, on: false })) };
    const a = new Performer(p);
    const b = new Performer(q);
    for (let i = 0; i < 100; i++) {
      a.next();
      b.next();
    }
    expect(b.ensemble.states).toEqual(a.ensemble.states);
    expect(notesOf(q, 100)).toHaveLength(0);
  });
});

describe('Classic Mode', () => {
  it('is one Muse, eight slides, forty rows, whatever the piece holds', () => {
    const p = repairPiece({ drift: 8, scale: 'dorian', tuning: 'just', echo: 8, take: [{ unit: 0, player: 0, slide: 0, row: 3 }],
      parts: [{ on: false, slides: [45, 10, 11, 0, 3, 47, 9, 0, 9, 9, 9, 9, 9], gate: 'any', start: 99, rate: '/4', shift: 3, voice: 'bell', length: 2, rest: true }, { on: true }] });
    const c = heard(p, true);
    expect(c.parts.filter((x) => x.on)).toHaveLength(1);
    expect(c.parts[0]).toMatchObject({ slides: [0, 10, 11, 0, 3, 0, 9, 0, 0, 0, 0, 0, 0], gate: 'even', start: 0, rate: 'x1', shift: 0, voice: 'muse', length: 8, rest: true });
    expect(c).toMatchObject({ drift: 0, scale: 'major', tuning: 'divider', tuned: false, echo: 0, take: [] });
    expect(heard(p, false)).toBe(p);
  });
  it('plays the manual\'s own pieces the same as the full instrument does', () => {
    for (const e of BOOKLET.filter((x) => x.classic)) {
      expect(notesOf(heard(e.piece, true), 400).map((n) => [n.start, n.end, n.note])).toEqual(notesOf(e.piece, 400).map((n) => [n.start, n.end, n.note]));
    }
  });
});

describe('saving and sharing', () => {
  it('every booklet entry survives a file and a link', () => {
    for (const e of BOOKLET) {
      expect(pieceFromFile(pieceToFile(e.piece))).toEqual(e.piece);
      expect(pieceFromLink(pieceToLink(e.piece, false))).toEqual({ piece: e.piece, classic: false });
      expect(pieceToLink(e.piece, false).length).toBeLessThan(1800);
    }
  });
  it('repairs nonsense instead of failing', () => {
    for (const bad of [null, 3, 'x', [], { parts: 'no' }, { parts: [{ slides: [999, -4, NaN, 'B1'] }], tempo: Infinity, take: [{}, { unit: -1 }] }]) {
      const p = repairPiece(bad);
      expect(p.parts).toHaveLength(4);
      expect(p.parts.every((x) => x.slides.every((r) => r >= 0 && r < ROWS))).toBe(true);
      expect(() => notesOf(p, 40)).not.toThrow();
    }
    expect(repairPiece({})).toEqual(newPiece());
  });
  it('refuses files that are not pieces, and says why', () => {
    expect(() => pieceFromFile('hello')).toThrow('not JSON');
    expect(() => pieceFromFile('{"format":"emmm"}')).toThrow('not a TRIADEX-TRA piece');
    expect(() => pieceFromFile('{"format":"triadex-tra","version":99}')).toThrow('newer');
    expect(pieceFromLink('#p1=!!!')).toBeNull();
    expect(pieceFromLink('#p1=abcd')).toBeNull();
  });
});

describe('composing', () => {
  it('shuffle and mutate repeat for the same seed and leave locks alone', () => {
    const part = { ...newPart(true), slides: [...parseSlides('B1 B2 B3 C4 B5 B6 B7 B8'), 0, 0, 0, 0, 0], locks: Array(13).fill(false).map((_, i) => i === 3 || i === 5) };
    let good = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const a = shuffle(part, seed);
      expect(shuffle(part, seed)).toEqual(a);
      const b = mutate(a, seed);
      expect(mutate(a, seed)).toEqual(b);
      for (const x of [a, b]) expect([x.slides[3], x.slides[5]]).toEqual([part.slides[3], part.slides[5]]);
      if (interesting(shuffle(newPart(true), seed).slides)) good++;
    }
    expect(good).toBe(40);
  });
  it('canon and harmony keep the THEME', () => {
    const part = { ...newPart(true), slides: [...parseSlides('B1 B4 B30 C4 B5 B6 C3 B8'), 0, 0, 0, 0, 0] };
    expect(canon(part, newPart()).slides.slice(0, 8)).toEqual(parseSlides('B9 B12 B31 C4 B5 B6 C3 B8'));
    expect(harmony(part, newPart()).slides.slice(0, 8)).toEqual(parseSlides('B4 B30 B1 C4 B5 B6 C3 B8'));
  });
  it('the booklet has names to find things by', () => {
    expect(new Set(BOOKLET.map((e) => e.piece.name)).size).toBe(BOOKLET.length);
    expect(entryNamed("MUSER'S WALTZ")).toBeDefined();
  });
});
