/**
 * Reading Atlas — procedural Web Audio library ambience (Milestone 2).
 *
 * Off by default; one toggle in the top bar. No audio files are loaded — every
 * sound is synthesized in the browser:
 *   - warm hall room-tone (brown-noise low-pass + two very quiet sine drones)
 *   - delicate rain on the laylight (band-passed noise with slow LFO drift)
 *   - soft page-turn rustle (short swept noise burst)
 *   - gentle two/three-note chime when a contemplation timer finishes
 */
export class LibraryAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;
  private suspendTimer: number | null = null;

  get isEnabled(): boolean {
    return this.enabled;
  }

  get contextState(): string {
    return this.ctx ? this.ctx.state : 'none';
  }

  async toggle(): Promise<boolean> {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return await this.enable();
  }

  async enable(): Promise<boolean> {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return false;
        this.ctx = new Ctor();
        this.buildGraph(this.ctx);
      }
      if (this.suspendTimer !== null) {
        window.clearTimeout(this.suspendTimer);
        this.suspendTimer = null;
      }
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume().catch(() => undefined);
      }
      const now = this.ctx.currentTime;
      if (this.master) {
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
        this.master.gain.linearRampToValueAtTime(0.36, now + 1.1);
      }
      this.enabled = true;
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  disable(): void {
    this.enabled = false;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    try {
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
      this.master.gain.linearRampToValueAtTime(0.0001, now + 0.4);
    } catch {
      /* ignore */
    }
    if (this.suspendTimer !== null) window.clearTimeout(this.suspendTimer);
    this.suspendTimer = window.setTimeout(() => {
      this.suspendTimer = null;
      if (!this.enabled && this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => undefined);
      }
    }, 600);
  }

  private makeNoiseBuffer(ctx: AudioContext, seconds: number, kind: 'brown' | 'white'): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    if (kind === 'white') {
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      return buffer;
    }
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  private buildGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    this.master = master;

    this.noiseBuffer = this.makeNoiseBuffer(ctx, 4, 'white');

    /* ---- warm hall room-tone ---- */
    const roomSrc = ctx.createBufferSource();
    roomSrc.buffer = this.makeNoiseBuffer(ctx, 5, 'brown');
    roomSrc.loop = true;
    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'lowpass';
    roomFilter.frequency.value = 260;
    roomFilter.Q.value = 0.7;
    const roomGain = ctx.createGain();
    roomGain.gain.value = 0.5;
    roomSrc.connect(roomFilter).connect(roomGain).connect(master);
    const roomLfo = ctx.createOscillator();
    roomLfo.type = 'sine';
    roomLfo.frequency.value = 0.05;
    const roomLfoGain = ctx.createGain();
    roomLfoGain.gain.value = 0.1;
    roomLfo.connect(roomLfoGain).connect(roomGain.gain);
    roomLfo.start();
    roomSrc.start();

    const drones: Array<[number, number]> = [
      [55, 0.032],
      [82.5, 0.016]
    ];
    for (const [freq, gain] of drones) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(master);
      osc.start();
    }

    /* ---- delicate rain on the skylight ---- */
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainHigh = ctx.createBiquadFilter();
    rainHigh.type = 'highpass';
    rainHigh.frequency.value = 520;
    const rainBand = ctx.createBiquadFilter();
    rainBand.type = 'bandpass';
    rainBand.frequency.value = 2300;
    rainBand.Q.value = 0.55;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.085;
    rainSrc.connect(rainHigh).connect(rainBand).connect(rainGain).connect(master);
    const rainLfo = ctx.createOscillator();
    rainLfo.type = 'sine';
    rainLfo.frequency.value = 0.075;
    const rainLfoGain = ctx.createGain();
    rainLfoGain.gain.value = 0.03;
    rainLfo.connect(rainLfoGain).connect(rainGain.gain);
    rainLfo.start();

    const shimmerSrc = ctx.createBufferSource();
    shimmerSrc.buffer = this.noiseBuffer;
    shimmerSrc.loop = true;
    shimmerSrc.playbackRate.value = 1.17;
    const shimmerBand = ctx.createBiquadFilter();
    shimmerBand.type = 'bandpass';
    shimmerBand.frequency.value = 5200;
    shimmerBand.Q.value = 1.4;
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.022;
    shimmerSrc.connect(shimmerBand).connect(shimmerGain).connect(master);
    shimmerSrc.start();
    rainSrc.start();
  }

  /** Soft page-turn rustle — call on Book Reader page flips. */
  pageTurn(): void {
    if (!this.enabled || !this.ctx || !this.master || !this.noiseBuffer) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.playbackRate.value = 0.9 + Math.random() * 0.2;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 1.1;
      band.frequency.setValueAtTime(1100, now);
      band.frequency.linearRampToValueAtTime(3400, now + 0.09);
      band.frequency.exponentialRampToValueAtTime(900, now + 0.32);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.085, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      src.connect(band).connect(g).connect(this.master);
      src.start(now);
      src.stop(now + 0.36);
    } catch {
      /* audio glitch — never break the reading flow */
    }
  }

  /** Gentle bell-like chime when a contemplation timer completes. */
  chime(): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const notes: Array<[number, number, number]> = [
        [659.25, 0, 2.6],
        [987.77, 0.16, 2.2],
        [1318.51, 0.32, 1.8]
      ];
      for (const [freq, delay, decay] of notes) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const harmonic = ctx.createOscillator();
        harmonic.type = 'triangle';
        harmonic.frequency.value = freq * 2.01;
        const g = ctx.createGain();
        const gh = ctx.createGain();
        const t0 = now + delay;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.09, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
        gh.gain.setValueAtTime(0.0001, t0);
        gh.gain.linearRampToValueAtTime(0.018, t0 + 0.03);
        gh.gain.exponentialRampToValueAtTime(0.0001, t0 + decay * 0.6);
        osc.connect(g).connect(this.master);
        harmonic.connect(gh).connect(this.master);
        osc.start(t0);
        harmonic.start(t0);
        osc.stop(t0 + decay + 0.05);
        harmonic.stop(t0 + decay + 0.05);
      }
    } catch {
      /* ignore */
    }
  }
}
