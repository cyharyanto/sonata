// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: the sketch sound.
   A small Web Audio synthesiser so a person can decide by ear. It makes sound from the written notes
   as they play; nothing is recorded, and the final sound belongs to whoever finishes the music. */
(function (root) {
'use strict';
const Core = root.Core;
let ctx = null, master = null, reverb = null, noiseBuf = null;
let session = null;

function ensure() {
  if (ctx) return ctx;
  const AC = root.AudioContext || root.webkitAudioContext;
  if (!AC) throw new Error('This browser has no Web Audio.');
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
  master = ctx.createGain(); master.gain.value = 0.6;
  master.connect(comp); comp.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * 1.9);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
  reverb = ctx.createConvolver(); reverb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.3;
  reverb.connect(wet); wet.connect(master);
  const nlen = Math.floor(ctx.sampleRate * 2);
  noiseBuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
  return ctx;
}

function kindFor(gm) {
  if (gm <= 3 || gm === 6 || gm === 7) return 'piano';
  if (gm <= 5) return 'epiano';
  if (gm === 12 || gm === 13) return 'mallet';
  if (gm <= 14) return 'bell';
  if (gm === 15) return 'pluck';
  if (gm <= 23) return 'organ';
  if (gm <= 31) return 'pluck';
  if (gm <= 39) return 'bass';
  if (gm <= 44) return 'strings';
  if (gm === 45) return 'pizz';
  if (gm === 46) return 'harp';
  if (gm === 47) return 'timp';
  if (gm <= 51) return 'strings';
  if (gm <= 54) return 'choir';
  if (gm <= 63) return 'brass';
  if (gm <= 71) return 'reed';
  if (gm <= 79) return 'flute';
  if (gm <= 87) return 'lead';
  if (gm <= 103) return 'pad';
  if (gm <= 107) return 'pluck';
  if (gm === 108) return 'mallet';
  if (gm <= 111) return 'reed';
  if (gm === 112) return 'bell';
  if (gm <= 115) return 'mallet';
  if (gm <= 118) return 'timp';
  return 'pad';
}

const LEVEL = { piano: 0.8, epiano: 0.7, bell: 0.5, mallet: 0.8, organ: 0.3, pluck: 0.6, pizz: 0.75, harp: 0.6, bass: 0.85, strings: 0.26, choir: 0.4, pad: 0.34, brass: 0.34, reed: 0.24, flute: 0.6, lead: 0.24, timp: 1.0 };

function osc(type, freq, t, stop, detune) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (detune) o.detune.setValueAtTime(detune, t);
  o.start(t); o.stop(stop);
  return o;
}
function lowpass(freq, q) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q || 0.7; return f; }
function clampf(x, a, b) { return Math.max(a, Math.min(b, x)); }

