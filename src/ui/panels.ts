/** What goes inside the windows: BOOKLET, MIDI, EXPORT, HOW IT WORKS. */
import { ROW_NAMES } from '../muse';
import { BOOKLET } from '../app/booklet';
import type { Piece } from '../app/piece';
import { CC_SOURCES } from '../midi/notes';
import type { Prefs } from '../app/store';
import type { MidiPorts } from '../midi/ports';
import { button, h, picker } from './dom';
import { Win } from './windows';

export interface BookletActions {
  load(p: Piece): void;
  saveHere(name: string): void;
  remove(name: string): void;
  saved(): Piece[];
  openFile(f: File): void;
  saveFile(): void;
  link(): void;
  name(): string;
}

export function bookletWindow(act: BookletActions): Win {
  const w = new Win('BOOKLET', 'booklet');
  const name = h('input', { class: 'picker name', maxlength: 40, 'aria-label': 'Name of this piece' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => {
    if (file.files?.[0]) act.openFile(file.files[0]);
    file.value = '';
  } });
  const list = h('div', { class: 'recipes' });
  const row = (p: Piece, note: string, remove?: () => void) => {
    const parts = p.parts.filter((x) => x.on);
    const s = (parts[0] ?? p.parts[0]!).slides;
    return h('tr', {}, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'recipe', title: note || `Load ${p.name}`, onclick: () => act.load(p) }, p.name)),
      ...s.slice(0, 8).map((r) => h('td', {}, ROW_NAMES[r])), h('td', {}, parts.length > 1 ? `${parts.length}` : '1'),
      h('td', {}, remove ? button('×', `Forget ${p.name}`, remove, 'forget') : null));
  };
  const table = (title: string, rows: HTMLElement[]) => h('table', {}, h('caption', {}, title),
    h('thead', {}, h('tr', {}, h('th', {}, 'TITLE'), ...'ABCDWXYZ'.split('').map((l) => h('th', { scope: 'col' }, l)), h('th', { scope: 'col', title: 'How many Muses' }, 'NO.'), h('th', {}, ''))), h('tbody', {}, ...rows));
  const draw = () => {
    name.value = act.name();
    const mine = act.saved();
    list.replaceChildren(
      ...(mine.length ? [table('YOURS', mine.map((p) => row(p, '', () => {
        act.remove(p.name);
        draw();
      })))] : []),
      ...(['TRIADEX-TRA', 'THE MANUAL', 'TWO MUSES'] as const).map((g) => table(g === 'THE MANUAL' ? 'FROM THE MANUAL' : g === 'TWO MUSES' ? 'FROM THE MANUAL, FOR TWO MUSES' : 'FOR THIS INSTRUMENT', BOOKLET.filter((e) => e.group === g).map((e) => row(e.piece, e.note)))));
  };
  w.onOpen = draw;
  w.body.append(h('div', { class: 'keys' }, name,
    button('SAVE', 'Keep this piece in this browser', () => {
      act.saveHere(name.value);
      draw();
    }), button('COPY LINK', 'A link that opens this exact piece', act.link), button('TO FILE', 'Save as a file', act.saveFile), button('FROM FILE', 'Open a saved file', () => file.click()), file), list);
  return w;
}

export interface MidiActions {
  open(): void;
  changed(): void;
  learn(target: string): void;
  targets: { value: string; name: string }[];
  learning(): string | null;
  connectGrid(): void;
  gridStatus(): string;
  panic(): void;
}

