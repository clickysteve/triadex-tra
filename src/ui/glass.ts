/**
 * The light show: four coloured lamps behind frosted glass, as in the original's companion box,
 * lit by the INTERVAL slides A, B, C and D. Written on the glass is the score: what has been
 * played to the left of the line, and what is coming to the right of it. A Muse has no secrets;
 * move a slide and you can see the future change.
 */
import { UNITS_PER_BEAT } from '../muse';
import { Performer, type PlayEvent } from '../app/perform';
import type { Piece } from '../app/piece';

interface Mark {
  part: number;
  start: number;
  end: number;
  note: number;
  accent: boolean;
}

const LAMPS: [number, number, number][] = [[255, 74, 38], [255, 178, 44], [52, 132, 255], [46, 200, 120]];
export const PART_INK = ['#fffbe8', '#ffc9dc', '#bfe9ff', '#d4ffc4'];
const PAST = 40;
const AHEAD = 24;

export class Glass {
  readonly el = document.createElement('canvas');
  private past: Mark[] = [];
  private coming: Mark[] = [];
  private open: (Mark | null)[] = [];
  private glow = [0.1, 0.1, 0.1, 0.1];
  private want = [0, 0, 0, 0];
  private low = 55;
  private high = 80;
  private at = 0;
  private atMs = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.el.className = 'glass';
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-label', 'The score: notes played and notes to come');
  }

  clear(): void {
    this.past = [];
    this.open = [];
    this.at = 0;
  }

  /** A step that has just been heard. */
  played(unit: number, ms: number, events: PlayEvent[]): void {
    this.at = unit;
    this.atMs = ms;
    for (const e of events) {
      const o = this.open[e.part];
      if (o) o.end = Math.min(o.end, unit);
      this.open[e.part] = null;
      if (e.type === 'off') continue;
      const m: Mark = { part: e.part, start: unit, end: e.length === null ? Infinity : unit + e.length, note: e.note, accent: e.accent };
      this.open[e.part] = m;
      this.past.push(m);
    }
    if (this.past.length > 1200) this.past.splice(0, 400);
    this.past = this.past.filter((m) => m.end > unit - PAST * UNITS_PER_BEAT);
  }

  /** Run a copy of the Muses ahead and note what they would play. */
  predict(now: Performer): void {
    const p = now.fork();
    const from = p.ensemble.unit;
    const open: (Mark | null)[] = [];
    this.coming = [];
    for (let u = from; u < from + (AHEAD + 2) * UNITS_PER_BEAT; u++) {
      for (const e of p.next().events) {
        const o = open[e.part];
        if (o) o.end = Math.min(o.end, u);
        open[e.part] = null;
        if (e.type === 'off') continue;
        const m: Mark = { part: e.part, start: u, end: e.length === null ? Infinity : u + e.length, note: e.note, accent: e.accent };
        open[e.part] = m;
        this.coming.push(m);
      }
    }
  }

  lamps(values: number[]): void {
    this.want = [0, 1, 2, 3].map((b) => (values.length ? values.filter((v) => (v >> b) & 1).length / values.length : 0));
  }

  draw(ms: number, beatMs: number, moving: boolean, piece: Piece, on: boolean): void {
    const box = this.el;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(box.clientWidth * ratio);
    const hh = Math.round(box.clientHeight * ratio);
    if (!w || !hh) return;
    if (box.width !== w || box.height !== hh) [box.width, box.height] = [w, hh];
    const g = box.getContext('2d')!;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#17120f';
    g.fillRect(0, 0, w, hh);
    // Filament lamps warm and cool; they do not blink.
    const speed = this.calm.matches ? 0.02 : 0.13;
    g.globalCompositeOperation = 'lighter';
    this.glow = this.glow.map((v, i) => v + ((on ? 0.1 + this.want[i]! * 0.9 : 0) - v) * speed);
    this.glow.forEach((v, i) => {
      const [r, gr, b] = LAMPS[i]!;
      const x = w * (0.14 + i * 0.24);
      const y = hh * (i % 2 ? 0.66 : 0.38);
      const rad = w * 0.34;
      const s = g.createRadialGradient(x, y, 0, x, y, rad);
      s.addColorStop(0, `rgba(${r},${gr},${b},${0.72 * v})`);
      s.addColorStop(0.35, `rgba(${r},${gr},${b},${0.4 * v})`);
      s.addColorStop(1, `rgba(${r},${gr},${b},0)`);
      g.fillStyle = s;
      g.fillRect(0, 0, w, hh);
    });
    g.globalCompositeOperation = 'source-over';
    if (!on) return;

    const all = [...this.past, ...this.coming].filter((m) => piece.parts[m.part]!.on);
    if (all.length) {
      const lo = Math.min(...all.map((m) => m.note)) - 2;
      const hi = Math.max(...all.map((m) => m.note)) + 2;
      const pad = Math.max(0, 14 - (hi - lo)) / 2;
      this.low += (lo - pad - this.low) * 0.06;
      this.high += (hi + pad - this.high) * 0.06;
    }
    const now = moving && beatMs > 0 ? this.at + Math.min(6, Math.max(0, (ms - this.atMs) / beatMs) * UNITS_PER_BEAT) : this.at + 0.01;
    const per = w / ((PAST + AHEAD) * UNITS_PER_BEAT);
    const line = PAST * UNITS_PER_BEAT * per;
    const x = (u: number) => line + (u - now) * per;
    const thick = Math.max(3 * ratio, Math.min(9 * ratio, (hh / (this.high - this.low)) * 0.7));
    const y = (n: number) => hh - ((n - this.low) / (this.high - this.low)) * hh;
    const mark = (m: Mark, future: boolean) => {
      if (!piece.parts[m.part]!.on) return;
      const a = x(m.start);
      const b = Math.min(future ? w : line, x(m.end));
      if (b < 0 || a > w || b <= a) return;
      const width = Math.max(2 * ratio, b - a - ratio);
      const top = y(m.note) - thick / 2;
      g.globalAlpha = future ? 0.55 : m.end > now ? 1 : 0.8;
      if (future) {
        g.strokeStyle = PART_INK[m.part]!;
        g.lineWidth = ratio;
        g.strokeRect(a + ratio / 2, top + ratio / 2, Math.max(ratio, width - ratio), thick - ratio);
      } else {
        g.fillStyle = PART_INK[m.part]!;
        const t = m.accent ? thick * 1.5 : thick;
        g.fillRect(a, y(m.note) - t / 2, width, t);
      }
    };
    for (const m of this.past) mark(m, false);
    for (const m of this.coming) if (m.start > this.at) mark(m, true);
    g.globalAlpha = 0.6;
    g.fillStyle = '#fffbe8';
    g.fillRect(Math.round(line), 0, ratio, hh);
    g.globalAlpha = 1;
  }
}
