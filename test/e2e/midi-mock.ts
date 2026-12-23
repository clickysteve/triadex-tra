/** A pretend Web MIDI, installed before the page's own scripts. */
export function mockMidi(): void {
  type Handler = (e: { data: Uint8Array; timeStamp: number }) => void;
  const w = window as unknown as Record<string, unknown>;
  const sent: { port: string; data: number[]; time: number }[] = [];
  const port = (id: string, name: string, type: string) => {
    const listeners: Handler[] = [];
    return {
      id, name, type, manufacturer: 'Test', state: 'connected', connection: 'open', onmidimessage: null as Handler | null,
      addEventListener: (_: string, f: Handler) => listeners.push(f), removeEventListener: () => {}, open: async () => {}, close: async () => {},
      send: (data: Iterable<number>, time?: number) => sent.push({ port: id, data: [...data], time: time ?? performance.now() }),
      fire(data: number[]) {
        const e = { data: new Uint8Array(data), timeStamp: performance.now() };
        this.onmidimessage?.(e);
        for (const l of listeners) l(e);
      },
    };
  };
  const inputs = new Map([['in', port('in', 'Synth', 'input')], ['lp-in', port('lp-in', 'LPMiniMK3 MIDI', 'input')]]);
  const outputs = new Map([['out', port('out', 'Synth', 'output')], ['lp-out', port('lp-out', 'LPMiniMK3 MIDI', 'output')]]);
  navigator.requestMIDIAccess = (async () => ({ inputs, outputs, sysexEnabled: true, onstatechange: null, addEventListener() {}, removeEventListener() {} })) as never;
  w.midiSent = sent;
  w.midiIn = (id: string, data: number[]) => inputs.get(id)!.fire(data);
}

/** Listens at the loudspeaker. */
export function tapAudio(): void {
  const connect = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode;
  AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
    if (a[0] instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      const tap = this.context.createAnalyser();
      tap.fftSize = 8192;
      connect.call(this, tap);
      (window as unknown as Record<string, unknown>).loudness = () => {
        const d = new Float32Array(tap.fftSize);
        tap.getFloatTimeDomainData(d);
        return Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length);
      };
    }
    return connect.apply(this, a);
  } as never;
}