export function midiWindow(prefs: Prefs, ports: MidiPorts, act: MidiActions): Win & { draw(): void } {
  const w = new Win('MIDI', 'midi') as Win & { draw(): void };
  const field = (name: string, ...el: (HTMLElement | null)[]) => h('div', { class: 'field' }, h('span', {}, name), ...el);
  const check = (label: string, get: boolean, set: (v: boolean) => void) => {
    const c = h('input', { type: 'checkbox', checked: get, onchange: () => {
      set(c.checked);
      act.changed();
    } });
    return h('label', { class: 'check' }, c, label);
  };
  const choose = (label: string, value: string, options: { value: string; name: string }[], set: (v: string) => void) => {
    const p = picker(label, options, (v) => {
      set(v);
      act.changed();
    });
    p.set(value);
    return p.el;
  };
  const number = (label: string, value: number, lo: number, hi: number, set: (v: number) => void) => {
    const i = h('input', { type: 'number', class: 'picker num', min: lo, max: hi, value, 'aria-label': label, onchange: () => {
      const v = Math.max(lo, Math.min(hi, Math.round(Number(i.value) || lo)));
      i.value = String(v);
      set(v);
      act.changed();
    } });
    return i;
  };
  let target = act.targets[0]!.value;
  w.draw = () => {
    const outs = ports.outputs();
    const say = { closed: 'MIDI is not open yet.', unsupported: 'This browser has no Web MIDI. Chrome, Edge and Firefox do.', refused: 'The browser refused access to MIDI. Allow it in the site settings, then try again.', open: '' }[ports.state];
    const learned = Object.entries(prefs.learned);
    w.body.replaceChildren(
      ...(ports.state === 'open' ? [] : [h('p', {}, say), button('OPEN MIDI', 'Ask the browser for MIDI', act.open)]),
      h('h3', {}, 'OUT'),
      field('TO', choose('MIDI output', prefs.output, [{ value: '', name: 'NOWHERE' }, ...outs.map((o) => ({ value: o.id, name: o.name }))], (v) => (prefs.output = v))),
      field('CHANNELS', ...prefs.channels.map((c, i) => number(`Channel of Muse ${i + 1}`, c, 1, 16, (v) => (prefs.channels[i] = v)))),
      field('TUNING', choose('How tunings are sent', String(prefs.bend), [{ value: '0', name: 'NEAREST NOTE' }, { value: '2', name: 'PITCH BEND ±2' }, { value: '12', name: 'PITCH BEND ±12' }, { value: '48', name: 'PITCH BEND ±48' }], (v) => (prefs.bend = Number(v)))),
      ...prefs.cc.map((c, i) => field(`CONTROL ${i + 1}`, number(`Controller number ${i + 1}`, c.number, 0, 119, (v) => (c.number = v)), choose(`What controller ${i + 1} carries`, c.source, CC_SOURCES.map((s) => ({ value: s.id, name: s.name })), (v) => (c.source = v)))),
      h('h3', {}, 'CLOCK'),
      field('A QUARTER NOTE IS', choose('Muse beats to a quarter note', String(prefs.perQuarter), [{ value: '1', name: '1 MUSE BEAT' }, { value: '2', name: '2 MUSE BEATS' }, { value: '4', name: '4 MUSE BEATS' }], (v) => (prefs.perQuarter = Number(v) as 1))),
      check('Send clock, start and stop', prefs.clockOut, (v) => (prefs.clockOut = v)),
      h('p', { class: 'small' }, 'To follow a clock instead, put the EXTERNAL switch up on the panel.'),
      h('h3', {}, 'IN'),
      field('MOVE', choose('What to control', target, act.targets, (v) => (target = v)), button(act.learning() ? 'NOW TURN A KNOB' : 'LEARN', 'Then move the knob or fader that should control it', () => act.learn(target), `key${act.learning() ? ' red' : ''}`)),
      ...(learned.length ? [h('ul', { class: 'learned' }, ...learned.map(([key, t]) => h('li', {}, `${key.replace('.', ' / CC ')} → ${act.targets.find((x) => x.value === t)?.name ?? t} `, button('×', 'Forget', () => {
        delete prefs.learned[key];
        act.changed();
      }, 'forget'))))] : []),
      h('h3', {}, 'GRID CONTROLLER'),
      field('LAUNCHPAD', button('CONNECT', 'Use a Launchpad (or LinnStrument) as the panel', act.connectGrid), h('span', { class: 'small' }, act.gridStatus())),
      h('h3', {}, 'TROUBLE'), button('ALL NOTES OFF', 'Silence everything on the MIDI output', act.panic));
  };
  w.onOpen = w.draw;
  return w;
}

export interface ExportActions {
  wav(beats: number, stems: boolean): Promise<void>;
  midi(beats: number): void;
  cycle(): string;
  suggest(): number;
}

