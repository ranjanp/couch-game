// Emberfall procedural Web Audio SFX & D-Dorian dynamic synth loop

import { BaseAudioEngine } from "/shared/audio-base.js";

class EmberfallAudio extends BaseAudioEngine {
  constructor() {
    super({ masterVolume: 0.7, musicVolume: 0.22 });
    this.musicIntensity = "lobby"; // "lobby" | "battle" | "sudden"
  }

  setIntensity(mode) {
    this.musicIntensity = mode;
  }

  onInitMusic() {
    const bassSeq = [73.42, 73.42, 87.31, 98.0, 110.0, 110.0, 98.0, 87.31];
    const arpLobby = [293.66, 349.23, 440, 523.25, 440, 349.23, 329.63, 261.63];
    const arpBattle = [293.66, 440, 523.25, 587.33, 440, 523.25, 659.25, 523.25, 349.23, 440, 587.33, 440, 329.63, 440, 523.25, 392.0];

    this.startMusicLoop(
      (s) => {
        const mode = this.musicIntensity;
        if (mode === "lobby") {
          if (s % 4 === 0) {
            this.tone(bassSeq[(s >> 2) % bassSeq.length], 0.55, { type: "triangle", gain: 0.28, filter: { freq: 340 }, dest: this.musicGain });
          }
          if (s % 2 === 0) {
            this.tone(arpLobby[(s >> 1) % arpLobby.length], 0.28, { type: "sine", gain: 0.14, dest: this.musicGain });
          }
        } else {
          const mult = mode === "sudden" ? 1.122 : 1;
          if (s % 2 === 0) {
            this.tone(bassSeq[(s >> 2) % bassSeq.length] * mult, 0.16, { type: "sawtooth", gain: 0.22, filter: { freq: 420 }, dest: this.musicGain });
          }
          this.tone(arpBattle[s % arpBattle.length] * mult, 0.13, { type: "triangle", gain: 0.13, filter: { freq: 1800 }, dest: this.musicGain });
          if (s % 4 === 0) {
            this.tone(95, 0.08, { type: "sine", gain: 0.3, endFreq: 38, dest: this.musicGain });
          }
        }
      },
      () => (this.musicIntensity === "sudden" ? 135 : this.musicIntensity === "battle" ? 165 : 240)
    );
  }

  jump(isDouble = false) {
    if (isDouble) {
      this.tone(360, 0.14, { type: "sine", gain: 0.18, endFreq: 840 });
      this.tone(540, 0.16, { type: "triangle", gain: 0.12, endFreq: 1120, delay: 0.02 });
    } else {
      this.tone(210, 0.11, { type: "triangle", gain: 0.17, endFreq: 490 });
      this.noise(0.06, { gain: 0.07, freq: 900, endFreq: 2200 });
    }
  }

  wallJump() {
    this.tone(280, 0.1, { type: "triangle", gain: 0.19, endFreq: 620 });
    this.noise(0.05, { gain: 0.11, freq: 1400, endFreq: 600 });
  }

  springBounce() {
    this.tone(180, 0.22, { type: "sine", gain: 0.25, endFreq: 760 });
    this.tone(360, 0.18, { type: "triangle", gain: 0.14, endFreq: 980, delay: 0.03 });
  }

  dash() {
    this.noise(0.14, { gain: 0.22, freq: 2400, endFreq: 450, type: "bandpass", q: 1.5 });
    this.tone(320, 0.11, { type: "sawtooth", gain: 0.11, endFreq: 130, filter: { freq: 900 } });
  }

  shoot(type = "normal", charge = 0) {
    const boost = 1 + charge * 0.22;
    if (type === "laser") {
      this.tone(1280 * boost, 0.18, { type: "sawtooth", gain: 0.16, endFreq: 340, filter: { freq: 3200 } });
      this.tone(1920, 0.12, { type: "sine", gain: 0.14, endFreq: 960 });
    } else if (type === "bomb") {
      this.tone(260 * boost, 0.14, { type: "sawtooth", gain: 0.2, endFreq: 120, filter: { freq: 1200 } });
      this.noise(0.12, { gain: 0.16, freq: 1600, endFreq: 500 });
    } else if (type === "triple") {
      this.tone(420, 0.1, { type: "triangle", gain: 0.16, endFreq: 200 });
      this.tone(530, 0.1, { type: "triangle", gain: 0.14, endFreq: 240, delay: 0.025 });
      this.tone(640, 0.1, { type: "triangle", gain: 0.14, endFreq: 280, delay: 0.05 });
    } else if (type === "seeker") {
      this.tone(540, 0.2, { type: "sine", gain: 0.18, endFreq: 1080 });
      this.tone(810, 0.18, { type: "triangle", gain: 0.12, endFreq: 1320, delay: 0.03 });
    } else if (type === "ghost") {
      this.tone(680, 0.24, { type: "sine", gain: 0.16, endFreq: 310 });
      this.noise(0.16, { gain: 0.1, freq: 1800, endFreq: 900 });
    } else {
      this.tone(340 * boost, 0.11, { type: "triangle", gain: 0.22, endFreq: 140 });
      this.noise(0.06, { gain: 0.13, freq: 2800, endFreq: 900 });
    }
  }

