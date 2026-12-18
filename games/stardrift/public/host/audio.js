// Stardrift procedural Sci-Fi Web Audio SFX & Deep-Space Synth Loop

import { BaseAudioEngine } from "/shared/audio-base.js";

class StardriftAudio extends BaseAudioEngine {
  constructor() {
    super({ masterVolume: 0.72, musicVolume: 0.22 });
    this.musicState = "lobby"; // "lobby" | "action" | "boss"
  }

  setMusicState(state) {
    this.musicState = state;
  }

  onInitMusic() {
    // Lush F# Minor / Phrygian sci-fi bass & crystal arpeggio
    const bassSeq = [92.5, 92.5, 110.0, 123.47, 82.41, 82.41, 98.0, 110.0];
    const arpIdle = [369.99, 440, 554.37, 659.25, 554.37, 440, 493.88, 369.99];
    const arpBoss = [369.99, 392.0, 440, 554.37, 659.25, 554.37, 493.88, 392.0, 369.99, 440, 554.37, 739.99, 659.25, 554.37, 440, 392.0];

    this.startMusicLoop(
      (s) => {
        const st = this.musicState;
        if (st === "lobby") {
          if (s % 4 === 0) this.tone(bassSeq[(s >> 2) % bassSeq.length], 0.55, { type: "triangle", gain: 0.24, filter: { freq: 340 }, dest: this.musicGain });
          if (s % 2 === 0) this.tone(arpIdle[(s >> 1) % arpIdle.length], 0.3, { type: "sine", gain: 0.14, dest: this.musicGain });
        } else {
          const mult = st === "boss" ? 1.0 : 1.0;
          if (s % 2 === 0) this.tone(bassSeq[(s >> 2) % bassSeq.length] * mult, 0.15, { type: "sawtooth", gain: 0.22, filter: { freq: st === "boss" ? 560 : 420 }, dest: this.musicGain });
          const note = (st === "boss" ? arpBoss : arpIdle)[s % (st === "boss" ? arpBoss.length : arpIdle.length)];
          this.tone(note, 0.13, { type: "triangle", gain: 0.13, filter: { freq: 2100 }, dest: this.musicGain });
          if (s % 4 === 0) this.tone(92, 0.08, { type: "sine", gain: 0.32, endFreq: 36, dest: this.musicGain });
        }
      },
      () => (this.musicState === "boss" ? 128 : this.musicState === "action" ? 150 : 240)
    );
  }

  laser(weapon = "plasma") {
    if (weapon === "beam") {
      this.tone(1600, 0.34, { type: "sawtooth", gain: 0.22, endFreq: 220, filter: { freq: 3600 } });
      this.tone(2400, 0.24, { type: "sine", gain: 0.18, endFreq: 760 });
      this.noise(0.24, { gain: 0.2, freq: 2800, endFreq: 500 });
    } else if (weapon === "scatter") {
      this.tone(760, 0.11, { type: "sawtooth", gain: 0.15, endFreq: 210, filter: { freq: 2200 } });
      this.tone(960, 0.1, { type: "triangle", gain: 0.14, endFreq: 290, delay: 0.025 });
    } else if (weapon === "seeker") {
      this.tone(540, 0.2, { type: "sine", gain: 0.18, endFreq: 1120 });
      this.noise(0.14, { gain: 0.14, freq: 2200, endFreq: 800 });
    } else if (weapon === "mine") {
      this.tone(280, 0.2, { type: "sine", gain: 0.2, endFreq: 120 });
      this.tone(560, 0.16, { type: "triangle", gain: 0.12, endFreq: 320, delay: 0.04 });
    } else {
      this.tone(860, 0.09, { type: "sawtooth", gain: 0.15, endFreq: 260, filter: { freq: 2400 } });
    }
  }

  dash() {
    this.noise(0.15, { gain: 0.2, freq: 2600, endFreq: 420, q: 1.4 });
    this.tone(420, 0.12, { type: "sine", gain: 0.15, endFreq: 880 });
  }

  deflect() {
    this.tone(740, 0.18, { type: "triangle", gain: 0.24, endFreq: 1480 });
    this.tone(1108.73, 0.24, { type: "sine", gain: 0.2, delay: 0.03 });
    this.noise(0.08, { gain: 0.15, freq: 3800, endFreq: 1400 });
  }

  wormhole() {
    this.tone(240, 0.22, { type: "sine", gain: 0.2, endFreq: 960 });
    this.tone(720, 0.22, { type: "triangle", gain: 0.14, endFreq: 320, delay: 0.04 });
  }

  asteroidCrack() {
    this.tone(170, 0.14, { type: "sawtooth", gain: 0.18, endFreq: 55, filter: { freq: 720 } });
    this.noise(0.14, { gain: 0.16, freq: 1100, endFreq: 240, type: "lowpass" });
  }

  pickup(isCore = false) {
    if (isCore) {
      this.tone(880, 0.09, { type: "sine", gain: 0.16, endFreq: 1320 });
    } else {
      [554.37, 739.99, 1108.73].forEach((f, i) => this.tone(f, 0.16, { type: "triangle", gain: 0.15, delay: i * 0.045 }));
    }
  }

  eject() {
    this.explosion();
    // Urgent sci-fi ejection chirp!
    this.tone(660, 0.12, { type: "square", gain: 0.12, delay: 0.08, filter: { freq: 1800 } });
    this.tone(990, 0.16, { type: "square", gain: 0.12, delay: 0.2, filter: { freq: 1800 } });
  }

  shipWarpIn() {
    [369.99, 554.37, 739.99, 1108.73].forEach((f, i) => this.tone(f, 0.24, { type: "sine", gain: 0.18, delay: i * 0.05 }));
  }

  pilotKO() {
    this.tone(220, 0.4, { type: "sawtooth", gain: 0.28, endFreq: 42, filter: { freq: 750 } });
    this.noise(0.28, { gain: 0.22, freq: 1400, endFreq: 180, type: "lowpass" });
    this.tone(440, 0.3, { type: "triangle", gain: 0.16, endFreq: 165, delay: 0.05 });
  }

  bossHit() {
    this.tone(190, 0.08, { type: "square", gain: 0.12, endFreq: 95, filter: { freq: 950 } });
  }

  bossPhase() {
    this.explosion();
    this.tone(110, 0.85, { type: "sawtooth", gain: 0.28, endFreq: 55, filter: { freq: 650 } });
    this.tone(164.81, 0.85, { type: "sawtooth", gain: 0.18, endFreq: 82, delay: 0.05, filter: { freq: 650 } });
  }

  countdown(n) {
    if (n > 0) {
      this.tone(440, 0.16, { type: "triangle", gain: 0.18 });
      this.tone(220, 0.16, { type: "sine", gain: 0.18 });
    } else {
      this.tone(659.25, 0.28, { type: "sawtooth", gain: 0.2, filter: { freq: 2400 } });
      this.tone(987.77, 0.34, { type: "sine", gain: 0.18, delay: 0.04 });
    }
  }

  victory() {
    [369.99, 440, 554.37, 739.99, 554.37, 880].forEach((f, i) => {
      this.tone(f, i === 5 ? 0.8 : 0.2, { type: i >= 4 ? "sawtooth" : "triangle", gain: 0.18, delay: i * 0.1, filter: { freq: 2600 } });
    });
  }
}

export const audio = new StardriftAudio();
