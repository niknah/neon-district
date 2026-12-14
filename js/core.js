/* =========================================================
   NEON DISTRICT — core utilities + procedural audio
   ========================================================= */
(function () {
  'use strict';
  const NH = (window.NH = window.NH || {});

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
  const dampAngle = (a, b, lambda, dt) => {
    let d = angleDelta(a, b);
    return a + d * (1 - Math.exp(-lambda * dt));
  };
  const angleDelta = (a, b) => {
    let d = (b - a) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  const normAngle = (a) => ((a % TAU) + TAU) % TAU;
  const dist2 = (ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    return dx * dx + dy * dy;
  };
  const dist = (ax, ay, bx, by) => Math.sqrt(dist2(ax, ay, bx, by));
  const pointSegDist2 = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    const x = ax + dx * t, y = ay + dy * t;
    return { d2: (px - x) ** 2 + (py - y) ** 2, x, y, t };
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  const mulberry32 = (seed) => {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const hashString = (str) => {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  const pick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
  const chance = (rng, p) => rng() < p;
  const signed = (rng) => rng() * 2 - 1;

  const formatTime = (seconds, ms = true) => {
    if (!isFinite(seconds) || seconds < 0) seconds = 0;
    const totalMs = Math.floor(seconds * 1000);
    const m = Math.floor(totalMs / 60000);
    const s = Math.floor((totalMs % 60000) / 1000);
    const msec = totalMs % 1000;
    const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return ms ? `${base}.${String(msec).padStart(3, '0')}` : base;
  };
  const ordinalSuffix = (n) => {
    const v = n % 100;
    if (v >= 11 && v <= 13) return 'TH';
    switch (n % 10) {
      case 1: return 'ST';
      case 2: return 'ND';
      case 3: return 'RD';
      default: return 'TH';
    }
  };
  const roman = (n) => ['I', 'II', 'III', 'IV', 'V'][n - 1] || String(n);

  const hexToRgb = (hex) => {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };
  const rgba = (hex, a = 1) => {
    const c = hexToRgb(hex);
    return `rgba(${c.r},${c.g},${c.b},${a})`;
  };
  const mixHex = (a, b, t) => {
    const c1 = hexToRgb(a), c2 = hexToRgb(b);
    const r = Math.round(lerp(c1.r, c2.r, t));
    const g = Math.round(lerp(c1.g, c2.g, t));
    const bl = Math.round(lerp(c1.b, c2.b, t));
    return `rgb(${r},${g},${bl})`;
  };
  const shade = (hex, amount) => {
    const c = hexToRgb(hex);
    const f = (v) => clamp(Math.round(v + 255 * amount), 0, 255);
    return `rgb(${f(c.r)},${f(c.g)},${f(c.b)})`;
  };

  const storage = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('neondistrict.' + key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem('neondistrict.' + key, JSON.stringify(value));
      } catch (e) { /* ignore */ }
    }
  };

  const CAR_STYLES = [
    {
      id: 'vanta',
      name: 'VANTA GT-R',
      className: 'BALANCED / RWD',
      price: 'STREET SPEC',
      body: '#d9e3e8',
      bodyDark: '#758790',
      accent: '#5ff5ff',
      glow: 'rgba(65,229,245,0.55)',
      rim: '#b9e8ef',
      stripe: '#ff3f76',
      stats: { topSpeed: 960, accel: 560, grip: 8.4, turn: 2.8, mass: 1.0, nitro: 100 },
      topDisplay: 232,
      numbers: '07'
    },
    {
      id: 'spectre',
      name: 'SPECTRE RS',
      className: 'TOP SPEED / AWD',
      price: 'PROTOTYPE',
      body: '#c84d8c',
      bodyDark: '#571c42',
      accent: '#ff54c4',
      glow: 'rgba(255,63,166,0.58)',
      rim: '#ffc1e8',
      stripe: '#4bf3ff',
      stats: { topSpeed: 1050, accel: 520, grip: 7.2, turn: 2.55, mass: 1.04, nitro: 88 },
      topDisplay: 254,
      numbers: '02'
    },
    {
      id: 'marauder',
      name: 'MARAUDER V8',
      className: 'LAUNCH / AWD',
      price: 'MUSCLE',
      body: '#e7a23e',
      bodyDark: '#6a4414',
      accent: '#ffbc4d',
      glow: 'rgba(255,174,64,0.55)',
      rim: '#ffe0a3',
      stripe: '#f7f2e9',
      stats: { topSpeed: 900, accel: 650, grip: 9.2, turn: 3.05, mass: 1.15, nitro: 112 },
      topDisplay: 218,
      numbers: '66'
    }
  ];

  const AI_DEFS = [
    { name: 'KAI SOTO', color: '#ff4a6a', bodyDark: '#65202c', accent: '#ff8e9f', persona: 'aggressive', skill: 0.985 },
    { name: 'MIRA VOSS', color: '#c181ff', bodyDark: '#402461', accent: '#d9b4ff', persona: 'clean', skill: 1.0 },
    { name: 'DANTE 99', color: '#64e9a5', bodyDark: '#1f5c44', accent: '#b6ffd9', persona: 'drifter', skill: 0.97 }
  ];

  NH.util = {
    TAU, clamp, lerp, invLerp, damp, dampAngle, angleDelta, normAngle,
    dist, dist2, pointSegDist2, easeOutCubic, easeInOutQuad,
    mulberry32, hashString, pick, chance, signed,
    formatTime, ordinalSuffix, roman, hexToRgb, rgba, mixHex, shade, storage,
    CAR_STYLES, AI_DEFS
  };

  /* ========================================================
     Audio engine — everything is synthesized, no samples.
     ======================================================== */
  class Sound {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.musicBus = null;
      this.sfxBus = null;
      this.engineBus = null;
      this.muted = storage.get('muted', false);
      this.ready = false;
      this.engineOn = false;
      this.musicOn = false;
      this.engine = null;
      this.skid = null;
      this.nextNote = 0;
      this.step = 0;
      this.tempo = 94;
      this.stepDur = 60 / this.tempo / 4;
      this.noise = null;
      this.delay = null;
      this.lastGear = 0;
      this.documentState();
    }

    documentState() {
      document.body.classList.toggle('is-muted', !!this.muted);
    }

    ensure() {
      if (this.ready) {
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
        return true;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        const ctx = new AC();
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.78;
        this.master.connect(ctx.destination);

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -20;
        comp.knee.value = 20;
        comp.ratio.value = 3;
        comp.attack.value = 0.005;
        comp.release.value = 0.25;
        comp.connect(this.master);

        this.musicBus = ctx.createGain();
        this.musicBus.gain.value = 0.32;
        this.musicBus.connect(comp);

        this.sfxBus = ctx.createGain();
        this.sfxBus.gain.value = 0.7;
        this.sfxBus.connect(comp);

        this.engineBus = ctx.createGain();
        this.engineBus.gain.value = 0.0;
        this.engineBus.connect(comp);

        this.delay = ctx.createDelay(0.7);
        this.delay.delayTime.value = 0.28;
        const fb = ctx.createGain();
        fb.gain.value = 0.27;
        const wet = ctx.createGain();
        wet.gain.value = 0.18;
        this.delay.connect(fb);
        fb.connect(this.delay);
        this.delay.connect(wet);
        wet.connect(this.musicBus);

        this.noise = this.makeNoise(2.4);
        this.buildEngine();
        this.ready = true;
        return true;
      } catch (e) {
        console.warn('Audio unavailable', e);
        return false;
      }
    }

    makeNoise(seconds) {
      const ctx = this.ctx;
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.72 + white * 0.28;
        data[i] = last;
      }
      return buffer;
    }

    buildEngine() {
      const ctx = this.ctx;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 1.8;

      const gain = ctx.createGain();
      gain.gain.value = 0.055;
      filter.connect(gain);
      gain.connect(this.engineBus);

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 48;
      const oscB = ctx.createOscillator();
      oscB.type = 'square';
      oscB.frequency.value = 24;
      const sub = ctx.createGain();
      sub.gain.value = 0.35;
      const mix = ctx.createGain();
      mix.gain.value = 0.5;

      oscA.connect(mix);
      oscB.connect(sub);
      sub.connect(mix);
      mix.connect(filter);
      oscA.start();
      oscB.start();

      this.engine = { filter, gain, oscA, oscB, mix };

      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 2200;
      skidFilter.Q.value = 0.9;
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = this.noise;
      skidSrc.loop = true;
      skidSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(this.sfxBus);
      skidSrc.start();
      this.skid = { gain: skidGain, filter: skidFilter };
    }

    setMuted(muted) {
      this.muted = !!muted;
      storage.set('muted', this.muted);
      this.documentState();
      if (this.ready && this.ctx) {
        const t = this.ctx.currentTime;
        this.master.gain.cancelScheduledValues(t);
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.78, t, 0.04);
        if (!this.muted) this.ctx.resume();
      }
    }

    toggleMute() {
      this.ensure();
      this.setMuted(!this.muted);
      if (!this.muted) this.click();
      return this.muted;
    }

    startEngine() {
      if (!this.ensure()) return;
      this.engineOn = true;
      const t = this.ctx.currentTime;
      this.engineBus.gain.cancelScheduledValues(t);
      this.engineBus.gain.setTargetAtTime(this.muted ? 0 : 0.62, t, 0.2);
      if (!this.musicOn) this.startMusic();
    }

    stopEngine() {
      this.engineOn = false;
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      this.engineBus.gain.cancelScheduledValues(t);
      this.engineBus.gain.setTargetAtTime(0, t, 0.16);
      if (this.skid) this.skid.gain.gain.setTargetAtTime(0, t, 0.1);
    }

    startMusic() {
      if (!this.ensure()) return;
      this.musicOn = true;
      const t = this.ctx.currentTime;
      this.nextNote = t + 0.15;
      this.step = 0;
      this.musicBus.gain.cancelScheduledValues(t);
      this.musicBus.gain.setTargetAtTime(0.3, t, 0.5);
    }

    stopMusic() {
      this.musicOn = false;
      if (!this.ready) return;
      this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    }

    update(dt, telemetry) {
      if (!this.ready) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      if (this.engineOn && telemetry) {
        const rpm = NH.util.clamp(telemetry.rpm || 0, 0, 1);
        const speed = telemetry.speed || 0;
        const throttle = telemetry.throttle || 0;
        const boost = telemetry.boost ? 1 : 0;
        const base = 38 + rpm * 150 + boost * 18;
        this.engine.oscA.frequency.setTargetAtTime(base, t, 0.04);
        this.engine.oscB.frequency.setTargetAtTime(base * 0.5, t, 0.04);
        this.engine.filter.frequency.setTargetAtTime(300 + rpm * 1150 + throttle * 240, t, 0.05);
        this.engine.gain.gain.setTargetAtTime(0.04 + throttle * 0.018 + rpm * 0.012, t, 0.08);
        this.engineBus.gain.setTargetAtTime(this.muted ? 0 : 0.5 + rpm * 0.12, t, 0.1);
        const skidTarget = this.muted ? 0 : NH.util.clamp((telemetry.drift || 0) * 0.16, 0, 0.13);
        this.skid.gain.gain.setTargetAtTime(skidTarget, t, 0.08);
        this.skid.filter.frequency.setTargetAtTime(1600 + speed * 0.8, t, 0.1);
      }
      if (this.musicOn) this.schedule();
    }

    schedule() {
      const ctx = this.ctx;
      if (this.nextNote < ctx.currentTime - 0.5) this.nextNote = ctx.currentTime + 0.05;
      while (this.nextNote < ctx.currentTime + 0.28) {
        this.playStep(this.step, this.nextNote);
        this.nextNote += this.stepDur;
        this.step = (this.step + 1) % 64;
      }
    }

    playStep(step, time) {
      const s16 = step % 16;
      const bar = Math.floor(step / 16) % 4;
      const chords = [
        { root: 55.0, triad: [220.0, 261.63, 329.63, 392.0], bass: [55.0, 55.0, 82.41, 55.0] },
        { root: 43.65, triad: [174.61, 220.0, 261.63, 329.63], bass: [43.65, 43.65, 65.41, 43.65] },
        { root: 65.41, triad: [196.0, 261.63, 329.63, 392.0], bass: [65.41, 65.41, 98.0, 65.41] },
        { root: 49.0, triad: [196.0, 246.94, 293.66, 329.63], bass: [49.0, 49.0, 73.42, 49.0] }
      ];
      const chord = chords[bar];

      if (s16 === 0) {
        this.pad(chord.triad, time, this.stepDur * 16);
      }
      if (s16 === 0 || s16 === 7 || s16 === 10) this.kick(time);
      if (s16 === 4 || s16 === 12) this.snare(time);
      if (s16 % 2 === 0) this.hat(time, 0.012 + (s16 % 4 === 0 ? 0.008 : 0));
      if (s16 === 14) this.hat(time, 0.03, true);

      if ([0, 3, 6, 8, 11, 14].includes(s16)) {
        const note = chord.bass[(s16 + (bar % 2)) % chord.bass.length];
        this.bass(note, time, this.stepDur * 0.9);
      }

      if ([0, 3, 8, 11, 14].includes(s16)) {
        const n = chord.triad[(step * 3 + bar) % chord.triad.length] * 2;
        this.arp(n, time);
      }
      if (bar === 3 && s16 >= 12) {
        const n = chord.triad[(s16 + 1) % chord.triad.length] * 4;
        this.arp(n, time, 0.018);
      }
    }

    kick(time) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, time);
      osc.frequency.exponentialRampToValueAtTime(42, time + 0.16);
      gain.gain.setValueAtTime(0.55, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
      osc.connect(gain);
      gain.connect(this.musicBus);
      osc.start(time);
      osc.stop(time + 0.32);
    }

    snare(time) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1200;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.16, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      src.start(time);
      src.stop(time + 0.18);
    }

    hat(time, vol = 0.02, open = false) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 6500;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + (open ? 0.18 : 0.045));
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      src.start(time);
      src.stop(time + 0.2);
    }

    bass(freq, time, dur) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, time);
      filter.frequency.exponentialRampToValueAtTime(180, time + dur);
      filter.Q.value = 2;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.12, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    arp(freq, time, vol = 0.026) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(vol, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
      osc.connect(gain);
      if (pan) {
        pan.pan.value = Math.sin(time * 0.8) * 0.35;
        gain.connect(pan);
        pan.connect(this.musicBus);
      } else gain.connect(this.musicBus);
      if (this.delay) gain.connect(this.delay);
      osc.start(time);
      osc.stop(time + 0.3);
    }

    pad(notes, time, dur) {
      const ctx = this.ctx;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.028, time + 0.7);
      gain.gain.linearRampToValueAtTime(0.024, time + dur - 0.6);
      gain.gain.linearRampToValueAtTime(0.0001, time + dur);
      filter.connect(gain);
      gain.connect(this.musicBus);
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.value = freq * (i === 0 ? 0.5 : 1);
        osc.detune.value = (i - 1.5) * 4;
        osc.connect(filter);
        osc.start(time);
        osc.stop(time + dur + 0.1);
      });
    }

    click() {
      if (!this.ensure()) return;
      this.tone(760, 0.035, 'sine', 0.033);
    }

    tone(freq, dur, type = 'sine', vol = 0.06, when = 0) {
      if (!this.ready) return;
      const ctx = this.ctx;
      const t = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    countdownTick(final = false) {
      if (!this.ensure()) return;
      this.tone(final ? 880 : 440, final ? 0.28 : 0.1, 'square', final ? 0.075 : 0.055);
      if (final) {
        this.tone(1320, 0.35, 'triangle', 0.04, 0.015);
        this.tone(660, 0.3, 'sine', 0.05, 0.02);
      }
    }

    checkpoint() {
      if (!this.ensure()) return;
      this.tone(620, 0.08, 'triangle', 0.035);
      this.tone(930, 0.12, 'triangle', 0.03, 0.05);
    }

    lap() {
      if (!this.ensure()) return;
      [440, 660, 880, 1100].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.035, i * 0.07));
    }

    finish(win) {
      if (!this.ensure()) return;
      const notes = win ? [392, 523, 659, 784, 1046] : [392, 466, 523, 392];
      notes.forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.04, i * 0.1));
    }

    impact(force = 1) {
      if (!this.ensure()) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900 + force * 1300, t);
      filter.frequency.exponentialRampToValueAtTime(160, t + 0.22);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.min(0.46, 0.12 + force * 0.25), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(t);
      src.stop(t + 0.32);
      this.tone(64 + Math.random() * 22, 0.2, 'sine', Math.min(0.12, 0.04 + force * 0.06));
    }

    horn() {
      if (!this.ensure()) return;
      this.tone(392, 0.18, 'square', 0.018);
      this.tone(330, 0.2, 'square', 0.014, 0.03);
    }

    boostWhoosh() {
      if (!this.ensure()) return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(700, t);
      filter.frequency.exponentialRampToValueAtTime(2500, t + 0.5);
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      src.start(t);
      src.stop(t + 0.65);
    }
  }

  NH.Sound = Sound;
})();
