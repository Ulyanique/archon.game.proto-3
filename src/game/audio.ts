import * as THREE from 'three';

// Процедурный звук на Web Audio API: пространственные эффекты, окклюзия, эмбиент и динамическая музыка.
export class AudioManager {
  ac!: AudioContext;
  master!: GainNode; musicG!: GainNode; sfxG!: GainNode; ambG!: GainNode;
  noise!: AudioBuffer;
  ready = false;
  occluded: ((p: THREE.Vector3) => boolean) | null = null;
  vol = { master: 0.8, music: 0.6, sfx: 0.8, ambient: 0.7 };
  private windG!: GainNode; private droneG!: GainNode; private humG!: GainNode; private subG!: GainNode; private padG!: GainNode;
  private musicLevel = 0; private seq = 0; private nextT = 0; private timer: number | null = null;
  private delay!: DelayNode;
  private rev!: ConvolverNode; private revGain!: GainNode; private revIR: Record<string, AudioBuffer> = {};

  init() {
    if (this.ready) { this.ac.resume(); return; }
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    this.ac = new AC();
    const ac = this.ac;
    this.master = ac.createGain(); this.master.connect(ac.destination);
    this.musicG = ac.createGain(); this.sfxG = ac.createGain(); this.ambG = ac.createGain();
    this.delay = ac.createDelay(1.5); this.delay.delayTime.value = 0.6;
    const fb = ac.createGain(); fb.gain.value = 0.45; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
    this.delay.connect(lp); lp.connect(fb); fb.connect(this.delay);
    this.musicG.connect(this.master); this.musicG.connect(this.delay); lp.connect(this.master);
    this.sfxG.connect(this.master); this.ambG.connect(this.master);
    this.rev = ac.createConvolver(); this.rev.normalize = true;
    this.revGain = ac.createGain(); this.revGain.gain.value = 0;
    this.rev.connect(this.revGain); this.revGain.connect(this.master);
    this.sfxG.connect(this.rev);
    for (const k of ['bunker', 'ruin', 'street'] as const) this.revIR[k] = this.makeIR(k);
    const len = ac.sampleRate * 2;
    this.noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = this.noise.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = (w * 0.4 + b * 6) * 0.6; }
    this.setVolumes(this.vol);
    this.buildAmbient();
    this.nextT = ac.currentTime + 0.2;
    this.timer = window.setInterval(() => this.schedule(), 40);
    this.ready = true;
  }

  setVolumes(v: { master: number; music: number; sfx: number; ambient: number }) {
    this.vol = v;
    if (!this.ready) return;
    this.master.gain.value = v.master; this.musicG.gain.value = v.music * 0.8; this.sfxG.gain.value = v.sfx; this.ambG.gain.value = v.ambient * 0.8;
  }

  private buildAmbient() {
    const ac = this.ac;
    const src = ac.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.6;
    this.windG = ac.createGain(); this.windG.gain.value = 0.25;
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.07; const lg = ac.createGain(); lg.gain.value = 0.12; lfo.connect(lg); lg.connect(this.windG.gain); lfo.start();
    const lfo2 = ac.createOscillator(); lfo2.frequency.value = 0.04; const lg2 = ac.createGain(); lg2.gain.value = 180; lfo2.connect(lg2); lg2.connect(bp.frequency); lfo2.start();
    src.connect(bp); bp.connect(this.windG); this.windG.connect(this.ambG); src.start();
    this.droneG = ac.createGain(); this.droneG.gain.value = 0.18;
    const dl = ac.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 220;
    for (const [f, t] of [[41.2, 'sawtooth'], [55.3, 'sine'], [82.7, 'triangle']] as [number, OscillatorType][]) {
      const o = ac.createOscillator(); o.type = t; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 12;
      const g = ac.createGain(); g.gain.value = t === 'sawtooth' ? 0.12 : 0.3; o.connect(g); g.connect(dl); o.start();
    }
    dl.connect(this.droneG); this.droneG.connect(this.ambG);
    this.humG = ac.createGain(); this.humG.gain.value = 0;
    const ho = ac.createOscillator(); ho.type = 'square'; ho.frequency.value = 50; const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 160;
    ho.connect(hf); hf.connect(this.humG); this.humG.connect(this.ambG); ho.start();
    this.subG = ac.createGain(); this.subG.gain.value = 0;
    for (const f of [36, 54]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ac.createGain(); g.gain.value = f === 36 ? 0.7 : 0.3; o.connect(g); g.connect(this.subG); o.start(); }
    this.subG.connect(this.musicG);
    this.padG = ac.createGain(); this.padG.gain.value = 0;
    const pf = ac.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 500;
    for (const f of [110, 164.8, 196.0]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 20; const g = ac.createGain(); g.gain.value = 0.05; o.connect(g); g.connect(pf); o.start(); }
    pf.connect(this.padG); this.padG.connect(this.musicG);
  }
  private makeIR(kind: 'bunker' | 'ruin' | 'street'): AudioBuffer {
    const ac = this.ac, rt = kind === 'bunker' ? 1.8 : kind === 'ruin' ? 0.9 : 0.4;
    const len = Math.floor(ac.sampleRate * rt), buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.2) * (ch ? 0.9 : 1); }
    return buf;
  }

  setReverb(zone: 'bunker' | 'ruin' | 'street' | 'none', wet = 0.18) {
    if (!this.ready) return; const ac = this.ac, t = ac.currentTime;
    if (zone === 'none') { this.revGain.gain.setTargetAtTime(0, t, 0.6); return; }
    this.rev.buffer = this.revIR[zone] ?? this.revIR.street;
    this.revGain.gain.setTargetAtTime(wet, t, 0.6);
  }
  private oneShotT = 0;
  tickAmbient(dt: number, archetype?: string, inBunker = false) {
    if (!this.ready) return; this.oneShotT -= dt; if (this.oneShotT > 0) return;
    this.oneShotT = 8 + Math.random() * 14;
    const t = this.ac.currentTime;
    if (inBunker || archetype === 'mining') { if (Math.random() < 0.6) { this.burst(this.ambG, t, 0.12, 800, 300, 2, 0.06, 'bandpass'); this.tone(this.ambG, t + 0.08, 120, 80, 0.18, 0.04); } }
    else if (archetype === 'radio') { if (Math.random() < 0.5) this.burst(this.ambG, t, 0.9, 2800, 1200, 3, 0.07, 'bandpass'); }
    else if (archetype === 'farm') { if (Math.random() < 0.4) this.tone(this.ambG, t, 180, 120, 0.7, 0.04, 'triangle'); }
    else if (archetype === 'deadnode' || archetype === 'checkpoint') { if (Math.random() < 0.35) this.burst(this.ambG, t, 1.2, 500, 120, 0.9, 0.09, 'lowpass'); }
    else if (Math.random() < 0.25) this.burst(this.ambG, t, 0.6, 900, 300, 0.8, 0.05, 'highpass');
  }

  update(dt: number, cam: THREE.Camera, st: { threat: number; area: string; archetype?: string; night: number; speed: number }) {
    if (!this.ready) return;
    const ac = this.ac, t = ac.currentTime;
    const L = ac.listener; const p = cam.position;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z; }
        const target = st.threat >= 2 ? 1 : st.threat >= 1 ? 0.5 : 0;
    this.musicLevel += (target - this.musicLevel) * Math.min(1, dt * 0.6);
    const inSet = st.area === 'settlement', inBun = st.area === 'bunker';
    let windBase = inBun ? 0.04 : inSet ? 0.15 : 0.28;
    let droneBase = inBun ? 0.28 : 0.15;
    let humBase = inSet || inBun ? (inBun ? 0.25 : 0.1) : 0;
    if (inSet && st.archetype) {
      if (st.archetype === 'mining') { windBase = 0.18; droneBase = 0.18; humBase = 0.14; }
      else if (st.archetype === 'checkpoint') { windBase = 0.22; humBase = 0.05; }
      else if (st.archetype === 'farm') { windBase = 0.12; humBase = 0.06; }
      else if (st.archetype === 'radio') { windBase = 0.2; droneBase = 0.20; humBase = 0.12; }
      else if (st.archetype === 'deadnode') { windBase = 0.32; droneBase = 0.08; humBase = 0; }
    }
    if (!inSet && !inBun && st.area === 'ruin') { windBase = 0.30; humBase = 0; }
    this.windG.gain.setTargetAtTime(windBase + st.night * 0.05, t, 1);
    this.droneG.gain.setTargetAtTime(droneBase + st.night * 0.1, t, 2);
    this.humG.gain.setTargetAtTime(humBase, t, 1.5);
    this.subG.gain.setTargetAtTime(this.musicLevel * 0.55, t, 0.4);
    this.padG.gain.setTargetAtTime(inSet && this.musicLevel < 0.1 ? 0.05 : 0, t, 3);
    void dt;
  }

  private schedule() {
    const ac = this.ac; if (!ac || ac.state !== 'running') return;
    const spb = 60 / 72 / 4;
    while (this.nextT < ac.currentTime + 0.15) {
      const s = this.seq % 16, t = this.nextT;
      if (this.musicLevel > 0.55) {
        if ([0, 6, 10, 13].includes(s) || (s === 15 && Math.random() < 0.3)) this.kick(t, 0.9);
        if (s === 4 || s === 12) this.snare(t);
        if (Math.random() < 0.35) this.tick(t, 0.04 + Math.random() * 0.05);
        if (s === 0) this.bassNote(t, [36.7, 32.7, 43.7, 36.7][Math.floor(this.seq / 16) % 4]);
      } else if (this.musicLevel > 0.15) {
        if (s === 0 && this.seq % 32 === 0) this.kick(t, 0.5);
        if (Math.random() < 0.06) this.tick(t, 0.05);
      }
      this.nextT += spb; this.seq++;
    }
  }
  private env(g: GainNode, t: number, a: number, d: number, peak: number) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  private kick(t: number, v: number) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.22); this.env(g, t, 0.005, 0.4, v);
    o.connect(g); g.connect(this.musicG); o.start(t); o.stop(t + 0.5);
  }
  private snare(t: number) {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noise; const g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 1.2;
    this.env(g, t, 0.003, 0.18, 0.3); s.connect(f); f.connect(g); g.connect(this.musicG); s.start(t, Math.random()); s.stop(t + 0.25);
  }
  private tick(t: number, v: number) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = 600 + Math.random() * 2400;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; this.env(g, t, 0.002, 0.05, v); o.connect(f); f.connect(g); g.connect(this.musicG); o.start(t); o.stop(t + 0.08);
  }
  private bassNote(t: number, hz: number) {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = hz; f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(70, t + 1.4);
    this.env(g, t, 0.02, 1.6, 0.35); o.connect(f); f.connect(g); g.connect(this.musicG); o.start(t); o.stop(t + 2);
  }

  // ---------- Эффекты ----------
  private out(pos?: THREE.Vector3): AudioNode {
    if (!pos) return this.sfxG;
    const ac = this.ac, p = ac.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 5; p.rolloffFactor = 1.3; p.maxDistance = 600;
    p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z;
    if (this.occluded && this.occluded(pos)) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 650; f.connect(p); p.connect(this.sfxG); return f; }
    p.connect(this.sfxG); return p;
  }
  private burst(dest: AudioNode, t: number, dur: number, f0: number, f1: number, q: number, peak: number, type: BiquadFilterType = 'lowpass') {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noise; const f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, 0.003, dur, peak); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.1);
  }
  private tone(dest: AudioNode, t: number, f0: number, f1: number, dur: number, peak: number, type: OscillatorType = 'sine') {
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur); this.env(g, t, 0.004, dur, peak); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  shot(pos: THREE.Vector3 | undefined, snd = 1, energy = false) {
    if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos);
    if (energy) { this.tone(o, t, 1400, 180, 0.28, 0.35, 'sawtooth'); this.burst(o, t, 0.15, 5000, 800, 1, 0.12, 'bandpass'); return; }
    this.burst(o, t, 0.12 + 0.1 * snd, 5200, 500, 0.8, 0.6 * snd, 'lowpass'); this.tone(o, t, 150, 45, 0.18 * snd, 0.5 * snd);
    this.burst(o, t + 0.04, 0.5 * snd, 900, 120, 0.5, 0.15 * snd);
  }
  explosion(pos: THREE.Vector3, big = 1) {
    if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos);
    this.burst(o, t, 1.6 * big, 3000, 70, 0.7, 1.4); this.tone(o, t, 90, 24, 1.2 * big, 1.3); this.burst(o, t + 0.06, 2.4, 600, 60, 0.5, 0.5);
  }
  step(speed: number, crouch: boolean, surface: 'concrete' | 'metal' | 'dirt' | 'grass' | 'water' = 'dirt') {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const vol = (crouch ? 0.05 : 0.11) * Math.min(1.6, speed / 4);
    switch (surface) {
      case 'metal':
        this.burst(this.sfxG, t, 0.07, 1800 + Math.random() * 600, 700, 2.4, vol * 0.85, 'bandpass');
        this.tone(this.sfxG, t, 240 + Math.random() * 60, 120, 0.06, vol * 0.35, 'triangle');
        break;
      case 'concrete':
        this.burst(this.sfxG, t, 0.07, 900 + Math.random() * 300, 260, 1.6, vol * 0.9, 'bandpass');
        break;
      case 'water':
        this.burst(this.sfxG, t, 0.16, 1400 + Math.random() * 500, 400, 0.9, vol * 0.8, 'bandpass');
        this.burst(this.sfxG, t + 0.04, 0.1, 700, 200, 1.4, vol * 0.4, 'lowpass');
        break;
      case 'grass':
        this.burst(this.sfxG, t, 0.11, 2600 + Math.random() * 900, 900, 0.7, vol * 0.55, 'highpass');
        break;
      default:
        this.burst(this.sfxG, t, 0.09, 420 + Math.random() * 200, 120, 1.2, vol, 'bandpass');
    }
  }
  impact(kind: 'flesh' | 'armor' | 'metal' | 'concrete' | 'headshot') {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    if (kind === 'headshot') {
      this.burst(this.sfxG, t, 0.1, 2200, 500, 2.2, 0.5, 'bandpass');
      this.tone(this.sfxG, t, 900, 300, 0.09, 0.28, 'square');
      return;
    }
    if (kind === 'armor') { this.burst(this.sfxG, t, 0.06, 3200, 1400, 3, 0.3, 'bandpass'); this.tone(this.sfxG, t, 700, 380, 0.05, 0.12, 'square'); return; }
    if (kind === 'metal') { this.burst(this.sfxG, t, 0.12, 2600, 800, 2.5, 0.35, 'bandpass'); this.tone(this.sfxG, t, 520, 240, 0.14, 0.16, 'triangle'); return; }
    if (kind === 'concrete') { this.burst(this.sfxG, t, 0.09, 1200, 320, 1.2, 0.3, 'bandpass'); return; }
    this.burst(this.sfxG, t, 0.08, 700, 200, 1.0, 0.34, 'lowpass');
  }
  hit(pos: THREE.Vector3, machine: boolean) { if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos); if (machine) { this.tone(o, t, 1100 + Math.random() * 400, 400, 0.12, 0.35, 'square'); } this.burst(o, t, 0.1, 1500, 300, 1, 0.4, 'bandpass'); }
  thud(pos: THREE.Vector3, mass = 1) { if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos); this.burst(o, t, 0.25, 800, 100, 0.8, 0.3 * mass); this.tone(o, t, 120, 50, 0.2, 0.3 * mass); }
  door(pos: THREE.Vector3) { if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos); this.tone(o, t, 95, 60, 1.0, 0.35, 'sawtooth'); this.burst(o, t, 1.0, 600, 200, 1, 0.12, 'bandpass'); }
  alert(pos: THREE.Vector3) { if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos); this.tone(o, t, 880, 880, 0.12, 0.2, 'square'); this.tone(o, t + 0.14, 660, 660, 0.12, 0.2, 'square'); }
  radio(pos: THREE.Vector3) { if (!this.ready) return; const t = this.ac.currentTime, o = this.out(pos); this.burst(o, t, 1.3, 2500, 900, 3, 0.25, 'bandpass'); this.tone(o, t + 0.4, 300, 260, 0.6, 0.08, 'triangle'); }
  reload() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(this.sfxG, t, 0.05, 3000, 2500, 3, 0.25, 'bandpass'); this.burst(this.sfxG, t + 0.35, 0.06, 2000, 1500, 3, 0.3, 'bandpass'); }
  click() { if (!this.ready) return; this.burst(this.sfxG, this.ac.currentTime, 0.03, 4000, 3000, 2, 0.2, 'bandpass'); }
  ui(kind: 'good' | 'bad' | 'tick' = 'tick') { if (!this.ready) return; const t = this.ac.currentTime; if (kind === 'good') { this.tone(this.sfxG, t, 520, 780, 0.15, 0.12); } else if (kind === 'bad') { this.tone(this.sfxG, t, 200, 120, 0.25, 0.15, 'square'); } else this.tone(this.sfxG, t, 900, 700, 0.04, 0.06); }
  hurt() { if (!this.ready) return; const t = this.ac.currentTime; this.burst(this.sfxG, t, 0.25, 600, 120, 0.8, 0.5); this.tone(this.sfxG, t, 100, 50, 0.3, 0.4); }
  geiger(vol = 0.6) { if (!this.ready) return; const t = this.ac.currentTime; this.burst(this.sfxG, t, 0.018, 2600 + Math.random() * 800, 1500, 7, vol * 0.5, 'bandpass'); }
  dispose() { if (this.timer) clearInterval(this.timer); this.ac?.close(); }
}
