import { BaseAudioEngine } from "/shared/audio-base.js";

export class PoolAudio extends BaseAudioEngine {
  constructor() {
    super({ masterVolume: 0.7, musicVolume: 0.21 });
    this.last = new Map();
  }

  onInitMusic() {
    const chords = [[146.83, 220, 277.18, 329.63], [123.47, 185, 220, 293.66],
      [98, 146.83, 185, 246.94], [110, 164.81, 220, 277.18]];
    const tune = [2, 0, 3, 0, 1, 3, 0, 2, 0, 1, 0, 2, 3, 0, 0, 1];
    const dest = this.musicGain;
    this.startMusicLoop(step => {
      const chord = chords[Math.floor(step / 16) % 4];
      const beat = step % 16;
      if ([0, 6, 8, 11].includes(beat)) {
        this.tone(chord[0] * (beat === 6 ? 0.75 : 1), 0.38, { gain: 0.44, type: "sine", dest });
      }
      if (beat % 4 === 0) this.tone(121, 0.18, { gain: 0.37, endFreq: 48, dest });
      if (beat % 4 === 2 || this.finale && beat % 2) {
        this.noise(0.068, { freq: 5600, gain: 0.11, dest });
      }
      const note = tune[beat];
      if (note) {
        const pitch = chord[note] * (beat === 4 || beat === 12 ? 4 : 2);
        this.tone(pitch, 0.24, { gain: 0.18, type: "sine", dest });
        this.tone(pitch * 2.01, 0.08, { gain: 0.06, dest });
        this.tone(pitch, 0.17, { gain: 0.05, type: "sine", delay: 0.26, dest });
      }
    }, () => this.finale ? 109 : 139);
  }

  play(event, power = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - (this.last.get(event) ?? -1) < 0.075) return;
    this.last.set(event, now);
    const slide = (freq, endFreq, dur, gain, delay = 0) => this.tone(freq, dur, { type: "sine", endFreq, gain, delay });
    const chime = (notes, length) => notes.forEach((freq, index) => {
      this.tone(freq, 0.33, { gain: 0.25, delay: index * length });
      this.tone(freq * 1.5, 0.2, { gain: 0.09, delay: index * length });
    });
    switch (event) {
      case "tick": slide(490, 390, 0.2, 0.35); break;
      case "go": chime([587, 880], 0.08); break;
      case "alert": slide(825, 790, 0.15, 0.21); break;
      case "catch": slide(388, 880, 0.13, 0.25); break;
      case "scoop": slide(330, 490, 0.1, 0.12); break;
      case "bounce": slide(269, 110, 0.16, 0.28); break;
      case "steal": slide(182, 498, 0.14, 0.28); slide(343, 655, 0.16, 0.24, 0.08); break;
      case "shield": slide(340, 1200, 0.3, 0.28); slide(580, 1180, 0.2, 0.19, 0.08); break;
      case "dash":
        this.noise(0.27, { gain: 0.2, freq: 3600, endFreq: 510 });
        slide(161, 348, 0.17, 0.15);
        break;
      case "throw":
        this.noise(0.23, { gain: 0.29, freq: 490, endFreq: 2250 });
        slide(320 + power * 340, 96, 0.21, 0.34);
        break;
      case "rescue": chime([659, 988], 0.06); break;
      case "goal":
        this.noise(0.95, { gain: 0.29, freq: 650, endFreq: 2600 });
        chime([440, 587, 740, 880, 1175], 0.083);
        break;
      case "win": chime([587, 740, 880, 1175, 988, 1175, 1480], 0.14); break;
      case "end": chime([740, 659, 587, 440], 0.17); break;
    }
  }
}