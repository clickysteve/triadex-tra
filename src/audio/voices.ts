/**
 * The voices. Each Muse has one Voice: a single, monophonic signal path that keeps running, as
 * the original's oscillator did, and is told what to do at exact times. Built only from standard
 * Web Audio nodes, so it plays live and renders offline identically.
 *
 * MUSE is the original: a bare square wave that starts, changes pitch and stops with no
 * envelope. COLOUR (slide R) narrows it to a quarter pulse. The others are TRIADEX-TRA's.
 */
import type { VoiceId } from '../app/piece';

type Wave = 'square' | 'pulse' | 'saw' | 'sine' | 'triangle' | 'organ' | 'reed';

export interface VoiceSpec {
  id: VoiceId;
  name: string;
  about: string;
  /** plain, and with COLOUR */
  waves: [Wave, Wave];
  /** low-pass cutoff in Hz for a note, plain and with COLOUR */
  cutoff: (hz: number, colour: boolean) => number;
  /** the cutoff starts this many times higher and falls over `sweep` seconds */
  bite: number;
  sweep: number;
  attack: number;
  /** seconds for a struck note to fall by 60 dB; 0 = it sustains */
  ring: number;
  release: number;
  /** frequency modulation: modulator ratio, depth (as a multiple of the ratio's frequency) and fall time */
  fm?: { ratio: number; depth: number; fall: number };
  gain: number;
}

export const VOICES: readonly VoiceSpec[] = [
  { id: 'muse', name: 'MUSE', about: 'The original square wave. No envelope at all.', waves: ['square', 'pulse'], cutoff: () => 14000, bite: 1, sweep: 0, attack: 0.001, ring: 0, release: 0.002, gain: 0.32 },
  { id: 'organ', name: 'ORGAN', about: 'Four divide-down octaves, softened.', waves: ['organ', 'square'], cutoff: (hz, c) => Math.min(9000, 500 + hz * (c ? 9 : 4)), bite: 1, sweep: 0, attack: 0.02, ring: 0, release: 0.09, gain: 0.4 },
  { id: 'reed', name: 'REED', about: 'Hollow and nasal, with a slow lip.', waves: ['reed', 'saw'], cutoff: (hz, c) => (c ? 3400 : 1500) + hz * 1.5, bite: 1.6, sweep: 0.12, attack: 0.035, ring: 0, release: 0.08, gain: 0.42 },
  { id: 'pluck', name: 'PLUCK', about: 'A struck string that darkens as it dies.', waves: ['saw', 'pulse'], cutoff: (hz, c) => Math.min(9000, hz * (c ? 3.4 : 1.6) + 160), bite: 6, sweep: 0.16, attack: 0.002, ring: 1.7, release: 0.12, gain: 0.55 },
  { id: 'bell', name: 'BELL', about: 'Two tones, one shaking the other.', waves: ['sine', 'sine'], cutoff: () => 12000, bite: 1, sweep: 0, attack: 0.002, ring: 3.2, release: 0.7, fm: { ratio: 3.503, depth: 1.5, fall: 0.5 }, gain: 0.42 },
  { id: 'glass', name: 'GLASS', about: 'A rubbed rim: nearly nothing but the note.', waves: ['triangle', 'organ'], cutoff: (hz, c) => 600 + hz * (c ? 6 : 3), bite: 1, sweep: 0, attack: 0.05, ring: 5, release: 0.45, fm: { ratio: 2, depth: 0.35, fall: 0.25 }, gain: 0.55 },
];

export const voiceById = (id: VoiceId): VoiceSpec => VOICES.find((v) => v.id === id) ?? VOICES[0]!;

/** Sine amplitudes of each harmonic. */
function partials(kind: Wave): number[] {
  const n = 64;
  return Array.from({ length: n + 1 }, (_, k) => {
    if (k === 0) return 0;
    if (kind === 'pulse') return (4 / (k * Math.PI)) * Math.sin((k * Math.PI) / 4);
    if (kind === 'organ') return ([1, 2, 4, 8].includes(k) ? [1, 0.7, 0.45, 0.25][Math.log2(k)]! : 0) + (k % 2 ? 0.25 / k : 0);
    if (kind === 'reed') return (k % 2 ? 1 : 0.28) / k ** 0.9 * (k > 18 ? 0.3 : 1);
    return 0;
  });
}

const waveCache = new WeakMap<BaseAudioContext, Map<Wave, PeriodicWave>>();

function setWave(ctx: BaseAudioContext, osc: OscillatorNode, kind: Wave): void {
  if (kind === 'square' || kind === 'sine' || kind === 'triangle') osc.type = kind;
  else if (kind === 'saw') osc.type = 'sawtooth';
  else {
    let m = waveCache.get(ctx);
    if (!m) waveCache.set(ctx, (m = new Map()));
    let w = m.get(kind);
    if (!w) {
      const p = partials(kind);
      // A pulse is made of cosines (its harmonics must line up); the others sound the same as sines.
      const zero = new Float32Array(p.length);
      const amp = new Float32Array(p);
      m.set(kind, (w = kind === 'pulse' ? ctx.createPeriodicWave(amp, zero) : ctx.createPeriodicWave(zero, amp)));
    }
    osc.setPeriodicWave(w);
  }
}

