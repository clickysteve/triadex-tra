/**
 * The rows of the Muse's composer matrix: every place a slide can stand, and the light at the
 * end of that row. Rows 0..39 are the original panel, top to bottom, in its printed order.
 * Rows 40..47 are TRIADEX-TRA's extension and never exist in Classic Mode.
 */

/** Rows on the original panel. */
export const CLASSIC_ROWS = 40;
/** Rows on the extended panel. */
export const ROWS = 48;
/** Bits in the shift register. */
export const REGISTER_BITS = 31;
export const REGISTER_MASK = 0x7fffffff;

export const OFF = 0;
export const ON = 1;
export const C_HALF = 2;
/** The row of B1. Bn is at `B1 + n - 1`. */
export const B1 = 9;

export type Region = 'fixed' | 'count' | 'bits' | 'more';

/** Periodic rows: beats spent low, then high. C3 and C6 are the divide-by-three chain. */
const HALF_PERIOD: Readonly<Record<number, number>> = { 3: 1, 4: 2, 5: 4, 6: 8, 7: 3, 8: 6, 40: 5, 41: 7, 42: 16, 43: 32 };
/** Extension rows that listen to the previous Muse's shift register: row → its B number. */
const NEIGHBOUR: Readonly<Record<number, number>> = { 44: 1, 45: 5, 46: 9, 47: 16 };

export const ROW_NAMES: readonly string[] = [
  'OFF', 'ON', 'C½', 'C1', 'C2', 'C4', 'C8', 'C3', 'C6',
  ...Array.from({ length: REGISTER_BITS }, (_, i) => `B${i + 1}`),
  'C5', 'C7', 'C16', 'C32', 'N1', 'N5', 'N9', 'N16',
];

export function region(row: number): Region {
  return row < 2 ? 'fixed' : row < B1 ? 'count' : row < CLASSIC_ROWS ? 'bits' : 'more';
}

/** Which B of the previous Muse a row reads, or 0. */
export const neighbourBit = (row: number): number => NEIGHBOUR[row] ?? 0;
export const halfPeriod = (row: number): number => HALF_PERIOD[row] ?? 0;

/** Reads a row name as printed in the manuals: "B-7", "b7", "C 1/2", "C½", "off". Null if unknown. */
export function parseRow(name: string): number | null {
  const s = name.trim().toUpperCase().replace(/[\s-]/g, '').replace('1/2', '½');
  const i = ROW_NAMES.indexOf(s);
  return i < 0 ? null : i;
}

/** Eight (or thirteen) row names separated by spaces → row numbers. Throws on an unknown name. */
export function parseSlides(text: string): number[] {
  return text.trim().split(/\s+/).map((w) => {
    const r = parseRow(w);
    if (r === null) throw new Error(`Unknown Muse row "${w}"`);
    return r;
  });
}
