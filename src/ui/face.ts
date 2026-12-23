/**
 * The Muse: the original faceplate, with TRIADEX-TRA's additions printed in a second ink. Built
 * once and then only told what changed; the same element serves both modes.
 */
import { B1, CLASSIC_ROWS, CLASSIC_SLIDES, light, ROW_NAMES, ROWS, SLIDE_NAMES, SLIDES } from '../muse';
import type { Frame } from '../app/player';
import { beatsPerMinute, hzToMidi, PLAYERS, tonicHz, type Piece } from '../app/piece';
import { noteName } from './names';
import { button, h, slide, stripes, type Slide } from './dom';

export interface FaceActions {
  slide(slide: number, row: number): void;
  lock(slide: number): void;
  select(part: number): void;
  poke(part: number, bit: number): void;
  conductor(key: 'volume' | 'tempo' | 'pitch' | 'fine', value: number): void;
  power(to: 'off' | 'on' | 'start'): void;
  run(to: 'auto' | 'hold' | 'step'): void;
  rest(): void;
  external(): void;
  tuned(): void;
}

const ABOUT: Record<string, string> = {
  A: 'INTERVAL A: one step of the scale when its row is lit',
  B: 'INTERVAL B: two steps when its row is lit',
  C: 'INTERVAL C: four steps when its row is lit',
  D: 'INTERVAL D: an octave when its row is lit',
  W: 'THEME W: one of four rows that decide the next B1', X: 'THEME X: one of four rows that decide the next B1',
  Y: 'THEME Y: one of four rows that decide the next B1', Z: 'THEME Z: one of four rows that decide the next B1',
  E: 'E: two more octaves when its row is lit',
  P: 'ACCENT: louder and brighter when its row is lit',
  Q: 'GLIDE: slides to the next note when its row is lit',
  R: 'COLOUR: changes the voice\'s waveform when its row is lit',
  S: 'SKIP: silence when its row is lit',
};
const TOUCH: Record<string, string> = { E: 'OCT', P: 'ACC', Q: 'GLIDE', R: 'COL', S: 'SKIP' };
const RULES = [2, 9, 13, 17, 21, 25, 29, 33, 37, 40, 44];
const SLOTS = 16;

export class Face {
  readonly el: HTMLElement;
  private slides: Slide[] = [];
  private ghosts: HTMLElement[] = [];
  private letters: HTMLButtonElement[] = [];
  private lamps: HTMLElement[][] = [];
  private columns: HTMLElement[] = [];
  private conductor: Record<string, Slide> = {};
  private power: HTMLElement;
  private run: HTMLElement;
  private rest: HTMLButtonElement;
  private external: HTMLButtonElement;
  private tuned: HTMLButtonElement;
  private tempoText = h('output', { class: 'reading more', 'aria-label': 'Tempo in beats per minute' });
  private pitchText = h('output', { class: 'reading more', 'aria-label': 'Lowest note' });
  private glow: HTMLElement[] = [];
  private lit = Array<number>(PLAYERS).fill(-1);
  private masks: string[] = [];

  constructor(private act: FaceActions) {
    const c = (key: 'volume' | 'tempo' | 'pitch' | 'fine', name: string, hi: string, lo: string, text: (v: number) => string, home: number) => {
      const s = stripes({ label: name, title: `${name}: double-click for ${home}`, text, home, input: (v) => act.conductor(key, v) });
      this.conductor[key] = s;
      return h('div', { class: 'con' }, h('b', {}, name), h('i', {}, hi), s.el, h('i', {}, lo));
    };
    const scale = () => h('div', { class: 'numbers', 'aria-hidden': 'true' }, ...[8, 7, 6, 5, 4, 3, 2, 1, 0].map((n) => h('span', {}, String(n))));
    this.power = this.toggle('power', 'Power', [['off', 'OFF', 'Off, and back to the beginning (Esc)'], ['on', 'ON', 'On'], ['start', 'START', 'Go back to the beginning: counters and register cleared (S)']], (v) => act.power(v as 'on'));
    this.run = this.toggle('run', 'Clock', [['auto', 'AUTO', 'Beats follow the tempo (Space)'], ['hold', 'HOLD', 'Stay on this note (Space)'], ['step', 'STEP', 'One beat at a time (full stop)']], (v) => act.run(v as 'auto'));
    this.rest = button('', 'REST: the lowest note becomes a silence', act.rest, 'rocker');
    this.rest.setAttribute('aria-label', 'Rest');
    this.external = button('', 'EXTERNAL: take the beat from another machine\'s MIDI clock', act.external, 'rocker');
    this.external.setAttribute('aria-label', 'External clock');
    this.tuned = button('', 'TUNED: PITCH moves in semitones at A = 440. Up: any pitch at all, as on the original', act.tuned, 'rocker');
    this.tuned.setAttribute('aria-label', 'Tuned');

    const grille = h('div', { class: 'grille', 'aria-hidden': 'true' }, ...Array.from({ length: SLOTS }, () => h('div', { class: 'gap' })));
    for (let p = 0; p < PLAYERS; p++) {
      const g = h('div', { class: `spot p${p}` });
      this.glow.push(g);
      grille.append(g);
    }

    this.el = h('section', { class: 'cabinet muse', 'aria-label': 'The Muse' },
      h('div', { class: 'face' },
        h('div', { class: 'left' },
          grille,
          h('div', { class: 'conductor', role: 'group', 'aria-label': 'Conductor' },
            this.power,
            h('div', { class: 'bank' },
              c('volume', 'VOLUME', 'LOUD', 'SOFT', (v) => v.toFixed(1), 5), scale(),
              c('tempo', 'TEMPO', 'FAST', 'SLOW', (v) => `${Math.round(beatsPerMinute(v))} beats a minute`, 4), h('div', { class: 'numbers' }),
              c('pitch', 'PITCH', 'HIGH', 'LOW', (v) => v.toFixed(1), 4.5), scale(),
              c('fine', 'FINE PITCH', 'HIGH', 'LOW', (v) => v.toFixed(1), 4)),
            this.run),
          h('div', { class: 'readings more' }, this.tempoText, this.pitchText)),
        h('div', { class: 'composer', role: 'group', 'aria-label': 'Composer' }, this.heads(), this.matrix()),
        h('div', { class: 'foot' },
          h('div', { class: 'mark' }, mark()),
          h('div', { class: 'brand' }, 'TRIADEX-TRA'),
          h('div', { class: 'maker' }, 'SLOP FACTORY'),
          h('div', { class: 'rockers' },
            h('label', {}, h('span', {}, 'REST'), this.rest),
            h('label', {}, h('span', {}, 'EXTERNAL'), this.external),
            h('label', { class: 'more' }, h('span', {}, 'TUNED'), this.tuned),
            h('span', { class: 'normal' }, h('span', {}, 'NORMAL'))))));
  }

