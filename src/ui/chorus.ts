/**
 * The second cabinet. Triadex sold a light show and an amplifier in boxes to match the Muse; this
 * is ours, and holds everything the Muse did not have: three more Muses, the score, scales and
 * tunings, DRIFT, and the amplifier.
 */
import { GATES, RATES, SCALES, TUNINGS, type Gate, type Rate } from '../muse';
import { PLAYERS, type Part, type Piece, type VoiceId } from '../app/piece';
import { HOLD_LENGTH } from '../app/perform';
import { VOICES } from '../audio/voices';
import { button, h, picker, slide, stripes, type Slide } from './dom';
import type { Glass } from './glass';

export interface ChorusActions {
  part(i: number, patch: Partial<Part>, tag: string): void;
  select(i: number): void;
  piece(patch: Partial<Piece>, tag?: string): void;
  mutate(): void;
  shuffle(): void;
  canon(): void;
  harmony(): void;
  keep(): void;
  keepRegister(): void;
  clearRegister(): void;
  record(): void;
  clearTake(): void;
  start(): void;
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const range = (lo: number, hi: number) => Array.from({ length: hi - lo + 1 }, (_, i) => ({ value: String(hi - i), name: signed(hi - i) }));
const RATE_NAMES: Record<Rate, string> = { x2: '×2', x1: '×1', '/2': '÷2', '/3': '÷3', '/4': '÷4' };
const EVERY = [1, 2, 4, 8, 16, 32, 64];

interface Row {
  el: HTMLElement;
  show(p: Part, selected: boolean): void;
}

export class Chorus {
  readonly el: HTMLElement;
  private rows: Row[];
  private scale;
  private tuning;
  private gate;
  private every;
  private drift: Slide;
  private seed = h('input', { class: 'picker seed', type: 'number', min: 0, max: 2147483647, 'aria-label': 'Seed', title: 'The seed: the same number always drifts the same way' });
  private amp: Record<string, Slide> = {};
  private rec: HTMLButtonElement;
  private clearTake: HTMLButtonElement;
  readonly invite: HTMLButtonElement;
  private about = h('p', { class: 'about', 'aria-live': 'off' });

  constructor(private act: ChorusActions, glass: Glass) {
    this.rows = Array.from({ length: PLAYERS }, (_, i) => this.row(i));
    this.scale = picker('Scale', SCALES.map((s) => ({ value: s.id, name: s.name })), (scale) => act.piece({ scale }));
    this.tuning = picker('Tuning', TUNINGS.map((s) => ({ value: s.id, name: s.name })), (tuning) => act.piece({ tuning }));
    const NAMES: Record<Gate, string> = { even: 'EVEN', odd: 'ODD', most: '2 OR MORE', any: 'ANY' };
    this.gate = picker('When does a one go into B1? When the number of THEME slides on a lit row is…', GATES.map((g) => ({ value: g, name: NAMES[g] })), (g) => act.part(-1, { gate: g as Gate }, 'gate'));
    this.every = picker('DRIFT may move a slide every so many beats', EVERY.map((n) => ({ value: String(n), name: String(n) })), (v) => act.piece({ driftEvery: Number(v) }));
    this.seed.addEventListener('change', () => act.piece({ seed: Math.max(0, Math.min(0x7fffffff, Math.round(Number(this.seed.value) || 0))) }));
    this.drift = this.mini('DRIFT: how often the slides move by themselves', 0, 8, (v) => act.piece({ drift: v }), (v) => (v ? v.toFixed(1) : 'still'), 0);
    this.invite = button('START', 'Switch on and play (S)', act.start, 'invite');
    this.rec = button('RECORD', 'Record a performance: every slide you move and lamp you press on the panel, from START. Then the panel plays it back by itself', act.record, 'key red');
    this.clearTake = button('ERASE', 'Erase the recorded performance', act.clearTake);
    const amp = (key: 'drive' | 'tone' | 'echo' | 'spring', name: string, title: string, home: number) => {
      const s = stripes({ label: name, title, text: (v) => v.toFixed(1), home, input: (v) => act.piece({ [key]: v }) });
      this.amp[key] = s;
      return h('div', { class: 'con' }, h('b', {}, name), s.el);
    };

    this.el = h('section', { class: 'cabinet chorus', 'aria-label': 'The second cabinet' },
      h('div', { class: 'face' },
        h('div', { class: 'show' }, glass.el, this.about, this.invite),
        h('div', { class: 'parts', role: 'group', 'aria-label': 'Four Muses' },
          h('div', { class: 'heading', 'aria-hidden': 'true' }, ...['MUSE', 'VOICE', 'RATE', 'OCTAVE', 'STEP', 'LENGTH', 'LEVEL', 'PAN'].map((t) => h('span', {}, t))),
          ...this.rows.map((r) => r.el)),
        h('div', { class: 'works' },
          h('div', { class: 'box' }, h('h3', {}, 'HARMONY'), field('SCALE', this.scale.el), field('TUNING', this.tuning.el), field('GATE', this.gate.el),
            h('div', { class: 'keys' }, button('KEEP BITS', 'START from the register as it is now, instead of from nothing', act.keepRegister), button('CLEAR', 'START from an empty register, as the original does', act.clearRegister))),
          h('div', { class: 'box' }, h('h3', {}, 'CHANCE'),
            h('div', { class: 'keys' }, button('MUTATE', 'Nudge a few unlocked slides (M)', act.mutate), button('SHUFFLE', 'New places for all the unlocked slides (N)', act.shuffle)),
            field('DRIFT', this.drift.el), field('EVERY', this.every.el), field('SEED', this.seed), h('div', { class: 'keys' }, button('KEEP THIS', 'Make the slides\' present places your own', act.keep))),
          h('div', { class: 'box' }, h('h3', {}, 'COMPANY'),
            h('div', { class: 'keys' }, button('CANON', 'Give the next Muse this tune, eight beats behind: the same THEME, with INTERVAL eight rows lower', act.canon), button('ANSWER', 'Give the next Muse the same THEME with its INTERVAL slides paired differently', act.harmony)),
            h('h3', {}, 'TAKE'), h('div', { class: 'keys' }, this.rec, this.clearTake)),
          h('div', { class: 'amp', role: 'group', 'aria-label': 'Amplifier' },
            amp('drive', 'DRIVE', 'DRIVE: valve overdrive', 0), amp('tone', 'TONE', 'TONE: all the way up is open', 8), amp('echo', 'ECHO', 'ECHO: in time with the beat', 0), amp('spring', 'SPRING', 'SPRING: a reverb tank', 0))),
      ));
  }

