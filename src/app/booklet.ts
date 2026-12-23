/**
 * The booklet: the User Manual's own compositions, exactly as printed, then TRIADEX-TRA's.
 * Page numbers are the User Manual's. Settings the manual gives as an average ("your Muse may
 * vary") are taken literally.
 */
import { newPart, newPiece, FINE_CENTRE, type Part, type Piece, type VoiceId } from './piece';
import { slidesFrom } from './compose';
import type { Gate, Rate } from '../muse';

export interface Entry {
  piece: Piece;
  group: 'THE MANUAL' | 'TWO MUSES' | 'TRIADEX-TRA';
  note: string;
  /** can be played in full on the original instrument */
  classic: boolean;
}

type Recipe = [name: string, slides: string, volume: number, tempo: number, pitch: number, rest: 0 | 1, note?: string];

/** name, A B C D W X Y Z, volume, tempo, pitch, rest */
const MANUAL: Recipe[] = [
  ["MICHAEL'S TUNE", 'B7 B8 B5 OFF OFF B4 B23 OFF', 4, 5, 4, 0, 'The one set up in the manual\'s first photograph.'],
  ['CRAZY CUCKOO', 'C1 B1 B31 C8 OFF OFF B1 B31', 4, 6, 5, 0],
  ['BIRDS', 'B1 B2 B3 C4 B30 B31 B31 B31', 6, 8, 8, 0],
  ['DORIAN MUSE', 'ON B1 B3 C8 B1 B16 OFF OFF', 5, 4, 4, 0, 'A stands at ON, so only every other step of the scale is left.'],
  ['MESOPOTAMIA', 'C2 B5 B9 OFF C8 B9 B24 C4', 5, 6, 5, 0],
  ["MUSER'S WALTZ", 'B10 B8 B7 OFF ON C4 B1 B2', 5, 4, 4, 0, 'The manual prints this one in staff notation: 24 beats, then round again.'],
  ['SWISS YODELER', 'B8 C1 B16 OFF B22 B21 B16 OFF', 5, 5, 4, 0],
  ["RON'S RHAPSODY", 'B6 B9 B6 C1/2 B31 C4 OFF C8', 6, 8, 5, 1],
  ['CHRISTMAS BELLS', 'B31 B30 B29 B28 B28 B29 B30 B31', 5, 4, 3, 0, 'Thirty beats of low C before the first bell reaches the slides.'],
  ["MARVIN'S YODEL", 'B1 B17 B9 B25 B16 OFF B15 C1', 6, 4, 4, 1],
  ['FEDERAL ROW', 'B14 B5 B12 B2 B21 B24 C2 OFF', 5, 5, 5, 0],
  ["AL'S SURPRISE", 'B1 B5 B7 C1/2 C8 B1 B7 B11', 5, 4, 4, 0],
  ['MEDITATION', 'B1 B31 B14 OFF OFF OFF B16 B31', 4, 4, 4, 0],
  ['FLAT BAROQUE', 'C1 B15 B1 C1/2 B30 B29 B24 OFF', 5, 5, 3, 1],
  ['POLKA', 'B1 B13 B11 C1/2 C8 B11 B7 B1', 6, 5, 5, 1],
  ["ED'S RHYTHM PIECE", 'B6 B6 B6 C2 OFF OFF B1 B31', 6, 5, 4, 0],
  ['SCALE', 'C1 C2 C4 OFF OFF OFF OFF OFF', 5, 3, 5, 0, 'Counters only. Where the manual starts, and a good place to.'],
];

/** name, first Muse, second Muse, volume, tempo, pitch, rest */
const DUETS: [string, string, string, number, number, number, 0 | 1][] = [
  ["LEVIN'S INVENTION", 'B1 B9 B17 C8 C3 B31 OFF OFF', 'B1 B24 B9 C8 C3 B31 OFF OFF', 5, 5, 4, 0],
  ["MARVIN'S DUET", 'B1 B5 B9 B13 B1 B31 B15 C8', 'B17 B21 B17 C8 B1 B31 B30 C8', 4, 4, 4, 1],
  ["ROGER'S DUET", 'B11 B1 B4 ON C1 B2 B3 B15', 'B11 B17 B4 C1/2 C1 B2 B3 B15', 4, 4, 4, 0],
  ["FINDER'S DUET", 'B10 B9 B7 C1/2 B17 B31 B1 B9', 'B10 B8 B7 B13 B17 B3 B1 B9', 5, 4, 3, 0],
  ['BLUE SLUR', 'B1 B2 B3 OFF C1 B1 B2 B3', 'B20 B19 B18 B17 B1 B2 B3 B4', 5, 4, 6, 0],
];

const original = (name: string, volume: number, tempo: number, pitch: number): Piece => ({ ...newPiece(name), volume, tempo, pitch, fine: FINE_CENTRE, tuned: false, tuning: 'divider' });

const manual: Entry[] = MANUAL.map(([name, slides, volume, tempo, pitch, rest, note]) => {
  const piece = original(name, volume, tempo, pitch);
  piece.parts[0] = { ...piece.parts[0]!, slides: slidesFrom(slides), rest: rest === 1 };
  return { piece, group: 'THE MANUAL', note: note ?? '', classic: true };
});

