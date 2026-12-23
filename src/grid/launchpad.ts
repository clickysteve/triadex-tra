/**
 * The panel on a grid controller, through Slop Factory Core's grid-controller. A Muse is already
 * a grid: eight slides across, rows down. The pads show eight rows at a time.
 *
 *   pads        a column is a slide, a row is a row; press to put the slide there
 *   right side  the lamps of the eight rows showing; press a B lamp to flip it
 *   up, down    eight rows at a time
 *   left, right the Muse on the panel
 *   session     START        drums  HOLD / AUTO
 *   keys        MUTATE       user   the panel's other slides (E P Q R S)
 *
 * Pure layout: `paint` and `press` know no MIDI and are tested without a device.
 */
import { B1, CLASSIC_ROWS, CLASSIC_SLIDES, light, ROWS, SLIDES, type MuseState } from '../muse';

export interface GridView {
  /** first row showing */
  top: number;
  /** showing E P Q R S instead of A..Z */
  touch: boolean;
}

export interface GridModel {
  live: readonly number[];
  state: MuseState;
  neighbour: number;
  part: number;
  classic: boolean;
  running: boolean;
}

export type GridAction =
  | { do: 'slide'; slide: number; row: number }
  | { do: 'poke'; bit: number }
  | { do: 'part'; by: number }
  | { do: 'start' | 'hold' | 'mutate' }
  | { do: 'view'; view: GridView };

const PART = ['#fff4c0', '#ff6aa0', '#50b8ff', '#80ff60'];
const lampColour = (row: number, on: boolean): string => (row < B1 ? (on ? '#3098ff' : '#001028') : row < CLASSIC_ROWS ? (on ? '#20ff30' : '#001802') : on ? '#ff4080' : '#200008');

export interface GridPicture {
  /** pads[y][x] */
  pads: string[][];
  controls: Record<string, string>;
}

const rowsOf = (m: GridModel) => (m.classic ? CLASSIC_ROWS : ROWS);

export function paint(m: GridModel, v: GridView): GridPicture {
  const lit = (row: number) => light(row, m.state, m.neighbour) === 1;
  const pads = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => {
    const row = v.top + y;
    const s = v.touch ? CLASSIC_SLIDES + x : x;
    if (s >= SLIDES) return '#000000';
    if (m.live[s] === row) return lit(row) ? '#ffffff' : v.touch ? '#c02060' : x < 4 ? '#ff7000' : '#7030ff';
    return lit(row) ? (row < B1 ? '#041830' : row < CLASSIC_ROWS ? '#042808' : '#280410') : '#000000';
  }));
  const controls: Record<string, string> = {
    up: v.top > 0 ? '#606060' : '#000000', down: v.top + 8 < rowsOf(m) ? '#606060' : '#000000',
    left: m.classic ? '#000000' : PART[m.part]!, right: m.classic ? '#000000' : PART[m.part]!,
    session: '#20ff30', drums: m.running ? '#ffb000' : '#301800', keys: '#ff4080', user: m.classic ? '#000000' : v.touch ? '#ff4080' : '#200008',
  };
  for (let y = 0; y < 8; y++) controls[`scene-${y + 1}`] = lampColour(v.top + y, lit(v.top + y));
  return { pads, controls };
}

export function press(at: { x: number; y: number } | string, m: GridModel, v: GridView): GridAction | null {
  if (typeof at !== 'string') {
    const slide = v.touch ? CLASSIC_SLIDES + at.x : at.x;
    return slide < SLIDES && at.y < 8 && at.x < 8 ? { do: 'slide', slide, row: v.top + at.y } : null;
  }
  const scene = /^scene-([1-8])$/.exec(at);
  if (scene) {
    const bit = v.top + Number(scene[1]) - 1 - B1;
    return !m.classic && bit >= 0 && bit < CLASSIC_ROWS - B1 ? { do: 'poke', bit } : null;
  }
  switch (at) {
    case 'up': return v.top > 0 ? { do: 'view', view: { ...v, top: v.top - 8 } } : null;
    case 'down': return v.top + 8 < rowsOf(m) ? { do: 'view', view: { ...v, top: v.top + 8 } } : null;
    case 'left': return m.classic ? null : { do: 'part', by: -1 };
    case 'right': return m.classic ? null : { do: 'part', by: 1 };
    case 'session': return { do: 'start' };
    case 'drums': return { do: 'hold' };
    case 'keys': return { do: 'mutate' };
    case 'user': return m.classic ? null : { do: 'view', view: { ...v, touch: !v.touch } };
    default: return null;
  }
}
