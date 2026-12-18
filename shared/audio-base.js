// Base procedural Web Audio API synthesizer shared across all games

export class BaseAudioEngine {
  constructor({ masterVolume = 0.72, musicVolume = 0.23 } = {}) {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.masterVolume = masterVolume;
    this.musicVolume = musicVolume;
    this.muted = false;
    this.musicEnabled = true;
    this.musicTimer = null;
    this.musicStep = 0;
    this.noiseBuf = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.masterVolume;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.85;
      this.sfxGain.connect(this.master);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? this.musicVolume : 0;
      this.musicGain.connect(this.master);

      const len = Math.floor(this.ctx.sampleRate * 1.1);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      this.onInitMusic?.();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  setMusicEnabled(on) {
    this.musicEnabled = on;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(on ? this.musicVolume : 0, this.ctx.currentTime, 0.08);
    }
  }

  startMusicLoop(onStep, getDelayMs) {
    if (this.musicTimer) return;
    const tick = () => {
      if (this.ctx && this.ctx.state === "running" && !this.muted && this.musicEnabled) {
        onStep(this.musicStep++);
      }
      this.musicTimer = setTimeout(tick, getDelayMs());
    };
    tick();
  }

  tone(freq, dur, { type = "triangle", gain = 0.22, endFreq = null, delay = 0, attack = 0.005, filter = null, dest = null } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    let node = osc;
    if (filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = filter.type || "lowpass";
      f.frequency.setValueAtTime(filter.freq || 1800, now);
      if (filter.q) f.Q.value = filter.q;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(dest || this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur, { gain = 0.2, freq = 1200, endFreq = null, q = 1, type = "bandpass", delay = 0, dest = null } = {}) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, now);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest || this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  // Common UI & Impact SFX shared across games
  playerJoin() {
    this.tone(440, 0.14, { type: "triangle", gain: 0.2 });
    this.tone(659.25, 0.18, { type: "triangle", gain: 0.2, delay: 0.07 });
    this.tone(880, 0.24, { type: "sine", gain: 0.18, delay: 0.14 });
  }

  uiClick(pitch = 1) {
    this.tone(540 * pitch, 0.06, { type: "triangle", gain: 0.14, endFreq: 740 * pitch });
  }

  explosion() {
    this.tone(115, 0.46, { type: "sawtooth", gain: 0.34, endFreq: 28, filter: { freq: 540 } });
    this.noise(0.48, { gain: 0.34, freq: 980, endFreq: 90, type: "lowpass" });
    this.noise(0.24, { gain: 0.18, freq: 2400, endFreq: 300, type: "bandpass" });
  }
}
