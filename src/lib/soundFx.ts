class SoundEffects {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playDiceRoll(): void {
    this.playTone(320, 0.045, 'triangle', 0.06, 0);
    this.playTone(460, 0.045, 'triangle', 0.06, 0.06);
    this.playTone(390, 0.05, 'triangle', 0.06, 0.12);
    this.playTone(540, 0.06, 'sine', 0.07, 0.18);
  }

  public playTokenHop(): void {
    this.playTone(520, 0.07, 'sine', 0.07, 0);
    this.playTone(660, 0.08, 'sine', 0.05, 0.05);
  }

  public playCapture(): void {
    this.playTone(220, 0.12, 'sawtooth', 0.08, 0);
    this.playTone(145, 0.18, 'triangle', 0.09, 0.08);
    this.playTone(580, 0.12, 'sine', 0.06, 0.16);
  }

  public playHomeFinish(): void {
    this.playTone(523.25, 0.11, 'sine', 0.08, 0);
    this.playTone(659.25, 0.11, 'sine', 0.08, 0.09);
    this.playTone(783.99, 0.18, 'sine', 0.09, 0.18);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.08, idx * 0.1);
    });
  }

  public playEmojiPop(): void {
    this.playTone(620, 0.06, 'sine', 0.055, 0);
    this.playTone(880, 0.08, 'sine', 0.05, 0.045);
  }
}

export const soundFx = new SoundEffects();
