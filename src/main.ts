import './ui/style.css';
import { createZip, encodeWav16, fileName } from '@slopfactory/core/export';
import { GRID_DEVICES, GridController, requestGridMidiAccess } from '@slopfactory/core/grid-controller';
import { CLASSIC_ROWS, findCycle, POKE, ROWS, SLIDE_NAMES, type Move } from './muse';
import { canon, harmony, mutate, shuffle, withPart } from './app/compose';
import { heard, MAX_TAKE, pieceFromFile, pieceToFile, pieceToLink, PLAYERS, type Part, type Piece } from './app/piece';
import { Player, ticker, type Frame, type Sink } from './app/player';
import { library, loadPrefs, openingPiece, savePrefs, Store } from './app/store';
import { Rack } from './audio/rack';
import { render } from './audio/render';
import { MidiNotes, type CcSource } from './midi/notes';
import { MidiPorts } from './midi/ports';
import { pieceToMidi } from './midi/smf';
import { paint, press, type GridModel, type GridView } from './grid/launchpad';
import { Chorus } from './ui/chorus';
import { button, h } from './ui/dom';
import { Face } from './ui/face';
import { Glass } from './ui/glass';
import { noteName } from './ui/names';
import { bookletWindow, exportWindow, helpWindow, midiWindow } from './ui/panels';
import { saveFile, toast, type Win } from './ui/windows';

const opening = openingPiece(location.hash);
const prefs = loadPrefs();
if (opening.classic !== null) prefs.classic = opening.classic;
if (opening.shared) history.replaceState(null, '', location.pathname + location.search);

const store = new Store(opening.piece);
let selected = 0;
let recording: Move[] | null = null;
const playing = () => heard(store.piece, prefs.classic);
/** What is on the panel: the piece, or in Classic Mode the part of it the original could play. */
let current = playing();

// ---- sound ----

let ctx: AudioContext | null = null;
let rack: Rack | null = null;
let offset = -Infinity;

async function wakeAudio(): Promise<void> {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    rack = await Rack.create(ctx);
    rack.output.connect(ctx.destination);
    rack.set(current);
  }
  if (ctx.state !== 'running') {
    offset = -Infinity;
    // A browser that will not start audio must not stop the machine from running silently.
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
  }
}

/** performance.now() milliseconds → audio time. The audio clock ticks in blocks, so trust its furthest reading. */
function audioTime(ms: number): number {
  const seen = ctx!.currentTime - performance.now() / 1000;
  offset = Math.max(offset - 0.00002, seen);
  return Math.max(ctx!.currentTime, ms / 1000 + offset + 0.01);
}

const soundSink: Sink = {
  play: (e, ms, unitMs) => {
    if (rack && ctx?.state === 'running') rack.play(e, audioTime(ms), unitMs / 1000);
  },
  silence: () => rack?.silence(),
};

// ---- MIDI ----

const ports = new MidiPorts();
const toOut = (data: number[], time: number) => prefs.output && ports.send(prefs.output, data, time);
const midiSettings = () => ({ channels: prefs.channels, bend: prefs.bend, cc: prefs.cc as { source: CcSource; number: number }[] });
const notes = new MidiNotes(toOut, midiSettings());
const midiSink: Sink = {
  play: (e, ms, unitMs) => notes.play(e, ms, unitMs),
  tick: (t, ms) => {
    if (current.parts[t.player]!.on) notes.control(t.player, t, ms);
  },
  silence: (ms) => notes.allOff(ms),
  clock: (status, ms) => prefs.clockOut && toOut([status], ms),
};

const player = new Player(current, [soundSink, midiSink]);
player.perQuarter = prefs.perQuarter;
const tick = ticker(() => player.wake());

// ---- what every control does ----

