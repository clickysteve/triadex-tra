/**
 * A piece: every setting that decides what you hear. Plain JSON, saved, shared and undone as a
 * whole. `heard()` gives the settings that are in force, which in Classic Mode are only the ones
 * the original had; the rest are kept, untouched, for when you come back.
 */
import {
  B1, CLASSIC_ROWS, CLASSIC_SLIDES, GATES, POKE, RATES, REGISTER_MASK, ROWS, SCALES, SLIDES, TUNINGS, UNITS_PER_BEAT,
  type Gate, type Move, type Programme, type Rate,
} from '../muse';

export const PLAYERS = 4;
export const FORMAT = 'triadex-tra';
export const VERSION = 1;
export const MAX_TAKE = 4000;

export const VOICE_IDS = ['muse', 'organ', 'reed', 'pluck', 'bell', 'glass'] as const;
export type VoiceId = (typeof VOICE_IDS)[number];

export interface Part {
  on: boolean;
  slides: number[];
  locks: boolean[];
  gate: Gate;
  /** register contents at START */
  start: number;
  rate: Rate;
  /** scale steps up or down */
  shift: number;
  /** octaves up or down */
  octave: number;
  voice: VoiceId;
  /** 0..8; 8 = the original's unbroken tone, where repeated notes join */
  length: number;
  /** 0..8 */
  level: number;
  /** -4..4 */
  pan: number;
  /** silence instead of the lowest note */
  rest: boolean;
}

