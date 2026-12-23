/**
 * Everything between the voices and the loudspeaker, for a live or an offline context:
 *
 *   four Voices → Core's Mixer (level, pan, on/off, then DRIVE and TONE in Core's output chain)
 *               → ECHO and SPRING → volume → limiter
 */
import { Mixer } from '@slopfactory/core/audio';
import { CHAIN_VERSION, loadOutputChain, type ChainConfig } from '@slopfactory/core/engines';
import chainUrl from '@slopfactory/core/chain-worklet.js?url';
import { beatsPerMinute, loudness, PLAYERS, type Piece } from '../app/piece';
import type { PlayEvent } from '../app/perform';
import { Voice } from './voices';

const id = (part: number) => `muse${part + 1}`;

export function chainOf(p: Piece): ChainConfig {
  return {
    version: CHAIN_VERSION, bypass: false,
    stages: [
      { id: 's1', engine: 'goodbits.drive', enabled: p.drive > 0, params: { type: 'tube', amountPct: p.drive * 12.5 } },
      { id: 's2', engine: 'core.tone', enabled: p.tone < 8, params: { hz: Math.round((500 * 40 ** (p.tone / 8)) / 100) * 100 } },
    ],
  };
}

/** The echo falls on the beat: one and a half beats, halved or doubled until it is an echo. */
export function echoTime(bpm: number): number {
  let t = 90 / bpm;
  while (t > 0.75) t /= 2;
  while (t < 0.22) t *= 2;
  return t;
}

/** A spring tank: dispersed, fluttering repeats in noise. Deterministic, so exports repeat. */
function springImpulse(ctx: BaseAudioContext): AudioBuffer {
  const seconds = 2.2;
  const n = Math.floor(seconds * ctx.sampleRate);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = 0x2545f491 + ch * 977;
    const noise = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 2147483648 - 1;
    };
    let low = 0;
    let low2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate;
      const flutter = 0.55 + 0.45 * Math.sin(2 * Math.PI * (27 + ch * 1.7) * t - 9 * t * t) ** 2;
      low += 0.42 * (noise() - low);
      low2 += 0.03 * (low - low2);
      d[i] = (low - low2) * flutter * Math.exp(-t * 3.1) * Math.min(1, t / 0.012);
    }
  }
  return buf;
}

export class Rack {
  readonly mixer: Mixer;
  readonly analyser: AnalyserNode;
  private voices: (Voice | null)[] = Array<Voice | null>(PLAYERS).fill(null);
  private piece: Piece | null = null;
  private echoSend: GainNode;
  private echoDelay: DelayNode;
  private springSend: GainNode;
  private volume: GainNode;
  private only: number | null;

  /** `only` renders one Muse by itself, for stems. */
  constructor(readonly ctx: BaseAudioContext, chainAvailable: boolean, only: number | null = null) {
    this.only = only;
    this.mixer = new Mixer(ctx, {
      voices: Array.from({ length: PLAYERS }, (_, i) => id(i)), fxAvailable: false, chainAvailable, masterChain: { version: CHAIN_VERSION, bypass: false, stages: [] },
    });
    this.volume = ctx.createGain();
    this.volume.gain.value = 0;
    const out = this.mixer.output;
    out.connect(this.volume);

    this.echoSend = ctx.createGain();
    this.echoDelay = ctx.createDelay(1.5);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.42;
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 2600;
    out.connect(this.echoSend).connect(this.echoDelay).connect(dull).connect(this.volume);
    dull.connect(feedback).connect(this.echoDelay);

    this.springSend = ctx.createGain();
    const spring = ctx.createConvolver();
    spring.buffer = springImpulse(ctx);
    out.connect(this.springSend).connect(spring).connect(this.volume);
    this.echoSend.gain.value = this.springSend.gain.value = 0;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 4;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.volume.connect(limiter).connect(this.analyser);
  }

  static async create(ctx: BaseAudioContext, only: number | null = null): Promise<Rack> {
    return new Rack(ctx, await loadOutputChain(ctx, chainUrl).catch(() => false), only);
  }

  get output(): AudioNode {
    return this.analyser;
  }

  /** Bring every knob into line with the piece. Safe to call as often as you like. */
  set(p: Piece): void {
    const was = this.piece;
    this.piece = p;
    const t = this.ctx.currentTime;
    const to = (param: AudioParam, v: number) => (was ? param.setTargetAtTime(v, t, 0.02) : param.setValueAtTime(v, t));
    p.parts.forEach((part, i) => {
      this.mixer.setStrip(id(i), { gain: loudness(part.level) * 1.8, pan: part.pan / 4, mute: this.only !== null && this.only !== i });
      if (this.voices[i]?.spec.id !== part.voice) {
        this.voices[i]?.silence(t);
        this.voices[i]?.dispose(t + 0.05);
        this.voices[i] = new Voice(this.ctx, this.mixer.input(id(i)), part.voice);
      }
    });
    if (!was || was.drive !== p.drive || was.tone !== p.tone) this.mixer.setMasterChain(chainOf(p));
    to(this.echoSend.gain, p.echo <= 0 ? 0 : (p.echo / 8) ** 1.5 * 0.8);
    to(this.springSend.gain, p.spring <= 0 ? 0 : (p.spring / 8) ** 1.5 * 0.9);
    to(this.volume.gain, loudness(p.volume) * 1.6);
    if (!was || was.tempo !== p.tempo) this.setTempo(beatsPerMinute(p.tempo));
  }

  setTempo(bpm: number): void {
    this.echoDelay.delayTime.setTargetAtTime(echoTime(bpm), this.ctx.currentTime, this.piece ? 0.05 : 0.001);
  }

  /** Play one event at context time `t`; `unit` is seconds per unit just now. */
  play(e: PlayEvent, t: number, unit: number): void {
    const v = this.voices[e.part];
    if (!v) return;
    if (e.type === 'off') return v.release(t);
    v.play(t, {
      hz: e.hz, accent: e.accent, colour: e.colour, legato: e.legato, glide: e.glide ? Math.min(0.12, unit * 1.6) : 0,
      until: e.length === null ? null : t + e.length * unit,
    });
  }

  silence(): void {
    for (const v of this.voices) v?.silence(this.ctx.currentTime);
  }
}
