/** Tin footsteps. Silent until the person switches sound on. */
export class Sound {
  private ctx: AudioContext | null = null;
  on = false;

  toggle(): boolean {
    this.on = !this.on;
    if (this.on) {
      this.ctx ??= new AudioContext();
      void this.ctx.resume();
    }
    return this.on;
  }

  step(lane: number, foot: number): void {
    const ctx = this.ctx;
    if (!this.on || !ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime((lane ? 410 : 560) + (foot % 4) * 45, t);
    osc.frequency.exponentialRampToValueAtTime(130, t + 0.045);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }
}