function refresh(): void {
  current = playing();
  player.setPiece(current);
  rack?.set(current);
  if (prefs.classic) selected = 0;
  document.body.classList.toggle('classic', prefs.classic);
  // While Classic Mode hides the extra Muses, its one Muse sounds even if you had switched it off.
  face.show(current, selected, prefs.classic, player.status, player.external);
  chorus.show(current, selected, recording !== null);
  undo.disabled = !store.canUndo;
  redo.disabled = !store.canRedo;
  classic.setAttribute('aria-pressed', String(prefs.classic));
  mute.setAttribute('aria-pressed', String(!prefs.sound));
  title.textContent = current.name;
  cycleText = '';
  stale = true;
  if (player.running !== 'auto') showNow();
}

/** With the clock stopped the panel still answers: show the state of things as they stand. */
function showNow(): void {
  const e = player.performer.ensemble;
  shown = { ms: 0, unit: e.unit, states: [...e.states], live: e.live.map((l) => [...l]), ticks: [], events: [] };
  face.frame(shown, selected, current);
  paintGrid();
}

function setPart(i: number, patch: Partial<Part>, tag: string): void {
  const k = i < 0 ? selected : i;
  store.set(withPart(store.piece, k, { ...store.piece.parts[k]!, ...patch }), `part${k}${tag}`);
}

function moveSlide(slide: number, row: number): void {
  if (recording) {
    if (recording.length < MAX_TAKE) recording.push({ unit: player.unit, player: selected, slide, row });
    player.performer.ensemble.move(selected, slide, row);
    stale = true;
    if (player.running !== 'auto') showNow();
    return;
  }
  const part = store.piece.parts[selected]!;
  const slides = part.slides.map((r, i) => (i === slide ? row : r));
  // A slide that DRIFT or the take has moved can be put back exactly where it started.
  if (part.slides[slide] === row) {
    player.performer.ensemble.move(selected, slide, row);
    if (player.running !== 'auto') showNow();
  } else setPart(selected, { slides }, `slide${slide}`);
}

function poke(part: number, bit: number): void {
  if (prefs.classic) return;
  if (part !== selected) select(part);
  if (recording && recording.length < MAX_TAKE) recording.push({ unit: player.unit, player: part, slide: POKE, row: bit });
  player.performer.ensemble.poke(part, bit);
  stale = true;
  if (player.running !== 'auto') showNow();
}

function select(i: number): void {
  if (prefs.classic) return;
  selected = (i + PLAYERS) % PLAYERS;
  refresh();
  if (shown) face.frame(shown, selected, current);
  paintGrid();
}

function status(): void {
  told = false;
  tick(player.running === 'auto');
  face.show(current, selected, prefs.classic, player.status, player.external);
  chorus.invite.hidden = player.running !== 'off';
  go.textContent = player.running === 'off' ? 'START' : 'OFF';
  if (player.running !== 'auto') showNow();
  paintGrid();
}

async function power(to: 'off' | 'on' | 'start'): Promise<void> {
  if (to === 'off') {
    if (recording) stopRecording();
    player.off();
    glass.clear();
    face.dark();
    stale = true;
    status();
    return;
  }
  if (to === 'on' && player.running !== 'off') return;
  if (prefs.sound) await wakeAudio();
  if (player.external) await ports.open();
  glass.clear();
  if (recording) recording = [];
  player.start();
  stale = true;
  status();
}

async function run(to: 'auto' | 'hold' | 'step'): Promise<void> {
  if (to === 'hold') player.hold();
  else {
    if (prefs.sound) await wakeAudio();
    if (to === 'step') player.step();
    else player.auto();
  }
  stale = true;
  status();
}

function load(p: Piece): void {
  store.set({ ...p });
  selected = 0;
  refresh();
  void power('start');
}

function edit(f: (p: Part) => Part): void {
  store.set(withPart(store.piece, selected, f(store.piece.parts[selected]!)));
}

const fresh = () => 1 + Math.floor(Math.random() * 0x7ffffffe);
const doMutate = () => edit((p) => mutate(p, fresh()));
const doShuffle = () => edit((p) => shuffle(p, fresh()));

