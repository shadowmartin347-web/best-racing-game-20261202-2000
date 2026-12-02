// Sound, synthesised in WebAudio — no audio files, no network. Engine hum,
// skid noise, countdown beeps, lap chime, thud and a finish fanfare.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidSrc = null;
    this.skidGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      // Engine: sawtooth through a low-pass, pitch follows speed.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
      // Skid: looped noise through a band-pass.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buf;
      this.skidSrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      bp.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(bp).connect(this.skidGain).connect(this.ctx.destination);
      this.skidSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  // Called every frame with the player car: engine note + skid level.
  update(speed01, drifting, racing) {
    if (!this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      if (this.skidGain) this.skidGain.gain.value = 0;
      return;
    }
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speed01 * 0.05 : 0, t, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speed01 * 165, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(380 + speed01 * 900, t, 0.1);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, t, 0.05);
  }

  blip(freq, dur, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  count(final) {
    this.blip(final ? 1320 : 880, 0.14, 0.16);
  }
  lap() {
    this.blip(660, 0.1, 0.14);
    this.blip(990, 0.16, 0.14, 0.1);
  }
  thud() {
    this.blip(90, 0.18, 0.25);
  }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.blip(f, 0.22, 0.15, i * 0.13));
  }
}