export interface Piece {
  name: string;
  parts: Part[];
  /** the Conductor's slides, 0..8 as printed */
  volume: number;
  tempo: number;
  pitch: number;
  fine: number;
  /** PITCH snaps to semitones, and FINE PITCH is centred on A = 440 */
  tuned: boolean;
  scale: string;
  tuning: string;
  /** 0..8 */
  drift: number;
  driftEvery: number;
  seed: number;
  /** the amplifier's slides, 0..8 */
  drive: number;
  tone: number;
  echo: number;
  spring: number;
  take: Move[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function newPart(on = false): Part {
  return {
    on, slides: Array<number>(SLIDES).fill(0), locks: Array<boolean>(SLIDES).fill(false), gate: 'even', start: 0, rate: 'x1',
    shift: 0, octave: 0, voice: 'muse', length: 8, level: 5, pan: 0, rest: false,
  };
}

export function newPiece(name = 'UNTITLED'): Piece {
  return {
    name, parts: Array.from({ length: PLAYERS }, (_, i) => newPart(i === 0)),
    volume: 5, tempo: 4, pitch: 4.5, fine: 4, tuned: true, scale: 'major', tuning: 'equal',
    drift: 0, driftEvery: 16, seed: 1, drive: 0, tone: 8, echo: 0, spring: 0, take: [],
  };
}

/** The settings in force. In Classic Mode: one Muse, eight slides, forty rows, one voice. */
export function heard(piece: Piece, classic: boolean): Piece {
  if (!classic) return piece;
  const first = piece.parts[0]!;
  const plain = newPiece(piece.name);
  return {
    ...plain, volume: piece.volume, tempo: piece.tempo, pitch: piece.pitch, fine: piece.fine, tuned: false, tuning: 'divider',
    parts: plain.parts.map((p, i) => (i ? p : { ...p, rest: first.rest, slides: first.slides.map((r, s) => (s < CLASSIC_SLIDES && r < CLASSIC_ROWS ? r : 0)) })),
  };
}

export function programmeOf(p: Piece): Programme {
  return { players: p.parts, drift: { amount: p.drift / 8, every: p.driftEvery }, seed: p.seed, take: p.take };
}

// ---- the Conductor's scales ----

/** Beats per minute at each printed TEMPO number (Programming Manual, p. 12). */
export const TEMPO_CHART: readonly number[] = [54, 60, 120, 300, 350, 480, 564, 660, 1662];

export function beatsPerMinute(tempo: number): number {
  const t = clamp(tempo, 0, 8);
  const i = Math.min(7, Math.floor(t));
  return TEMPO_CHART[i]! * (TEMPO_CHART[i + 1]! / TEMPO_CHART[i]!) ** (t - i);
}

export function tempoFor(bpm: number): number {
  const b = clamp(bpm, TEMPO_CHART[0]!, TEMPO_CHART[8]!);
  let i = 0;
  while (i < 7 && TEMPO_CHART[i + 1]! < b) i++;
  return i + Math.log(b / TEMPO_CHART[i]!) / Math.log(TEMPO_CHART[i + 1]! / TEMPO_CHART[i]!);
}

export const secondsPerUnit = (bpm: number): number => 60 / bpm / UNITS_PER_BEAT;

/**
 * Low C at each PITCH setting. Verified ends: 32 Hz at the bottom, 4500 Hz for the top of the
 * two octaves at the top. The curve between them is an assumption: a smooth taper that puts
 * concert pitch at about 4.5, as the manual says.
 */
const PITCH_A = 0.71393;
const PITCH_B = -0.00898;
const LOW_C = 32;
const FINE_LOW = 416 / 440;
const FINE_SPAN = 476 / 416;

export const fineFactor = (fine: number): number => FINE_LOW * FINE_SPAN ** (clamp(fine, 0, 8) / 8);
/** The FINE PITCH setting that leaves the pitch as it is. */
export const FINE_CENTRE = (8 * Math.log(1 / FINE_LOW)) / Math.log(FINE_SPAN);

export const MIDDLE_C = 440 * 2 ** (-9 / 12);
export const hzToMidi = (hz: number): number => 69 + 12 * Math.log2(hz / 440);
export const midiToHz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

export function tonicHz(p: Pick<Piece, 'pitch' | 'fine' | 'tuned'>): number {
  const x = clamp(p.pitch, 0, 8);
  const raw = LOW_C * 2 ** (PITCH_A * x + PITCH_B * x * x);
  // Tuned: the nearest semitone, then up to 100 cents either way of FINE PITCH.
  if (p.tuned) return midiToHz(Math.round(hzToMidi(raw))) * 2 ** ((p.fine - 4) / 48);
  return raw * fineFactor(p.fine);
}

/** The PITCH setting whose tonic is nearest a MIDI note. */
export function pitchFor(note: number): number {
  const y = Math.log2(midiToHz(note) / LOW_C);
  return clamp((-PITCH_A + Math.sqrt(Math.max(0, PITCH_A ** 2 + 4 * PITCH_B * y))) / (2 * PITCH_B), 0, 8);
}

/** A slide's 0..8 as loudness: about 3 dB a number, silent at 0. */
export const loudness = (v: number): number => (v <= 0 ? 0 : 10 ** ((v - 8) * 0.15));

// ---- reading pieces from files, links and storage ----

const num = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : or);
const int = (v: unknown, lo: number, hi: number, or: number): number => Math.round(num(v, lo, hi, or));
const oneOf = <T extends string>(v: unknown, list: readonly T[], or: T): T => (list.includes(v as T) ? (v as T) : or);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

function repairPart(src: unknown, i: number): Part {
  const s = obj(src);
  const d = newPart(i === 0);
  const slides = Array.isArray(s.slides) ? s.slides : [];
  const locks = Array.isArray(s.locks) ? s.locks : [];
  return {
    on: typeof s.on === 'boolean' ? s.on : d.on,
    slides: d.slides.map((_, k) => int(slides[k], 0, ROWS - 1, 0)),
    locks: d.locks.map((_, k) => locks[k] === true),
    gate: oneOf(s.gate, GATES, d.gate),
    start: int(s.start, 0, REGISTER_MASK, 0),
    rate: oneOf(s.rate, Object.keys(RATES) as Rate[], d.rate),
    shift: int(s.shift, -14, 14, 0), octave: int(s.octave, -3, 3, 0),
    voice: oneOf(s.voice, VOICE_IDS, d.voice), length: num(s.length, 0.5, 8, d.length), level: num(s.level, 0, 8, d.level),
    pan: num(s.pan, -4, 4, 0), rest: s.rest === true,
  };
}

/** Any stored value → a playable piece. Unknown or broken settings become the defaults. */
export function repairPiece(src: unknown): Piece {
  const s = obj(src);
  const d = newPiece();
  const parts = Array.isArray(s.parts) ? s.parts : [];
  const take: Move[] = (Array.isArray(s.take) ? s.take : []).slice(0, MAX_TAKE).map(obj).filter((m) =>
    Number.isInteger(m.unit) && (m.unit as number) >= 0 && Number.isInteger(m.player) && (m.player as number) >= 0 && (m.player as number) < PLAYERS
    && Number.isInteger(m.slide) && (m.slide as number) >= POKE && (m.slide as number) < SLIDES
    && Number.isInteger(m.row) && (m.row as number) >= 0 && (m.row as number) < (m.slide === POKE ? CLASSIC_ROWS - B1 : ROWS))
    .map((m) => ({ unit: m.unit, player: m.player, slide: m.slide, row: m.row }) as Move).sort((a, b) => a.unit - b.unit);
  return {
    name: typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 40) : d.name,
    parts: d.parts.map((_, i) => repairPart(parts[i], i)),
    volume: num(s.volume, 0, 8, d.volume), tempo: num(s.tempo, 0, 8, d.tempo), pitch: num(s.pitch, 0, 8, d.pitch), fine: num(s.fine, 0, 8, d.fine),
    tuned: typeof s.tuned === 'boolean' ? s.tuned : d.tuned,
    scale: oneOf(s.scale, SCALES.map((x) => x.id), d.scale), tuning: oneOf(s.tuning, TUNINGS.map((x) => x.id), d.tuning),
    drift: num(s.drift, 0, 8, 0), driftEvery: int(s.driftEvery, 1, 256, d.driftEvery), seed: int(s.seed, 0, 0x7fffffff, 1),
    drive: num(s.drive, 0, 8, 0), tone: num(s.tone, 0, 8, 8), echo: num(s.echo, 0, 8, 0), spring: num(s.spring, 0, 8, 0), take,
  };
}