function company(make: (from: Part, into: Part) => Part): void {
  const next = (selected + 1) % PLAYERS;
  store.set(withPart(store.piece, next, make(store.piece.parts[selected]!, store.piece.parts[next]!)));
  // It must start with its partner, or it would never fall into step.
  if (player.running !== 'off') void power('start');
  toast(`Muse ${next + 1} joins in.`);
}

function stopRecording(): void {
  const take = recording ?? [];
  recording = null;
  store.patch({ take }, 'take');
  toast(take.length ? `Recorded ${take.length} move${take.length === 1 ? '' : 's'}. START plays them.` : 'Nothing was moved, so nothing was recorded.');
}

const face = new Face({
  slide: moveSlide,
  lock: (s) => {
    if (prefs.classic) return;
    const { locks } = store.piece.parts[selected]!;
    setPart(selected, { locks: locks.map((l, i) => (i === s ? !l : l)) }, 'lock');
  },
  select, poke,
  conductor: (key, value) => store.patch({ [key]: value }),
  power: (to) => void power(to),
  run: (to) => void run(to),
  rest: () => setPart(selected, { rest: !store.piece.parts[selected]!.rest }, 'rest'),
  external: () => void (async () => {
    const on = !player.external;
    if (on && (await ports.open()) !== 'open') {
      toast(ports.state === 'unsupported' ? 'This browser has no Web MIDI, so there is no clock to follow.' : 'The browser refused access to MIDI.');
      return;
    }
    player.setExternal(on);
    status();
  })(),
  tuned: () => store.patch({ tuned: !store.piece.tuned }),
});

const glass = new Glass();
const chorus = new Chorus({
  part: setPart,
  select,
  piece: (patch, tag) => store.patch(patch, tag),
  mutate: doMutate,
  shuffle: doShuffle,
  canon: () => company((a, b) => canon(a, b)),
  harmony: () => company(harmony),
  keep: () => {
    const live = player.performer.ensemble.live;
    store.set({ ...store.piece, parts: store.piece.parts.map((p, i) => ({ ...p, slides: [...live[i]!] })) });
    toast('These places are yours now.');
  },
  keepRegister: () => {
    setPart(selected, { start: player.performer.ensemble.states[selected]!.register }, 'start');
    toast('START will begin from these bits.');
  },
  clearRegister: () => {
    setPart(selected, { start: 0 }, 'start');
    toast('START will begin from an empty register.');
  },
  record: () => {
    if (recording) {
      stopRecording();
      return;
    }
    store.patch({ take: [] }, 'take');
    recording = [];
    refresh();
    void power('start');
  },
  clearTake: () => store.patch({ take: [] }, 'take'),
  start: () => void power('start'),
}, glass);

// ---- windows and the menu bar ----

const booklet = bookletWindow({
  load,
  name: () => store.piece.name,
  saved: library.list,
  remove: library.remove,
  saveHere: (name) => {
    const n = name.trim().toUpperCase() || 'UNTITLED';
    store.patch({ name: n });
    toast(library.save(store.piece) ? `Saved ${n} in this browser.` : 'This browser would not store it. Save to a file instead.');
  },
  saveFile: () => saveFile(fileName([store.piece.name], 'json'), pieceToFile(store.piece), 'application/json'),
  openFile: (f) => void f.text().then((t) => load(pieceFromFile(t))).catch((e: Error) => toast(e.message)),
  link: () => {
    const url = location.origin + location.pathname + pieceToLink(store.piece, prefs.classic);
    navigator.clipboard.writeText(url).then(() => toast('Link copied.')).catch(() => {
      history.replaceState(null, '', url);
      toast('The link is in the address bar.');
    });
  },
});