/* One pitched note. */
function voice(kind, dest, t, dur, midi, vel) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const peak = Math.pow(vel / 127, 1.7) * (LEVEL[kind] || 0.4);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.connect(dest);
  const sustainEnv = (attack, sustain, decayTc, release) => {
    const a = Math.min(attack, Math.max(0.004, dur * 0.4));
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (sustain < 1) g.gain.setTargetAtTime(peak * sustain, t + a, decayTc);
    g.gain.setTargetAtTime(0, t + Math.max(dur, a + 0.01), release / 3);
    return t + Math.max(dur, a + 0.01) + release * 1.6 + 0.05;
  };
  const ringEnv = (attack, tc, total, damp) => {
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, tc);
    if (damp) g.gain.setTargetAtTime(0, t + Math.max(dur, attack + 0.02), 0.05);
    return t + (damp ? Math.min(total, Math.max(dur, 0.05) + 0.4) : total);
  };
  let end;
  if (kind === 'piano' || kind === 'epiano') {
    end = ringEnv(0.004, kind === 'piano' ? 0.55 : 0.8, 3.2, true);
    const lp = lowpass(clampf(f * 5 + vel * 20, 700, 7000)); lp.connect(g);
    osc(kind === 'piano' ? 'triangle' : 'sine', f, t, end).connect(lp);
    const o2 = osc('sine', f * 2, t, end); const g2 = ctx.createGain(); g2.gain.value = kind === 'piano' ? 0.28 : 0.14; o2.connect(g2); g2.connect(lp);
    if (kind === 'piano') { const o3 = osc('sawtooth', f, t, end, 4); const g3 = ctx.createGain(); g3.gain.value = 0.12; o3.connect(g3); g3.connect(lp); }
  } else if (kind === 'bell') {
    end = ringEnv(0.002, 0.42, 2.4, false);
    const car = osc('sine', f, t, end);
    const mod = osc('sine', f * 3.01, t, end); const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.6, t); mg.gain.setTargetAtTime(0, t, 0.16);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g);
  } else if (kind === 'mallet') {
    end = ringEnv(0.002, 0.13, 0.9, false);
    osc('sine', f, t, end).connect(g);
    const o2 = osc('sine', f * 4, t, end); const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.3, t); g2.gain.setTargetAtTime(0, t, 0.03); o2.connect(g2); g2.connect(g);
  } else if (kind === 'organ') {
    end = sustainEnv(0.012, 1, 0.1, 0.07);
    [1, 2, 3, 4].forEach((h, i) => { const o = osc('sine', f * h, t, end); const gg = ctx.createGain(); gg.gain.value = [1, 0.5, 0.25, 0.12][i]; o.connect(gg); gg.connect(g); });
  } else if (kind === 'pluck' || kind === 'pizz' || kind === 'harp') {
    const tc = kind === 'pizz' ? 0.09 : kind === 'harp' ? 0.6 : 0.34;
    end = ringEnv(0.003, tc, kind === 'pizz' ? 0.6 : 2.6, kind !== 'harp');
    const lp = lowpass(clampf(f * 8, 800, 9000), 1.2);
    lp.frequency.setValueAtTime(clampf(f * 8, 800, 9000), t); lp.frequency.setTargetAtTime(clampf(f * 1.6, 300, 3000), t, 0.07);
    osc('sawtooth', f, t, end).connect(lp); lp.connect(g);
  } else if (kind === 'bass') {
    end = sustainEnv(0.008, 0.72, 0.2, 0.08);
    const lp = lowpass(clampf(380 + vel * 7, 300, 1400), 1); lp.connect(g);
    osc('triangle', f, t, end).connect(lp);
    const o2 = osc('sawtooth', f, t, end); const g2 = ctx.createGain(); g2.gain.value = 0.3; o2.connect(g2); g2.connect(lp);
  } else if (kind === 'strings') {
    end = sustainEnv(0.07, 1, 0.1, 0.16);
    const lp = lowpass(clampf(f * 5 + vel * 10, 500, 3800)); lp.connect(g);
    osc('sawtooth', f, t, end, -7).connect(lp); osc('sawtooth', f, t, end, 7).connect(lp);
  } else if (kind === 'choir' || kind === 'pad') {
    end = sustainEnv(0.2, 1, 0.1, 0.45);
    const lp = lowpass(clampf(f * 4, 500, 1900)); lp.connect(g);
    osc('triangle', f, t, end, -5).connect(lp);
    const o2 = osc('sawtooth', f, t, end, 6); const g2 = ctx.createGain(); g2.gain.value = 0.25; o2.connect(g2); g2.connect(lp);
  } else if (kind === 'brass') {
    end = sustainEnv(0.03, 0.9, 0.15, 0.1);
    const top = clampf(f * 6 + vel * 12, 1100, 5200);
    const lp = lowpass(f * 1.4, 1.6);
    lp.frequency.setValueAtTime(clampf(f * 1.4, 300, 2000), t); lp.frequency.linearRampToValueAtTime(top, t + 0.05); lp.frequency.setTargetAtTime(top * 0.62, t + 0.05, 0.22);
    lp.connect(g);
    osc('sawtooth', f, t, end, -4).connect(lp); osc('sawtooth', f, t, end, 5).connect(lp);
  } else if (kind === 'reed') {
    end = sustainEnv(0.03, 0.92, 0.12, 0.09);
    const lp = lowpass(clampf(f * 4, 800, 3200), 1); lp.connect(g);
    osc('square', f, t, end).connect(lp);
  } else if (kind === 'flute') {
    end = sustainEnv(0.05, 1, 0.1, 0.11);
    const o1 = osc('sine', f, t, end); o1.connect(g);
    const o2 = osc('triangle', f, t, end); const g2 = ctx.createGain(); g2.gain.value = 0.22; o2.connect(g2); g2.connect(g);
    const lfo = osc('sine', 5.2, t, end); const lg = ctx.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.005, t + 0.25); lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
  } else if (kind === 'lead') {
    end = sustainEnv(0.012, 0.9, 0.12, 0.09);
    const lp = lowpass(3600, 0.9); lp.connect(g);
    osc('sawtooth', f, t, end).connect(lp);
  } else {   // timp
    end = ringEnv(0.003, 0.38, 1.8, false);
    const o1 = ctx.createOscillator(); o1.type = 'sine';
    o1.frequency.setValueAtTime(f * 1.5, t); o1.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    o1.start(t); o1.stop(end); o1.connect(g);
    const o2 = osc('sine', f * 1.5, t, end); const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.28, t); g2.gain.setTargetAtTime(0, t, 0.12); o2.connect(g2); g2.connect(g);
    noiseHit(g, t, 0.5, 0.03, 'lowpass', 500, 0.7);
  }
}

