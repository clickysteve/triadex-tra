/**
 * Web MIDI ports, opened on request. TRIADEX-TRA runs without any. The shape follows emmm's
 * MidiManager; slopfactory-core has only the interfaces for this so far (its docs/MIDI-ROADMAP.md).
 */
export interface Port {
  id: string;
  name: string;
}
export type MidiState = 'closed' | 'unsupported' | 'refused' | 'open';

export class MidiPorts {
  state: MidiState = 'closed';
  private access: MIDIAccess | null = null;
  private listeners = new Set<() => void>();
  onMessage: (port: string, data: Uint8Array, time: number) => void = () => {};

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }
  private emit(): void {
    for (const f of this.listeners) f();
  }

  async open(): Promise<MidiState> {
    if (this.state === 'open') return this.state;
    if (typeof navigator.requestMIDIAccess !== 'function') this.state = 'unsupported';
    else {
      try {
        this.access = await navigator.requestMIDIAccess({ sysex: false });
        this.state = 'open';
        this.access.onstatechange = () => {
          this.bind();
          this.emit();
        };
        this.bind();
      } catch {
        this.state = 'refused';
      }
    }
    this.emit();
    return this.state;
  }

  private bind(): void {
    this.access?.inputs.forEach((port) => {
      port.onmidimessage = (e) => {
        if (e.data) this.onMessage(port.id, e.data, e.timeStamp || performance.now());
      };
    });
  }

  private list(m: { forEach(f: (p: MIDIPort) => void): void } | undefined): Port[] {
    const out: Port[] = [];
    m?.forEach((p) => {
      if (p.state === 'connected') out.push({ id: p.id, name: p.name ?? p.id });
    });
    return out;
  }
  inputs = (): Port[] => this.list(this.access?.inputs);
  outputs = (): Port[] => this.list(this.access?.outputs);

  send(port: string, data: number[], time?: number): void {
    const out = this.access?.outputs.get(port);
    if (out?.state !== 'connected') return;
    try {
      out.send(data, time);
    } catch {
      // A port can vanish between the check and the call; its loss arrives as a state change.
    }
  }
}