/** Only what differs from a new piece, so that links stay short. */
function slim(p: Piece): Record<string, unknown> {
  const d = newPiece();
  const diff = <T extends object>(a: T, b: T) => Object.fromEntries(Object.entries(a).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(b[k as keyof T])));
  const out = diff(p, d);
  if (out.parts) out.parts = p.parts.map((x, i) => diff(x, newPart(i === 0)));
  return out;
}

export const pieceToFile = (p: Piece): string => JSON.stringify({ format: FORMAT, version: VERSION, ...p }, null, 1);

export function pieceFromFile(text: string): Piece {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not JSON.');
  }
  const o = obj(data);
  if (o.format !== FORMAT) throw new Error('That is not a TRIADEX-TRA piece.');
  if (typeof o.version === 'number' && o.version > VERSION) throw new Error('That piece was made by a newer TRIADEX-TRA.');
  return repairPiece(o);
}

export function pieceToLink(p: Piece, classic: boolean): string {
  const bytes = new TextEncoder().encode(JSON.stringify(slim(p)));
  const text = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `#${classic ? 'c' : 'p'}${VERSION}=${text}`;
}

export function pieceFromLink(hash: string): { piece: Piece; classic: boolean } | null {
  const m = /^#([cp])1=([\w-]+)$/.exec(hash);
  if (!m) return null;
  try {
    const bin = atob(m[2]!.replace(/-/g, '+').replace(/_/g, '/'));
    return { piece: repairPiece(JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))))), classic: m[1] === 'c' };
  } catch {
    return null;
  }
}
