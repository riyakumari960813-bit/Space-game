// Web Audio synthesizer with CrazyGames SDK mute override support

class SoundEngine {
  private ctx: AudioContext | null = null;
  private userMuted = false;
  private sdkMuted = false;
  private listeners = new Set<() => void>();

  public init() {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // AudioContext unavailable in restricted environment
    }
  }

  public setUserMuted(muted: boolean) {
    this.userMuted = muted;
    this.notify();
  }

  public toggleUserMute(): boolean {
    this.userMuted = !this.userMuted;
    this.notify();
    return this.isMuted();
  }

  public setSdkMuted(muted: boolean) {
    this.sdkMuted = muted;
    this.notify();
  }

  public isSdkMuted(): boolean {
    return this.sdkMuted;
  }

  public isUserMuted(): boolean {
    return this.userMuted;
  }

  public isMuted(): boolean {
    return this.sdkMuted || this.userMuted;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public beep(
    freq: number,
    dur: number,
    type: OscillatorType = 'square',
    vol = 0.04,
    slide = 0
  ) {
    if (this.isMuted() || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slide) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      }
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
    } catch {
      // Ignore transient audio errors
    }
  }

  public playShoot() {
    this.beep(700, 0.05, 'square', 0.015, -300);
  }

  public playEnemyKill() {
    this.beep(220, 0.12, 'square', 0.04, -150);
  }

  public playPowerup() {
    this.beep(520, 0.2, 'triangle', 0.08, 500);
  }

  public playBomb() {
    this.beep(70, 0.6, 'sawtooth', 0.12, -30);
  }

  public playHurt() {
    this.beep(110, 0.35, 'sawtooth', 0.09, -60);
  }

  public playBossSpawn() {
    this.beep(180, 0.8, 'sawtooth', 0.08, -100);
  }

  public playBossFire() {
    this.beep(140, 0.15, 'sawtooth', 0.04, -60);
  }

  public playBossDefeat() {
    this.beep(90, 0.9, 'sawtooth', 0.1, -60);
  }
}

export const soundEngine = new SoundEngine();
