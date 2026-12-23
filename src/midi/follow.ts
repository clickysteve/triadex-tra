/**
 * Following somebody else's MIDI clock: 24 pulses to the quarter note, and Start, Continue, Stop.
 * Tempo is a trimmed mean of the last quarter note's worth of pulses, so jitter is not heard, and
 * position is pulled gently towards the pulse count, so nothing drifts. (After emmm's follower.)
 */
export const LOST_MS = 400;

export class ClockFollower {
  private gaps: number[] = [];
  private last = -Infinity;
  /** pulses since Start; the first pulse after Start is the downbeat */
  pulses = 0;

  start(): void {
    this.pulses = 0;
  }

  /** Quarter notes per minute, or null until there is enough to go on. */
  pulse(time: number): number | null {
    this.pulses++;
    const gap = time - this.last;
    this.last = time;
    if (!(gap > 0) || gap > LOST_MS) {
      this.gaps = [];
      return null;
    }
    this.gaps.push(gap);
    if (this.gaps.length > 24) this.gaps.shift();
    if (this.gaps.length < 2) return null;
    const s = [...this.gaps].sort((a, b) => a - b);
    const cut = Math.floor(s.length / 5);
    const mid = s.slice(cut, s.length - cut);
    return 60000 / ((mid.reduce((a, b) => a + b, 0) / mid.length) * 24);
  }

  /** Whether the tempo is known yet. */
  get steady(): boolean {
    return this.gaps.length >= 2;
  }

  present(now: number): boolean {
    return now - this.last < LOST_MS;
  }

  /** The quarter-note position the master has reached. */
  position(): number {
    return Math.max(0, this.pulses - 1) / 24;
  }

  /** A tempo that closes the distance to the master within a beat or so. */
  pull(qpm: number, ours: number): number {
    const error = this.position() - ours;
    return qpm * (1 + Math.max(-0.2, Math.min(0.2, error * 2)));
  }
}
