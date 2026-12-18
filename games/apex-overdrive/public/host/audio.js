// Apex Overdrive procedural Web Audio SFX & Outrun synthwave loop

import { BaseAudioEngine } from "/shared/audio-base.js";

class RacingAudio extends BaseAudioEngine {
  constructor() {
    super({ masterVolume: 0.72, musicVolume: 0.24 });
    this.musicMode = "lobby"; // "lobby" | "race" | "final"
  }

  setMusicMode(mode) {
    this.musicMode = mode;
  }

  onInitMusic() {
    const bassRoots = [55.0, 55.0, 55.0, 55.0, 43.65, 43.65, 43.65, 43.65, 65.41, 65.41, 65.41, 65.41, 49.0, 49.0, 49.0, 49.0];
    const leadArp   = [220, 261.63, 329.63, 440, 329.63, 261.63, 392, 329.63, 174.61, 220, 261.63, 349.23, 261.63, 220, 329.63, 246.94];

    this.startMusicLoop(
      (s) => {
        const mode = this.musicMode;
        const root = bassRoots[(s >> 1) % bassRoots.length];
        if (mode === "lobby") {
          if (s % 2 === 0) this.tone(root, 0.22, { type: "sawtooth", gain: 0.24, filter: { freq: 380 }, dest: this.musicGain });
          if (s % 4 === 0) this.tone(leadArp[(s >> 2) % leadArp.length], 0.32, { type: "triangle", gain: 0.13, dest: this.musicGain });
        } else {
          const mult = mode === "final" ? 1.05946 : 1.0;
          this.tone(root * (s % 2 === 0 ? 1 : 2) * mult, 0.13, { type: "sawtooth", gain: 0.24, filter: { freq: 520 }, dest: this.musicGain });
          this.tone(leadArp[s % leadArp.length] * mult, 0.12, { type: "triangle", gain: 0.13, filter: { freq: 2000 }, dest: this.musicGain });
          if (s % 4 === 0) this.tone(105, 0.08, { type: "sine", gain: 0.34, endFreq: 38, dest: this.musicGain });
          else if (s % 4 === 2) this.noise(0.055, { gain: 0.09, freq: 3600, type: "highpass", dest: this.musicGain });
        }
      },
      () => (this.musicMode === "final" ? 118 : this.musicMode === "race" ? 136 : 210)
    );
  }

  countdown(n) {
    if (n > 0) {
      this.tone(440, 0.22, { type: "square", gain: 0.16, filter: { freq: 1400 } });
      this.tone(220, 0.22, { type: "triangle", gain: 0.2 });
    } else {
      this.tone(880, 0.42, { type: "sawtooth", gain: 0.2, filter: { freq: 2800 } });
      this.tone(587.33, 0.4, { type: "triangle", gain: 0.2 });
      this.tone(1174.66, 0.46, { type: "sine", gain: 0.16, delay: 0.03 });
    }
  }

  driftTier(tier) {
    const freqs = [0, 523.25, 783.99, 1046.5];
    const f = freqs[tier] || 523.25;
    this.tone(f, 0.14, { type: "sine", gain: 0.16, endFreq: f * 1.25 });
    if (tier === 3) this.tone(f * 1.5, 0.2, { type: "triangle", gain: 0.16, delay: 0.03 });
  }

  boost(power = 1) {
    this.tone(150 * (0.9 + power * 0.2), 0.28, { type: "sawtooth", gain: 0.22, endFreq: 480 * (0.9 + power * 0.2), filter: { freq: 1800 } });
    this.noise(0.26, { gain: 0.2, freq: 900, endFreq: 3200, type: "bandpass", q: 1.2 });
  }

  jumpRamp() {
    this.tone(210, 0.26, { type: "triangle", gain: 0.22, endFreq: 720 });
    this.noise(0.18, { gain: 0.14, freq: 1600, endFreq: 3200 });
  }

  land() {
    this.tone(130, 0.09, { type: "triangle", gain: 0.18, endFreq: 55 });
    this.noise(0.06, { gain: 0.12, freq: 600, endFreq: 180, type: "lowpass" });
  }

  bump(heavy = false) {
    this.tone(heavy ? 180 : 210, heavy ? 0.2 : 0.09, { type: "sawtooth", gain: heavy ? 0.28 : 0.14, endFreq: 48, filter: { freq: 950 } });
    this.noise(heavy ? 0.18 : 0.07, { gain: heavy ? 0.24 : 0.11, freq: heavy ? 1200 : 1800, endFreq: 240 });
    if (heavy) this.tone(540, 0.14, { type: "triangle", gain: 0.16, endFreq: 190 });
  }

  itemPickup() {
    this.tone(587.33, 0.08, { type: "triangle", gain: 0.16 });
    this.tone(880, 0.11, { type: "sine", gain: 0.16, delay: 0.045 });
    this.tone(1174.66, 0.14, { type: "sine", gain: 0.14, delay: 0.09 });
  }

  missileLaunch() {
    this.tone(520, 0.22, { type: "sawtooth", gain: 0.18, endFreq: 140, filter: { freq: 2200 } });
    this.noise(0.24, { gain: 0.2, freq: 2600, endFreq: 500 });
  }

  empBlast() {
    this.tone(840, 0.36, { type: "sawtooth", gain: 0.22, endFreq: 65, filter: { freq: 2400 } });
    this.tone(1260, 0.24, { type: "sine", gain: 0.18, endFreq: 190 });
    this.noise(0.26, { gain: 0.18, freq: 3000, endFreq: 280 });
  }

  oilDrop() {
    this.tone(240, 0.12, { type: "sine", gain: 0.18, endFreq: 110 });
    this.tone(180, 0.14, { type: "triangle", gain: 0.14, endFreq: 90, delay: 0.05 });
  }

  spinOut() {
    this.noise(0.28, { gain: 0.2, freq: 2400, endFreq: 950, q: 2.5 });
    this.tone(420, 0.26, { type: "sawtooth", gain: 0.12, endFreq: 180, filter: { freq: 1400 } });
  }

  shieldUp() {
    this.tone(440, 0.16, { type: "sine", gain: 0.16, endFreq: 880 });
    this.tone(659.25, 0.2, { type: "triangle", gain: 0.14, endFreq: 1318.5, delay: 0.04 });
  }

  fallOff() {
    this.tone(680, 0.45, { type: "sine", gain: 0.22, endFreq: 95 });
    this.tone(340, 0.4, { type: "triangle", gain: 0.14, endFreq: 65, delay: 0.04 });
  }

  knockoutWarn() {
    this.tone(920, 0.09, { type: "square", gain: 0.13, filter: { freq: 1900 } });
  }

  lapComplete(isFinalLap = false) {
    if (isFinalLap) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.24, { type: "sawtooth", gain: 0.17, delay: i * 0.075, filter: { freq: 2400 } }));
    } else {
      this.tone(587.33, 0.12, { type: "triangle", gain: 0.18 });
      this.tone(880, 0.2, { type: "sine", gain: 0.18, delay: 0.07 });
    }
  }

  finishFanfare() {
    [392, 523.25, 659.25, 783.99, 659.25, 1046.5].forEach((f, i) => {
      this.tone(f, i === 5 ? 0.75 : 0.18, { type: i >= 4 ? "sawtooth" : "triangle", gain: 0.18, delay: i * 0.095, filter: { freq: 2600 } });
    });
  }
}

export const audio = new RacingAudio();
