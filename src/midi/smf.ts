/** A Standard MIDI File, format 1: a tempo track, then one track for each Muse that plays. */
import { notesOf } from '../app/perform';
import { beatsPerMinute, type Piece } from '../app/piece';
import { UNITS_PER_BEAT } from '../muse';

export const PPQ = 480;

const text = (s: string): number[] => Array.from(new TextEncoder().encode(s));
const be = (n: number, bytes: number): number[] => Array.from({ length: bytes }, (_, i) => (n >>> (8 * (bytes - 1 - i))) & 255);

export function varLength(n: number): number[] {
  const out = [n & 127];
  for (let v = n >>> 7; v; v >>>= 7) out.unshift((v & 127) | 128);
  return out;
}

interface Event {
  tick: number;
  /** note-offs before note-ons at the same tick */
  order: number;
  data: number[];
}

function track(events: Event[], end: number): number[] {
  const body: number[] = [];
  let at = 0;
  for (const e of [...events].sort((a, b) => a.tick - b.tick || a.order - b.order)) {
    body.push(...varLength(e.tick - at), ...e.data);
    at = e.tick;
  }
  body.push(...varLength(Math.max(0, end - at)), 0xff, 0x2f, 0);
  return [...text('MTrk'), ...be(body.length, 4), ...body];
}

/** `perQuarter` is how many Muse beats make a quarter note (1, 2 or 4). */
export function pieceToMidi(piece: Piece, beats: number, perQuarter: number, channels: readonly number[]): Uint8Array {
  const tick = (unit: number) => Math.round((unit * PPQ) / (UNITS_PER_BEAT * perQuarter));
  const end = tick(beats * UNITS_PER_BEAT);
  const micros = Math.round((60_000_000 * perQuarter) / beatsPerMinute(piece.tempo));
  const name = (s: string): Event => ({ tick: 0, order: -1, data: [0xff, 0x03, ...varLength(text(s).length), ...text(s)] });
  const tracks = [track([name(piece.name), { tick: 0, order: 0, data: [0xff, 0x51, 3, ...be(Math.min(0xffffff, micros), 3)] }], end)];
  const notes = notesOf(piece, beats * UNITS_PER_BEAT);
  piece.parts.forEach((part, i) => {
    if (!part.on) return;
    const ch = ((channels[i] ?? i + 1) - 1) & 15;
    const ev: Event[] = [name(`MUSE ${i + 1}`)];
    for (const n of notes) {
      const pitch = Math.round(n.note);
      if (n.part !== i || pitch < 0 || pitch > 127) continue;
      const [a, b] = [tick(n.start), Math.max(tick(n.start) + 1, tick(n.end))];
      ev.push({ tick: a, order: 2, data: [0x90 | ch, pitch, n.accent ? 120 : 88] }, { tick: b, order: 1, data: [0x80 | ch, pitch, 0] });
    }
    tracks.push(track(ev, end));
  });
  return new Uint8Array([...text('MThd'), ...be(6, 4), ...be(1, 2), ...be(tracks.length, 2), ...be(PPQ, 2), ...tracks.flat()]);
}