  arrowWall(type = "normal") {
    if (type === "laser") {
      this.tone(980, 0.1, { type: "sine", gain: 0.16, endFreq: 1680 });
    } else {
      this.tone(160, 0.06, { type: "triangle", gain: 0.16, endFreq: 75 });
      this.noise(0.04, { gain: 0.12, freq: 1100, endFreq: 400 });
    }
  }

  pickup() {
    this.tone(587.33, 0.07, { type: "triangle", gain: 0.16 });
    this.tone(880, 0.1, { type: "sine", gain: 0.15, delay: 0.04 });
  }

  emptyQuiver() {
    this.tone(190, 0.045, { type: "triangle", gain: 0.12, endFreq: 120 });
  }

  catchArrow() {
    this.tone(220, 0.14, { type: "triangle", gain: 0.24, endFreq: 110 });
    this.tone(587.33, 0.25, { type: "triangle", gain: 0.22 });
    this.tone(880, 0.28, { type: "sine", gain: 0.22, delay: 0.03 });
    this.tone(1174.66, 0.34, { type: "sine", gain: 0.2, delay: 0.06 });
    this.noise(0.08, { gain: 0.14, freq: 3600, endFreq: 1200 });
  }

  stomp() {
    this.tone(260, 0.15, { type: "sawtooth", gain: 0.22, endFreq: 68, filter: { freq: 900 } });
    this.tone(320, 0.16, { type: "triangle", gain: 0.2, endFreq: 740, delay: 0.04 });
    this.noise(0.09, { gain: 0.18, freq: 650, endFreq: 200 });
  }

  shieldBreak() {
    this.tone(1400, 0.22, { type: "triangle", gain: 0.2, endFreq: 480 });
    this.tone(1850, 0.18, { type: "sine", gain: 0.16, endFreq: 720, delay: 0.02 });
    this.noise(0.18, { gain: 0.2, freq: 3400, endFreq: 900 });
  }

  kill(isFinal = false) {
    this.tone(150, isFinal ? 0.55 : 0.3, { type: "sawtooth", gain: 0.32, endFreq: 38, filter: { freq: 680 } });
    this.noise(isFinal ? 0.35 : 0.18, { gain: 0.26, freq: 1400, endFreq: 180, type: "lowpass" });
    this.tone(440, 0.2, { type: "square", gain: 0.1, endFreq: 180, filter: { freq: 1200 } });
    if (isFinal) {
      this.tone(293.66, 0.75, { type: "triangle", gain: 0.22, delay: 0.05 });
      this.tone(440, 0.75, { type: "sine", gain: 0.16, delay: 0.08 });
      this.tone(587.33, 0.85, { type: "sine", gain: 0.14, delay: 0.12 });
    }
  }

  chestAppear() {
    [440, 554.37, 659.25, 880].forEach((f, i) => this.tone(f, 0.22, { type: "sine", gain: 0.13, delay: i * 0.055 }));
  }

  chestOpen() {
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => this.tone(f, 0.25, { type: "triangle", gain: 0.18, delay: i * 0.05 }));
  }

  crownGrab() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.24, { type: "triangle", gain: 0.19, delay: i * 0.045 }));
  }

  countdown(n) {
    if (n > 0) {
      this.tone(110, 0.15, { type: "triangle", gain: 0.26, endFreq: 65 });
      this.tone(440, 0.14, { type: "triangle", gain: 0.18 });
    } else {
      this.tone(146.83, 0.22, { type: "sawtooth", gain: 0.24, endFreq: 73, filter: { freq: 800 } });
      this.tone(587.33, 0.26, { type: "triangle", gain: 0.22 });
      this.tone(880, 0.32, { type: "sine", gain: 0.2, delay: 0.04 });
    }
  }

  suddenDeath() {
    this.tone(146.83, 0.9, { type: "sawtooth", gain: 0.24, filter: { freq: 620 } });
    this.tone(155.56, 0.9, { type: "sawtooth", gain: 0.16, filter: { freq: 540 }, delay: 0.04 });
    this.tone(293.66, 0.8, { type: "triangle", gain: 0.16, delay: 0.1 });
  }

  roundWin() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => this.tone(f, 0.35, { type: "triangle", gain: 0.18, delay: i * 0.09 }));
  }

  matchWin() {
    [293.66, 369.99, 440, 587.33, 440, 587.33, 739.99, 880].forEach((f, i) => {
      this.tone(f, i === 7 ? 0.8 : 0.22, { type: i >= 6 ? "sawtooth" : "triangle", gain: 0.18, delay: i * 0.1, filter: { freq: 2200 } });
    });
  }
}

export const audio = new EmberfallAudio();
