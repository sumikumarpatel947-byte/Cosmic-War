class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  /** Owned by main.ts; persisted inside the player save (see powers.ts). */
  muted = false;

  toggleMuted(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        /* resume can be rejected before a user gesture */
      });
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    slideTo?: number,
  ): void {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    }
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noiseBuf) {
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * 0.5));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.noiseBuf;
  }

  private noise(dur: number, vol: number, lowpass = 1200): void {
    if (this.muted || !this.ctx || !this.master) return;
    const buf = this.getNoiseBuffer();
    if (!buf) return;
    const t = this.ctx.currentTime;
    const maxDur = Math.min(dur, buf.duration);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + maxDur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    const offset = Math.max(0, Math.random() * (buf.duration - maxDur));
    src.start(t, offset, maxDur);
    src.stop(t + maxDur + 0.02);
  }

  jump(): void {
    this.tone(280, 0.18, 'square', 0.1, 580);
  }

  dash(): void {
    this.tone(160, 0.16, 'sawtooth', 0.09, 760);
  }

  swing(): void {
    this.noise(0.08, 0.06, 2400);
  }

  hitFlesh(): void {
    this.tone(200, 0.09, 'square', 0.13, 80);
    this.noise(0.05, 0.05, 900);
  }

  clang(): void {
    this.tone(950, 0.12, 'triangle', 0.11);
    this.tone(1420, 0.08, 'sine', 0.07);
  }

  hurt(): void {
    this.tone(220, 0.24, 'sawtooth', 0.13, 60);
    this.noise(0.1, 0.07, 700);
  }

  enemyDie(): void {
    this.tone(320, 0.22, 'square', 0.1, 60);
  }

  coin(): void {
    this.tone(920, 0.07, 'sine', 0.09);
    this.tone(1380, 0.09, 'sine', 0.08);
  }

  orb(): void {
    this.tone(600, 0.16, 'sine', 0.08, 220);
  }

  bossRoar(): void {
    this.tone(95, 0.45, 'sawtooth', 0.14, 55);
    this.noise(0.3, 0.06, 500);
  }

  ui(): void {
    this.tone(520, 0.09, 'triangle', 0.1);
  }

  bolt(): void {
    this.tone(720, 0.12, 'sawtooth', 0.09, 240);
  }

  web(): void {
    this.noise(0.09, 0.07, 3200);
    this.tone(500, 0.1, 'triangle', 0.08, 180);
  }

  hammer(): void {
    this.tone(180, 0.16, 'square', 0.12, 90);
    this.noise(0.08, 0.06, 1400);
  }

  zap(): void {
    this.noise(0.28, 0.12, 3800);
    this.tone(1400, 0.22, 'sawtooth', 0.07, 200);
  }

  laser(): void {
    this.tone(880, 0.4, 'sawtooth', 0.07, 220);
    this.noise(0.35, 0.05, 5000);
  }

  magic(): void {
    this.tone(620, 0.2, 'sine', 0.09, 940);
    this.tone(930, 0.24, 'triangle', 0.06, 1240);
  }

  shock(): void {
    this.tone(120, 0.3, 'sine', 0.16, 40);
    this.noise(0.22, 0.1, 800);
  }

  buy(): void {
    this.tone(660, 0.08, 'triangle', 0.1);
    this.tone(880, 0.08, 'triangle', 0.1);
    this.tone(1320, 0.14, 'triangle', 0.1);
  }

  trial(): void {
    this.tone(523, 0.12, 'triangle', 0.1);
    this.tone(659, 0.12, 'triangle', 0.1);
    this.tone(784, 0.2, 'triangle', 0.1);
  }

  bounce(): void {
    this.tone(320, 0.16, 'sine', 0.12, 960);
    this.tone(640, 0.12, 'triangle', 0.06, 1280);
  }

  heal(): void {
    this.tone(660, 0.1, 'sine', 0.1, 880);
    this.tone(880, 0.14, 'sine', 0.09, 1320);
  }

  crateBreak(): void {
    this.tone(150, 0.12, 'square', 0.12, 60);
    this.noise(0.12, 0.08, 1800);
  }

  /** Dash Striker's lane slash. */
  striker(): void {
    this.tone(1250, 0.12, 'sawtooth', 0.07, 340);
    this.noise(0.14, 0.07, 4200);
  }

  /** Arcane Summoner begins its ground-sigil channel. */
  summon(): void {
    this.tone(360, 0.5, 'sine', 0.08, 620);
    this.tone(540, 0.45, 'triangle', 0.05, 880);
  }

  /** Mini-boss enters a new phase. */
  bossPhase(): void {
    this.tone(70, 0.6, 'sawtooth', 0.16, 40);
    this.tone(140, 0.4, 'square', 0.07, 210);
    this.noise(0.35, 0.08, 700);
  }
}

export const sound = new SoundManager();
