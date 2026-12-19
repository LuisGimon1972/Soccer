export type SoccerSoundEffect = 'whistle' | 'kick' | 'pass' | 'goal' | 'fulltime' | 'victory';

const AUDIO_CONFIG = {
  muteStorageKey: 'soccer_evolution_muted',
  defaultMasterGain: 1.65,
  minMasterVolume: 0.1,
  maxMasterVolume: 3.0,
  mutedGainFloor: 0.0001,
  noiseBufferSeconds: 1.5,
  compressorThresholdDb: -14,
  compressorKneeDb: 18,
  compressorRatio: 6,
  compressorAttackSec: 0.004,
  compressorReleaseSec: 0.14,
} as const;

export class SoccerAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean = this.loadMutedPreference();
  private adMuted = false;
  private masterVolume: number = AUDIO_CONFIG.defaultMasterGain;

  private isEffectivelyMuted(): boolean {
    return this.muted || this.adMuted;
  }

  private getTargetGain(): number {
    return this.isEffectivelyMuted() ? AUDIO_CONFIG.mutedGainFloor : this.masterVolume;
  }

  private applyMasterGain(smoothingTime = 0.015): void {
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.getTargetGain(), this.ctx.currentTime, smoothingTime);
  }

  public async unlock(): Promise<void> {
    if (typeof window === 'undefined' || this.adMuted) return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.setupAudioBus();
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume errors before user gesture
      }
    }

    this.applyMasterGain(0.01);
  }

  private setupAudioBus(): void {
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(AUDIO_CONFIG.compressorThresholdDb, now);
    compressor.knee.setValueAtTime(AUDIO_CONFIG.compressorKneeDb, now);
    compressor.ratio.setValueAtTime(AUDIO_CONFIG.compressorRatio, now);
    compressor.attack.setValueAtTime(AUDIO_CONFIG.compressorAttackSec, now);
    compressor.release.setValueAtTime(AUDIO_CONFIG.compressorReleaseSec, now);

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(this.getTargetGain(), now);

    masterGain.connect(compressor);
    compressor.connect(this.ctx.destination);

    this.compressor = compressor;
    this.masterGain = masterGain;
    this.noiseBuffer = this.createNoiseBuffer(AUDIO_CONFIG.noiseBufferSeconds);
  }

  private createNoiseBuffer(seconds: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    return buffer;
  }

  private getOutputNode(): AudioNode | null {
    if (!this.ctx) return null;
    if (!this.masterGain || !this.compressor) {
      this.setupAudioBus();
    }
    return this.masterGain ?? this.ctx.destination;
  }

  public setMasterVolume(volume: number): void {
    const safeVolume = Number.isFinite(volume) ? volume : AUDIO_CONFIG.defaultMasterGain;
    this.masterVolume = Math.max(
      AUDIO_CONFIG.minMasterVolume,
      Math.min(AUDIO_CONFIG.maxMasterVolume, safeVolume),
    );
    this.applyMasterGain(0.015);
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.saveMutedPreference(muted);
    this.applyMasterGain(0.015);
  }

  public setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyMasterGain(0.01);
    if (muted && this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public play(effect: SoccerSoundEffect): void {
    if (this.isEffectivelyMuted() || typeof window === 'undefined') return;

    if (!this.ctx || this.ctx.state === 'suspended') {
      void this.unlock().then(() => {
        if (!this.isEffectivelyMuted() && this.ctx && this.ctx.state === 'running') {
          this.scheduleEffect(effect);
        }
      });
      return;
    }

    this.scheduleEffect(effect);
  }

  private playWhistleSequence(now: number): void {
    this.whistleBurst(now, 0.14, 2680, 2820, 0.19);
    this.whistleBurst(now + 0.17, 0.25, 2860, 3020, 0.22);
  }

  private playPassEffect(now: number): void {
    this.tone(260, 350, now, 0.065, 'triangle', 0.22);
    this.tone(520, 620, now + 0.015, 0.045, 'sine', 0.13);
    this.noiseBurst(now, 0.03, 1800, 'bandpass', 0.12);
  }

  private playKickEffect(now: number): void {
    this.tone(185, 52, now, 0.11, 'triangle', 0.34);
    this.tone(110, 38, now + 0.008, 0.13, 'sine', 0.32);
    this.noiseBurst(now, 0.055, 950, 'bandpass', 0.28);
  }

  private playGoalEffect(now: number): void {
    this.noiseBurst(now, 0.85, 1150, 'bandpass', 0.14);
    this.tone(523.25, 523.25, now, 0.15, 'triangle', 0.24);
    this.tone(659.25, 659.25, now + 0.12, 0.15, 'triangle', 0.25);
    this.tone(783.99, 783.99, now + 0.24, 0.18, 'triangle', 0.27);
    this.tone(1046.5, 1095, now + 0.38, 0.48, 'sawtooth', 0.17);
    this.tone(523.25, 523.25, now + 0.38, 0.48, 'triangle', 0.18);
  }

  private playFulltimeEffect(now: number): void {
    this.whistleBurst(now, 0.15, 2480, 2380, 0.2);
    this.whistleBurst(now + 0.18, 0.15, 2280, 2180, 0.2);
    this.whistleBurst(now + 0.36, 0.42, 2060, 1820, 0.22);
  }

  private playVictoryEffect(now: number): void {
    this.noiseBurst(now + 0.12, 0.95, 1300, 'bandpass', 0.16);
    this.whistleBurst(now, 0.12, 2780, 2980, 0.18);
    this.tone(523.25, 523.25, now + 0.14, 0.14, 'triangle', 0.24);
    this.tone(659.25, 659.25, now + 0.27, 0.14, 'triangle', 0.25);
    this.tone(783.99, 783.99, now + 0.4, 0.17, 'triangle', 0.27);
    this.tone(1046.5, 1046.5, now + 0.55, 0.46, 'triangle', 0.3);
    this.tone(1046.5, 1080, now + 0.55, 0.46, 'sawtooth', 0.14);
  }

  private scheduleEffect(effect: SoccerSoundEffect): void {
    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    switch (effect) {
      case 'whistle':
        this.playWhistleSequence(now);
        break;
      case 'pass':
        this.playPassEffect(now);
        break;
      case 'kick':
        this.playKickEffect(now);
        break;
      case 'goal':
        this.playGoalEffect(now);
        break;
      case 'fulltime':
        this.playFulltimeEffect(now);
        break;
      case 'victory':
        this.playVictoryEffect(now);
        break;
    }
  }

  public dispose(): void {
    if (!this.ctx) return;
    const currentCtx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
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
    const out = this.getOutputNode();
    if (!this.ctx || !out) return;

    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const mainGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.linearRampToValueAtTime(endFreq, startTime + duration);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(36, startTime);
    lfoGain.gain.setValueAtTime(68, startTime);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    mainGain.gain.setValueAtTime(AUDIO_CONFIG.mutedGainFloor, startTime);
    mainGain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.014);
    mainGain.gain.exponentialRampToValueAtTime(AUDIO_CONFIG.mutedGainFloor, startTime + duration);

    osc.connect(mainGain);
    mainGain.connect(out);

    this.noiseBurst(startTime, duration * 0.9, startFreq * 1.15, 'bandpass', gainPeak * 0.28);

    lfo.start(startTime);
    osc.start(startTime);

    const stopAt = startTime + duration + 0.02;
    lfo.stop(stopAt);
    osc.stop(stopAt);
  }

  private noiseBurst(
    startTime: number,
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType,
    gainPeak: number,
  ): void {
    const out = this.getOutputNode();
    if (!this.ctx || !out || !this.noiseBuffer) return;

    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const maxOffset = Math.max(0, this.noiseBuffer.duration - duration - 0.05);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(60, filterFreq), startTime);
    filter.Q.setValueAtTime(filterType === 'bandpass' ? 2.2 : 1.0, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(AUDIO_CONFIG.mutedGainFloor, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak), startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(AUDIO_CONFIG.mutedGainFloor, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    source.start(startTime, offset, duration + 0.02);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    const out = this.getOutputNode();
    if (!this.ctx || !out) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }

    gain.gain.setValueAtTime(AUDIO_CONFIG.mutedGainFloor, startTime);
    gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(AUDIO_CONFIG.mutedGainFloor, startTime + duration);

    osc.connect(gain);
    gain.connect(out);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private loadMutedPreference(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(AUDIO_CONFIG.muteStorageKey) === '1';
    } catch {
      return false;
    }
  }

  private saveMutedPreference(muted: boolean): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(AUDIO_CONFIG.muteStorageKey, muted ? '1' : '0');
    } catch {}
  }
}
