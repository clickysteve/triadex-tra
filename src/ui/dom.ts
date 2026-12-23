type Child = Node | string | null | false | undefined;
type Props = Record<string, unknown>;

/** Make an element: `class`, `on…` handlers, `aria-…`/attributes, then children. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export const button = (label: string, title: string, onclick: () => void, cls = 'key'): HTMLButtonElement => h('button', { class: cls, type: 'button', title, onclick, 'aria-label': label === '×' ? title : undefined }, label);

export interface Choice {
  value: string;
  name: string;
}

export function picker(label: string, options: readonly Choice[], onpick: (v: string) => void, cls = 'picker'): { el: HTMLSelectElement; set(v: string): void } {
  const el = h('select', { class: cls, 'aria-label': label, title: label }, ...options.map((o) => h('option', { value: o.value }, o.name)));
  el.addEventListener('change', () => onpick(el.value));
  return { el, set: (v) => void (el.value !== v && (el.value = v)) };
}

export interface SlideOptions {
  label: string;
  title?: string;
  min: number;
  max: number;
  /** keyboard and wheel step */
  step: number;
  /** values are rounded to this while dragging (absent = continuous) */
  snap?: number;
  axis: 'x' | 'y';
  /** where the cap goes for a value, as the style sheet's --at */
  at(value: number): number;
  /** the value at a place along the track, 0..1 from the left or top */
  from(place: number): number;
  text(value: number): string;
  input(value: number): void;
  /** the highest value allowed just now, when that can change */
  limit?(): number;
  /** double-click returns here */
  home?: number;
}

export interface Slide {
  el: HTMLDivElement;
  cap: HTMLDivElement;
  value: number;
  set(v: number): void;
}

/** A slide in a slot: the one control the Muse is made of. Mouse, touch, wheel and keys. */
export function slide(o: SlideOptions): Slide {
  const cap = h('div', { class: 'cap' });
  const el = h('div', {
    class: `slide ${o.axis}`, role: 'slider', tabindex: 0, 'aria-label': o.label, 'aria-valuemin': o.min, 'aria-valuemax': o.max, title: o.title,
    'aria-orientation': o.axis === 'y' ? 'vertical' : 'horizontal',
  }, h('div', { class: 'slot' }), cap);
  const s: Slide = {
    el, cap, value: NaN,
    set(v) {
      if (v === s.value) return;
      s.value = v;
      el.style.setProperty('--at', String(o.at(v)));
      el.setAttribute('aria-valuenow', String(Math.round(v * 100) / 100));
      el.setAttribute('aria-valuetext', o.text(v));
    },
  };
  const put = (v: number) => {
    const r = o.snap ? Math.round(v / o.snap) * o.snap : v;
    const next = Math.max(o.min, Math.min(o.limit?.() ?? o.max, r));
    if (next === s.value) return;
    s.set(next);
    o.input(next);
  };
  const place = (e: PointerEvent) => {
    const b = el.getBoundingClientRect();
    return o.axis === 'y' ? (e.clientY - b.top) / b.height : (e.clientX - b.left) / b.width;
  };
  let grip = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    // Taking hold of the cap must not move it; touching the slot sends it there.
    const v = o.from(place(e));
    grip = e.target === cap ? v - s.value : 0;
    if (e.target !== cap) put(v);
    el.classList.add('held');
  });
  el.addEventListener('pointermove', (e) => {
    if (el.hasPointerCapture(e.pointerId)) put(o.from(place(e)) - grip);
  });
  const drop = () => el.classList.remove('held');
  el.addEventListener('pointerup', drop);
  el.addEventListener('pointercancel', drop);
  if (o.home !== undefined) el.addEventListener('dblclick', () => put(o.home!));
  // Which way is "more": along the track, or against it?
  const rising = o.at(o.max) > o.at(o.min);
  const down = o.axis === 'y' && !rising ? -1 : 1;
  el.addEventListener('wheel', (e) => {
    if (document.activeElement !== el) return;
    e.preventDefault();
    if (e.deltaY) put(s.value + Math.sign(e.deltaY) * o.step * down);
  }, { passive: false });
  el.addEventListener('keydown', (e) => {
    const by: Record<string, number> = { ArrowDown: o.axis === 'y' ? down : -1, ArrowUp: o.axis === 'y' ? -down : 1, ArrowRight: o.axis === 'y' && rising ? 0 : 1, ArrowLeft: o.axis === 'y' && rising ? 0 : -1, PageDown: 8 * down, PageUp: -8 * down };
    const k = by[e.key];
    if (k) put(s.value + k * o.step);
    else if (e.key === 'Home') put(o.min);
    else if (e.key === 'End') put(o.max);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  return s;
}

/** The Conductor's kind of slide: 0 to 8 on nine printed stripes, 8 at the top. */
export const stripes = (o: Pick<SlideOptions, 'label' | 'title' | 'text' | 'input' | 'home'> & { snap?: number }): Slide =>
  slide({ ...o, min: 0, max: 8, step: 0.25, axis: 'y', at: (v) => (8.5 - v) / 9, from: (p) => 8.5 - p * 9 });
