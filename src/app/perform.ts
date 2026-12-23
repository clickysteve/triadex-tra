/**
 * What the Muses' numbers mean as notes. One Performer drives the live sound, MIDI, the score
 * and every export, so they cannot disagree. No clock and no audio in here: it yields events in
 * units (quarter beats) and the caller decides when a unit is.
 */
import { centsOf, Ensemble, RATES, scaleById, tuningById, usesHalfBeat, type PlayerTick } from '../muse';
import { hzToMidi, programmeOf, tonicHz, type Piece, type VoiceId } from './piece';

/** A LENGTH at or above this is HOLD: an unbroken tone. */
export const HOLD_LENGTH = 7.75;

export interface NoteOn {
  type: 'on';
  part: number;
  unit: number;
  hz: number;
  /** the pitch as a MIDI note number with a fraction */
  note: number;
  accent: boolean;
  /** slide to this pitch from the last one */
  glide: boolean;
  /** joins straight on from a note that is still sounding */
  legato: boolean;
  colour: boolean;
  voice: VoiceId;
  /** units until its note-off, or null when it holds until something else happens */
  length: number | null;
}
export interface NoteOff {
  type: 'off';
  part: number;
  unit: number;
}
export type PlayEvent = NoteOn | NoteOff;

export interface Step {
  unit: number;
  events: PlayEvent[];
  ticks: PlayerTick[];
  drifted: boolean;
}

interface Sounding {
  key: string;
  hold: boolean;
}

export class Performer {
  private sounding: (Sounding | null)[] = [];

  constructor(private piece: Piece, readonly ensemble = new Ensemble(programmeOf(piece))) {}

  /** A copy to run ahead with. */
  fork(): Performer {
    const p = new Performer(this.piece, this.ensemble.fork());
    p.sounding = [...this.sounding];
    return p;
  }

  get current(): Piece {
    return this.piece;
  }

  setPiece(piece: Piece): void {
    this.piece = piece;
    this.ensemble.setProgramme(programmeOf(piece));
  }

  start(): void {
    this.ensemble.reset();
    this.sounding = [];
  }

  /** Forget what is sounding, so that the next step strikes afresh (after a silence). */
  hush(): void {
    this.sounding = [];
  }

  next(): Step {
    const { unit, players, drifted } = this.ensemble.next();
    const events: PlayEvent[] = [];
    for (const t of players) {
      const e = this.say(t, unit);
      if (e) events.push(e);
    }
    return { unit, events, ticks: players, drifted };
  }

  /** The note a Muse is on now, or null for silence. */
  pitchOf(t: PlayerTick): { hz: number; note: number } | null {
    const part = this.piece.parts[t.player]!;
    if (!part.on || t.skip || (part.rest && t.value === 0)) return null;
    const cents = centsOf(t.value, scaleById(this.piece.scale), tuningById(this.piece.tuning), part.shift) + part.octave * 1200;
    const hz = tonicHz(this.piece) * 2 ** (cents / 1200);
    return hz >= 8 && hz <= 12000 ? { hz, note: hzToMidi(hz) } : null;
  }

  private say(t: PlayerTick, unit: number): PlayEvent | null {
    const part = this.piece.parts[t.player]!;
    const was = this.sounding[t.player] ?? null;
    const pitch = this.pitchOf(t);
    const split = usesHalfBeat(this.ensemble.settings(t.player));
    if (!pitch) {
      this.sounding[t.player] = null;
      return was?.hold ? { type: 'off', part: t.player, unit } : null;
    }
    const key = `${pitch.hz.toFixed(3)} ${t.accent} ${t.colour} ${part.voice}`;
    const hold = part.length >= HOLD_LENGTH;
    // HOLD: only a change is heard. Otherwise every beat is struck, and a half beat if it differs.
    if (was && was.key === key && (hold ? was.hold : t.half === 1)) return null;
    this.sounding[t.player] = { key, hold };
    const span = RATES[part.rate] * (split ? 1 : 2);
    return {
      type: 'on', part: t.player, unit, ...pitch, accent: t.accent, glide: t.glide && was !== null, legato: hold && was?.hold === true,
      colour: t.colour, voice: part.voice, length: hold ? null : (span * part.length) / 8,
    };
  }
}

export interface PlayedNote {
  part: number;
  start: number;
  end: number;
  note: number;
  hz: number;
  accent: boolean;
  colour: boolean;
  glide: boolean;
}

/** The notes of the first `units` units from START, with their ends worked out. */
export function notesOf(piece: Piece, units: number): PlayedNote[] {
  const p = new Performer(piece);
  const out: PlayedNote[] = [];
  const open: (PlayedNote | null)[] = [];
  const close = (part: number, at: number) => {
    const n = open[part];
    if (n) n.end = Math.min(n.end, at);
    open[part] = null;
  };
  for (let u = 0; u < units; u++) {
    for (const e of p.next().events) {
      close(e.part, u);
      if (e.type === 'off') continue;
      const n: PlayedNote = { part: e.part, start: u, end: Math.min(units, e.length === null ? units : u + e.length), note: e.note, hz: e.hz, accent: e.accent, colour: e.colour, glide: e.glide };
      open[e.part] = n;
      out.push(n);
    }
  }
  return out;
}
