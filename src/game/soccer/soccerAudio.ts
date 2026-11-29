export type SoccerSoundEffect = 'whistle' | 'kick' | 'pass' | 'goal' | 'fulltime' | 'victory';

const MUTE_STORAGE_KEY = 'soccer_evolution_muted';

export class SoccerAudioController {
  private ctx: AudioContext | null = null;
  private muted: boolean = this.loadMutedPreference();

  public async unlock(): Promise<void> {
    if (typeof window === 'undefined') return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume errors before user gesture
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.saveMutedPreference(muted);
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public play(effect: SoccerSoundEffect): void {
    if (this.muted || typeof window === 'undefined') return;

    if (!this.ctx || this.ctx.state === 'suspended') {
      void this.unlock().then(() => {
        if (!this.muted && this.ctx && this.ctx.state === 'running') {
          this.scheduleEffect(effect);
        }
      });
      return;
    }

    this.scheduleEffect(effect);
  }

  private scheduleEffect(effect: SoccerSoundEffect): void {
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    switch (effect) {
      case 'whistle': {
        this.whistleBurst(now, 0.14, 2650, 2760, 0.11);
        this.whistleBurst(now + 0.17, 0.24, 2820, 2940, 0.12);
        break;
      }
      case 'pass': {
        this.tone(240, 310, now, 0.06, 'triangle', 0.12);
        this.tone(320, 360, now + 0.02, 0.05, 'sine', 0.08);
        break;
      }
      case 'kick': {
        this.tone(165, 68, now, 0.09, 'triangle', 0.18);
        this.tone(95, 45, now + 0.01, 0.11, 'sine', 0.16);
        break;
      }
      case 'goal': {
        this.tone(523.25, 523.25, now, 0.14, 'triangle', 0.16);
        this.tone(659.25, 659.25, now + 0.12, 0.14, 'triangle', 0.16);
        this.tone(783.99, 783.99, now + 0.24, 0.16, 'triangle', 0.18);
        this.tone(1046.5, 1080, now + 0.38, 0.44, 'sawtooth', 0.11);
        break;
      }
      case 'fulltime': {
        this.whistleBurst(now, 0.14, 2420, 2360, 0.11);
        this.whistleBurst(now + 0.17, 0.14, 2240, 2180, 0.11);
        this.whistleBurst(now + 0.34, 0.38, 2020, 1860, 0.12);
        break;
      }
      case 'victory': {
        this.whistleBurst(now, 0.11, 2750, 2920, 0.1);
        this.tone(523.25, 523.25, now + 0.14, 0.14, 'triangle', 0.16);
        this.tone(659.25, 659.25, now + 0.27, 0.14, 'triangle', 0.16);
        this.tone(783.99, 783.99, now + 0.4, 0.16, 'triangle', 0.18);
        this.tone(1046.5, 1046.5, now + 0.55, 0.42, 'triangle', 0.2);
        this.tone(1046.5, 1065, now + 0.55, 0.42, 'sawtooth', 0.08);
        break;
      }
    }
  }

  public dispose(): void {
    if (!this.ctx) return;
    const currentCtx = this.ctx;
    this.ctx = null;
    if (currentCtx.state !== 'closed') {
      void currentCtx.close().catch(() => {
        // Ignore close errors during teardown
      });
    }
  }

  private whistleBurst(
    startTime: number,
    duration: number,
    startFreq: number,
    endFreq: number,
    gainPeak: number,
  ): void {
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const mainGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.linearRampToValueAtTime(endFreq, startTime + duration);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(34, startTime);
    lfoGain.gain.setValueAtTime(55, startTime);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    mainGain.gain.setValueAtTime(0.0001, startTime);
    mainGain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.015);
    mainGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(mainGain);
    mainGain.connect(this.ctx.destination);

    lfo.start(startTime);
    osc.start(startTime);

    const stopAt = startTime + duration + 0.02;
    lfo.stop(stopAt);
    osc.stop(stopAt);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    if (!this.ctx) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private loadMutedPreference(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveMutedPreference(muted: boolean): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage quota or privacy mode errors
    }
  }
}