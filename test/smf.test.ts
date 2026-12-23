import { describe, expect, it } from 'vitest';
import { entryNamed } from '../src/app/booklet';
import { notesOf } from '../src/app/perform';
import { pieceToMidi, varLength } from '../src/midi/smf';

/** A small, independent reader. */
function read(b: Uint8Array) {
  const v = new DataView(b.buffer);
  const tracks: { tick: number; status: number; a: number; b: number; meta?: number[] }[][] = [];
  let p = 14;
  while (p < b.length) {
    expect(String.fromCharCode(...b.slice(p, p + 4))).toBe('MTrk');
    const end = p + 8 + v.getUint32(p + 4);
    p += 8;
    let tick = 0;
    const ev = [];
    while (p < end) {
      let d = 0;
      do d = d * 128 + (b[p]! & 127); while (b[p++]! & 128);
      tick += d;
      const status = b[p++]!;
      if (status === 0xff) {
        const [a, n] = [b[p]!, b[p + 1]!];
        ev.push({ tick, status, a, b: n, meta: [...b.slice(p + 2, p + 2 + n)] });
        p += 2 + n;
      } else ev.push({ tick, status, a: b[p++]!, b: b[p++]! });
    }
    expect(p).toBe(end);
    tracks.push(ev);
  }
  return { format: v.getUint16(8), count: v.getUint16(10), ppq: v.getUint16(12), tracks };
}

describe('MIDI file', () => {
  it('variable lengths', () => {
    expect(varLength(0)).toEqual([0]);
    expect(varLength(128)).toEqual([0x81, 0]);
    expect(varLength(0x0fffff)).toEqual([0xbf, 0xff, 0x7f]);
  });
  it('has the same notes at the same times as the instrument', () => {
    const piece = entryNamed("MARVIN'S DUET")!.piece;
    const f = read(pieceToMidi(piece, 64, 2, [1, 2, 3, 4]));
    expect(f).toMatchObject({ format: 1, count: 3, ppq: 480 });
    expect(f.tracks[0]!.find((e) => e.a === 0x51)!.meta!.reduce((n, x) => n * 256 + x, 0)).toBeCloseTo(60e6 / (350 / 2), -1);
    for (const part of [0, 1]) {
      const want = notesOf(piece, 256).filter((n) => n.part === part);
      const ev = f.tracks[part + 1]!;
      expect(ev.filter((e) => e.status === (0x90 | part)).map((e) => [e.tick, e.a])).toEqual(want.map((n) => [n.start * 60, Math.round(n.note)]));
      expect(ev.filter((e) => e.status === (0x80 | part)).map((e) => e.tick)).toEqual(want.map((n) => n.end * 60));
    }
  });
});
