// Procedural Web Audio synthesizer & breezy Japanese-bistro groove for Bento Blades

import { BaseAudioEngine } from "/shared/audio-base.js";

// Pentatonic Yo scale (D major pentatonic / upbeat shamisen-marimba feel)
const BASS_SEQ = [146.83, 146.83, 164.81, 146.83, 196.0, 196.0, 220.0, 164.81];
const LEAD_SEQ = [
  587.33, 0, 659.25, 739.99, 880.0, 0, 739.99, 659.25,
  587.33, 440.0, 493.88, 0, 587.33, 659.25, 880.0, 1174.66,
];

export class BentoAudio extends BaseAudioEngine {
  constructor() {
    super({ masterVolume: 0.72, musicVolume: 0.21 });
    this.intense = false;
    this.inMatch = false;
  }

  setIntensity({ inMatch = false, intense = false } = {}) {
    this.inMatch = inMatch;
    this.intense = intense;
  }

  onInitMusic() {
    this.startMusicLoop(
      (step) => {
        if (!this.inMatch) {
          // Gentle warm bistro lobby marimba pulse
          if (step % 4 === 0) {
            const note = BASS_SEQ[(step / 4) % BASS_SEQ.length];
            this.tone(note * 2, 0.22, {
              type: "sine",
              gain: 0.11,
              endFreq: note * 1.98,
              dest: this.musicGain,
            });
          }
          if (step % 8 === 4) {
            const mel = LEAD_SEQ[(step / 2) % LEAD_SEQ.length];
            if (mel) {
              this.tone(mel, 0.18, { type: "triangle", gain: 0.08, dest: this.musicGain });
            }
          }
          return;
        }

        // Active match: bouncy shamisen-marimba + woodblock percussion
        const b = BASS_SEQ[Math.floor(step / 2) % BASS_SEQ.length];
        if (step % 2 === 0) {
          this.tone(b, 0.16, {
            type: "triangle",
            gain: this.intense ? 0.24 : 0.18,
            endFreq: b * 0.96,
            filter: { freq: 620 },
            dest: this.musicGain,
          });
        }
        // Taiko kick on 1 & 3, woodblock clack on off-beats
        if (step % 4 === 0) {
          this.tone(110, 0.11, { type: "sine", gain: 0.26, endFreq: 48, dest: this.musicGain });
        } else if (step % 4 === 2) {
          this.tone(780, 0.045, { type: "triangle", gain: 0.11, endFreq: 520, dest: this.musicGain });
          this.noise(0.04, { gain: 0.08, freq: 2400, q: 2, dest: this.musicGain });
        } else if (this.intense && step % 2 === 1) {
          this.noise(0.03, { gain: 0.06, freq: 4200, type: "highpass", dest: this.musicGain });
        }

        const lead = LEAD_SEQ[step % LEAD_SEQ.length];
        if (lead && (this.intense || step % 2 === 0 || step % 4 === 3)) {
          this.tone(this.intense ? lead * 1.0 : lead, 0.11, {
            type: "sawtooth",
            gain: this.intense ? 0.095 : 0.065,
            attack: 0.003,
            filter: { freq: this.intense ? 2100 : 1450 },
            dest: this.musicGain,
          });
        }
      },
      () => (this.intense ? 128 : this.inMatch ? 162 : 230)
    );
  }

  slash() {
    this.noise(0.11, { gain: 0.24, freq: 2800, endFreq: 680, q: 1.4 });
    this.tone(620, 0.09, { type: "sawtooth", gain: 0.14, endFreq: 210, filter: { freq: 1800 } });
  }

  throwBlade(charge = 0.5) {
    const base = 360 + charge * 260;
    this.noise(0.15, { gain: 0.2, freq: 1700 + charge * 900, endFreq: 520, q: 1.8 });
    this.tone(base, 0.16, { type: "triangle", gain: 0.22, endFreq: base * 1.55 });
    this.tone(base * 0.5, 0.12, { type: "sine", gain: 0.14, endFreq: base * 0.9, delay: 0.03 });
  }

  recall() {
    this.tone(320, 0.18, { type: "sine", gain: 0.2, endFreq: 980 });
    this.tone(480, 0.15, { type: "triangle", gain: 0.14, endFreq: 1320, delay: 0.03 });
  }

  catchBlade() {
    this.tone(720, 0.07, { type: "triangle", gain: 0.18, endFreq: 1120 });
    this.tone(1120, 0.08, { type: "sine", gain: 0.14, delay: 0.035 });
  }