const targets = [
  ...(['volume', 'tempo', 'pitch', 'fine', 'drift', 'drive', 'tone', 'echo', 'spring'] as const).map((k) => ({ value: k, name: k === 'fine' ? 'FINE PITCH' : k.toUpperCase() })),
  ...SLIDE_NAMES.map((n, i) => ({ value: `slide${i}`, name: `SLIDE ${n}` })),
];
let learning: string | null = null;

function controlled(target: string, value: number): void {
  const s = /^slide(\d+)$/.exec(target);
  if (!s) store.patch({ [target]: (value / 127) * 8 }, target);
  else if (!prefs.classic || Number(s[1]) < 8) moveSlide(Number(s[1]), Math.round((value / 127) * ((prefs.classic ? CLASSIC_ROWS : ROWS) - 1)));
}

ports.onMessage = (_port, data, time) => {
  const s = data[0]!;
  if (s >= 0xf8 || s === 0xf2) {
    const was = player.status;
    if (s === 0xfa && player.external) glass.clear();
    player.receive(s, time);
    if (player.status !== was) status();
    return;
  }
  if ((s & 0xf0) !== 0xb0) return;
  const key = `${(s & 15) + 1}.${data[1]}`;
  if (learning) {
    prefs.learned[key] = learning;
    learning = null;
    savePrefs(prefs);
    midi.draw();
  }
  const t = prefs.learned[key];
  if (t) controlled(t, data[2]!);
};

const midi = midiWindow(prefs, ports, {
  open: () => void ports.open(),
  changed: () => {
    notes.allOff(performance.now());
    notes.settings = midiSettings();
    player.perQuarter = prefs.perQuarter;
    savePrefs(prefs);
    midi.draw();
  },
  targets,
  learning: () => learning,
  learn: (t) => {
    learning = learning ? null : t;
    void ports.open().then(() => midi.draw());
  },
  connectGrid: () => void connectGrid(),
  gridStatus: () => gridSays,
  panic: () => notes.panic(performance.now()),
});
ports.onChange(() => midi.open && midi.draw());

const exporter = exportWindow({
  cycle: () => describeCycle(),
  suggest: () => {
    const c = cycles();
    const n = c.every((x) => x !== null) && c.length ? Math.max(...c.map((x) => x!.leadIn + x!.period)) : 128;
    return Math.min(1024, Math.max(16, n));
  },
  midi: (beats) => saveFile(fileName([current.name], 'mid'), pieceToMidi(current, beats, prefs.perQuarter, prefs.channels) as BlobPart, 'audio/midi'),
  wav: async (beats, stems) => {
    const wav = async (only: number | null) => encodeWav16(await render(current, { beats, only }), 44100);
    if (!stems) return saveFile(fileName([current.name], 'wav'), (await wav(null)) as BlobPart, 'audio/wav');
    const files = [{ name: fileName([current.name, 'mix'], 'wav'), data: await wav(null) }];
    for (const [i, p] of current.parts.entries()) if (p.on) files.push({ name: fileName([current.name, `muse ${i + 1}`], 'wav'), data: await wav(i) });
    saveFile(fileName([current.name], 'zip'), createZip(files) as BlobPart, 'application/zip');
  },
});

// ---- how long before it repeats ----

let cycleText = '';
function cycles() {
  if (current.drift > 0 || current.take.length) return [null];
  return current.parts.filter((p) => p.on).map((p) => findCycle(p, 70_000));
}
function describeCycle(): string {
  if (current.drift > 0) return 'Drifting: no two minutes alike, but the same seed drifts the same way.';
  if (current.take.length) return `Plays back ${current.take.length} recorded move${current.take.length === 1 ? '' : 's'}, then goes on from there.`;
  const c = cycles();
  if (!c.length) return 'Every Muse is switched off.';
  const one = (x: (typeof c)[number]) => (x ? `${x.period.toLocaleString('en')} beat${x.period === 1 ? '' : 's'}` : 'a very long time');
  return c.length === 1 ? `Repeats after ${one(c[0]!)}.` : `The Muses repeat after ${c.map(one).join(', ')}.`;
}

