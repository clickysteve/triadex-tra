/**
 * Muse notes → MIDI messages with performance.now() times. Each Muse has a channel. A note is
 * always ended before the next begins, or just after it for a glide, so a synth can slide.
 */
import type { PlayEvent } from '../app/perform';
import { PLAYERS } from '../app/piece';

export type CcSource = 'off' | 'register' | 'interval' | 'ones' | 'colour';
export const CC_SOURCES: readonly { id: CcSource; name: string }[] = [
  { id: 'off', name: 'NOTHING' },
  { id: 'register', name: 'B1 TO B7 AS A NUMBER' },
  { id: 'interval', name: 'THE INTERVAL NUMBER' },
  { id: 'ones', name: 'HOW MANY GREEN LAMPS' },
  { id: 'colour', name: 'COLOUR (SLIDE R)' },
];

export interface MidiOutSettings {
  channels: number[];
  /** send the exact pitch by pitch bend (synth set to a range of ± this many semitones); 0 = nearest note */
  bend: number;
  cc: { source: CcSource; number: number }[];
}

export const defaultMidiOut = (): MidiOutSettings => ({ channels: [1, 2, 3, 4], bend: 0, cc: [{ source: 'off', number: 1 }, { source: 'off', number: 74 }] });

export function ccValue(source: CcSource, t: { register: number; value: number; colour: boolean }): number | null {
  switch (source) {
    case 'off': return null;
    case 'register': return t.register & 0x7f;
    case 'interval': return Math.min(127, t.value * 8 + (t.value >> 4));
    case 'ones': {
      let n = 0;
      for (let r = t.register; r; r &= r - 1) n++;
      return Math.round((n * 127) / 31);
    }
    case 'colour': return t.colour ? 127 : 0;
  }
}

export type Send = (data: number[], time: number) => void;

export class MidiNotes {
  private on: ({ note: number; channel: number; off: number | null } | null)[] = Array(PLAYERS).fill(null);
  private lastCc = new Map<string, number>();
  private lastBend = new Map<number, number>();

  constructor(private send: Send, public settings: MidiOutSettings) {}

  play(e: PlayEvent, time: number, unitMs: number): void {
    const channel = ((this.settings.channels[e.part] ?? e.part + 1) - 1) & 15;
    if (e.type === 'off') return this.end(e.part, time);
    const range = this.settings.bend;
    const note = Math.round(e.note);
    if (note < 0 || note > 127) return this.end(e.part, time);
    const slide = e.glide || e.legato;
    if (!slide) this.end(e.part, time);
    if (range > 0) {
      const v = Math.max(0, Math.min(16383, Math.round(8192 + ((e.note - note) / range) * 8192)));
      if (this.lastBend.get(channel) !== v) this.send([0xe0 | channel, v & 127, v >> 7], time);
      this.lastBend.set(channel, v);
    }
    if (slide && this.on[e.part]?.note === note && this.on[e.part]?.channel === channel) return;
    this.send([0x90 | channel, note, e.accent ? 120 : 88], time);
    if (slide) this.end(e.part, time + 1);
    const off = e.length === null ? null : time + e.length * unitMs;
    this.on[e.part] = { note, channel, off };
    if (off !== null) this.send([0x80 | channel, note, 0], off);
  }

  control(part: number, state: { register: number; value: number; colour: boolean }, time: number): void {
    const channel = ((this.settings.channels[part] ?? part + 1) - 1) & 15;
    this.settings.cc.forEach((c) => {
      const v = ccValue(c.source, state);
      const key = `${channel}.${c.number}`;
      if (v === null || this.lastCc.get(key) === v) return;
      this.lastCc.set(key, v);
      this.send([0xb0 | channel, c.number & 127, v], time);
    });
  }

  private end(part: number, time: number): void {
    const n = this.on[part];
    // A note with a note-off already sent needs another only if we are cutting it short.
    if (n && (n.off === null || n.off > time)) this.send([0x80 | n.channel, n.note, 0], time);
    this.on[part] = null;
  }

  allOff(time: number): void {
    for (let p = 0; p < PLAYERS; p++) this.end(p, time);
    this.lastCc.clear();
    this.lastBend.clear();
  }

  /** For when something has gone wrong elsewhere: everything off on every channel in use. */
  panic(time: number): void {
    this.allOff(time);
    for (const c of new Set(this.settings.channels)) for (const cc of [123, 120]) this.send([0xb0 | ((c - 1) & 15), cc, 0], time);
  }
}
