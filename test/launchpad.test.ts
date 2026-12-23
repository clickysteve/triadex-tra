import { describe, expect, it } from 'vitest';
import { paint, press, type GridModel } from '../src/grid/launchpad';
import { parseSlides, startState } from '../src/muse';

const model = (more: Partial<GridModel> = {}): GridModel => ({ live: [...parseSlides('B1 B2 OFF C1 OFF OFF OFF OFF'), 41, 0, 0, 0, 0], state: { ...startState({ start: 0b10 }), beat: 1 }, neighbour: 0, part: 1, classic: false, running: true, ...more });

describe('Launchpad layout', () => {
  it('shows slides where they stand, bright on a lit row', () => {
    const first = paint(model(), { top: 0, touch: false });
    expect(first.pads[3]![3]).toBe('#ffffff'); // D on C1, which is lit on beat 1
    expect(first.pads[0]![2]).toBe('#ff7000'); // C at OFF
    const next = paint(model(), { top: 8, touch: false });
    expect(next.pads[1]![0]).toBe('#ff7000'); // A on B1, dark
    expect(next.pads[2]![1]).toBe('#ffffff'); // B on B2, lit
    expect(next.controls['scene-3']).toBe('#20ff30');
    expect(paint(model(), { top: 40, touch: true }).pads[1]![0]).toBe('#c02060');
  });
  it('turns presses into moves', () => {
    const m = model();
    expect(press({ x: 2, y: 5 }, m, { top: 8, touch: false })).toEqual({ do: 'slide', slide: 2, row: 13 });
    expect(press({ x: 6, y: 5 }, m, { top: 8, touch: true })).toBeNull();
    expect(press('scene-2', m, { top: 8, touch: false })).toEqual({ do: 'poke', bit: 0 });
    expect(press('scene-1', m, { top: 0, touch: false })).toBeNull();
    expect(press('down', m, { top: 40, touch: false })).toBeNull();
    expect(press('down', model({ classic: true }), { top: 32, touch: false })).toBeNull();
    expect(press('scene-2', model({ classic: true }), { top: 8, touch: false })).toBeNull();
  });
  it('covers the whole panel in pages', () => {
    for (let top = 0; top < 48; top += 8) for (const touch of [false, true]) expect(paint(model(), { top, touch }).pads.flat()).toHaveLength(64);
  });
});
