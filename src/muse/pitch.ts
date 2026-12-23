/**
 * From an interval number to a pitch. The original decodes A, B and C into one of eight 8-bit
 * divisors of a master oscillator, and D takes out a final divide-by-two. The extension allows
 * other scales and tunings on the same principle: A, B, C still count steps of the scale, D is
 * still an octave, E is two more.
 */

export interface Scale {
  id: string;
  name: string;
  /** semitones above the tonic, one octave, starting at 0 */
  steps: readonly number[];
}

export const SCALES: readonly Scale[] = [
  { id: 'major', name: 'MAJOR (ORIGINAL)', steps: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'dorian', name: 'DORIAN', steps: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'PHRYGIAN', steps: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', name: 'LYDIAN', steps: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', name: 'MIXOLYDIAN', steps: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'minor', name: 'NATURAL MINOR', steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'harmonic', name: 'HARMONIC MINOR', steps: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'whole', name: 'WHOLE TONE', steps: [0, 2, 4, 6, 8, 10] },
  { id: 'octatonic', name: 'OCTATONIC', steps: [0, 2, 3, 5, 6, 8, 9, 11] },
  { id: 'pentatonic', name: 'PENTATONIC', steps: [0, 2, 4, 7, 9] },
  { id: 'minorpent', name: 'MINOR PENTATONIC', steps: [0, 3, 5, 7, 10] },
  { id: 'hirajoshi', name: 'HIRAJOSHI', steps: [0, 2, 3, 7, 8] },
  { id: 'chromatic', name: 'CHROMATIC', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

export type Tuning =
  | { id: string; name: string; kind: 'divider' }
  /** cents of the twelve semitones above the tonic */
  | { id: string; name: string; kind: 'cents'; cents: readonly number[] }
  /** equal steps that replace the scale: one step per scale step */
  | { id: string; name: string; kind: 'equal'; divisions: number; period: number };

/**
 * The eight divisors, "do" to "do". RECONSTRUCTED: the Programming Manual says the note is an
 * 8-bit divisor, and the patent aims at 64:57 for a second and 63:50 for a third (equal
 * temperament to within 5 cents), but no source gives the numbers. These are the 8-bit set that
 * comes closest to equal temperament (worst error 2.6 cents).
 */
export const DIVISORS: readonly number[] = [232, 207, 184, 174, 155, 138, 123, 116];

export const TUNINGS: readonly Tuning[] = [
  { id: 'divider', name: '8-BIT DIVIDER (ORIGINAL)', kind: 'divider' },
  { id: 'equal', name: 'EQUAL, 12', kind: 'equal', divisions: 0, period: 1200 },
  { id: 'just', name: 'JUST, 5-LIMIT', kind: 'cents', cents: [0, 111.73, 203.91, 315.64, 386.31, 498.04, 590.22, 701.96, 813.69, 884.36, 1017.6, 1088.27] },
  { id: 'pythagorean', name: 'PYTHAGOREAN', kind: 'cents', cents: [0, 113.69, 203.91, 294.13, 407.82, 498.04, 611.73, 701.96, 815.64, 905.87, 996.09, 1109.78] },
  { id: 'meantone', name: 'MEANTONE, 1/4 COMMA', kind: 'cents', cents: [0, 76.05, 193.16, 310.26, 386.31, 503.42, 579.47, 696.58, 772.63, 889.74, 1006.84, 1082.89] },
  { id: 'harmonic', name: 'HARMONICS 16 TO 32', kind: 'cents', cents: [0, 104.96, 203.91, 297.51, 386.31, 470.78, 551.32, 701.96, 840.53, 905.87, 968.83, 1088.27] },
  { id: 'five', name: 'FIVE EQUAL (SLENDRO)', kind: 'equal', divisions: 5, period: 1200 },
  { id: 'seven', name: 'SEVEN EQUAL', kind: 'equal', divisions: 7, period: 1200 },
  { id: 'bohlen', name: 'BOHLEN-PIERCE', kind: 'equal', divisions: 13, period: 1901.955 },
];

export const scaleById = (id: string): Scale => SCALES.find((s) => s.id === id) ?? SCALES[0]!;
export const tuningById = (id: string): Tuning => TUNINGS.find((t) => t.id === id) ?? TUNINGS[0]!;

/** Bohlen-Pierce's Lambda mode, so that seven steps reach a tritave less a little, as "do" to "do" does. */
const LAMBDA = [0, 2, 3, 4, 6, 7, 9, 10, 12];

const floorDiv = (a: number, n: number): [number, number] => {
  const q = Math.floor(a / n);
  return [q, a - q * n];
};

/** Cents above the tonic for a semitone of the twelve, by the divider's nearest whole divisor. */
const dividerCents = (semitone: number): number => 1200 * Math.log2(DIVISORS[0]! / Math.round(DIVISORS[0]! / 2 ** (semitone / 12)));

/**
 * Cents above the tonic for an interval number. `shift` moves it that many scale steps, for a
 * second Muse playing in thirds, say.
 */
export function centsOf(value: number, scale: Scale, tuning: Tuning, shift = 0): number {
  const step = (value & 7) + shift;
  const octaves = ((value >> 3) & 1) + ((value >> 4) & 1) * 2;
  if (tuning.kind === 'equal' && tuning.divisions) {
    if (tuning.id === 'bohlen') {
      const [q, r] = floorDiv(step, LAMBDA.length);
      return (q + octaves + LAMBDA[r]! / 13) * tuning.period;
    }
    return (step / tuning.divisions + octaves) * tuning.period;
  }
  const [q, r] = floorDiv(step, scale.steps.length);
  const semi = scale.steps[r]!;
  const cents = tuning.kind === 'divider' ? dividerCents(semi) : tuning.kind === 'cents' ? tuning.cents[semi]! : semi * 100;
  return cents + (q + octaves) * 1200;
}