const help = helpWindow();
const windows: Win[] = [booklet, midi, exporter, help];
const opener = (name: string, w: Win) => button(name, name, () => {
  const was = w.open;
  // On a small screen there is room for one.
  if (innerWidth < 900) for (const x of windows) if (x.open) x.close();
  if (!was) w.show();
  else w.close();
}, 'menu');
const undo = button('UNDO', 'Undo (Ctrl or ⌘ Z)', () => store.undo(), 'menu');
const redo = button('REDO', 'Redo (Ctrl or ⌘ Shift Z)', () => store.redo(), 'menu');
const mute = button('MUTE', 'Mute the built-in sound (MIDI goes on)', () => {
  prefs.sound = !prefs.sound;
  savePrefs(prefs);
  if (prefs.sound) void wakeAudio();
  else void ctx?.suspend();
  refresh();
}, 'menu');
const classic = button('CLASSIC MODE', 'The original instrument and nothing else: one Muse, eight slides, forty rows', () => {
  if (recording) stopRecording();
  prefs.classic = !prefs.classic;
  savePrefs(prefs);
  selected = 0;
  refresh();
  fit();
  if (player.running !== 'off') void power('start');
}, 'menu classic-key');
const go = button('START', 'Start, or switch off', () => void power(player.running === 'off' ? 'start' : 'off'), 'menu go');
const title = h('span', { class: 'piece' });
const saying = h('span', { class: 'saying' });

const app = h('div', { id: 'app' },
  h('header', { class: 'menubar' }, h('h1', {}, 'TRIADEX-TRA'), go, opener('BOOKLET', booklet), opener('MIDI', midi), opener('EXPORT', exporter), opener('HOW IT WORKS', help), undo, redo, mute, title, saying, classic),
  h('main', { class: 'desk' }, h('div', { class: 'units' }, face.el, chorus.el)));
document.body.prepend(app);

// ---- grid controller ----

let grid: GridController | null = null;
let gridSays = 'Not connected.';
let gridView: GridView = { top: 0, touch: false };
let gridTop = -1;

function gridModel(): GridModel | null {
  if (!shown) return null;
  return { live: shown.live[selected]!, state: shown.states[selected]!, neighbour: shown.states[(selected + PLAYERS - 1) % PLAYERS]!.register, part: selected, classic: prefs.classic, running: player.running === 'auto' };
}

function paintGrid(): void {
  const m = grid?.device && gridModel();
  if (!m || !grid) return;
  if (m.classic) gridView = { top: Math.min(gridView.top, CLASSIC_ROWS - 8), touch: false };
  const p = paint(m, gridView);
  grid.setGrid(p.pads);
  const known = new Set(grid.device!.controls.map((c) => c.id));
  for (const [id, c] of Object.entries(p.controls)) if (known.has(id)) grid.setControl(id, c);
  if (gridTop !== gridView.top) document.body.style.setProperty('--grid-top', String((gridTop = gridView.top)));
}

async function connectGrid(): Promise<void> {
  if (grid) {
    grid.close();
    grid = null;
    gridSays = 'Not connected.';
    document.body.classList.remove('gridded');
    midi.draw();
    return;
  }
  try {
    const access = await requestGridMidiAccess();
    grid = new GridController({ access, devices: GRID_DEVICES });
    grid.onStatus((s) => {
      gridSays = s.error ?? (s.device ? `${s.device.name} connected. Press CONNECT again to let it go.` : 'Looking for one. Plug it in now.');
      document.body.classList.toggle('gridded', s.device !== null);
      if (s.device) {
        showNow();
        paintGrid();
      }
      midi.draw();
    });
    grid.onEvent((e) => {
      if ((e.type !== 'pad' && e.type !== 'control') || !e.down) return;
      const m = gridModel();
      const a = m && press(e.type === 'pad' ? { x: e.x, y: e.y } : e.id, m, gridView);
      if (!a) return;
      if (a.do === 'slide') moveSlide(a.slide, a.row);
      else if (a.do === 'poke') poke(selected, a.bit);
      else if (a.do === 'part') select(selected + a.by);
      else if (a.do === 'view') gridView = a.view;
      else if (a.do === 'start') void power('start');
      else if (a.do === 'hold') void run(player.running === 'auto' ? 'hold' : 'auto');
      else doMutate();
      paintGrid();
    });
    grid.start();
  } catch (e) {
    gridSays = (e as Error).message;
  }
  midi.draw();
}