function noiseHit(dest, t, level, tc, type, freq, q, total) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const off = Math.random() * 1.5;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7;
  const g = ctx.createGain(); g.gain.setValueAtTime(level, t); g.gain.setTargetAtTime(0, t, tc);
  src.connect(f); f.connect(g); g.connect(dest);
  src.start(t, off); src.stop(t + (total || tc * 7 + 0.05));
  return g;
}
function toneHit(dest, t, level, f0, f1, tc, type) {
  const o = ctx.createOscillator(); o.type = type || 'sine';
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + 0.06);
  const g = ctx.createGain(); g.gain.setValueAtTime(level, t); g.gain.setTargetAtTime(0, t, tc);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + tc * 7 + 0.05);
}
const TOM = { 50: 205, 48: 175, 47: 150, 45: 126, 43: 106, 41: 88 };
const HAND = { 60: 400, 61: 300, 62: 340, 63: 265, 64: 195, 65: 480, 66: 380 };

/* One drum hit, by General MIDI percussion key. */
function drum(dest, t, key, vel) {
  const a = Math.pow(vel / 127, 1.6);
  if (key === 35 || key === 36) { toneHit(dest, t, 1.1 * a, 150, 46, 0.085); noiseHit(dest, t, 0.25 * a, 0.006, 'highpass', 1500); }
  else if (key === 38 || key === 40) { noiseHit(dest, t, 0.75 * a, 0.055, 'bandpass', 2100, 0.6); toneHit(dest, t, 0.4 * a, 200, 165, 0.03, 'triangle'); }
  else if (key === 37) { noiseHit(dest, t, 0.5 * a, 0.012, 'bandpass', 2600, 3); toneHit(dest, t, 0.25 * a, 1700, 1700, 0.012); }
  else if (key === 39) { const g = noiseHit(dest, t, 0.0, 0.07, 'bandpass', 1300, 1.1, 0.5); [0.001, 0.012, 0.024].forEach(d => { g.gain.setValueAtTime(0.7 * a, t + d); g.gain.setTargetAtTime(0.1 * a, t + d, 0.004); }); g.gain.setValueAtTime(0.6 * a, t + 0.032); g.gain.setTargetAtTime(0, t + 0.032, 0.06); }
  else if (key === 42 || key === 44) noiseHit(dest, t, 0.3 * a, 0.018, 'highpass', 7600);
  else if (key === 46) noiseHit(dest, t, 0.3 * a, 0.11, 'highpass', 7000);
  else if (key === 49 || key === 57 || key === 52 || key === 55) { noiseHit(dest, t, 0.42 * a, key === 55 ? 0.22 : 0.5, 'highpass', 3600, 0.7, 2.6); noiseHit(dest, t, 0.2 * a, 0.2, 'bandpass', 5200, 2); }
  else if (key === 51 || key === 59) noiseHit(dest, t, 0.22 * a, 0.17, 'highpass', 6200);
  else if (key === 53) { toneHit(dest, t, 0.2 * a, 2650, 2650, 0.12); toneHit(dest, t, 0.12 * a, 3980, 3980, 0.09); }
  else if (TOM[key]) toneHit(dest, t, 0.9 * a, TOM[key] * 1.4, TOM[key], 0.12);
  else if (key === 54) noiseHit(dest, t, 0.26 * a, 0.06, 'highpass', 8200);
  else if (key === 69 || key === 70) noiseHit(dest, t, 0.2 * a, 0.03, 'highpass', 6000);
  else if (key === 56) { toneHit(dest, t, 0.16 * a, 540, 540, 0.07, 'square'); toneHit(dest, t, 0.12 * a, 800, 800, 0.07, 'square'); }
  else if (key === 75 || key === 76 || key === 77) toneHit(dest, t, 0.5 * a, key === 75 ? 2400 : key === 76 ? 1050 : 760, key === 75 ? 2400 : key === 76 ? 1050 : 760, 0.02);
  else if (key === 80 || key === 81) { toneHit(dest, t, 0.22 * a, 4200, 4200, key === 80 ? 0.04 : 0.28); toneHit(dest, t, 0.1 * a, 6300, 6300, key === 80 ? 0.03 : 0.2); }
  else if (HAND[key]) toneHit(dest, t, 0.7 * a, HAND[key] * 1.15, HAND[key], 0.07);
  else noiseHit(dest, t, 0.3 * a, 0.03, 'bandpass', 3000, 1);
}

