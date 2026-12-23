/** The document and its history, what is saved, and what is only remembered for this browser. */
import { newPiece, pieceFromLink, repairPiece, type Piece } from './piece';
import { entryNamed } from './booklet';

const KEY = 'triadex-tra.';

export interface Prefs {
  classic: boolean;
  /** Muse beats to a quarter note */
  perQuarter: 1 | 2 | 4;
  sound: boolean;
  clockOut: boolean;
  output: string;
  channels: number[];
  bend: number;
  cc: { source: string; number: number }[];
  /** learned controllers: "channel.number" → target id */
  learned: Record<string, string>;
  sawIntro: boolean;
}

const read = (k: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(KEY + k) ?? 'null');
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown): boolean => {
  try {
    localStorage.setItem(KEY + k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};

export function loadPrefs(): Prefs {
  const d: Prefs = { classic: false, perQuarter: 2, sound: true, clockOut: false, output: '', channels: [1, 2, 3, 4], bend: 0, cc: [{ source: 'off', number: 1 }, { source: 'off', number: 74 }], learned: {}, sawIntro: false };
  const s = read('prefs');
  if (typeof s !== 'object' || s === null) return d;
  const p = { ...d } as Record<string, unknown>;
  // Take only what has the right shape; anything else keeps its default.
  for (const [k, v] of Object.entries(s)) if (k in d && typeof v === typeof p[k] && Array.isArray(v) === Array.isArray(p[k]) && (!Array.isArray(v) || v.length === (p[k] as unknown[]).length)) p[k] = v;
  return p as unknown as Prefs;
}
export const savePrefs = (p: Prefs): boolean => write('prefs', p);

export class Store {
  piece: Piece;
  private past: Piece[] = [];
  private future: Piece[] = [];
  private tag = '';
  private tagTime = 0;
  private listeners = new Set<() => void>();

  constructor(piece: Piece) {
    this.piece = piece;
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  /**
   * Replace the piece. Changes with the same `tag` within a second (one drag of one slide) are
   * a single step of UNDO.
   */
  set(piece: Piece, tag = ''): void {
    if (piece === this.piece) return;
    const now = Date.now();
    if (!tag || tag !== this.tag || now - this.tagTime > 1000) {
      this.past.push(this.piece);
      if (this.past.length > 200) this.past.shift();
    }
    this.tag = tag;
    this.tagTime = now;
    this.future = [];
    this.apply(piece);
  }

  patch(p: Partial<Piece>, tag = Object.keys(p).join()): void {
    this.set({ ...this.piece, ...p }, tag);
  }

  private apply(piece: Piece): void {
    this.piece = piece;
    write('piece', piece);
    for (const f of this.listeners) f();
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  undo(): void {
    const p = this.past.pop();
    if (!p) return;
    this.future.push(this.piece);
    this.tag = '';
    this.apply(p);
  }
  redo(): void {
    const p = this.future.pop();
    if (!p) return;
    this.past.push(this.piece);
    this.tag = '';
    this.apply(p);
  }
}

/** What to open with: a shared link, then whatever was on the panel last time, then the booklet. */
export function openingPiece(hash: string): { piece: Piece; classic: boolean | null; shared: boolean } {
  const link = pieceFromLink(hash);
  if (link) return { ...link, shared: true };
  const saved = read('piece');
  if (saved) return { piece: repairPiece(saved), classic: null, shared: false };
  return { piece: entryNamed('THREE CABINETS')?.piece ?? newPiece(), classic: null, shared: false };
}

/** Pieces kept in this browser, newest first. */
export const library = {
  list: (): Piece[] => {
    const l = read('library');
    return Array.isArray(l) ? l.map(repairPiece) : [];
  },
  save(p: Piece): boolean {
    return write('library', [p, ...library.list().filter((x) => x.name !== p.name)]);
  },
  remove(name: string): void {
    write('library', library.list().filter((x) => x.name !== name));
  },
};