// ---- drawing ----

let shown: Frame | null = null;
let stale = true;
let told = false;
let statusSeen = '';

function draw(): void {
  requestAnimationFrame(draw);
  const now = performance.now();
  // Lamps light when the note is heard, not when it is sent.
  const heardAt = now - (ctx ? Math.min(0.25, ctx.outputLatency || 0) * 1000 : 0);
  const due = player.due(heardAt);
  for (const f of due) {
    shown = f;
    face.frame(f, selected, current);
    if (f.ticks.length) glass.played(f.unit - 1, f.ms, f.events);
  }
  const last = due.at(-1);
  if (last) paintGrid();
  if (stale || last?.ticks.length) {
    glass.predict(player.performer);
    stale = false;
  }
  if (shown && !prefs.classic) {
    const say = shown.ticks;
    if (say.length) glass.lamps(say.filter((t) => current.parts[t.player]!.on && !t.skip).map((t) => t.value));
    glass.draw(heardAt, player.beatMs, player.running === 'auto', current, player.running !== 'off');
  }
  if (player.status !== statusSeen) {
    statusSeen = player.status;
    status();
  }
  if (last?.ticks.length || !cycleText || !told) say();
}

function say(): void {
  told = true;
  cycleText ||= describeCycle();
  chorus.tell(cycleText);
  const s = shown?.states[selected];
  if (player.running === 'off' || !s) saying.textContent = 'OFF';
  else if (player.status === 'waiting') saying.textContent = 'WAITING FOR A MIDI CLOCK';
  else {
    const p = player.performer.pitchOf({ ...player.performer.ensemble.read(selected) });
    saying.textContent = `${recording ? 'RECORDING  ' : ''}BEAT ${s.beat + 1}  ${p ? noteName(Math.round(p.note)) : 'REST'}`;
  }
}

/** Fit the cabinets to the window: whole if it can be done legibly, else to its width. */
function fit(): void {
  const units = document.querySelector<HTMLElement>('.units')!;
  units.style.zoom = '1';
  const desk = document.querySelector<HTMLElement>('.desk')!;
  const narrow = innerWidth < 900;
  document.body.classList.toggle('narrow', narrow);
  const pad = narrow ? 0 : 28;
  const across = (innerWidth - pad) / units.offsetWidth;
  const down = (innerHeight - desk.offsetTop - pad) / units.offsetHeight;
  units.style.zoom = String(narrow ? across : Math.min(across, Math.max(down, 0.82), 2));
}
addEventListener('resize', fit);

addEventListener('keydown', (e) => {
  const at = e.target as HTMLElement;
  if (at.closest?.('input, select, textarea')) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 'z') {
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ((key === ' ' || key === 'enter') && at.closest?.('button, a')) return;
  if (key === ' ') void run(player.running === 'auto' ? 'hold' : 'auto');
  else if (key === '.') void run('step');
  else if (key === 's') void power('start');
  else if (key === 'escape') void power('off');
  else if (/^[1-4]$/.test(key)) select(Number(key) - 1);
  else if (key === 'm') doMutate();
  else if (key === 'n') doShuffle();
  else return;
  e.preventDefault();
});
addEventListener('pagehide', () => notes.allOff(performance.now()));

store.onChange(refresh);
refresh();
showNow();
void document.fonts.ready.then(fit);
fit();
draw();
