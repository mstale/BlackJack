// Organic multi-layer WebAudio casino foley synthesizer
// Inspired by crisp tactile mobile card games (pitch-jittered pink-noise cardstock, padded-felt thuds, inharmonic ceramic chips)

class CasinoAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.whiteBuffer = null;
    this.pinkBuffer = null;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.buildNoiseBuffers();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  buildNoiseBuffers() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.45);

    // Crisp white noise for short transients
    const white = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const wData = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.whiteBuffer = white;

    // Warm pink noise (Paul Kellet 3-pole filter) for realistic paper/wool-felt friction
    const pink = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const wn = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.96900 * b2 + wn * 0.1538520;
      b3 = 0.86650 * b3 + wn * 0.3104856;
      b4 = 0.55000 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.085;
      b6 = wn * 0.115926;
    }
    this.pinkBuffer = pink;
  }

  jitter(spread = 0.05) {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  ready() {
    if (!this.enabled) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state !== 'closed');
  }

  // Pink-noise shoe-lip pull + sweeping wool-felt friction + subtle paper body resonance
  playCardDeal() {
    if (!this.ready() || !this.pinkBuffer) return;
    const now = this.ctx.currentTime;
    const j = this.jitter(0.055);

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600 * j, now);
    bp.frequency.exponentialRampToValueAtTime(820 * j, now + 0.095);
    bp.Q.value = 1.25;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.12, 0.12);

    // Subtle 420Hz cardstock body resonance
    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(420 * j, now);
    body.frequency.exponentialRampToValueAtTime(210 * j, now + 0.032);
    bGain.gain.setValueAtTime(0.0001, now);
    bGain.gain.linearRampToValueAtTime(0.035, now + 0.004);
    bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
    body.connect(bGain);
    bGain.connect(this.ctx.destination);
    body.start(now);
    body.stop(now + 0.04);
  }

  // Soft padded-felt touchdown tap (145Hz damped sine thud + 1700Hz crisp edge settle)
  playCardLand(volume = 1) {
    if (!this.ready() || !this.whiteBuffer) return;
    const now = this.ctx.currentTime;
    const j = this.jitter(0.05);

    const thud = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(155 * j, now);
    thud.frequency.exponentialRampToValueAtTime(78 * j, now + 0.032);
    tGain.gain.setValueAtTime(0.0001, now);
    tGain.gain.linearRampToValueAtTime(0.095 * volume, now + 0.003);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    thud.connect(tGain);
    tGain.connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.045);

    const edge = this.ctx.createBufferSource();
    edge.buffer = this.whiteBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1750 * j, now);
    hp.Q.value = 1.8;
    const eGain = this.ctx.createGain();
    eGain.gain.setValueAtTime(0.0001, now);
    eGain.gain.linearRampToValueAtTime(0.045 * volume, now + 0.002);
    eGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
    edge.connect(hp);
    hp.connect(eGain);
    eGain.connect(this.ctx.destination);
    edge.start(now, Math.random() * 0.1, 0.025);
  }

  // Velvet air-turn whoosh followed by padded-felt landing tap
  playCardFlip() {
    if (!this.ready() || !this.pinkBuffer) return;
    const now = this.ctx.currentTime;
    const j = this.jitter(0.05);

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920 * j, now);
    bp.frequency.exponentialRampToValueAtTime(1900 * j, now + 0.035);
    bp.frequency.exponentialRampToValueAtTime(760 * j, now + 0.08);
    bp.Q.value = 1.3;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.022);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.082);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.14, 0.095);

    setTimeout(() => this.playCardLand(0.75), 40);
  }

  // Smooth felt brush + soft acrylic discard-tray tock
  playCardSweep() {
    if (!this.ready() || !this.pinkBuffer) return;
    const now = this.ctx.currentTime;
    const j = this.jitter(0.04);

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450 * j, now);
    bp.frequency.exponentialRampToValueAtTime(520 * j, now + 0.16);
    bp.Q.value = 0.95;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.175);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.12, 0.19);

    // Subtle acrylic tray drop tock
    setTimeout(() => {
      if (!this.ready()) return;
      const t = this.ctx.currentTime;
      const tock = this.ctx.createOscillator();
      const tg = this.ctx.createGain();
      tock.type = 'triangle';
      tock.frequency.setValueAtTime(320 * j, t);
      tock.frequency.exponentialRampToValueAtTime(175 * j, t + 0.028);
      tg.gain.setValueAtTime(0.0001, t);
      tg.gain.linearRampToValueAtTime(0.055, t + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
      tock.connect(tg);
      tg.connect(this.ctx.destination);
      tock.start(t);
      tock.stop(t + 0.036);
    }, 135);
  }

  // 4-partial inharmonic ceramic-plate poker chip click + felt thud
  playChipClick(pitchShift = 1, volume = 1) {
    if (!this.ready() || !this.whiteBuffer) return;
    const now = this.ctx.currentTime;
    const f0 = 2150 * this.jitter(0.05) * pitchShift;

    // 6ms crisp high-passed transient tick
    const tick = this.ctx.createBufferSource();
    tick.buffer = this.whiteBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3400, now);
    const tickG = this.ctx.createGain();
    tickG.gain.setValueAtTime(0.0001, now);
    tickG.gain.linearRampToValueAtTime(0.075 * volume, now + 0.001);
    tickG.gain.exponentialRampToValueAtTime(0.0001, now + 0.007);
    tick.connect(hp);
    hp.connect(tickG);
    tickG.connect(this.ctx.destination);
    tick.start(now, Math.random() * 0.08, 0.01);

    // 4 ceramic-plate inharmonic partials
    const partials = [
      [1.0, 0.045, 0.042],
      [1.59, 0.036, 0.036],
      [2.14, 0.028, 0.030],
      [2.65, 0.020, 0.026]
    ];
    for (const [ratio, amp, dur] of partials) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0 * ratio, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(amp * volume, now + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.005);
    }

    // Soft wool-felt base thud
    const thud = this.ctx.createOscillator();
    const thG = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(240 * this.jitter(0.04), now);
    thud.frequency.exponentialRampToValueAtTime(115, now + 0.022);
    thG.gain.setValueAtTime(0.0001, now);
    thG.gain.linearRampToValueAtTime(0.06 * volume, now + 0.002);
    thG.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    thud.connect(thG);
    thG.connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.03);
  }

  playChipToss() {
    this.playChipClick(0.98, 1.0);
    setTimeout(() => this.playChipClick(1.06, 0.45), 26);
  }

  playChipCascade(count = 4) {
    if (!this.ready()) return;
    const total = Math.max(2, Math.min(6, count));
    for (let i = 0; i < total; i++) {
      const pitch = 0.96 + i * 0.035;
      const vol = 0.72 + (i / total) * 0.28;
      setTimeout(() => this.playChipClick(pitch, vol), i * 48);
    }
  }

  playChipSweep() {
    if (!this.ready() || !this.pinkBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, now);
    lp.frequency.exponentialRampToValueAtTime(340, now + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.022);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 0.12, 0.18);
    setTimeout(() => this.playChipClick(0.9, 0.35), 22);
  }

  // Warm marimba/Rhodes-style harmonic tone (fundamental + soft 2nd harmonic)
  playWarmTone(freq, delay, duration, peak = 0.075) {
    const now = this.ctx.currentTime + delay;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const gain2 = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    gain2.gain.setValueAtTime(0.0001, now);
    gain2.gain.linearRampToValueAtTime(peak * 0.18, now + 0.008);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.55);

    osc1.connect(gain);
    osc2.connect(gain2);
    gain.connect(this.ctx.destination);
    gain2.connect(this.ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.03);
    osc2.stop(now + duration + 0.03);
  }

  playWin() {
    if (!this.ready()) return;
    this.playWarmTone(523.25, 0, 0.22, 0.068);
    this.playWarmTone(659.25, 0.075, 0.28, 0.07);
    this.playWarmTone(783.99, 0.15, 0.36, 0.062);
  }

  playBlackjack() {
    if (!this.ready()) return;
    this.playWarmTone(523.25, 0, 0.24, 0.078);
    this.playWarmTone(659.25, 0.07, 0.24, 0.078);
    this.playWarmTone(783.99, 0.14, 0.28, 0.082);
    this.playWarmTone(1046.5, 0.23, 0.52, 0.095);
  }

  playPush() {
    if (!this.ready()) return;
    this.playWarmTone(392.0, 0, 0.16, 0.048);
    this.playWarmTone(392.0, 0.11, 0.2, 0.038);
  }

  playBust() {
    if (!this.ready()) return;
    this.playWarmTone(246.94, 0, 0.18, 0.062);
    this.playWarmTone(196.0, 0.085, 0.26, 0.056);
  }

  playShuffle() {
    if (!this.ready()) return;
    for (let i = 0; i < 6; i++) {
      setTimeout(() => this.playCardDeal(), i * 44);
    }
    setTimeout(() => this.playCardLand(0.95), 290);
  }

  playRoomUnlock() {
    if (!this.ready()) return;
    this.playWarmTone(587.33, 0, 0.22, 0.08);
    this.playWarmTone(880.0, 0.09, 0.28, 0.082);
    this.playWarmTone(1174.66, 0.19, 0.55, 0.092);
  }
}

export const audio = new CasinoAudio();