  private mini(label: string, min: number, max: number, input: (v: number) => void, text: (v: number) => string, home: number, snap?: number): Slide {
    const span = max - min;
    return slide({ label: label.split(':')[0]!, title: label, min, max, step: snap ?? 0.5, snap, axis: 'x', at: (v) => 0.06 + (0.88 * (v - min)) / span, from: (p) => min + ((p - 0.06) / 0.88) * span, text, input, home });
  }

  private row(i: number): Row {
    const act = this.act;
    const set = (patch: Partial<Part>) => act.part(i, patch, `${i}${Object.keys(patch).join()}`);
    let on = false;
    const name = button(String(i + 1), `Put Muse ${i + 1} on the panel (${i + 1})`, () => act.select(i), 'pick');
    const sw = button('', `Muse ${i + 1} on or off. It goes on counting while it is off`, () => set({ on: !on }), 'lampkey');
    sw.setAttribute('aria-label', `Muse ${i + 1} sounds`);
    const voice = picker(`Voice of Muse ${i + 1}`, VOICES.map((v) => ({ value: v.id, name: v.name })), (v) => set({ voice: v as VoiceId }));
    const rate = picker(`Rate of Muse ${i + 1}`, Object.keys(RATES).map((r) => ({ value: r, name: RATE_NAMES[r as Rate] })), (v) => set({ rate: v as Rate }));
    const octave = picker(`Octave of Muse ${i + 1}`, range(-3, 3), (v) => set({ octave: Number(v) }));
    const step = picker(`Scale steps up or down for Muse ${i + 1}`, range(-14, 14), (v) => set({ shift: Number(v) }));
    const length = this.mini(`Length of Muse ${i + 1}: all the way up is the original's unbroken tone, where repeated notes join`, 0.5, 8, (v) => set({ length: v }), (v) => (v >= HOLD_LENGTH ? 'unbroken' : `${Math.round((v / 8) * 100)}%`), 8);
    const level = this.mini(`Level of Muse ${i + 1}`, 0, 8, (v) => set({ level: v }), (v) => v.toFixed(1), 5);
    const pan = this.mini(`Pan of Muse ${i + 1}`, -4, 4, (v) => set({ pan: v }), (v) => (v ? `${Math.abs(v).toFixed(1)} ${v < 0 ? 'left' : 'right'}` : 'centre'), 0);
    const el = h('div', { class: `part p${i}`, role: 'group', 'aria-label': `Muse ${i + 1}` }, h('div', { class: 'id' }, name, sw), voice.el, rate.el, octave.el, step.el, length.el, level.el, pan.el);
    return {
      el,
      show(p, selected) {
        on = p.on;
        el.classList.toggle('sel', selected);
        el.classList.toggle('off', !p.on);
        name.setAttribute('aria-pressed', String(selected));
        sw.setAttribute('aria-pressed', String(p.on));
        voice.set(p.voice);
        rate.set(p.rate);
        octave.set(String(p.octave));
        step.set(String(p.shift));
        length.set(p.length);
        level.set(p.level);
        pan.set(p.pan);
      },
    };
  }

  show(p: Piece, selected: number, recording: boolean): void {
    this.rows.forEach((r, i) => r.show(p.parts[i]!, i === selected));
    this.scale.set(p.scale);
    this.tuning.set(p.tuning);
    this.gate.set(p.parts[selected]!.gate);
    this.every.set(String(EVERY.reduce((a, b) => (Math.abs(b - p.driftEvery) < Math.abs(a - p.driftEvery) ? b : a))));
    if (document.activeElement !== this.seed) this.seed.value = String(p.seed);
    this.drift.set(p.drift);
    for (const k of ['drive', 'tone', 'echo', 'spring'] as const) this.amp[k]!.set(p[k]);
    this.rec.setAttribute('aria-pressed', String(recording));
    this.rec.textContent = recording ? 'STOP' : 'RECORD';
    this.clearTake.disabled = !p.take.length || recording;
  }

  tell(text: string): void {
    if (this.about.textContent !== text) this.about.textContent = text;
  }
}

const field = (name: string, el: HTMLElement): HTMLElement => h('div', { class: 'field' }, h('span', {}, name), el);