  parry() {
    // Crisp katana steel clang!
    this.tone(1280, 0.24, { type: "triangle", gain: 0.3, endFreq: 1180 });
    this.tone(1940, 0.28, { type: "sine", gain: 0.22, endFreq: 1820, delay: 0.008 });
    this.tone(2760, 0.18, { type: "square", gain: 0.09, filter: { freq: 3400 } });
    this.noise(0.08, { gain: 0.22, freq: 3800, type: "highpass" });
  }

  slice(combo = 1) {
    const pitch = 1 + Math.min(combo - 1, 4) * 0.14;
    // Crispy chop + juicy pop
    this.noise(0.14, { gain: 0.3, freq: 2100 * pitch, endFreq: 420, type: "bandpass" });
    this.tone(240 * pitch, 0.16, { type: "sawtooth", gain: 0.24, endFreq: 72, filter: { freq: 900 } });
    this.tone(540 * pitch, 0.12, { type: "triangle", gain: 0.2, endFreq: 880 * pitch, delay: 0.04 });
  }

  dash(ghost = false) {
    this.noise(0.12, { gain: 0.18, freq: ghost ? 3000 : 1600, endFreq: 420 });
    this.tone(ghost ? 680 : 340, 0.11, { type: "sine", gain: 0.18, endFreq: ghost ? 1240 : 180 });
  }

  wallStick() {
    this.tone(210, 0.08, { type: "triangle", gain: 0.22, endFreq: 95 });
    this.noise(0.05, { gain: 0.16, freq: 1100, type: "lowpass" });
  }

  bumper() {
    this.tone(290, 0.16, { type: "sine", gain: 0.28, endFreq: 680 });
    this.tone(580, 0.12, { type: "triangle", gain: 0.14, endFreq: 420, delay: 0.04 });
  }

  portal() {
    this.tone(420, 0.2, { type: "sine", gain: 0.2, endFreq: 1260 });
    this.tone(840, 0.18, { type: "triangle", gain: 0.14, endFreq: 380, delay: 0.05 });
  }

  switchClick() {
    this.tone(460, 0.09, { type: "square", gain: 0.14, endFreq: 680, filter: { freq: 1500 } });
    this.tone(180, 0.16, { type: "triangle", gain: 0.2, endFreq: 120, delay: 0.04 });
  }

  powerup() {
    this.tone(523.25, 0.11, { type: "triangle", gain: 0.22 });
    this.tone(659.25, 0.11, { type: "triangle", gain: 0.22, delay: 0.065 });
    this.tone(783.99, 0.14, { type: "triangle", gain: 0.22, delay: 0.13 });
    this.tone(1046.5, 0.22, { type: "sine", gain: 0.22, delay: 0.195 });
  }

  shieldBreak() {
    this.noise(0.18, { gain: 0.28, freq: 2400, endFreq: 500 });
    this.tone(680, 0.15, { type: "sawtooth", gain: 0.2, endFreq: 210, filter: { freq: 1600 } });
  }

  freeze() {
    this.tone(1320, 0.18, { type: "sine", gain: 0.2, endFreq: 1980 });
    this.noise(0.14, { gain: 0.16, freq: 4400, type: "highpass" });
  }

  sizzle() {
    this.noise(0.24, { gain: 0.16, freq: 3600, endFreq: 1900, type: "bandpass", q: 1.2 });
  }

  dumplingTick(golden = false) {
    const f = golden ? 987.77 : 783.99;
    this.tone(f, 0.1, { type: "sine", gain: 0.18, endFreq: f * 1.15 });
  }

  revive() {
    this.tone(440, 0.12, { type: "triangle", gain: 0.22 });
    this.tone(659.25, 0.14, { type: "triangle", gain: 0.24, delay: 0.08 });
    this.tone(880, 0.24, { type: "sine", gain: 0.26, delay: 0.16 });
  }

  countdown(go = false) {
    if (go) {
      this.tone(587.33, 0.18, { type: "sawtooth", gain: 0.24, filter: { freq: 1800 } });
      this.tone(880, 0.28, { type: "triangle", gain: 0.26, delay: 0.05 });
      this.noise(0.1, { gain: 0.16, freq: 1800 });
    } else {
      // Crisp Japanese wooden hyoshigi clack!
      this.tone(920, 0.075, { type: "triangle", gain: 0.24, endFreq: 680 });
      this.tone(1380, 0.05, { type: "sine", gain: 0.14 });
    }
  }

  roundWin() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.22, { type: "triangle", gain: 0.22, delay: i * 0.08 });
    });
  }

  bossAlarm() {
    this.tone(220, 0.28, { type: "sawtooth", gain: 0.24, endFreq: 165, filter: { freq: 800 } });
    this.tone(220, 0.28, { type: "sawtooth", gain: 0.24, endFreq: 165, delay: 0.32, filter: { freq: 800 } });
  }
}

export const audio = new BentoAudio();