export interface VoiceNote {
  hz: number;
  accent: boolean;
  colour: boolean;
  /** seconds to slide from the last pitch, 0 = jump */
  glide: number;
  /** carry on from the sounding note: change pitch, do not strike again */
  legato: boolean;
  /** time of the note-off, or null */
  until: number | null;
}

/** One voice sound, wired and running. Changing the sound builds a new one. */
export class Voice {
  readonly spec: VoiceSpec;
  private oscs: OscillatorNode[] = [];
  private shades: GainNode[] = [];
  private mod: OscillatorNode | null = null;
  private modDepth: GainNode | null = null;
  private filter: BiquadFilterNode;
  private amp: GainNode;
  private last = 0;

  constructor(private ctx: BaseAudioContext, out: AudioNode, id: VoiceId) {
    const v = (this.spec = voiceById(id));
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 0.6;
    this.amp = ctx.createGain();
    this.amp.gain.value = 0;
    this.filter.connect(this.amp).connect(out);
    if (v.fm) {
      this.mod = ctx.createOscillator();
      this.modDepth = ctx.createGain();
      this.modDepth.gain.value = 0;
      this.mod.connect(this.modDepth);
      this.mod.start();
    }
    v.waves.forEach((w, i) => {
      const osc = ctx.createOscillator();
      setWave(ctx, osc, w);
      const shade = ctx.createGain();
      shade.gain.value = i ? 0 : 1;
      this.modDepth?.connect(osc.frequency);
      osc.connect(shade).connect(this.filter);
      osc.start();
      this.oscs.push(osc);
      this.shades.push(shade);
    });
  }

  play(t: number, n: VoiceNote): void {
    const v = this.spec;
    const nyquist = this.ctx.sampleRate / 2;
    const pitch = (p: AudioParam, hz: number, from: number) => {
      p.cancelScheduledValues(t);
      if (n.glide > 0 && from > 0) {
        p.setValueAtTime(from, t);
        p.exponentialRampToValueAtTime(hz, t + n.glide);
      } else p.setValueAtTime(hz, t);
    };
    for (const o of this.oscs) pitch(o.frequency, n.hz, this.last);
    if (this.mod && v.fm) pitch(this.mod.frequency, n.hz * v.fm.ratio, this.last * v.fm.ratio);
    this.last = n.hz;
    this.shades[0]!.gain.setTargetAtTime(n.colour ? 0 : 1, t, 0.002);
    this.shades[1]!.gain.setTargetAtTime(n.colour ? 1 : 0, t, 0.002);

    const cutoff = Math.min(nyquist * 0.95, v.cutoff(n.hz, n.colour) * (n.accent ? 1.35 : 1));
    const cut = this.filter.frequency;
    cut.cancelScheduledValues(t);
    if (v.sweep > 0 && !n.legato) {
      cut.setValueAtTime(Math.min(nyquist * 0.95, cutoff * v.bite), t);
      cut.setTargetAtTime(cutoff, t, v.sweep / 2);
    } else cut.setTargetAtTime(cutoff, t, 0.004);

    const level = v.gain * (n.accent ? 1.5 : 1);
    const g = this.amp.gain;
    const strike = !n.legato || v.ring > 0;
    if (!strike) g.setTargetAtTime(level, t, 0.002);
    else {
      g.cancelScheduledValues(t);
      // Reach the level from wherever the last note left it; no click, no guess at its value.
      g.setTargetAtTime(level, t, v.attack / 3);
      if (v.ring > 0) g.setTargetAtTime(0, t + v.attack * 1.5, v.ring / 6.9);
    }
    if (v.fm && this.modDepth && strike) {
      const depth = n.hz * v.fm.depth * (n.colour ? 1.8 : 1) * (n.accent ? 1.4 : 1);
      const d = this.modDepth.gain;
      d.cancelScheduledValues(t);
      d.setTargetAtTime(depth, t, 0.001);
      d.setTargetAtTime(depth * 0.12, t + 0.006, v.fm.fall / 2);
    }
    if (n.until !== null) this.release(n.until);
  }

  release(t: number): void {
    this.amp.gain.setTargetAtTime(0, t, this.spec.release / 5);
  }

  /** Forget everything planned after `t` and fall silent. */
  silence(t: number): void {
    this.amp.gain.cancelScheduledValues(t);
    this.amp.gain.setTargetAtTime(0, t, 0.006);
  }

  dispose(t = 0): void {
    for (const o of [...this.oscs, ...(this.mod ? [this.mod] : [])]) {
      o.onended = () => o.disconnect();
      o.stop(t);
    }
    if (this.oscs[0]) this.oscs[0].addEventListener('ended', () => this.amp.disconnect());
  }
}
