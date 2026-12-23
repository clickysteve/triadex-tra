/** Offline rendering: the same Performer and Rack as live playback, in an OfflineAudioContext. */
import { Performer } from '../app/perform';
import { beatsPerMinute, secondsPerUnit, type Piece } from '../app/piece';
import { UNITS_PER_BEAT } from '../muse';
import { Rack } from './rack';

export interface RenderOptions {
  beats: number;
  sampleRate?: number;
  tail?: number;
  /** one Muse alone (a stem), or null for the mix */
  only?: number | null;
}

export async function render(piece: Piece, opts: RenderOptions): Promise<[Float32Array, Float32Array]> {
  const sampleRate = opts.sampleRate ?? 44100;
  const unit = secondsPerUnit(beatsPerMinute(piece.tempo));
  const units = opts.beats * UNITS_PER_BEAT;
  const tail = opts.tail ?? (piece.spring > 0 || piece.echo > 0 ? 3 : 1);
  const ctx = new OfflineAudioContext(2, Math.ceil((units * unit + tail) * sampleRate), sampleRate);
  const rack = await Rack.create(ctx, opts.only ?? null);
  rack.output.connect(ctx.destination);
  rack.set(piece);
  const performer = new Performer(piece);
  const holding = new Set<number>();
  // A few milliseconds in, so that the first attack is whole.
  const start = 0.005;
  let u = 0;
  const schedule = (until: number) => {
    for (; u < units && u * unit + start < until; u++) {
      for (const e of performer.next().events) {
        rack.play(e, start + u * unit, unit);
        if (e.type === 'on' && e.length === null) holding.add(e.part);
        else holding.delete(e.part);
      }
    }
    if (u >= units) {
      for (const part of holding) rack.play({ type: 'off', part, unit: u }, start + units * unit, unit);
      holding.clear();
    }
  };
  // In half-second portions, so that a long piece does not pile up a million automation events.
  const portion = 0.5;
  const total = units * unit;
  schedule(portion * 2);
  for (let t = portion; t < total; t += portion) {
    void ctx.suspend(t).then(() => {
      schedule(t + portion * 2);
      return ctx.resume();
    });
  }
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1)];
}
