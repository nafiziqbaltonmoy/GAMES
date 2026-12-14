/**
 * 100% Procedural Web Audio API Racing Synthesizer.
 * Generates multi-oscillator engine harmonics mapped to RPM & gear shifts,
 * filtered-noise drift tire screech, nitro turbine jet, and arcade mission SFX.
 */
export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private nitroGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;

  private muted = false;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.unlocked = true;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic synth (V8 sawtooth + warm sub-triangle)
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 2.4;

      const eGain = ctx.createGain();
      eGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 110;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(eGain);
      eGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = filter;
      this.engineGain = eGain;

      // Shared white-noise buffer for tire screech & nitro jet
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Tire screech bandpass chain
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;

      const sFilter = ctx.createBiquadFilter();
      sFilter.type = 'bandpass';
      sFilter.frequency.value = 1450;
      sFilter.Q.value = 7.5;

      const sGain = ctx.createGain();
      sGain.gain.value = 0;

      screechSrc.connect(sFilter);
      sFilter.connect(sGain);
      sGain.connect(master);
      screechSrc.start();

      this.screechFilter = sFilter;
      this.screechGain = sGain;

      // Nitro jet roar chain
      const nitroSrc = ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;

      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.value = 520;
      nFilter.Q.value = 1.6;

      const nGain = ctx.createGain();
      nGain.gain.value = 0;

      nitroSrc.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(master);
      nitroSrc.start();

      this.nitroFilter = nFilter;
      this.nitroGain = nGain;
    } catch {
      // Ignore autoplay restrictions until next user gesture
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateDriving(
    active: boolean,
    rpmRatio: number,
    throttle: number,
    driftIntensity: number,
    isNitro: boolean,
  ): void {
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.06);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const baseFreq = 46 + rpmRatio * 145 + (isNitro ? 32 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(
      240 + rpmRatio * 1250 + throttle * 520 + (isNitro ? 700 : 0),
      now,
      0.05,
    );
    this.engineGain.gain.setTargetAtTime(0.14 + throttle * 0.1 + rpmRatio * 0.08, now, 0.05);

    if (this.screechGain && this.screechFilter) {
      this.screechGain.gain.setTargetAtTime(Math.min(0.18, driftIntensity * 0.2), now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(1250 + driftIntensity * 550, now, 0.05);
    }

    if (this.nitroGain && this.nitroFilter) {
      this.nitroGain.gain.setTargetAtTime(isNitro ? 0.26 : 0, now, 0.06);
      this.nitroFilter.frequency.setTargetAtTime(isNitro ? 680 + rpmRatio * 420 : 400, now, 0.06);
    }
  }

  public playCheckpoint(): void {
    this.playToneSequence([587.33, 880], 0.09, 'triangle', 0.26);
  }

  public playSpeedTrap(): void {
    this.playToneSequence([659.25, 987.77, 1318.5], 0.075, 'sine', 0.28);
  }

  public playMissionStart(): void {
    this.playToneSequence([440, 554.37, 659.25, 880], 0.08, 'triangle', 0.28);
  }

  public playMissionComplete(): void {
    this.playToneSequence([523.25, 659.25, 783.99, 1046.5], 0.11, 'triangle', 0.32);
  }

  public playMissionFailed(): void {
    this.playToneSequence([349.23, 293.66, 220], 0.14, 'sawtooth', 0.2);
  }

  public playImpact(strength = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);

    gain.gain.setValueAtTime(Math.min(0.45, 0.18 + strength * 0.3), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playToneSequence(
    freqs: number[],
    stepSec: number,
    type: OscillatorType,
    volume: number,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = type;
      const start = now + idx * stepSec;
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + stepSec * 1.9);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + stepSec * 2.0);
    });
  }

  public dispose(): void {
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
  }
}