export function exportWindow(act: ExportActions): Win {
  const w = new Win('EXPORT', 'export');
  const beats = h('input', { type: 'number', class: 'picker num wide', min: 1, max: 20000, value: 128, 'aria-label': 'Beats' });
  const about = h('p', { class: 'small' });
  const say = h('p', { class: 'small', role: 'status' });
  const count = () => {
    const n = Math.max(1, Math.min(20000, Math.round(Number(beats.value) || 128)));
    beats.value = String(n);
    return n;
  };
  const run = async (stems: boolean) => {
    say.textContent = 'Playing it through...';
    for (const b of w.body.querySelectorAll('button')) b.disabled = true;
    try {
      await act.wav(count(), stems);
      say.textContent = 'Done.';
    } catch (e) {
      say.textContent = `That did not work: ${(e as Error).message}`;
    } finally {
      for (const b of w.body.querySelectorAll('button')) b.disabled = false;
    }
  };
  w.onOpen = () => {
    about.textContent = act.cycle();
    beats.value = String(act.suggest());
    say.textContent = '';
  };
  w.body.append(about, h('div', { class: 'field' }, h('span', {}, 'BEATS FROM START'), beats),
    h('div', { class: 'keys' }, button('WAV', 'The mix, 16-bit stereo', () => void run(false)), button('WAV, EACH MUSE', 'A zip with the mix and each Muse alone', () => void run(true)), button('MIDI FILE', 'One track for each Muse', () => act.midi(count()))), say);
  return w;
}

export function helpWindow(): Win {
  const w = new Win('HOW IT WORKS', 'help');
  w.body.innerHTML = `
<p>Eight slides stand on forty rows. At the end of each row is a lamp, and a lamp is on or off. That is the whole machine.</p>
<h3>THE LAMPS</h3>
<p><b class="b">Blue lamps count.</b> C1 changes every beat, C2 every two, C4 and C8 slower again. C3 and C6 count in threes. C½ changes in the middle of a beat.</p>
<p><b class="g">Green lamps remember.</b> Each beat they all move down one row. B31 falls off the end, and something new goes in at B1.</p>
<h3>THE SLIDES</h3>
<p><b>THEME</b> (W X Y Z) decides what goes in at B1. If an even number of the four stand on lit rows, B1 lights. If odd, it stays dark. So the tune is made from its own past.</p>
<p><b>INTERVAL</b> (A B C D) turns lamps into a note. On a lit row A adds one step of the scale, B adds two, C adds four, D adds an octave.</p>
<h3>THREE THINGS TO TRY</h3>
<ol>
<li>Open the BOOKLET and load SCALE. Then move A, B or C down among the B rows and listen to the scale turn into a tune.</li>
<li>Leave INTERVAL alone and move one THEME slide by one row. The tune will change a few beats from now: watch it change on the glass, to the right of the line.</li>
<li>Press a green lamp while it plays. You have altered its memory, and it will not forget.</li>
</ol>
<h3 class="r">WHAT IS PRINTED IN RED</h3>
<p>Blue ink is the original instrument. Red ink is ours: slides E P Q R S, eight more rows, and the second cabinet. CLASSIC MODE puts all of it away.</p>
<p>C5, C7, C16 and C32 count in other sizes. N1, N5, N9 and N16 are lamps of the Muse before this one (Muse 1 listens to Muse 4). Click a slide's letter to lock it, and MUTATE, SHUFFLE and DRIFT will leave it alone. RECORD remembers every move you make, and the panel then plays itself.</p>
<h3>KEYS</h3>
<table class="keysheet"><tbody>
<tr><th>Space</th><td>AUTO / HOLD</td><th>.</th><td>STEP</td></tr>
<tr><th>S</th><td>START</td><th>Esc</th><td>OFF</td></tr>
<tr><th>1 to 4</th><td>choose a Muse</td><th>M, N</th><td>MUTATE, SHUFFLE</td></tr>
<tr><th>Arrows</th><td>move the slide you last touched</td><th>Ctrl/⌘ Z</th><td>undo (with Shift, redo)</td></tr>
</tbody></table>
<h3>THE ORIGINAL</h3>
<p>The Muse was designed by Edward Fredkin and Marvin Minsky and sold by Triadex in the early 1970s. This is an independent homage, not connected with them. Every sequence printed in the Muse's manuals plays here exactly. What is known, what is guessed and what is new is written down in <a href="https://github.com/clickysteve/triadex-tra/tree/main/docs" target="_blank" rel="noreferrer">the documentation</a>.</p>`;
  return w;
}