const duets: Entry[] = DUETS.map(([name, a, b, volume, tempo, pitch, rest]) => {
  const piece = original(name, volume, tempo, pitch);
  piece.parts[0] = { ...newPart(true), slides: slidesFrom(a), rest: rest === 1, pan: -2 };
  piece.parts[1] = { ...newPart(true), slides: slidesFrom(b), rest: rest === 1, pan: 2 };
  return { piece, group: 'TWO MUSES', note: 'For two Muses joined by the cable. Classic Mode plays the first one alone.', classic: false };
});

interface Sketch {
  s: string;
  voice?: VoiceId;
  rate?: Rate;
  octave?: number;
  shift?: number;
  length?: number;
  level?: number;
  pan?: number;
  rest?: boolean;
  gate?: Gate;
}

const own = (name: string, note: string, settings: Partial<Piece>, sketches: Sketch[]): Entry => {
  const piece: Piece = { ...newPiece(name), ...settings };
  piece.parts = piece.parts.map((p, i): Part => {
    const k = sketches[i];
    if (!k) return p;
    const { s, ...rest } = k;
    return { ...p, ...rest, on: true, slides: slidesFrom(s) };
  });
  return { piece, group: 'TRIADEX-TRA', note, classic: false };
};

const ours: Entry[] = [
  own('THREE CABINETS', 'One theme, heard three ways: as itself, an octave down at half speed, and eight beats behind on bells.',
    { tempo: 3.2, scale: 'dorian', echo: 2.5, spring: 2, tone: 6.5 }, [
      { s: 'B1 B4 B7 B13 C3 B5 B14 OFF', voice: 'pluck', length: 6, level: 5, pan: -1 },
      { s: 'B1 B4 B7 OFF C3 B5 B14 OFF OFF OFF C4', voice: 'organ', rate: '/2', octave: -1, length: 8, level: 4 },
      { s: 'B9 B12 B15 B21 C3 B5 B14 OFF OFF C3 OFF OFF B2', voice: 'bell', length: 7, level: 4, pan: 2.5 },
    ]),
  own('CABLE TALK', 'Each Muse feeds the next through the N rows, right round the ring. Touch one lamp and all four change their minds.',
    { tempo: 4, scale: 'pentatonic', echo: 3, spring: 3, tone: 6 }, [
      { s: 'B2 B3 B5 C8 N5 B9 C4 OFF', voice: 'glass', length: 5, pan: -3 },
      { s: 'B2 B3 B5 OFF N9 B7 OFF OFF', voice: 'pluck', length: 4, pan: 3, octave: -1 },
      { s: 'B4 B6 B7 OFF N1 B12 C3 OFF OFF OFF OFF OFF C1', voice: 'bell', length: 7, level: 3.5, pan: 1.5 },
      { s: 'B1 B3 OFF OFF N16 C8 OFF OFF', voice: 'organ', rate: '/4', octave: -1, length: 8, level: 4.5 },
    ]),
  own('SLOW GEARS', 'Rates of one, two and three against each other, drifting. Leave it running.',
    { tempo: 2.6, scale: 'lydian', tuning: 'just', echo: 3.5, spring: 5, tone: 5.5, drift: 2, driftEvery: 16, seed: 1970 }, [
      { s: 'B3 B6 B8 C16 C5 B11 B17 OFF', voice: 'glass', length: 7, level: 5, pan: -2 },
      { s: 'B2 B5 B9 OFF C7 B13 OFF OFF OFF OFF C4 OFF OFF', voice: 'reed', rate: '/2', length: 8, octave: -1, level: 4, pan: 2 },
      { s: 'B1 B2 OFF OFF B4 C3 OFF OFF', voice: 'organ', rate: '/3', length: 8, octave: -2, level: 5 },
    ]),
  own('RELAY', 'Hard-edged and quick: accents, glides and skips all taken from the same shift register as the tune.',
    { tempo: 4.6, scale: 'minor', drive: 3, tone: 6, echo: 1.5 }, [
      { s: 'B2 B3 B6 C8 B5 B12 C4 OFF OFF B4 B9 C16 OFF', voice: 'muse', length: 4.5, octave: -1, level: 5, rest: true },
      { s: 'B2 B3 B6 OFF B5 B12 C4 OFF OFF C2 OFF B3 C1', voice: 'pluck', length: 3, octave: 0, shift: 2, level: 4.5, pan: 2 },
      { s: 'OFF OFF C16 OFF OFF OFF OFF OFF OFF C2 OFF OFF B1', voice: 'reed', length: 3, octave: -2, level: 5 },
    ]),
  own('MAJORITY', 'The gate asks what most of the slides say instead of whether they are even. It settles, argues, and settles.',
    { tempo: 3.6, scale: 'hirajoshi', echo: 3, spring: 4, tone: 6 }, [
      { s: 'B1 B4 B9 C16 C5 B7 C3 OFF', gate: 'most', voice: 'pluck', length: 7, pan: -1.5 },
      { s: 'B2 B6 B13 OFF C7 B6 C4 OFF', gate: 'most', voice: 'bell', length: 6, shift: 2, level: 4, pan: 2, rest: true },
    ]),
];

export const BOOKLET: readonly Entry[] = [...ours, ...manual, ...duets];
export const entryNamed = (name: string): Entry | undefined => BOOKLET.find((e) => e.piece.name === name);