  private toggle(cls: string, label: string, ways: [string, string, string][], pick: (v: string) => void): HTMLElement {
    return h('div', { class: `toggle ${cls}`, role: 'group', 'aria-label': label }, h('div', { class: 'lever' }),
      ...ways.map(([v, name, title]) => {
        const b = button(name, title, () => pick(v), `way ${v}`);
        b.dataset.way = v;
        return b;
      }));
  }

  private heads(): HTMLElement {
    const letter = (i: number) => {
      const n = SLIDE_NAMES[i]!;
      const b = button(n, `${ABOUT[n]}. Click to lock it against DRIFT, MUTATE and SHUFFLE`, () => this.act.lock(i), 'letter');
      if (TOUCH[n]) b.append(h('small', {}, TOUCH[n]));
      this.letters[i] = b;
      return b;
    };
    const group = (name: string, from: number, to: number, cls = '') =>
      h('div', { class: `group ${cls}` }, h('div', { class: 'bracket' }, h('span', {}, name)), h('div', { class: 'letters' }, ...Array.from({ length: to - from }, (_, i) => letter(from + i))));
    return h('div', { class: 'heads' }, group('INTERVAL', 0, 4), group('THEME', 4, 8), group('TOUCH', 8, SLIDES, 'more'),
      h('div', { class: 'who more', role: 'group', 'aria-label': 'Which Muse is on the panel' }, ...Array.from({ length: PLAYERS }, (_, p) => {
        const b = button(String(p + 1), `Put Muse ${p + 1} on the panel (${p + 1})`, () => this.act.select(p), 'pick');
        this.columns[p] = b;
        return b;
      })));
  }

  private matrix(): HTMLElement {
    const names = (side: string) => h('div', { class: `rows ${side}`, 'aria-hidden': 'true' }, ...ROW_NAMES.map((n, r) => h('span', { class: r >= CLASSIC_ROWS ? 'more' : '' }, n)));
    const slots = h('div', { class: 'slots' });
    for (let i = 0; i < SLIDES; i++) {
      const rows = () => (this.el?.closest('.classic') ? CLASSIC_ROWS : ROWS);
      const s = slide({
        label: `${i < 4 ? 'Interval' : i < 8 ? 'Theme' : 'Touch'} ${SLIDE_NAMES[i]}`, title: ABOUT[SLIDE_NAMES[i]!], min: 0, max: ROWS - 1, step: 1, snap: 1, axis: 'y',
        at: (r) => r + 0.5, from: (p) => p * rows() - 0.5, limit: () => rows() - 1, text: (r) => ROW_NAMES[r]!, input: (r) => this.act.slide(i, r), home: 0,
      });
      // The track is measured in rows, so that it does not matter how many are showing.
      const ghost = h('div', { class: 'ghost' });
      s.el.insertBefore(ghost, s.cap);
      s.el.classList.toggle('more', i >= CLASSIC_SLIDES);
      this.slides.push(s);
      this.ghosts.push(ghost);
      slots.append(s.el);
    }
    const slits = Array.from({ length: PLAYERS }, (_, p) => {
      this.lamps[p] = ROW_NAMES.map((n, r) => {
        const bit = r >= B1 && r < CLASSIC_ROWS;
        const lamp = h('div', { class: `lamp ${r < B1 ? 'blue' : bit ? 'green' : 'rose more'}`, title: bit ? `B${r - B1 + 1}: press to flip this bit` : n });
        if (bit) lamp.addEventListener('pointerdown', () => this.act.poke(p, r - B1));
        return lamp;
      });
      const slit = h('div', { class: `slit p${p}`, 'aria-hidden': 'true' }, ...this.lamps[p]);
      slit.addEventListener('pointerdown', () => this.act.select(p));
      return slit;
    });
    return h('div', { class: 'matrix' }, h('div', { class: 'paper', 'aria-hidden': 'true' }, ...RULES.map((r) => h('hr', { class: r >= CLASSIC_ROWS ? 'more' : '', style: `--r:${r}` })), h('span', { class: 'dot a' }), h('span', { class: 'dot b' })),
      names('l'), slots, names('r'), h('div', { class: 'slits' }, ...slits));
  }