function stop() {
  if (!session) return;
  const s = session; session = null;
  clearInterval(s.timer);
  try {
    const now = ctx.currentTime;
    s.gain.gain.cancelScheduledValues(now);
    s.gain.gain.setValueAtTime(s.gain.gain.value, now);
    s.gain.gain.linearRampToValueAtTime(0, now + 0.04);
    setTimeout(() => { try { s.gain.disconnect(); s.send.disconnect(); } catch (e) { /* already gone */ } }, 250);
  } catch (e) { /* audio already closed */ }
}

/* The stretches, in ticks, during which the sustain pedal (controller 64) is held down. */
function pedalSpans(extra) {
  const spans = [];
  let down = null;
  for (const ev of extra || []) {
    if (ev[1] !== 0xb0 || ev[2] !== 64) continue;
    if (ev[3] >= 64) { if (down == null) down = ev[0]; }
    else if (down != null) { spans.push([down, ev[0]]); down = null; }
  }
  if (down != null) spans.push([down, Infinity]);
  return spans;
}

/* Play a snap from opts.from to opts.to (seconds). opts.solo: a part id. opts.onEnd: called when it finishes by itself. */
function play(snap, opts) {
  opts = opts || {};
  stop();
  ensure();
  if (ctx.state === 'suspended') ctx.resume();
  const L = Core.layout(snap);
  const from = Math.max(0, opts.from || 0);
  const to = Math.min(L.totalSec, opts.to == null ? L.totalSec : opts.to);
  const gain = ctx.createGain(); gain.gain.value = 1; gain.connect(master);
  const send = ctx.createGain(); send.gain.value = 1; send.connect(reverb);
  const events = [];
  snap.parts.forEach(p => {
    if (opts.solo && p.id !== opts.solo) return;
    if (!p.notes.length) return;
    const bus = ctx.createGain(); bus.gain.value = Math.pow((p.vol == null ? 100 : p.vol) / 127, 1.2) * 1.25;
    let out = bus;
    if (ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, ((p.pan == null ? 64 : p.pan) - 64) / 64)); bus.connect(pan); out = pan; }
    out.connect(gain);
    const sg = ctx.createGain(); sg.gain.value = p.drums ? 0.14 : 0.3; out.connect(sg); sg.connect(send);
    const kind = p.drums ? null : kindFor(p.gm);
    const held = p.drums ? [] : pedalSpans(p.extra);
    for (const n of p.notes) {
      const s = Core.tickToSec(L, n[0]);
      let e = Core.tickToSec(L, n[0] + n[1]);
      if (held.length) {
        // a note that ends while the sustain pedal is down rings until the pedal comes up
        const end = n[0] + n[1];
        let lo = 0, hi = held.length - 1, k = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (held[mid][0] <= end) { k = mid; lo = mid + 1; } else hi = mid - 1; }
        if (k >= 0 && end < held[k][1]) e = Math.min(Core.tickToSec(L, Math.min(held[k][1], L.totalTicks)), e + 6);
      }
      if (s >= to || e <= from) continue;
      if (s < from && (p.drums || e - from < 0.12)) continue;
      const st = Math.max(s, from);
      events.push({ s: st, d: Math.min(e, to + 0.05) - st, p: n[2], v: n[3], bus: bus, kind: kind });
    }
  });
  events.sort((a, b) => a.s - b.s);
  const t0 = ctx.currentTime + 0.07;
  const s = { gain: gain, send: send, events: events, i: 0, t0: t0, from: from, to: to, onEnd: opts.onEnd, timer: 0 };
  const tick = () => {
    if (session !== s) return;
    const now = ctx.currentTime, horizon = now + 0.22;
    while (s.i < events.length && t0 + (events[s.i].s - from) < horizon) {
      const ev = events[s.i++];
      const at = Math.max(now + 0.002, t0 + (ev.s - from));
      try { if (ev.kind) voice(ev.kind, ev.bus, at, Math.max(0.04, ev.d), ev.p, ev.v); else drum(ev.bus, at, ev.p, ev.v); } catch (e) { /* skip a note the browser refuses */ }
    }
    if (now > t0 + (to - from) + 0.35) {
      const cb = s.onEnd;
      stop();
      if (cb) cb();
    }
  };
  session = s;
  tick();
  s.timer = setInterval(tick, 40);
}

function position() {
  if (!session || !ctx) return null;
  return Math.max(session.from, Math.min(session.to, session.from + (ctx.currentTime - session.t0)));
}
function playing() { return !!session; }

root.Synth = { play: play, stop: stop, position: position, playing: playing, kindFor: kindFor };
})(typeof self !== 'undefined' ? self : this);
