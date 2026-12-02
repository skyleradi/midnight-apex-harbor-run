// The sound of the night, synthesised: an engine that tracks the revs, tyre scrub that rises with a
// slide, a nitro hiss and the countdown's beeps. No audio files, no network — just oscillators.
export class EngineAudio {
  constructor() {
    this.ready = false;
    this.muted = false;
  }

  /** Browsers only allow sound after a gesture; this is called from the first key press. */
  start() {
    if (this.ready) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      this.ctx = new Context();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass that opens with the revs.
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.filter.connect(this.engineGain).connect(this.master);
    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscA.frequency.value = 60;
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'square';
    this.oscB.frequency.value = 91;
    this.oscA.connect(this.filter);
    this.oscB.connect(this.filter);
    this.oscA.start();
    this.oscB.start();

    // Tyres: white noise through a bandpass, opened by the slip.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource();
    this.noise.buffer = buffer;
    this.noise.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1400;
    this.skidFilter.Q.value = 1.2;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.noise.connect(this.skidFilter).connect(this.skidGain).connect(this.master);
    this.noise.start();

    this.ready = true;
  }

  /** A short tone: the countdown, a lap, the flag. */
  beep(frequency = 440, seconds = 0.12) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + seconds + 0.02);
  }

  /** The nitro: a short rising hiss. */
  boost() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noise.buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(600, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(3200, ctx.currentTime + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    source.connect(filter).connect(gain).connect(this.master);
    source.start();
    source.stop(ctx.currentTime + 0.5);
  }

  /** Follow the car: revs set the pitch, throttle the volume, the slide the tyre noise. */
  update(car) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx;
    const speed = car.speed;
    const revs = 55 + (speed / car.topSpeed) * 190 + car.gear * 9;
    this.oscA.frequency.setTargetAtTime(revs, ctx.currentTime, 0.05);
    this.oscB.frequency.setTargetAtTime(revs * 1.51, ctx.currentTime, 0.05);
    this.filter.frequency.setTargetAtTime(360 + revs * 5.2, ctx.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(car.nitroOn ? 0.22 : 0.12 + Math.min(0.1, speed / 700), ctx.currentTime, 0.12);
    this.skidGain.gain.setTargetAtTime(Math.min(0.20, car.drift * 0.24 + (car.offRoad ? 0.12 : 0)), ctx.currentTime, 0.06);
  }
}