  /** Settings: where the slides stand and the switches point. */
  show(piece: Piece, selected: number, classic: boolean, status: string, external: boolean): void {
    const part = piece.parts[selected]!;
    this.masks = [];
    part.slides.forEach((row, i) => this.ghosts[i]!.style.setProperty('--at', String(row + 0.5)));
    this.letters.forEach((b, i) => b.classList.toggle('locked', !classic && part.locks[i] === true));
    this.letters.forEach((b, i) => b.setAttribute('aria-pressed', String(!classic && part.locks[i] === true)));
    this.columns.forEach((b, p) => {
      b.classList.toggle('sel', p === selected);
      b.classList.toggle('mute', !piece.parts[p]!.on);
      b.setAttribute('aria-pressed', String(p === selected));
      this.lamps[p]![0]!.parentElement!.classList.toggle('sel', p === selected);
      this.lamps[p]![0]!.parentElement!.classList.toggle('mute', !piece.parts[p]!.on);
    });
    for (const k of ['volume', 'tempo', 'pitch', 'fine'] as const) this.conductor[k]!.set(piece[k]);
    this.power.dataset.at = status === 'off' ? 'off' : 'on';
    this.run.dataset.at = status === 'hold' ? 'hold' : 'auto';
    for (const t of [this.power, this.run]) for (const b of t.querySelectorAll<HTMLElement>('.way')) b.setAttribute('aria-pressed', String(b.dataset.way === t.dataset.at));
    this.rest.setAttribute('aria-pressed', String(part.rest));
    this.external.setAttribute('aria-pressed', String(external));
    this.tuned.setAttribute('aria-pressed', String(piece.tuned));
    const hz = tonicHz(piece);
    this.tempoText.textContent = `${Math.round(beatsPerMinute(piece.tempo))} BEATS / MIN`;
    this.pitchText.textContent = `LOW ${noteName(Math.round(hzToMidi(hz)))}  ${hz.toFixed(1)} HZ`;
    this.lit.fill(-1);
  }

  /** The moment: lamps, moving slides, and which slot of the grille each note is behind. */
  frame(f: Frame, selected: number, piece: Piece): void {
    f.states.forEach((s, p) => {
      const near = f.states[(p + PLAYERS - 1) % PLAYERS]!.register;
      const key = s.register * 2 + s.half + s.beat * 7919 + near * 31;
      if (this.lit[p] === key) return;
      this.lit[p] = key;
      this.lamps[p]!.forEach((l, r) => l.classList.toggle('on', light(r, s, near) === 1));
    });
    const live = f.live[selected];
    const state = f.states[selected];
    if (live && state) {
      const near = f.states[(selected + PLAYERS - 1) % PLAYERS]!.register;
      live.forEach((row, i) => {
        const s = this.slides[i]!;
        if (!s.el.classList.contains('held')) s.set(row);
        s.el.classList.toggle('lit', light(row, state, near) === 1);
        s.el.classList.toggle('strayed', row !== piece.parts[selected]!.slides[i]);
      });
    }
    for (const t of f.ticks) {
      const part = piece.parts[t.player]!;
      const g = this.glow[t.player]!;
      const quiet = !part.on || t.skip || (part.rest && t.value === 0);
      const mask = quiet ? 'quiet' : `${t.value & 15}`;
      if (this.masks[t.player] === mask) continue;
      this.masks[t.player] = mask;
      g.classList.toggle('on', !quiet);
      if (!quiet) g.style.setProperty('--slot', String(t.value & 15));
    }
  }

  dark(): void {
    this.glow.forEach((g) => g.classList.remove('on'));
    this.masks = [];
  }
}

/** Our own badge: three notes over a slide in its slot. */
function mark(): SVGElement {
  const t = document.createElement('template');
  t.innerHTML = '<svg viewBox="0 0 40 56" aria-hidden="true"><rect x="1.5" y="1.5" width="37" height="53" rx="7" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="20" cy="12" r="4"/><circle cx="13" cy="21" r="4"/><circle cx="27" cy="21" r="4"/><path d="M18 29h4v20h-4z"/><path d="M10 35h20v7H10z"/></svg>';
  return t.content.firstElementChild as SVGElement;
}
