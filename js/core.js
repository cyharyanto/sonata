// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: the written-notes model.
   Pure functions, no DOM. Loaded by the page; also loads in Node.

   A "snap" is one state of a piece and is never mutated once made:
   { title, purpose, key, ppq, meters:[{t,n,d}], endPin, carry,
     sections:[{id,name,story,len,bpm,feel,pin,sudden}],
     parts:[{id,name,role,gm,drums,vol,pan,ch,notes,ctl,extra}] }
   Time is counted in ticks, snap.ppq to a quarter note (480 unless a file brought its own).
   A section is a stretch at one speed. It may start on any tick, so a named section start is a "moment".
   notes and ctl are [[tick,length,pitch,loudness],...]; ctl holds control notes that came with a file and are not music.
   extra is [[tick,status,data1,data2],...]: pedal, controller and bend events carried through from a file. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const PPQ = 480;

const GM = ['Acoustic Grand Piano', 'Bright Acoustic Piano', 'Electric Grand Piano', 'Honky-tonk Piano', 'Electric Piano 1', 'Electric Piano 2', 'Harpsichord', 'Clavinet',
  'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone', 'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
  'Drawbar Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ', 'Reed Organ', 'Accordion', 'Harmonica', 'Tango Accordion',
  'Acoustic Guitar (nylon)', 'Acoustic Guitar (steel)', 'Electric Guitar (jazz)', 'Electric Guitar (clean)', 'Electric Guitar (muted)', 'Overdriven Guitar', 'Distortion Guitar', 'Guitar Harmonics',
  'Acoustic Bass', 'Electric Bass (finger)', 'Electric Bass (pick)', 'Fretless Bass', 'Slap Bass 1', 'Slap Bass 2', 'Synth Bass 1', 'Synth Bass 2',
  'Violin', 'Viola', 'Cello', 'Contrabass', 'Tremolo Strings', 'Pizzicato Strings', 'Orchestral Harp', 'Timpani',
  'String Ensemble 1', 'String Ensemble 2', 'Synth Strings 1', 'Synth Strings 2', 'Choir Aahs', 'Voice Oohs', 'Synth Voice', 'Orchestra Hit',
  'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet', 'French Horn', 'Brass Section', 'Synth Brass 1', 'Synth Brass 2',
  'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax', 'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
  'Piccolo', 'Flute', 'Recorder', 'Pan Flute', 'Blown Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
  'Lead 1 (square)', 'Lead 2 (sawtooth)', 'Lead 3 (calliope)', 'Lead 4 (chiff)', 'Lead 5 (charang)', 'Lead 6 (voice)', 'Lead 7 (fifths)', 'Lead 8 (bass + lead)',
  'Pad 1 (new age)', 'Pad 2 (warm)', 'Pad 3 (polysynth)', 'Pad 4 (choir)', 'Pad 5 (bowed)', 'Pad 6 (metallic)', 'Pad 7 (halo)', 'Pad 8 (sweep)',
  'FX 1 (rain)', 'FX 2 (soundtrack)', 'FX 3 (crystal)', 'FX 4 (atmosphere)', 'FX 5 (brightness)', 'FX 6 (goblins)', 'FX 7 (echoes)', 'FX 8 (sci-fi)',
  'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Bagpipe', 'Fiddle', 'Shanai',
  'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock', 'Taiko Drum', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal',
  'Guitar Fret Noise', 'Breath Noise', 'Seashore', 'Bird Tweet', 'Telephone Ring', 'Helicopter', 'Applause', 'Gunshot'];

// Comfortable range per General MIDI instrument number: [first, last, lowest, highest].
const RANGES = [
  [0, 7, 28, 103], [8, 8, 60, 108], [9, 9, 72, 108], [10, 10, 60, 96], [11, 11, 53, 89], [12, 12, 45, 96], [13, 13, 65, 108], [14, 14, 60, 79], [15, 15, 48, 84],
  [16, 23, 36, 96], [24, 31, 40, 84], [32, 39, 28, 60],
  [40, 40, 55, 100], [41, 41, 48, 88], [42, 42, 36, 76], [43, 43, 28, 60], [44, 45, 36, 96], [46, 46, 24, 103], [47, 47, 40, 57],
  [48, 51, 36, 96], [52, 54, 41, 84], [55, 55, 36, 84],
  [56, 56, 54, 84], [57, 57, 40, 72], [58, 58, 28, 58], [59, 59, 54, 82], [60, 60, 41, 77], [61, 63, 36, 84],
  [64, 64, 56, 88], [65, 65, 49, 81], [66, 66, 44, 76], [67, 67, 36, 69], [68, 68, 58, 91], [69, 69, 52, 81], [70, 70, 34, 72], [71, 71, 50, 91],
  [72, 72, 74, 102], [73, 75, 60, 96], [76, 79, 55, 96],
  [80, 103, 28, 103], [104, 111, 40, 96], [112, 119, 36, 96], [120, 127, 0, 127]
];
function rangeFor(gm) {
  for (const r of RANGES) if (gm >= r[0] && gm <= r[1]) return [r[2], r[3]];
  return [0, 127];
}
// When a file names a track but gives no instrument number, the name is the best hint.
const NAME_GM = [[/piccolo/i, 72], [/flute|suling/i, 73], [/recorder/i, 74], [/oboe/i, 68], [/clarinet/i, 71], [/bassoon/i, 70], [/sax/i, 65], [/trumpet|cornet/i, 56], [/trombone/i, 57], [/tuba/i, 58], [/horn/i, 60], [/brass/i, 61],
  [/violin|biola|fiddle/i, 40], [/viola/i, 41], [/cello/i, 42], [/contrabass|double bass/i, 43], [/harp/i, 46], [/timpani/i, 47], [/string/i, 48], [/choir|voice|vocal|soprano|alto|tenor|baritone/i, 52],
  [/organ/i, 19], [/accordion/i, 21], [/guitar|gitar/i, 24], [/bass/i, 33], [/marimba/i, 12], [/xylophone/i, 13], [/vibraphone/i, 11], [/glockenspiel/i, 9], [/celesta/i, 8], [/harpsichord/i, 6], [/piano|keyboard/i, 0]];

// Drum names used in the notation, mapped to General MIDI percussion keys (all inside 35-81).
const DRUMS = {
  kick: 36, snare: 38, rim: 37, clap: 39, hat: 42, openhat: 46, pedalhat: 44, crash: 49, ride: 51, ridebell: 53,
  splash: 55, china: 52, tomhi: 50, tommid: 47, tomlo: 43, floor: 41, tamb: 54, shaker: 70, cabasa: 69, cowbell: 56,
  wood: 76, woodlo: 77, tri: 81, trimute: 80, congahi: 63, congalo: 64, bongohi: 60, bongolo: 61, clave: 75,
  timbale: 65, guiro: 73, vibraslap: 58
};
const DRUM_ALIASES = { bd: 36, bass: 36, sd: 38, hh: 42, hihat: 42, chh: 42, ohh: 46, tambourine: 54, woodblock: 76, triangle: 81, tom1: 50, tom2: 47, tom3: 43, sidestick: 37, stick: 37, cymbal: 49, maracas: 70 };
const DRUM_NAME = {};
Object.keys(DRUMS).forEach(k => { DRUM_NAME[DRUMS[k]] = k; });

const ROLES = ['tune', 'bass', 'harmony', 'rhythm', 'colour'];
const ROLE_LABEL = { tune: 'Tune', bass: 'Bass', harmony: 'Harmony', rhythm: 'Rhythm', colour: 'Colour' };
const ROLE_PLAIN = { tune: 'plays the tune', bass: 'plays the low notes', harmony: 'fills the background', rhythm: 'keeps the beat', colour: 'adds accents' };

const NOTE_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

class ChangeError extends Error {
  constructor(code, message, extra) { super(message); this.name = 'ChangeError'; this.code = code; this.extra = extra || null; }
}

/* ---------- small helpers ---------- */

function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function num(x, dflt) { const n = typeof x === 'string' ? parseFloat(x) : x; return typeof n === 'number' && isFinite(n) ? n : dflt; }
function fmtNum(x) { return String(Math.round(x * 1000) / 1000); }
function pitchName(p) { return NOTE_NAMES[p % 12] + (Math.floor(p / 12) - 1); }
function gcd(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }
function lcm(a, b) { return a / gcd(a, b) * b; }
function fmtTime(sec, decimals) {
  const d = decimals == null ? 1 : decimals;
  const scale = Math.pow(10, d);
  const total = Math.round(Math.max(0, sec) * scale) / scale;
  const m = Math.floor(total / 60);
  const r = total - m * 60;
  const whole = Math.floor(r + 1e-9);
  const frac = d > 0 ? (r - whole).toFixed(d).slice(1) : '';
  return m + ':' + String(whole).padStart(2, '0') + frac;
}
function parseTime(str) {
  if (typeof str === 'number') return isFinite(str) && str >= 0 ? str : null;
  const s = String(str == null ? '' : str).trim().replace(',', '.').replace(/\s*(s|sec|secs|seconds?|detik)$/i, '').trim();
  if (!s) return null;
  let m = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (m) return parseInt(m[1], 10) * 60 + parseFloat(m[2]);
  m = /^\d+(?:\.\d+)?$/.exec(s);
  if (m) return parseFloat(s);
  return null;
}
function sortNotes(notes) {
  return notes.slice().sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1] || a[3] - b[3]);
}
function sameNote(a, b) { return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]; }
function sameList(a, b) { return a.length === b.length && a.every((n, k) => sameNote(n, b[k])); }
function safeId(s, dflt) {
  const t = String(s == null ? '' : s).trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^[^A-Za-z]+/, '').replace(/_+$/, '');
  return (t || dflt || 'x').slice(0, 24);
}
/* Tidy a piece of text and keep it to a length. A cut is shown, never silent. */
function cleanText(s, max) {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const m = max || 400;
  return t.length > m ? t.slice(0, m - 1).replace(/\s+\S*$/, '') + '\u2026' : t;
}
function hashStr(s) {
  let h = 0x811c9dc5, k = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h ^= c; h = Math.imul(h, 0x01000193) >>> 0;
    k = Math.imul(k ^ c, 0x5bd1e995) >>> 0; k ^= k >>> 13;
  }
  return ('0000000' + h.toString(16)).slice(-8) + ('0000000' + (k >>> 0).toString(16)).slice(-8) + s.length.toString(36);
}
function encodeNotes(notes) { return notes.map(n => n.join(',')).join(';'); }
function decodeNotes(str) {
  if (!str) return [];
  return str.split(';').map(x => x.split(',').map(Number)).filter(n => n.length === 4 && n.every(isFinite));
}
function uniqueId(base, taken) {
  let id = base, k = 2;
  while (taken.has(id)) id = base + (k++);
  taken.add(id);
  return id;
}

/* ---------- the shape of a snap ---------- */

function ppqOf(snap) { return snap.ppq || PPQ; }
function nominalBar(m, ppq) { return Math.max(1, Math.round(m.n * ppq * 4 / m.d)); }

/* Bring a snap saved by an earlier version of the page up to the present shape. Changes nothing musical. */
function upgradeSnap(s) {
  if (!s || !Array.isArray(s.sections) || !Array.isArray(s.parts)) return s;
  const fine = s.ppq && Array.isArray(s.meters) && s.meters.length && s.sections.every(x => x.len != null) && s.parts.every(p => p.ctl && p.extra);
  if (fine) return s;
  const ppq = s.ppq || PPQ;
  const m = Array.isArray(s.meter) && s.meter.length === 2 ? s.meter : [4, 4];
  const meters = Array.isArray(s.meters) && s.meters.length ? s.meters : [{ t: 0, n: m[0], d: m[1] }];
  const bt = nominalBar(meters[0], ppq);
  const out = Object.assign({}, s, {
    ppq: ppq, meters: meters,
    sections: s.sections.map(x => {
      if (x.len != null) return x;
      const y = Object.assign({}, x, { len: Math.max(1, Math.round(num(x.bars, 1) * bt)) });
      delete y.bars;
      return y;
    }),
    parts: s.parts.map(p => (p.ctl && p.extra) ? p : Object.assign({}, p, { ctl: p.ctl || [], extra: p.extra || [] }))
  });
  delete out.meter;
  return out;
}

function computeLayout(snap) {
  const ppq = ppqOf(snap);
  let tick = 0, us = 0;
  const secs = snap.sections.map(s => {
    const mpqn = clamp(Math.round(60e6 / s.bpm), 1, 16777215);
    const durUs = s.len * mpqn / ppq;
    const o = { id: s.id, t0: tick, t1: tick + s.len, us0: us, us1: us + durUs, mpqn: mpqn, bpm: 60e6 / mpqn };
    tick += s.len; us += durUs;
    return o;
  });
  const total = tick;
  const ms = Array.isArray(snap.meters) && snap.meters.length ? snap.meters : [{ t: 0, n: 4, d: 4 }];
  const bars = [], barM = [];
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (i > 0 && m.t >= total) break;
    const end = i + 1 < ms.length ? Math.min(ms[i + 1].t, total) : total;
    const bl = nominalBar(m, ppq);
    for (let t = i === 0 ? 0 : m.t; t < end; t += bl) { bars.push(t); barM.push(i); }
  }
  if (!bars.length) { bars.push(0); barM.push(0); }
  return { ppq: ppq, secs: secs, totalTicks: total, totalSec: us / 1e6, bars: bars, barM: barM, meters: ms, totalBars: bars.length };
}
const layoutCache = new WeakMap();
function layout(snap) {
  let L = layoutCache.get(snap);
  if (!L) { L = computeLayout(snap); layoutCache.set(snap, L); }
  return L;
}
function barIndex(L, t) {
  let lo = 0, hi = L.bars.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (L.bars[mid] <= t) lo = mid; else hi = mid - 1; }
  return lo;
}
function barNominal(L, bar) { return nominalBar(L.meters[L.barM[clamp(Math.round(bar), 1, L.totalBars) - 1]], L.ppq); }
function barStart(L, bar) {
  const b = Math.round(bar);
  if (b <= 1) return 0;
  if (b > L.totalBars) return L.totalTicks + (b - L.totalBars - 1) * barNominal(L, L.totalBars);
  return L.bars[b - 1];
}
function barEnd(L, bar) { const b = Math.round(bar); return b >= L.totalBars ? Math.max(L.totalTicks, barStart(L, b + 1)) : L.bars[b]; }
function tickToPos(L, t) {
  const i = barIndex(L, Math.max(0, t));
  return { bar: i + 1, beat: (t - L.bars[i]) / L.ppq + 1 };
}
function posToTick(L, bar, beat) { return barStart(L, bar) + Math.round(((beat == null ? 1 : beat) - 1) * L.ppq); }
function sectionAtTick(L, t) {
  let lo = 0, hi = L.secs.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (t < L.secs[mid].t1) hi = mid; else lo = mid + 1; }
  return lo;
}
function tickToSec(L, t) {
  if (!L.secs.length) return 0;
  const s = L.secs[sectionAtTick(L, t)];
  return (s.us0 + (t - s.t0) * s.mpqn / L.ppq) / 1e6;
}
function secToTick(L, sec) {
  const secs = L.secs;
  if (!secs.length) return 0;
  const us = sec * 1e6;
  let lo = 0, hi = secs.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (us < secs[mid].us1) hi = mid; else lo = mid + 1; }
  const s = secs[lo];
  return s.t0 + (us - s.us0) * L.ppq / s.mpqn;
}
function meterText(snap) {
  const L = layout(snap);
  return L.meters.filter((m, i) => i === 0 || m.t < L.totalTicks).map((m, i) => (i === 0 ? '' : 'from bar ' + (barIndex(L, m.t) + 1) + ': ') + m.n + '/' + m.d).join(', ');
}
function secLabel(snap, i) {
  const s = snap.sections[i];
  if (s.name) return s.name;
  if (snap.sections.length === 1) return 'The whole piece';
  return i === 0 ? 'Opening' : 'From ' + fmtTime(computeLayout(snap).secs[i].us0 / 1e6, 1);   // not cached: also called while a change is being built
}

/* A section's time is "fixed" when a later moment or the end is pinned to the clock. */
function isTimeFixed(snap, i) {
  if (snap.endPin != null) return true;
  for (let j = i + 1; j < snap.sections.length; j++) if (snap.sections[j].pin != null) return true;
  return false;
}

/* Set each section's speed so every pinned moment lands on its first tick. Mutates `work`. */
function fitInPlace(work) {
  const ppq = ppqOf(work);
  const S = work.sections;
  const anchors = [{ i: 0, at: 0 }];
  for (let i = 1; i < S.length; i++) if (S[i].pin != null) anchors.push({ i: i, at: S[i].pin });
  if (work.endPin != null) anchors.push({ i: S.length, at: work.endPin });
  const changes = [];
  for (let k = 0; k + 1 < anchors.length; k++) {
    const a = anchors[k], b = anchors[k + 1];
    const D = b.at - a.at;
    if (!(D >= 0.25)) throw new ChangeError('fit_order', 'The moments must come one after another, at least a quarter of a second apart.');
    let N = 0;
    for (let i = a.i; i < b.i; i++) N += S[i].len / ppq * 60 / S[i].bpm;
    const f = N / D;
    for (let i = a.i; i < b.i; i++) {
      const nb = S[i].bpm * f;
      if (nb < 20 || nb > 320) throw new ChangeError('fit_range', 'The music cannot stretch that far by changing speed alone.', { section: S[i].id, bpm: nb });
      if (Math.abs(nb - S[i].bpm) > 1e-6) changes.push({ id: S[i].id, from: S[i].bpm, to: nb });
      S[i].bpm = nb;
    }
  }
  return changes;
}
function cloneForWork(snap) {
  return Object.assign({}, snap, { meters: snap.meters.map(m => Object.assign({}, m)), sections: snap.sections.map(s => Object.assign({}, s)), parts: snap.parts.map(p => Object.assign({}, p)) });
}
function fitTempo(snap) {
  const work = cloneForWork(snap);
  const changes = fitInPlace(work);
  return { snap: work, changes: changes };
}

/* ---------- notation ---------- */

function parsePitch(tok, drums) {
  if (!tok) return null;
  const low = tok.toLowerCase();
  if (/^n\d{1,3}$/.test(low)) { const n = parseInt(low.slice(1), 10); return n >= 0 && n <= 127 ? n : null; }
  if (drums) {
    if (DRUMS[low] != null) return DRUMS[low];
    if (DRUM_ALIASES[low] != null) return DRUM_ALIASES[low];
    if (/^\d{2}$/.test(low)) { const n = parseInt(low, 10); return n >= 35 && n <= 81 ? n : null; }
    return null;
  }
  const m = /^([A-Ga-g])([#sb\u266f\u266d]*)(-?\d)$/.exec(tok);
  if (!m) return null;
  let semi = NOTE_SEMI[m[1].toUpperCase()];
  for (const c of m[2]) semi += (c === 'b' || c === '\u266d') ? -1 : 1;
  const midi = 12 * (parseInt(m[3], 10) + 1) + semi;
  return midi >= 0 && midi <= 127 ? midi : null;
}

/* Parse note lines. Returns { bars: Map(partId -> Map(barNumber -> [[tickInBar,len,pitch,loud]])), problems }.
   ctx: { isDrums(partId) -> true|false|undefined (undefined: no such part), ppq, barLen(bar), existingBar(partId, bar) } */
function parseNoteLines(text, ctx) {
  const bars = new Map();
  const ppq = ctx.ppq || PPQ;
  const problems = { unknownParts: [], badTokens: 0, badLines: 0 };
  const lineRe = /^([A-Za-z_][\w-]*)\s+(\d+)(?:\s*[-\u2013]\s*(\d+))?\s*:\s*(.*)$/;
  const copyRe = /^=\s*(\d+)(?:\s*[-\u2013]\s*\d+)?\s*(?:\^\s*([+-]?\d+))?$/;
  const getBar = (part, bar) => {
    const m = bars.get(part);
    if (m && m.has(bar)) return m.get(bar);
    return (ctx.existingBar && ctx.existingBar(part, bar)) || [];
  };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*]\s+/, '');
    if (!line || /^(PLAN|DONE|REPLY)\b/.test(line) || line.startsWith('```') || line.startsWith('#') || line.startsWith('//')) continue;
    const m = lineRe.exec(line);
    if (!m) { problems.badLines++; continue; }
    const part = m[1];
    const drums = ctx.isDrums(part);
    if (drums === undefined) { if (problems.unknownParts.indexOf(part) < 0) problems.unknownParts.push(part); continue; }
    const a = parseInt(m[2], 10), b = m[3] ? parseInt(m[3], 10) : a;
    if (!(a >= 1) || b < a || b - a > 600) { problems.badLines++; continue; }
    const body = m[4].trim();
    if (!bars.has(part)) bars.set(part, new Map());
    const pm = bars.get(part);
    if (body === '' || body === '-' || body === '\u2013' || /^(rest|silent|silence)$/i.test(body)) {
      for (let bar = a; bar <= b; bar++) pm.set(bar, []);
      continue;
    }
    const cm = copyRe.exec(body);
    if (cm) {
      const src = parseInt(cm[1], 10);
      const tr = drums ? 0 : (cm[2] ? parseInt(cm[2], 10) : 0);
      for (let bar = a; bar <= b; bar++) {
        const lim = ctx.barLen(bar);
        const from = getBar(part, src + (bar - a));
        pm.set(bar, from.filter(n => n[0] < lim).map(n => [n[0], n[1], clamp(n[2] + tr, 0, 127), n[3]]));
      }
      continue;
    }
    const notes = [];
    for (let tok of body.split(/\s+/)) {
      tok = tok.replace(/[,;|]+$/, '');
      if (!tok) continue;
      const f = tok.split(':');
      const pos = parseFloat(f[0]);
      if (f.length < 2 || !(pos >= 1) || pos > 65) { problems.badTokens++; continue; }
      const t = Math.round((pos - 1) * ppq);
      let len = f[2] != null && f[2] !== '' ? parseFloat(f[2]) : (drums ? 0.25 : 1);
      if (!(len > 0)) len = drums ? 0.25 : 1;
      const d = Math.max(1, Math.round(Math.min(len, 64) * ppq));
      let v = f[3] != null && f[3] !== '' ? Math.round(parseFloat(f[3])) : 80;
      if (!(v >= 1)) v = 80;
      v = clamp(v, 1, 127);
      for (const pt of f[1].split('+')) {
        const p = parsePitch(pt, drums);
        if (p == null) { problems.badTokens++; continue; }
        notes.push([t, d, p, v]);
      }
    }
    for (let bar = a; bar <= b; bar++) {
      const lim = ctx.barLen(bar);
      const fit = notes.filter(n => n[0] < lim);
      if (bar === a) problems.badTokens += notes.length - fit.length;
      pm.set(bar, fit.map(n => n.slice()));
    }
  }
  return { bars: bars, problems: problems };
}

function barNotes(snap, L, partId, bar) {
  const part = snap.parts.find(p => p.id === partId);
  if (!part || bar < 1 || bar > L.totalBars) return null;
  const t0 = barStart(L, bar), t1 = barEnd(L, bar);
  const out = [];
  for (const n of part.notes) if (n[0] >= t0 && n[0] < t1) out.push([n[0] - t0, n[1], n[2], n[3]]);
  return out;
}

function barToken(notes, drums, ppq) {
  // notes: bar-relative, sorted. Group chords (same start, length, loudness).
  const groups = [];
  for (const n of notes) {
    const g = groups.length ? groups[groups.length - 1] : null;
    if (g && g.t === n[0] && g.d === n[1] && g.v === n[3]) g.p.push(n[2]);
    else groups.push({ t: n[0], d: n[1], v: n[3], p: [n[2]] });
  }
  return groups.map(g => {
    const names = g.p.map(p => drums ? (DRUM_NAME[p] || ('n' + p)) : pitchName(p)).join('+');
    return fmtNum(1 + g.t / ppq) + ':' + names + ':' + fmtNum(g.d / ppq) + ':' + g.v;
  }).join(' ');
}

/* Write a snap's notes in the notation. opts: { parts:[ids], bar0, bar1 } */
function serializeNotes(snap, opts) {
  opts = opts || {};
  const L = computeLayout(snap);
  const bar0 = opts.bar0 || 1, bar1 = Math.min(opts.bar1 || L.totalBars, L.totalBars);
  const lines = [];
  for (const part of snap.parts) {
    if (opts.parts && opts.parts.indexOf(part.id) < 0) continue;
    const perBar = new Map();
    for (const n of sortNotes(part.notes)) {
      const bi = barIndex(L, n[0]), bar = bi + 1;
      if (bar < bar0 || bar > bar1) continue;
      if (!perBar.has(bar)) perBar.set(bar, []);
      perBar.get(bar).push([n[0] - L.bars[bi], n[1], n[2], n[3]]);
    }
    const seen = new Map();
    let emptyFrom = 0;
    const flushEmpty = upTo => {
      if (emptyFrom) lines.push(part.id + ' ' + (emptyFrom === upTo ? emptyFrom : emptyFrom + '-' + upTo) + ': -');
      emptyFrom = 0;
    };
    for (let bar = bar0; bar <= bar1; bar++) {
      const ns = perBar.get(bar);
      if (!ns || !ns.length) { if (!emptyFrom) emptyFrom = bar; continue; }
      flushEmpty(bar - 1);
      const tok = barToken(ns, part.drums, L.ppq);
      if (seen.has(tok)) lines.push(part.id + ' ' + bar + ': =' + seen.get(tok));
      else { seen.set(tok, bar); lines.push(part.id + ' ' + bar + ': ' + tok); }
    }
    flushEmpty(bar1);
  }
  return lines.join('\n');
}

/* ---------- making a piece from a plan ---------- */

function normRole(role, drums) {
  let r = String(role || '').toLowerCase();
  if (r === 'melody' || r === 'lead') r = 'tune';
  if (r === 'color' || r === 'accent' || r === 'accents') r = 'colour';
  if (r === 'chords' || r === 'pad') r = 'harmony';
  if (r === 'drums' || r === 'beat' || r === 'percussion') r = 'rhythm';
  return ROLES.indexOf(r) < 0 ? (drums ? 'rhythm' : 'harmony') : r;
}
function normPart(p, taken) {
  const id = uniqueId(safeId(p.id || p.name, 'part'), taken);
  const drums = !!p.drums;
  const gm = clamp(Math.round(num(p.gm, 0)), 0, 127);
  return { id: id, name: cleanText(p.name, 40) || (drums ? 'Drums' : GM[gm]), role: normRole(p.role, drums), gm: gm, drums: drums, vol: clamp(Math.round(num(p.vol, 100)), 0, 127), pan: clamp(Math.round(num(p.pan, 64)), 0, 127), notes: [], ctl: [], extra: [] };
}
function normMeter(m) {
  if (Array.isArray(m) && m.length === 2) {
    const n = Math.round(num(m[0], 4)), d = Math.round(num(m[1], 4));
    if (n >= 1 && n <= 32 && (d === 1 || d === 2 || d === 4 || d === 8 || d === 16 || d === 32)) return [n, d];
  }
  return [4, 4];
}

/* Build a snap from the model's plan and note lines. Tolerates a half-written reply (for live drawing). */
function pieceFromPlan(plan, linesText) {
  const pt = new Set(), st = new Set();
  const parts = (Array.isArray(plan.parts) ? plan.parts : []).slice(0, 16).map(p => normPart(p || {}, pt));
  if (!parts.length) throw new ChangeError('plan', 'The plan names no instruments.');
  const meter = normMeter(plan.meter);
  const bt = nominalBar({ n: meter[0], d: meter[1] }, PPQ);
  const sections = (Array.isArray(plan.sections) ? plan.sections : []).slice(0, 60).map((s, i) => {
    s = s || {};
    const bpm = clamp(num(s.bpm, 100), 30, 260);
    let pin = s.at != null ? num(s.at, null) : (s.pin != null ? num(s.pin, null) : null);
    if (i === 0 || pin == null || !(pin > 0)) pin = null;
    return { id: uniqueId(safeId(s.id, 's' + (i + 1)), st), name: cleanText(s.name, 60), story: cleanText(s.story, 240), len: clamp(Math.round(num(s.bars, 4)), 1, 600) * bt, bpm: bpm, feel: bpm, pin: pin, sudden: !!s.sudden && i > 0 };
  });
  if (!sections.length) throw new ChangeError('plan', 'The plan has no sections.');
  const work = {
    title: cleanText(plan.title, 80) || 'Untitled', purpose: cleanText(plan.purpose, 240), key: cleanText(plan.key, 24) || null,
    ppq: PPQ, meters: [{ t: 0, n: meter[0], d: meter[1] }], endPin: plan.endAt != null && num(plan.endAt, 0) > 0 ? num(plan.endAt, null) : null,
    sections: sections, parts: parts
  };
  let fitProblem = null;
  try { fitInPlace(work); } catch (e) {
    // The stated times cannot be met with these bar counts: keep the written speeds and say so.
    fitProblem = e.message;
    work.sections.forEach(s => { s.pin = null; s.bpm = s.feel; });
    work.endPin = null;
  }
  const L = computeLayout(work);
  const parsed = parseNoteLines(linesText, { isDrums: id => { const p = parts.find(x => x.id === id); return p ? p.drums : undefined; }, ppq: PPQ, barLen: () => bt });
  let clipped = 0;
  for (const part of parts) {
    const pm = parsed.bars.get(part.id);
    if (!pm) continue;
    const out = [];
    pm.forEach((ns, bar) => {
      if (bar > L.totalBars) { clipped += ns.length; return; }
      const base = barStart(L, bar);
      for (const n of ns) {
        const t = base + n[0];
        const d = Math.min(n[1], L.totalTicks - t);
        if (d > 0) out.push([t, d, n[2], n[3]]); else clipped++;
      }
    });
    part.notes = sortNotes(out);
  }
  return { snap: work, problems: Object.assign({ clipped: clipped, fit: fitProblem }, parsed.problems) };
}

/* A library clip seen as a small snap, so it can be played and written out like any other music. */
function clipSnap(clip) {
  const ppq = clip.ppq || PPQ, m = clip.meter || [4, 4];
  return { title: clip.name, purpose: '', key: clip.key || null, ppq: ppq, meters: [{ t: 0, n: m[0], d: m[1] }], endPin: null,
    sections: [{ id: 'c', name: clip.name, story: '', len: clip.bars * nominalBar({ n: m[0], d: m[1] }, ppq), bpm: clip.bpm || 100, feel: clip.bpm || 100, pin: null, sudden: false }],
    parts: clip.parts.map(p => Object.assign({ vol: 100, pan: 64, ctl: [], extra: [] }, p)) };
}

function countNotes(snap) { return snap.parts.reduce((a, p) => a + p.notes.length, 0); }
function countControl(snap) { return snap.parts.reduce((a, p) => a + (p.ctl ? p.ctl.length : 0), 0); }
function lastWrittenBar(snap) {
  const L = computeLayout(snap);
  let last = 0;
  for (const p of snap.parts) for (const n of p.notes) last = Math.max(last, barIndex(L, n[0]) + 1);
  return last;
}

/* ---------- changes ---------- */

const STRUCT_OPS = { speed: 1, resize: 1, addSection: 1, describe: 1, meta: 1, mark: 1, unmark: 1 };
const PART_OPS = { instrument: 1, mix: 1, addPart: 1, removePart: 1, split: 1 };
const NOTE_OPS = { transpose: 1, loudness: 1, length: 1, clear: 1, rewrite: 1, place: 1 };

function normalizeOp(raw) {
  if (!raw || typeof raw !== 'object') throw new ChangeError('unreadable', 'One instruction in the reply could not be read.');
  const op = Object.assign({}, raw);
  let name = String(op.op || op.type || '').trim();
  const alias = { octave: 'transpose', volume: 'loudness', velocity: 'loudness', dynamics: 'loudness', delete: 'clear', remove: 'clear', replace: 'rewrite', write: 'rewrite', tempo: 'speed', setTempo: 'speed', addBars: 'resize', rename: 'describe', setInstrument: 'instrument', program: 'instrument', title: 'meta', add_part: 'addPart', remove_part: 'removePart', add_section: 'addSection', marker: 'mark', moment: 'mark', addMoment: 'mark', removeMoment: 'unmark', separate: 'split' };
  if (alias[name]) name = alias[name];
  if (!STRUCT_OPS[name] && !PART_OPS[name] && !NOTE_OPS[name]) throw new ChangeError('unreadable', 'The reply used an instruction this page does not know ("' + cleanText(name, 30) + '").');
  op.op = name;
  if (NOTE_OPS[name]) {
    if (op.parts == null && op.part != null) op.parts = op.part;
    if (op.parts == null && op.tracks != null) op.parts = op.tracks;
    if (typeof op.parts === 'string' && op.parts !== 'all' && op.parts !== 'pitched') op.parts = [op.parts];
    if (typeof op.bars === 'number') op.bars = [op.bars, op.bars];
    if (typeof op.bars === 'string') { const m = /^(\d+)\s*[-\u2013]\s*(\d+)$/.exec(op.bars.trim()); op.bars = m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : (/^\d+$/.test(op.bars.trim()) ? [parseInt(op.bars, 10), parseInt(op.bars, 10)] : null); }
    if (op.bar != null && op.bars == null && name !== 'place') op.bars = [num(op.bar, 1), num(op.bar, 1)];
  }
  if (raw.op === 'octave' && op.semitones == null) op.semitones = 12 * num(op.octaves != null ? op.octaves : op.by, 0);
  return op;
}

function findSection(work, ref) {
  if (ref == null) return -1;
  const s = String(ref).trim().toLowerCase();
  let i = work.sections.findIndex(x => x.id.toLowerCase() === s);
  if (i < 0) i = work.sections.findIndex(x => x.name && x.name.toLowerCase() === s);
  if (i < 0 && /^\d+$/.test(s)) { const n = parseInt(s, 10) - 1; if (n >= 0 && n < work.sections.length) i = n; }
  return i;
}

/* Moving time: everything from `at` onward slides later by `len`. */
function insertTime(work, at, len) {
  const sh = list => list.map(n => n[0] >= at ? [n[0] + len, n[1], n[2], n[3]] : n);
  for (const p of work.parts) { p.notes = sh(p.notes); p.ctl = sh(p.ctl || []); p.extra = sh(p.extra || []); }
  work.meters = work.meters.map(m => m.t > 0 && m.t >= at ? Object.assign({}, m, { t: m.t + len }) : m);
  if (work.carry && work.carry.metas) work.carry = Object.assign({}, work.carry, { metas: work.carry.metas.map(e => e[0] >= at && e[0] > 0 ? [e[0] + len, e[1], e[2]] : e) });
}
/* Removing time: what starts inside [t0,t1) goes, what rings into it is cut, what follows slides earlier. */
function deleteTime(work, t0, t1) {
  const len = t1 - t0;
  const cut = list => {
    const out = [];
    for (const n of list) {
      if (n[0] >= t1) out.push([n[0] - len, n[1], n[2], n[3]]);
      else if (n[0] >= t0) continue;
      else if (n[0] + n[1] > t0) out.push([n[0], t0 - n[0], n[2], n[3]]);
      else out.push(n);
    }
    return out;
  };
  const drop = list => list.filter(n => n[0] < t0 || n[0] >= t1).map(n => n[0] >= t1 ? [n[0] - len, n[1], n[2], n[3]] : n);
  for (const p of work.parts) { p.notes = cut(p.notes); p.ctl = cut(p.ctl || []); p.extra = drop(p.extra || []); }
  const ms = [];
  for (const m of work.meters) {
    const t = m.t >= t1 ? m.t - len : (m.t > t0 ? t0 : m.t);
    if (ms.length && ms[ms.length - 1].t === t) ms[ms.length - 1] = Object.assign({}, m, { t: t }); else ms.push(Object.assign({}, m, { t: t }));
  }
  work.meters = ms;
  if (work.carry && work.carry.metas) work.carry = Object.assign({}, work.carry, { metas: work.carry.metas.filter(e => e[0] < t0 || e[0] >= t1).map(e => e[0] >= t1 ? [e[0] - len, e[1], e[2]] : e) });
}
/* An independent statement of what moving time should do to one part, used to check insertTime/deleteTime. */
function expectAfterEdits(notes, edits) {
  let moved = 0, cut = 0, removed = 0;
  const out = [];
  for (const n0 of notes) {
    let t = n0[0], d = n0[1], gone = false;
    for (const e of edits) {
      if (e.kind === 'ins') { if (t >= e.at) t += e.len; }
      else {
        const end = e.at + e.len;
        if (t >= end) t -= e.len;
        else if (t >= e.at) { gone = true; break; }
        else if (t + d > e.at) d = e.at - t;
      }
    }
    if (gone) { removed++; continue; }
    if (t !== n0[0]) moved++;
    if (d !== n0[1]) cut++;
    out.push([t, d, n0[2], n0[3]]);
  }
  return { notes: out, moved: moved, cut: cut, removed: removed };
}

function mergeRegions(list) {
  const s = list.slice().sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const r of s) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}
function inRegions(t, regs) { for (const r of regs) if (t >= r[0] && t < r[1]) return true; return false; }

function resolveRange(L, op) {
  if (Array.isArray(op.bars) && op.bars.length === 2) {
    const a = Math.round(num(op.bars[0], 1)), b = Math.round(num(op.bars[1], a));
    return [barStart(L, Math.min(a, b)), barEnd(L, Math.max(a, b))];
  }
  if (Array.isArray(op.from) || Array.isArray(op.to)) {
    const f = Array.isArray(op.from) ? op.from : [1, 1];
    const t0 = posToTick(L, num(f[0], 1), num(f[1], 1));
    const t1 = Array.isArray(op.to) ? posToTick(L, num(op.to[0], 1), num(op.to[1], 1)) : L.totalTicks;
    return [t0, t1];
  }
  return null;
}

/* Cut the section that holds `tick` in two there. Returns the index of the section that now starts at `tick`. */
function splitAt(work, tick) {
  const L = computeLayout(work);
  if (tick <= 0) return 0;
  const at = L.secs.findIndex(s => s.t0 === tick);
  if (at >= 0) return at;
  const i = L.secs.findIndex(s => tick > s.t0 && tick < s.t1);
  if (i < 0) return -1;
  const sec = work.sections[i];
  const taken = new Set(work.sections.map(s => s.id));
  const second = Object.assign({}, sec, { id: uniqueId('m' + (work.sections.length + 1), taken), name: '', story: '', len: L.secs[i].t1 - tick, pin: null, sudden: false });
  sec.len = tick - L.secs[i].t0;
  work.sections.splice(i + 1, 0, second);
  return i + 1;
}

/* Apply a change to `base`. Never mutates `base`. Returns { snap, receipt } or throws ChangeError,
   in which case the music is exactly as it was.
   change: { ops:[...], linesText }
   env:    { aim: { parts:[ids], t0, t1, allParts } | null, clips: { id: clip } } */
function applyChange(base, change, env) {
  env = env || {};
  const aim = env.aim || null;
  const ops = (Array.isArray(change.ops) ? change.ops : []).map(normalizeOp);
  const work = cloneForWork(base);
  const receipt = { aimed: !!aim, ops: [], structure: [], sounds: [], dropped: [], strayNotes: 0, restated: 0, unknownParts: [], unreadable: 0, moved: 0, removedByCut: 0, outsideIdentical: 0, touched: [], added: 0, removed: 0, changed: 0 };
  const baseL = computeLayout(base);
  const wholeAim = aim && aim.t0 <= 0 && aim.t1 >= baseL.totalTicks;
  const aimParts = aim ? aim.parts.slice() : null;

  /* stage 1: the shape of the piece. With an aim, nothing that changes timing is allowed. */
  const edits = [];
  let structural = false;
  for (const op of ops) {
    if (!STRUCT_OPS[op.op]) continue;
    const timing = op.op === 'speed' || op.op === 'resize' || op.op === 'addSection' || (op.op === 'mark' && op.pin != null);
    if (aim && timing) { receipt.dropped.push({ op: op.op, why: 'aim', what: cleanText(op.section || op.name || '', 60) }); continue; }
    const L = computeLayout(work);
    if (op.op === 'meta') {
      if (op.title) { work.title = cleanText(op.title, 80); receipt.structure.push({ kind: 'title', to: work.title }); structural = true; }
      if (op.key) { work.key = cleanText(op.key, 24); receipt.structure.push({ kind: 'key', to: work.key }); structural = true; }
      continue;
    }
    if (op.op === 'mark') {
      let tick = null;
      if (Array.isArray(op.at)) tick = posToTick(L, num(op.at[0], 1), num(op.at[1], 1));
      else if (op.bar != null) tick = posToTick(L, num(op.bar, 1), num(op.beat, 1));
      else if (op.time != null) { const s = parseTime(op.time); if (s != null) tick = Math.round(secToTick(L, Math.min(s, L.totalSec)) / L.ppq) * L.ppq; }
      if (tick == null) throw new ChangeError('unreadable', 'The reply marked a moment without saying where.');
      tick = Math.round(tick);
      if (tick < 0 || tick >= L.totalTicks) { receipt.dropped.push({ op: 'mark', why: 'range', what: cleanText(op.name, 60) }); continue; }
      const idx = splitAt(work, tick);
      if (idx < 0) { receipt.dropped.push({ op: 'mark', why: 'range', what: cleanText(op.name, 60) }); continue; }
      const sec = work.sections[idx];
      if (op.name) sec.name = cleanText(op.name, 60);
      if (op.story != null) sec.story = cleanText(op.story, 240);
      if (typeof op.sudden === 'boolean' && idx > 0) sec.sudden = op.sudden;
      const now = computeLayout(work).secs[idx].us0 / 1e6;
      if (idx > 0) {
        const p = op.pin != null ? parseTime(op.pin) : null;
        if (p != null && p > 0) sec.pin = p;
        else if (op.fixed === true) sec.pin = now;
        else if (op.fixed === false) sec.pin = null;
      }
      receipt.structure.push({ kind: 'mark', id: sec.id, name: sec.name, tick: tick, from: now, pin: sec.pin });
      structural = true;
      continue;
    }
    if (op.op === 'addSection') {
      const taken = new Set(work.sections.map(s => s.id));
      const bpm = clamp(num(op.bpm, work.sections[work.sections.length - 1].bpm), 30, 260);
      let idx;
      const after = op.after == null ? 'end' : String(op.after).toLowerCase();
      if (after === 'start' || after === 'beginning') idx = 0;
      else if (after === 'end') idx = work.sections.length;
      else { const i = findSection(work, op.after); if (i < 0) throw new ChangeError('unreadable', 'The reply named a section that does not exist.'); idx = i + 1; }
      const at = idx < L.secs.length ? L.secs[idx].t0 : L.totalTicks;
      const bl = nominalBar(L.meters[L.barM[clamp(barIndex(L, Math.max(0, at - 1)), 0, L.bars.length - 1)]], L.ppq);
      const len = op.beats != null ? Math.max(1, Math.round(num(op.beats, 4) * L.ppq)) : clamp(Math.round(num(op.bars, 4)), 1, 600) * bl;
      let pin = op.at != null ? num(op.at, null) : null;
      if (idx === 0 || !(pin > 0)) pin = null;
      const sec = { id: uniqueId(safeId(op.id, 's' + (work.sections.length + 1)), taken), name: cleanText(op.name, 60), story: cleanText(op.story, 240), len: len, bpm: bpm, feel: bpm, pin: pin, sudden: !!op.sudden && idx > 0 };
      insertTime(work, at, len);
      edits.push({ kind: 'ins', at: at, len: len });
      work.sections.splice(idx, 0, sec);
      if (idx === 0 && work.sections[1]) { /* the old opening is no longer first; it keeps no pin unless one is given later */ }
      receipt.structure.push({ kind: 'addSection', id: sec.id, name: sec.name || 'a new stretch', beats: len / L.ppq });
      structural = true;
      continue;
    }
    const i = findSection(work, op.section != null ? op.section : op.id);
    if (i < 0) throw new ChangeError('unreadable', 'The reply named a section that does not exist.');
    const sec = work.sections[i];
    const label = secLabel(work, i);
    if (op.op === 'describe') {
      if (op.name) sec.name = cleanText(op.name, 60);
      if (op.story != null) sec.story = cleanText(op.story, 240);
      if (typeof op.sudden === 'boolean' && i > 0) sec.sudden = op.sudden;
      receipt.structure.push({ kind: 'describe', id: sec.id, name: sec.name || label });
      structural = true;
    } else if (op.op === 'unmark') {
      if (i === 0) { sec.name = ''; sec.story = ''; }
      else {
        const prev = work.sections[i - 1];
        if (Math.abs(prev.bpm - sec.bpm) < 1e-9) { prev.len += sec.len; work.sections.splice(i, 1); }
        else { sec.name = ''; sec.story = ''; sec.pin = null; sec.sudden = false; }
      }
      receipt.structure.push({ kind: 'unmark', name: label });
      structural = true;
    } else if (op.op === 'speed') {
      if (isTimeFixed(work, i)) { receipt.dropped.push({ op: 'speed', why: 'fixed', what: label }); continue; }
      const to = clamp(num(op.bpm, sec.bpm), 30, 260);
      receipt.structure.push({ kind: 'speed', id: sec.id, name: label, from: sec.bpm, to: to });
      sec.bpm = to; sec.feel = to;
      structural = true;
    } else if (op.op === 'resize') {
      const o = L.secs[i];
      const bl = nominalBar(L.meters[L.barM[barIndex(L, o.t0)]], L.ppq);
      const n = op.beats != null ? Math.round(num(op.beats, sec.len / L.ppq) * L.ppq) : Math.round(num(op.bars, sec.len / bl) * bl);
      const to = clamp(n, 0, 600 * bl);
      if (to === sec.len) continue;
      if (to > sec.len) {
        insertTime(work, o.t1, to - sec.len);
        edits.push({ kind: 'ins', at: o.t1, len: to - sec.len });
      } else {
        if (to === 0 && work.sections.length < 2) throw new ChangeError('unreadable', 'The only section cannot be removed.');
        deleteTime(work, o.t0 + to, o.t1);
        edits.push({ kind: 'del', at: o.t0 + to, len: o.t1 - o.t0 - to });
      }
      receipt.structure.push({ kind: 'resize', id: sec.id, name: label, from: sec.len / bl, to: to / bl });
      if (to === 0) {
        work.sections.splice(i, 1);
        if (i === 0 && work.sections[0]) { work.sections[0].pin = null; work.sections[0].sudden = false; }
      } else { sec.len = to; sec.refeel = true; }
      structural = true;
    }
  }
  if (edits.length) {
    for (const bp of base.parts) {
      const wp = work.parts.find(p => p.id === bp.id);
      const exp = expectAfterEdits(bp.notes, edits);
      if (!sameList(sortNotes(exp.notes), sortNotes(wp.notes))) throw new ChangeError('verify', 'A check of the written notes failed after changing the length, so nothing was changed.');
      receipt.moved += exp.moved; receipt.removedByCut += exp.removed + exp.cut;
    }
  }
  if (structural) {
    const fits = fitInPlace(work);
    work.sections.forEach(s => { if (s.refeel) { s.feel = s.bpm; delete s.refeel; } });
    for (const f of fits) { const k = work.sections.findIndex(s => s.id === f.id); receipt.structure.push({ kind: 'fit', id: f.id, name: secLabel(work, k), from: f.from, to: f.to }); }
  }

  /* stage 2a: parts as a whole */
  const removedParts = new Set(), soundChanged = new Set();
  for (const op of ops) {
    if (!PART_OPS[op.op]) continue;
    if (op.op === 'addPart') {
      if (aim && !aim.allParts) { receipt.dropped.push({ op: 'addPart', why: 'aim', what: cleanText(op.name || op.id, 40) }); continue; }
      if (work.parts.length >= 16) { receipt.dropped.push({ op: 'addPart', why: 'limit', what: cleanText(op.name, 40) }); continue; }
      const p = normPart(op, new Set(work.parts.map(x => x.id)));
      work.parts.push(p);
      if (aimParts) aimParts.push(p.id);
      receipt.sounds.push({ kind: 'addPart', part: p.id, name: p.name, role: p.role });
      continue;
    }
    const id = op.part != null ? String(op.part) : (Array.isArray(op.parts) ? op.parts[0] : null);
    const part = work.parts.find(p => p.id === id);
    if (!part) { receipt.dropped.push({ op: op.op, why: 'nopart', what: String(id) }); continue; }
    if (aim && !(wholeAim && aim.parts.indexOf(part.id) >= 0)) { receipt.dropped.push({ op: op.op, why: 'aim', what: part.name }); continue; }
    if (op.op === 'removePart') {
      if (work.parts.length < 2) { receipt.dropped.push({ op: 'removePart', why: 'last', what: part.name }); continue; }
      work.parts = work.parts.filter(p => p !== part);
      removedParts.add(part.id);
      receipt.removed += part.notes.length;
      receipt.sounds.push({ kind: 'removePart', part: part.id, name: part.name, notes: part.notes.length });
    } else if (op.op === 'instrument') {
      const gm = clamp(Math.round(num(op.gm, part.gm)), 0, 127);
      const from = part.name;
      part.gm = gm; part.name = cleanText(op.name, 40) || GM[gm];
      if (op.role != null) part.role = normRole(op.role, part.drums);
      if (part.gmSet === false) { part.gmSet = true; part.extra = (part.extra || []).filter(e => e[1] !== 0xc0); soundChanged.add(part.id); }
      receipt.sounds.push({ kind: 'instrument', part: part.id, from: from, to: part.name });
    } else if (op.op === 'mix') {
      if (op.vol != null) part.vol = clamp(Math.round(num(op.vol, part.vol)), 0, 127);
      if (op.pan != null) part.pan = clamp(Math.round(num(op.pan, part.pan)), 0, 127);
      if (op.role != null) part.role = normRole(op.role, part.drums);
      if (part.mixSet === false && (op.vol != null || op.pan != null)) { part.mixSet = true; part.extra = (part.extra || []).filter(e => !(e[1] === 0xb0 && (e[2] === 7 || e[2] === 10))); soundChanged.add(part.id); }
      receipt.sounds.push({ kind: 'mix', part: part.id, name: part.name, vol: part.vol, pan: part.pan });
    } else if (op.op === 'split') {
      if (part.drums) { receipt.dropped.push({ op: 'split', why: 'drums', what: part.name }); continue; }
      if (work.parts.length >= 16) { receipt.dropped.push({ op: 'split', why: 'limit', what: part.name }); continue; }
      const take = String(op.take || 'below').toLowerCase();
      const pitch = op.pitch != null ? (typeof op.pitch === 'number' ? op.pitch : parsePitch(String(op.pitch), false)) : null;
      if ((take === 'below' || take === 'above') && pitch == null) throw new ChangeError('unreadable', 'The reply split a part without saying at which pitch.');
      const byStart = new Map();
      for (const n of part.notes) { const g = byStart.get(n[0]); if (g) g.push(n); else byStart.set(n[0], [n]); }
      const moving = new Set();
      if (take === 'below') part.notes.forEach(n => { if (n[2] < pitch) moving.add(n); });
      else if (take === 'above') part.notes.forEach(n => { if (n[2] >= pitch) moving.add(n); });
      else if (take === 'top') byStart.forEach(g => { let m = g[0]; for (const n of g) if (n[2] > m[2]) m = n; if (pitch == null || m[2] >= pitch) moving.add(m); });
      else if (take === 'bottom') byStart.forEach(g => { let m = g[0]; for (const n of g) if (n[2] < m[2]) m = n; if (pitch == null || m[2] < pitch) moving.add(m); });
      else throw new ChangeError('unreadable', 'The reply split a part in a way this page does not know.');
      if (!moving.size || moving.size === part.notes.length) { receipt.dropped.push({ op: 'split', why: 'empty', what: part.name }); continue; }
      const to = op.to && typeof op.to === 'object' ? op.to : op;
      const np = normPart({ id: to.id || to.newId, name: to.name, role: to.role, gm: to.gm != null ? to.gm : part.gm, vol: part.vol, pan: part.pan }, new Set(work.parts.map(x => x.id)));
      const stay = part.notes.filter(n => !moving.has(n)), go = part.notes.filter(n => moving.has(n));
      // an independent check: every note is in exactly one of the two parts, unchanged
      if (!sameList(sortNotes(stay.concat(go)), sortNotes(part.notes))) throw new ChangeError('verify', 'A check of the written notes failed while separating a part, so nothing was changed.');
      part.notes = stay; np.notes = go;
      work.parts.splice(work.parts.indexOf(part) + 1, 0, np);
      if (aimParts) aimParts.push(np.id);
      receipt.sounds.push({ kind: 'split', part: part.id, from: part.name, to: np.name, toId: np.id, moved: go.length });
    }
  }

  /* stage 2b: notes */
  const L = computeLayout(work);
  const mid = work.parts.map(p => ({ id: p.id, notes: p.notes }));   // the state the note stage starts from
  const parsed = parseNoteLines(change.linesText || '', {
    isDrums: id => { const p = work.parts.find(x => x.id === id); return p ? p.drums : undefined; },
    ppq: L.ppq, barLen: bar => bar <= L.totalBars ? barEnd(L, bar) - barStart(L, bar) : barNominal(L, L.totalBars),
    existingBar: (id, bar) => barNotes(work, L, id, bar)
  });
  receipt.unknownParts = parsed.problems.unknownParts;
  receipt.unreadable = parsed.problems.badTokens + parsed.problems.badLines;
  const used = new Set();
  const touched = new Map();
  const touch = (id, t0, t1) => { if (!touched.has(id)) touched.set(id, []); touched.get(id).push([t0, t1]); };
  const aimT0 = aim ? clamp(aim.t0, 0, L.totalTicks) : 0, aimT1 = aim ? clamp(aim.t1, 0, L.totalTicks) : L.totalTicks;

  for (const op of ops) {
    if (!NOTE_OPS[op.op]) continue;
    let ids, t0, t1, clip = null, clipMap = null, placeStart = 1, placeRep = 1, narrow = false;
    if (op.op === 'place') {
      clip = env.clips && env.clips[op.clip];
      if (!clip) throw new ChangeError('unreadable', 'The reply asked for a library item that is not there.');
      placeStart = Math.max(1, Math.round(num(op.bar != null ? op.bar : (Array.isArray(op.bars) ? op.bars[0] : 1), 1)));
      placeRep = clamp(Math.round(num(op.repeat, 1)), 1, 200);
      t0 = barStart(L, placeStart); t1 = barStart(L, placeStart + clip.bars * placeRep);
      clipMap = {};
      for (const cp of clip.parts) {
        let target = op.map && op.map[cp.id];
        if (!target || !work.parts.find(p => p.id === target)) {
          const same = work.parts.find(p => p.id === cp.id && p.drums === cp.drums) || work.parts.find(p => p.role === cp.role && p.drums === cp.drums);
          target = same ? same.id : null;
        }
        if (target) clipMap[cp.id] = target;
      }
      ids = Object.keys(clipMap).map(k => clipMap[k]);
      if (!ids.length) { receipt.dropped.push({ op: 'place', why: 'nopart', what: clip.name }); continue; }
    } else {
      const spec = op.parts;
      if (spec == null) ids = aim ? aimParts.slice() : (op.op === 'rewrite' ? Array.from(parsed.bars.keys()) : work.parts.map(p => p.id));
      else if (spec === 'all') ids = work.parts.map(p => p.id);
      else if (spec === 'pitched') ids = work.parts.filter(p => !p.drums).map(p => p.id);
      else ids = (Array.isArray(spec) ? spec : [spec]).map(String);
      const r = resolveRange(L, op);
      narrow = op.op === 'rewrite' && !r && !aim;   // no range given: replace only the bars that were written
      if (r) { t0 = r[0]; t1 = r[1]; } else { t0 = aimT0; t1 = aimT1; }
    }
    t0 = clamp(t0, 0, L.totalTicks); t1 = clamp(t1, 0, L.totalTicks);
    const known = [];
    for (const id of ids) {
      const p = work.parts.find(x => x.id === id);
      if (!p) { if (!removedParts.has(id)) receipt.dropped.push({ op: op.op, why: 'nopart', what: id }); continue; }
      if (aim && aimParts.indexOf(id) < 0) { receipt.dropped.push({ op: op.op, why: 'aim', what: p.name }); continue; }
      if (known.indexOf(id) < 0) known.push(id);
    }
    if (aim) { const a = Math.max(t0, aimT0), b = Math.min(t1, aimT1); if ((a !== t0 || b !== t1) && b > a) receipt.dropped.push({ op: op.op, why: 'aimtime', what: '' }); t0 = a; t1 = b; }
    if (!known.length) continue;
    if (!(t1 > t0)) { receipt.dropped.push({ op: op.op, why: aim ? 'aim' : 'empty', what: '' }); continue; }

    const stat = { op: op.op, parts: [], t0: narrow ? L.totalTicks : t0, t1: narrow ? 0 : t1, added: 0, removed: 0, changed: 0, detail: null };
    for (const id of known) {
      const part = work.parts.find(p => p.id === id);
      let a0 = t0, a1 = t1;
      if (narrow) {
        const pm0 = parsed.bars.get(id);
        if (!pm0 || !pm0.size) throw new ChangeError('missing', 'The reply said it would write new notes for ' + part.name + ' but did not include them, so nothing was changed.');
        const bs = Array.from(pm0.keys());
        a0 = clamp(barStart(L, Math.min.apply(null, bs)), 0, L.totalTicks); a1 = clamp(barEnd(L, Math.max.apply(null, bs)), 0, L.totalTicks);
        if (!(a1 > a0)) continue;
        stat.t0 = Math.min(stat.t0, a0); stat.t1 = Math.max(stat.t1, a1);
      }
      const inside = [], outside = [];
      for (const n of part.notes) (n[0] >= a0 && n[0] < a1 ? inside : outside).push(n);
      let result = inside;
      if (op.op === 'transpose') {
        if (part.drums) continue;
        const st = Math.round(num(op.semitones != null ? op.semitones : op.by, 0));
        if (!st || !inside.length) continue;
        result = inside.map(n => [n[0], n[1], n[2] + st, n[3]]);
        if (result.some(n => n[2] < 0 || n[2] > 127)) throw new ChangeError('range', 'That would move notes beyond what a MIDI file can hold, so nothing was changed.');
        stat.changed += result.length; stat.detail = { semitones: st };
      } else if (op.op === 'loudness') {
        const span = Math.max(1, a1 - a0);
        result = inside.map(n => {
          let v = n[3];
          if (Array.isArray(op.ramp) && op.ramp.length === 2) v = num(op.ramp[0], v) + (num(op.ramp[1], v) - num(op.ramp[0], v)) * ((n[0] - a0) / span);
          else if (op.set != null) v = num(op.set, v);
          else if (op.scale != null) v = v * num(op.scale, 1);
          else if (op.add != null) v = v + num(op.add, 0);
          return [n[0], n[1], n[2], clamp(Math.round(v), 1, 127)];
        });
        stat.changed += result.filter((n, k) => n[3] !== inside[k][3]).length;
        stat.detail = { scale: op.scale, set: op.set, ramp: op.ramp, add: op.add };
      } else if (op.op === 'length') {
        const limit = aim ? a1 : L.totalTicks;
        result = inside.map(n => {
          let d = op.set != null ? num(op.set, n[1] / L.ppq) * L.ppq : n[1] * num(op.scale, 1);
          d = clamp(Math.round(d), 1, Math.max(1, limit - n[0]));
          return [n[0], d, n[2], n[3]];
        });
        stat.changed += result.filter((n, k) => n[1] !== inside[k][1]).length;
        stat.detail = { scale: op.scale, set: op.set };
      } else if (op.op === 'clear') {
        result = []; stat.removed += inside.length;
      } else if (op.op === 'rewrite') {
        const pm = parsed.bars.get(id);
        const b0 = barIndex(L, a0) + 1, b1 = barIndex(L, a1 - 1) + 1;
        let any = false; const fresh = [];
        if (pm) for (let bar = b0; bar <= b1; bar++) {
          if (!pm.has(bar)) continue;
          any = true; used.add(id + '|' + bar);
          const baseT = barStart(L, bar);
          for (const n of pm.get(bar)) {
            const t = baseT + n[0];
            if (t < a0 || t >= a1) {
              // a note in the same bar but outside the range: harmless if it only restates what is already there
              if (outside.some(x => x[0] === t && x[2] === n[2] && x[1] === n[1] && x[3] === n[3])) receipt.restated++; else receipt.strayNotes++;
              continue;
            }
            const d = Math.min(n[1], (aim ? a1 : L.totalTicks) - t);
            if (d > 0) fresh.push([t, d, n[2], n[3]]);
          }
        }
        if (!any) throw new ChangeError('missing', 'The reply said it would write new notes for ' + part.name + ' but did not include them, so nothing was changed.');
        result = fresh; stat.removed += inside.length; stat.added += fresh.length;
      } else if (op.op === 'place') {
        const tr = Math.round(num(op.transpose, 0));
        const f = L.ppq / (clip.ppq || PPQ);
        const cm = clip.meter || [4, 4];
        const cbt = nominalBar({ n: cm[0], d: cm[1] }, clip.ppq || PPQ);
        const fresh = [];
        for (const cp of clip.parts) {
          if (clipMap[cp.id] !== id) continue;
          for (let r = 0; r < placeRep; r++) for (const n of cp.notes) {
            const cbar = Math.floor(n[0] / cbt), rel = Math.round((n[0] - cbar * cbt) * f);
            const bar = placeStart + r * clip.bars + cbar;
            if (bar > L.totalBars || rel >= barEnd(L, bar) - barStart(L, bar)) continue;
            const t = barStart(L, bar) + rel;
            if (t < a0 || t >= a1) continue;
            const p = part.drums ? n[2] : clamp(n[2] + tr, 0, 127);
            const d = Math.min(Math.max(1, Math.round(n[1] * f)), (aim ? a1 : L.totalTicks) - t);
            if (d > 0) fresh.push([t, d, p, n[3]]);
          }
        }
        if (op.mode === 'add') { result = inside.concat(fresh); stat.added += fresh.length; }
        else { result = fresh; stat.removed += inside.length; stat.added += fresh.length; }
        stat.detail = { clip: clip.name };
      }
      part.notes = sortNotes(outside.concat(result));
      touch(id, a0, a1);
      if (stat.parts.indexOf(id) < 0) stat.parts.push(id);
    }
    if (stat.parts.length) { receipt.ops.push(stat); receipt.added += stat.added; receipt.removed += stat.removed; receipt.changed += stat.changed; }
  }
  parsed.bars.forEach((pm, id) => pm.forEach((ns, bar) => { if (!used.has(id + '|' + bar)) receipt.strayNotes += ns.length; }));

  /* an independent check of the written notes: outside the stretches the change named, every note is identical,
     and with an aim none of those stretches reaches beyond it */
  for (const m of mid) {
    const after = work.parts.find(p => p.id === m.id);
    if (!after) continue;
    const regs = mergeRegions(touched.get(m.id) || []);
    if (aim && regs.some(r => r[0] < aimT0 || r[1] > aimT1 || aimParts.indexOf(m.id) < 0)) throw new ChangeError('verify', 'A check found the change reaching outside the aim, so nothing was changed.');
    const a = sortNotes(m.notes.filter(n => !inRegions(n[0], regs)));
    const b = sortNotes(after.notes.filter(n => !inRegions(n[0], regs)));
    if (!sameList(a, b)) throw new ChangeError('verify', 'A check of the written notes found a difference outside the change, so nothing was changed.');
    receipt.outsideIdentical += a.length;
  }
  // control notes and carried events are never touched by a note change
  for (const bp of base.parts) {
    const after = work.parts.find(p => p.id === bp.id);
    if (!after || edits.length) continue;
    if (after.ctl !== bp.ctl || (after.extra !== bp.extra && !soundChanged.has(bp.id))) throw new ChangeError('verify', 'A check found carried-through events changed, so nothing was changed.');
  }
  touched.forEach((regs, id) => mergeRegions(regs).forEach(r => receipt.touched.push({ part: id, t0: r[0], t1: r[1] })));

  if (!receipt.ops.length && !receipt.structure.length && !receipt.sounds.length) {
    throw new ChangeError('nothing', 'Nothing was changed.', { dropped: receipt.dropped, strayNotes: receipt.strayNotes, unknownParts: receipt.unknownParts });
  }
  return { snap: Object.assign({}, work), receipt: receipt };
}

/* Mark a moment at a tick: the section is cut in two there. No note and no timing changes. */
function splitSection(snap, tick) {
  const work = cloneForWork(snap);
  const idx = splitAt(work, Math.round(tick));
  if (idx <= 0) return null;
  return { snap: work, index: idx, id: work.sections[idx].id };
}
/* Take a moment away. The two stretches join when they run at the same speed; otherwise the speed change stays, unnamed. */
function mergeSection(snap, i) {
  if (i <= 0 || i >= snap.sections.length) return null;
  const work = cloneForWork(snap);
  const prev = work.sections[i - 1], sec = work.sections[i];
  if (Math.abs(prev.bpm - sec.bpm) < 1e-9) { prev.len += sec.len; work.sections.splice(i, 1); return { snap: work, merged: true }; }
  sec.name = ''; sec.story = ''; sec.pin = null; sec.sudden = false;
  return { snap: work, merged: false };
}
function removeControlNotes(snap) {
  const work = cloneForWork(snap);
  let n = 0;
  work.parts.forEach(p => { n += (p.ctl || []).length; p.ctl = []; });
  return { snap: work, removed: n };
}

/* Notes that are not music: a few pitches far from everything else the part plays, all very short.
   Notation programs write them to switch the playing style of the original sound. */
function splitControl(notes, ppq) {
  if (notes.length < 8) return { notes: notes, ctl: [] };
  const pitches = Array.from(new Set(notes.map(n => n[2]))).sort((a, b) => a - b);
  let gap = 0, at = -1;
  for (let i = 1; i < pitches.length; i++) if (pitches[i] - pitches[i - 1] > gap) { gap = pitches[i] - pitches[i - 1]; at = i; }
  if (gap < 19) return { notes: notes, ctl: [] };
  const cutPitch = pitches[at];
  const low = notes.filter(n => n[2] < cutPitch), high = notes.filter(n => n[2] >= cutPitch);
  const cand = low.length <= high.length ? low : high, rest = cand === low ? high : low;
  const med = list => { const s = list.map(n => n[1]).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const distinct = new Set(cand.map(n => n[2])).size;
  if (cand.length < 2 || cand.length > notes.length * 0.4 || distinct > 6) return { notes: notes, ctl: [] };
  if (med(cand) > ppq / 8 || med(rest) < med(cand) * 3) return { notes: notes, ctl: [] };
  return { notes: rest, ctl: cand };
}

/* ---------- checks of the written notes ---------- */

function keyTonic(key) {
  const m = /^\s*([A-Ga-g])([#b\u266f\u266d]?)\s*(major|minor|maj|min|m)?/.exec(key || '');
  if (!m) return null;
  let pc = NOTE_SEMI[m[1].toUpperCase()];
  if (m[2] === '#' || m[2] === '\u266f') pc += 1;
  if (m[2] === 'b' || m[2] === '\u266d') pc -= 1;
  const minor = /^(minor|min|m)$/i.test(m[3] || '');
  return { pc: (pc + 12) % 12, minor: minor, name: m[1].toUpperCase() + (m[2] || '') };
}
function barsList(set) {
  const a = Array.from(set).sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i < a.length; i++) {
    let j = i;
    while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
    out.push(j > i ? a[i] + '\u2013' + a[j] : String(a[i]));
    i = j;
  }
  return out.slice(0, 6).join(', ') + (out.length > 6 ? ', \u2026' : '');
}

function runChecks(snap) {
  const L = layout(snap);
  const ppq = L.ppq;
  const out = [];
  const pitched = snap.parts.filter(p => !p.drums);
  const add = (id, ok, text, more) => out.push(Object.assign({ id: id, ok: ok, text: text }, more || {}));
  const barOf = t => barIndex(L, t) + 1;

  // each instrument plays what it can play
  {
    const bad = [];
    for (const p of pitched) {
      const r = rangeFor(p.gm);
      const bars = new Set(); let n = 0, hi = 0, lo = 0;
      for (const x of p.notes) if (x[2] < r[0] || x[2] > r[1]) { n++; bars.add(barOf(x[0])); if (x[2] > r[1]) hi++; else lo++; }
      if (n) bad.push({ name: p.name, count: n, hi: hi, lo: lo, bars: barsList(bars) });
    }
    add('range', !bad.length, bad.length ? bad.map(b => b.name + ' has ' + b.count + (b.count === 1 ? ' note' : ' notes') + (b.hi && b.lo ? ' outside' : b.hi ? ' above' : ' below') + ' its comfortable range').join('; ') + '.' : 'Every instrument stays inside its comfortable range.', { title: 'Each instrument plays what it can play', bars: bad.map(b => b.bars).join('; ') });
  }
  // the tune is heard above the rest
  {
    const tunes = pitched.filter(p => p.role === 'tune');
    if (!tunes.length) add('top', false, 'No part is marked as the tune, so there is nothing to keep on top.', { title: 'The tune is heard above the rest' });
    else {
      let total = 0, covered = 0; const bars = new Set();
      const others = pitched.filter(p => p.role !== 'tune');
      for (const t of tunes) for (const n of t.notes) {
        total++;
        let over = false;
        for (const o of others) { for (const m of o.notes) { if (m[0] > n[0]) break; if (m[2] > n[2] && m[0] + m[1] > n[0]) { over = true; break; } } if (over) break; }
        if (over) { covered++; bars.add(barOf(n[0])); }
      }
      const share = total ? covered / total : 0;
      add('top', total > 0 && share <= 0.1, !total ? 'The tune has no notes yet.' : covered ? 'Another instrument plays higher than the tune on ' + covered + ' of its ' + total + ' notes.' : 'Nothing is written higher than the tune while it plays.', { title: 'The tune is heard above the rest', bars: barsList(bars) });
    }
  }
  // each part does one job
  {
    const bad = [];
    for (const p of pitched) {
      if (p.notes.length < 12) continue;
      const pitches = p.notes.map(n => n[2]).sort((a, b) => a - b);
      const spread = pitches[Math.floor(pitches.length * 0.97)] - pitches[Math.floor(pitches.length * 0.03)];
      const starts = new Map();
      for (const n of p.notes) { const g = starts.get(n[0]); if (g) g.push(n[2]); else starts.set(n[0], [n[2]]); }
      let chords = 0, lowSingles = 0, highGroups = 0;
      starts.forEach(g => {
        if (g.length >= 3) chords++;
        const top = Math.max.apply(null, g);
        if (g.length === 1 && g[0] < 52) lowSingles++;
        if (top >= 55 && (g.length >= 2 || p.role !== 'bass')) highGroups++;
      });
      const nStarts = starts.size;
      if ((p.role === 'tune' || p.role === 'bass') && chords / nStarts > 0.2) bad.push(p.name + ' is marked as a single line but often plays chords');
      else if (lowSingles / nStarts > 0.15 && highGroups / nStarts > 0.15 && spread >= 24) bad.push(p.name + ' plays a low line and higher notes in one part, which is two jobs');
      else if (spread > 38) bad.push(p.name + ' covers a very wide span and may be doing two jobs');
    }
    add('jobs', !bad.length, bad.length ? bad.join('; ') + '.' : 'Each part keeps to one job.', { title: 'Each part does one job' });
  }
  // the low end is clear
  {
    const bars = new Set(); let n = 0;
    for (const p of pitched) {
      const starts = new Map();
      for (const x of p.notes) { if (!starts.has(x[0])) starts.set(x[0], []); starts.get(x[0]).push(x[2]); }
      starts.forEach((ps, t) => { if (ps.length >= 3 && Math.max.apply(null, ps) < 52) { n++; bars.add(barOf(t)); } });
    }
    add('low', n === 0, n ? n + (n === 1 ? ' chord is' : ' chords are') + ' written very low, where close notes blur together.' : 'No crowded chords in the low register.', { title: 'The low end is clear', bars: barsList(bars) });
  }
  // variety: neighbouring stretches differ, and no part loops the same bars for too long
  {
    const msgs = [];
    const long = L.secs.map((s, i) => ({ s: s, i: i })).filter(x => x.s.t1 - x.s.t0 >= 2 * barNominal(L, barOf(x.s.t0)));
    if (long.length >= 2) {
      const feats = long.map(x => snap.parts.map(p => {
        let c = 0, ps = 0, vs = 0;
        for (const n of p.notes) if (n[0] >= x.s.t0 && n[0] < x.s.t1) { c++; ps += n[2]; vs += n[3]; }
        return { d: c / ((x.s.t1 - x.s.t0) / ppq), p: c ? ps / c : 0, v: c ? vs / c : 0 };
      }));
      for (let k = 0; k + 1 < feats.length; k++) {
        const a = feats[k], b = feats[k + 1];
        let same = true;
        for (let j = 0; j < a.length; j++) {
          if ((a[j].d > 0) !== (b[j].d > 0)) { same = false; break; }
          if (!a[j].d) continue;
          if (Math.abs(a[j].d / b[j].d - 1) > 0.2 || Math.abs(a[j].p - b[j].p) > 2 || Math.abs(a[j].v - b[j].v) > 8) { same = false; break; }
        }
        if (same) msgs.push('\u201c' + secLabel(snap, long[k].i) + '\u201d and \u201c' + secLabel(snap, long[k + 1].i) + '\u201d are written almost the same way');
      }
    }
    if (L.totalBars >= 12) {
      for (const p of snap.parts) {
        if (p.notes.length < 24) continue;
        const sig = new Array(L.totalBars).fill('');
        const acc = sig.map(() => []);
        for (const n of p.notes) { const bi = barIndex(L, n[0]); acc[bi].push((n[0] - L.bars[bi]) + ':' + n[2] + ':' + n[1]); }
        for (let b = 0; b < sig.length; b++) sig[b] = acc[b].join(',');
        let best = 0, bestP = 1;
        for (const per of [1, 2, 4]) {
          let run = 0;
          for (let b = per; b < sig.length; b++) {
            if (sig[b] && sig[b] === sig[b - per]) { run++; if (run + per > best) { best = run + per; bestP = per; } } else run = 0;
          }
        }
        if (best >= 12 && best >= L.totalBars * 0.5) msgs.push(p.name + ' repeats the same ' + (bestP === 1 ? 'bar' : bestP + '-bar pattern') + ' for ' + best + ' bars in a row');
      }
    }
    add('variety', !msgs.length, msgs.length ? msgs.join('; ') + '.' : 'Neighbouring stretches are written differently, and no part loops the same bars for long.', { title: 'The music keeps changing' });
  }
  // the ending lands
  {
    const lastBarStart = L.bars[L.bars.length - 1], from = L.bars[Math.max(0, L.bars.length - 2)];
    let held = 0; const starts = new Map(); const ends = [];
    for (const p of snap.parts) {
      let partHeld = false, lastEnd = 0;
      const seen = new Set();
      for (const n of p.notes) {
        if (n[0] >= from && !p.drums && n[1] >= 2 * ppq) partHeld = true;
        if (n[0] >= lastBarStart && !seen.has(n[0])) { seen.add(n[0]); starts.set(n[0], (starts.get(n[0]) || 0) + 1); }
        lastEnd = Math.max(lastEnd, n[0] + n[1]);
      }
      if (partHeld) held++;
      if (!p.drums && lastEnd > from) ends.push({ name: p.name, end: lastEnd });
    }
    let hit = 0; starts.forEach(c => { hit = Math.max(hit, c); });
    const need = Math.min(3, snap.parts.filter(p => p.notes.length).length);
    const lands = held >= Math.min(2, pitched.length) || (need > 0 && hit >= need);
    let home = null;
    const tonic = keyTonic(snap.key);
    const bass = pitched.find(p => p.role === 'bass');
    if (tonic && bass && bass.notes.length) home = sortNotes(bass.notes)[bass.notes.length - 1][2] % 12 === tonic.pc;
    let together = '';
    if (ends.length > 1) {
      const lo = Math.min.apply(null, ends.map(e => e.end)), hiE = ends.reduce((a, e) => e.end > a.end ? e : a, ends[0]);
      const over = Math.round((hiE.end - lo) / ppq * 4) / 4;
      together = hiE.end - lo <= ppq / 4 ? 'The parts stop together' : hiE.name + ' rings ' + fmtNum(over) + (over === 1 ? ' beat' : ' beats') + ' longer than the first part to stop';
    }
    const ok = lands && home !== false;
    add('ending', ok, !lands ? 'The last bars have no held final note and no hit that the parts share.' : home === false ? 'The ending is held, but the lowest part does not finish on the home note of ' + snap.key + '.' : (together || 'The last notes are held') + (home ? ', on the home note.' : '.'), { title: 'The ending lands' });
  }
  // sudden moments
  snap.sections.forEach((s, i) => {
    if (!s.sudden || i === 0) return;
    const t = L.secs[i].t0;
    let hitParts = 0, hitV = 0, hitN = 0, preV = 0, preN = 0;
    const playing = snap.parts.filter(p => p.notes.some(n => n[0] >= t && n[0] < L.secs[i].t1)).length;
    for (const p of snap.parts) {
      let here = false;
      for (const n of p.notes) {
        if (n[0] === t) { here = true; hitV += n[3]; hitN++; }
        else if (n[0] >= t - 2 * ppq && n[0] < t) { preV += n[3]; preN++; }
      }
      if (here) hitParts++;
    }
    const need = Math.max(1, Math.min(3, playing));
    const before = preN ? preV / preN : 0, at = hitN ? hitV / hitN : 0;
    const ok = hitParts >= need && (preN === 0 || at >= before + 8);
    const when = fmtTime(tickToSec(L, t), 3);
    add('sudden:' + s.id, ok, hitParts + ' of ' + snap.parts.length + ' parts start a note at exactly ' + when + '. Written loudness goes from ' + Math.round(before) + ' to ' + Math.round(at) + '.' + (ok ? '' : ' It may not feel sudden.'), { title: '\u201c' + secLabel(snap, i) + '\u201d happens at an instant', when: when });
  });
  // plays anywhere
  {
    let bad = 0;
    for (const p of snap.parts) if (p.drums) for (const n of p.notes) if (n[2] < 35 || n[2] > 81) bad++;
    const many = pitched.length > 15;
    add('common', !bad && !many, bad ? bad + ' drum sounds are outside the common General MIDI set.' : many ? 'There are more than 15 pitched parts, so some must share a channel.' : 'Instrument numbers and drum sounds stay inside the common General MIDI set.', { title: 'The file plays anywhere' });
  }
  // silent parts
  {
    const silent = snap.parts.filter(p => !p.notes.length).map(p => p.name);
    if (silent.length) add('silent', false, silent.join(', ') + (silent.length === 1 ? ' has' : ' have') + ' no notes.', { title: 'Every part plays' });
  }
  // control notes that came with a file
  {
    const withCtl = snap.parts.filter(p => p.ctl && p.ctl.length);
    if (withCtl.length) {
      const n = withCtl.reduce((a, p) => a + p.ctl.length, 0);
      add('ctl', true, n + ' very short notes far from the rest of ' + withCtl.map(p => p.name).join(', ') + ' came with the file. They look like switches for the original sound, not music. They are kept in the file exactly as they were, no request changes them, and they are left out of the checks above.', { title: 'Notes that are not music are set aside', action: 'removeCtl', count: n });
    }
  }
  return out;
}

/* ---------- Standard MIDI File ---------- */

function textBytes(s, max) {
  let t = String(s == null ? '' : s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...');
  const plain = t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let bytes;
  if (/^[\x20-\x7e]*$/.test(plain)) bytes = Array.from(plain).map(c => c.charCodeAt(0));
  else bytes = Array.from(utf8(t.replace(/[\x00-\x1f]/g, ' ')));
  return bytes.slice(0, max || 240);
}
function bytesText(data) {
  const u = data instanceof Uint8Array ? data : Uint8Array.from(data);
  try { if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(u).trim(); } catch (e) { /* not UTF-8: read as Latin-1 */ }
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return s.trim();
}
function hex(data) { let s = ''; for (let i = 0; i < data.length; i++) s += (data[i] < 16 ? '0' : '') + data[i].toString(16); return s; }
function unhex(s) { const out = []; for (let i = 0; i + 1 < s.length; i += 2) out.push(parseInt(s.substr(i, 2), 16)); return out; }
function vlq(n) {
  n = Math.max(0, Math.round(n));
  const bytes = [n & 0x7f];
  while ((n = Math.floor(n / 128)) > 0) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}
function metaEvent(type, bytes) { return [0xff, type].concat(vlq(bytes.length), bytes); }
function trackChunk(events, endTick) {
  events.sort((a, b) => a.t - b.t || a.o - b.o);
  const body = [];
  let last = 0;
  for (const e of events) { Array.prototype.push.apply(body, vlq(e.t - last)); Array.prototype.push.apply(body, e.b); last = e.t; }
  Array.prototype.push.apply(body, vlq(Math.max(0, endTick - last)));
  body.push(0xff, 0x2f, 0x00);
  const n = body.length;
  return [0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].concat(body);
}
const SHARPS_MAJOR = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
const SHARPS_MINOR = { A: 0, E: 1, B: 2, 'F#': 3, 'C#': 4, 'G#': 5, 'D#': 6, 'A#': 7, D: -1, G: -2, C: -3, F: -4, Bb: -5, Eb: -6, Ab: -7 };
function keyFromSignature(sf, minor) {
  const table = minor ? SHARPS_MINOR : SHARPS_MAJOR;
  for (const k of Object.keys(table)) if (table[k] === sf) return k + (minor ? ' minor' : ' major');
  return null;
}

function channelsFor(snap) {
  const ch = {}, used = new Set([9]);
  for (const p of snap.parts) if (p.drums) ch[p.id] = 9;
  for (const p of snap.parts) if (!p.drums && p.ch != null && p.ch >= 0 && p.ch < 16 && !used.has(p.ch)) { ch[p.id] = p.ch; used.add(p.ch); }
  let next = 0, spill = 0;
  for (const p of snap.parts) {
    if (ch[p.id] != null) continue;
    while (next < 16 && used.has(next)) next++;
    if (next < 16) { ch[p.id] = next; used.add(next); }
    else { ch[p.id] = spill % 16 === 9 ? 10 : spill % 16; spill++; }
  }
  return ch;
}

/* The moments of a piece: every named, sudden or clock-fixed section start, and the end. */
function momentsOf(snap) {
  const L = layout(snap);
  const out = [];
  snap.sections.forEach((s, i) => {
    const pos = tickToPos(L, L.secs[i].t0);
    out.push({ kind: 'section', index: i, id: s.id, name: secLabel(snap, i), named: !!s.name, story: s.story, sec: L.secs[i].us0 / 1e6, tick: L.secs[i].t0, bar: pos.bar, beat: pos.beat, pinned: i > 0 && s.pin != null, sudden: !!s.sudden, shown: i > 0 && (!!s.name || s.pin != null || !!s.sudden) });
  });
  out.push({ kind: 'end', name: 'End', sec: L.totalSec, tick: L.totalTicks, bar: L.totalBars + 1, beat: 1, pinned: snap.endPin != null, sudden: false, shown: true });
  return out;
}

function exportDivision(snap, L) {
  const src = snap.carry && snap.carry.division;
  if (!src || src >= L.ppq || L.ppq % src) return L.ppq;
  const f = L.ppq / src;
  const ok = t => t % f === 0;
  for (const p of snap.parts) {
    for (const n of p.notes) if (!ok(n[0]) || !ok(n[0] + n[1])) return L.ppq;
    for (const n of p.ctl || []) if (!ok(n[0]) || !ok(n[0] + n[1])) return L.ppq;
    for (const e of p.extra || []) if (!ok(e[0])) return L.ppq;
  }
  for (const s of L.secs) if (!ok(s.t0)) return L.ppq;
  for (const m of L.meters) if (!ok(m.t)) return L.ppq;
  if (!ok(L.totalTicks)) return L.ppq;
  return src;
}

function writeMidi(snap) {
  const L = layout(snap);
  const div = exportDivision(snap, L);
  const f = L.ppq / div;
  const T = t => Math.round(t / f);
  const bytes = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 0, (div >> 8) & 255, div & 255];
  const ev = [];
  ev.push({ t: 0, o: 0, b: metaEvent(0x03, textBytes(snap.title || 'Untitled')) });
  if (snap.purpose) ev.push({ t: 0, o: 1, b: metaEvent(0x01, textBytes('For: ' + snap.purpose)) });
  if (snap.carry && snap.carry.metas) for (const e of snap.carry.metas) ev.push({ t: T(Math.min(e[0], L.totalTicks)), o: 1, b: metaEvent(e[1], unhex(e[2])) });
  L.meters.forEach((m, i) => { if (i === 0 || m.t < L.totalTicks) ev.push({ t: T(i === 0 ? 0 : m.t), o: 2, b: metaEvent(0x58, [m.n, Math.round(Math.log2(m.d)), 24, 8]) }); });
  const kt = keyTonic(snap.key);
  if (kt) {
    const sf = (kt.minor ? SHARPS_MINOR : SHARPS_MAJOR)[kt.name.replace('\u266f', '#').replace('\u266d', 'b')];
    if (sf != null) ev.push({ t: 0, o: 2, b: metaEvent(0x59, [sf & 255, kt.minor ? 1 : 0]) });
  }
  let lastMpqn = -1;
  snap.sections.forEach((s, i) => {
    const o = L.secs[i];
    if (o.mpqn !== lastMpqn) { ev.push({ t: T(o.t0), o: 3, b: metaEvent(0x51, [(o.mpqn >>> 16) & 255, (o.mpqn >>> 8) & 255, o.mpqn & 255]) }); lastMpqn = o.mpqn; }
    if (s.name) ev.push({ t: T(o.t0), o: 4, b: metaEvent(0x06, textBytes(s.name + (i > 0 && s.pin != null ? ' @ ' + fmtTime(o.us0 / 1e6, 3) : '') + (s.sudden ? ' (sudden)' : ''), 120)) });
  });
  if (snap.endPin != null) ev.push({ t: T(L.totalTicks), o: 4, b: metaEvent(0x06, textBytes('End @ ' + fmtTime(L.totalSec, 3))) });
  const tracks = [trackChunk(ev, T(L.totalTicks))];
  const chs = channelsFor(snap);
  for (const p of snap.parts) {
    const ch = chs[p.id];
    const e = [];
    e.push({ t: 0, o: 0, b: metaEvent(0x03, textBytes(ROLE_LABEL[p.role] + ' - ' + p.name, 100)) });
    e.push({ t: 0, o: 0, b: metaEvent(0x04, textBytes(p.drums ? 'Drums (General MIDI channel 10)' : GM[p.gm])) });
    if (!p.drums && p.gmSet !== false) e.push({ t: 0, o: 1, b: [0xc0 | ch, p.gm & 127] });
    if (p.mixSet !== false) {
      e.push({ t: 0, o: 1, b: [0xb0 | ch, 7, p.vol & 127] });
      e.push({ t: 0, o: 1, b: [0xb0 | ch, 10, p.pan & 127] });
    }
    let end = L.totalTicks;
    for (const x of p.extra || []) e.push({ t: T(x[0]), o: 2, b: (x[1] === 0xc0 || x[1] === 0xd0) ? [x[1] | ch, x[2] & 127] : [x[1] | ch, x[2] & 127, x[3] & 127] });
    const put = n => {
      e.push({ t: T(n[0]), o: 4, b: [0x90 | ch, n[2] & 127, n[3] & 127] });
      e.push({ t: T(n[0] + n[1]), o: 3, b: [0x80 | ch, n[2] & 127, 0] });
      end = Math.max(end, n[0] + n[1]);
    };
    p.notes.forEach(put); (p.ctl || []).forEach(put);
    tracks.push(trackChunk(e, T(end)));
  }
  const nt = tracks.length;
  bytes[10] = (nt >> 8) & 255; bytes[11] = nt & 255;
  let total = bytes.length;
  for (const t of tracks) total += t.length;
  const out = new Uint8Array(total);
  out.set(bytes, 0);
  let off = bytes.length;
  for (const t of tracks) { out.set(t, off); off += t.length; }
  return out;
}

/* Read a Standard MIDI File (type 0 or 1) exactly: no rounding of time, no minimum length.
   Returns { snap, notes:[{k,text}] } where notes say what was found and what was set aside. */
function readMidi(input, fileName) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const said = [];
  let pos = 0;
  const need = n => { if (pos + n > u8.length) throw new Error('The file ends early.'); };
  const u32 = () => { need(4); const v = (u8[pos] << 24 | u8[pos + 1] << 16 | u8[pos + 2] << 8 | u8[pos + 3]) >>> 0; pos += 4; return v; };
  const u16 = () => { need(2); const v = u8[pos] << 8 | u8[pos + 1]; pos += 2; return v; };
  const tag = () => { need(4); const s = String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2], u8[pos + 3]); pos += 4; return s; };
  if (tag() !== 'MThd') throw new Error('This is not a MIDI file.');
  const hlen = u32(); const hstart = pos;
  const format = u16(); const ntrks = u16(); const division = u16();
  pos = hstart + hlen;
  if (division & 0x8000) throw new Error('This file counts time in film frames, which this page cannot read.');
  if (!division) throw new Error('This file does not say how it counts time.');
  if (format > 1) throw new Error('This is a type ' + format + ' MIDI file. Only types 0 and 1 can be read.');
  const big = lcm(division, PPQ);
  const ppq = big <= 30720 ? big : division;
  const scale = ppq / division;
  const tempos = [], sigs = [], markers = [], trackNames = [], metas = [], groups = new Map();
  let keySig = null, maxEnd = 0, ti = 0, sysex = 0;
  while (pos + 8 <= u8.length && ti < Math.max(ntrks, 1) + 64) {
    const id = tag(); const len = u32(); const end = Math.min(u8.length, pos + len);
    if (id !== 'MTrk') { pos = end; continue; }
    let tick = 0, status = 0;
    const open = new Map();
    const readVar = () => { let v = 0; for (let i = 0; i < 4; i++) { need(1); const b = u8[pos++]; v = v * 128 + (b & 0x7f); if (!(b & 0x80)) break; } return v; };
    const grp = ch => { const key = ti + ':' + ch; let g = groups.get(key); if (!g) { g = { track: ti, ch: ch, notes: [], extra: [], prog: null, vol: null, pan: null }; groups.set(key, g); } return g; };
    while (pos < end) {
      tick += readVar();
      if (pos >= end) break;
      const b = u8[pos];
      if (b & 0x80) { status = b; pos++; } else if (!status) { pos++; continue; }
      const t = tick * scale;
      if (status === 0xff) {
        need(1); const type = u8[pos++]; const mlen = readVar(); const data = u8.subarray(pos, Math.min(end, pos + mlen)); pos += mlen;
        if (type === 0x51 && data.length >= 3) tempos.push({ t: t, mpqn: data[0] << 16 | data[1] << 8 | data[2] });
        else if (type === 0x58 && data.length >= 2) sigs.push({ t: t, n: data[0] || 4, d: Math.pow(2, data[1]) });
        else if (type === 0x59 && data.length >= 2) { if (!keySig) keySig = keyFromSignature(data[0] > 127 ? data[0] - 256 : data[0], data[1] === 1); }
        else if (type === 0x06) { const tx = bytesText(data); if (tx) markers.push({ t: t, text: tx }); }
        else if (type === 0x03) { if (trackNames[ti] == null) trackNames[ti] = bytesText(data); }
        else if ((type === 0x01 || type === 0x02 || type === 0x05 || type === 0x07 || type === 0x7f) && metas.length < 4000) metas.push([t, type, hex(data)]);
        status = 0;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) { const slen = readVar(); pos += slen; status = 0; sysex++; continue; }
      const hi = status & 0xf0, ch = status & 0x0f;
      if (hi < 0x80 || hi > 0xe0) { pos++; continue; }
      if (hi === 0xc0 || hi === 0xd0) {
        need(1); const d1 = u8[pos++] & 127;
        const g = grp(ch);
        if (hi === 0xc0 && g.prog == null) g.prog = d1;
        g.extra.push([t, hi, d1, 0]);
        continue;
      }
      need(2); const d1 = u8[pos++] & 127, d2 = u8[pos++] & 127;
      const g = grp(ch);
      if (hi === 0x90 && d2 > 0) {
        if (!open.has(ch * 128 + d1)) open.set(ch * 128 + d1, []);
        open.get(ch * 128 + d1).push({ t: t, v: d2 });
      } else if (hi === 0x80 || hi === 0x90) {
        const q = open.get(ch * 128 + d1);
        if (q && q.length) { const s = q.shift(); const d = Math.max(1, t - s.t); g.notes.push([s.t, d, d1, s.v]); maxEnd = Math.max(maxEnd, s.t + d); }
      } else if (hi === 0xb0) {
        if (d1 === 7 && g.vol == null) g.vol = d2;
        if (d1 === 10 && g.pan == null) g.pan = d2;
        g.extra.push([t, hi, d1, d2]);
      } else g.extra.push([t, hi, d1, d2]);
    }
    pos = end; ti++;
  }
  const all = Array.from(groups.values());
  const noted = all.filter(g => g.notes.length).sort((a, b) => a.track - b.track || a.ch - b.ch);
  if (!noted.length) throw new Error('The file holds no notes.');
  // events on a channel that has no notes in that track belong with the part on the same channel, if there is one
  let orphan = 0;
  for (const g of all) {
    if (g.notes.length) continue;
    const home = noted.find(x => x.ch === g.ch);
    if (!home) { orphan += g.extra.length; continue; }
    if (home.prog == null) home.prog = g.prog;
    if (home.vol == null) home.vol = g.vol;
    if (home.pan == null) home.pan = g.pan;
    home.extra = home.extra.concat(g.extra);
  }
  // the bar lines
  sigs.sort((a, b) => a.t - b.t);
  const meters = [];
  for (const s of sigs) {
    const m = { t: s.t, n: clamp(s.n, 1, 64), d: [1, 2, 4, 8, 16, 32, 64].indexOf(s.d) >= 0 ? s.d : 4 };
    const last = meters[meters.length - 1];
    if (last && last.t === m.t) meters[meters.length - 1] = m;
    else if (!last || last.n !== m.n || last.d !== m.d) meters.push(m);
  }
  if (!meters.length || meters[0].t > 0) meters.unshift({ t: 0, n: 4, d: 4 });
  // the piece ends at the end of the bar that holds its last sound
  let total = 0;
  for (let i = 0; i < meters.length && total < maxEnd; i++) {
    const bl = nominalBar(meters[i], ppq), stop = i + 1 < meters.length ? meters[i + 1].t : Infinity;
    total = meters[i].t;
    while (total < maxEnd && total < stop) total += bl;
    if (total > stop) total = stop;
  }
  total = Math.max(total, 1);
  const usedMeters = meters.filter((m, i) => i === 0 || m.t < total);
  // speeds and named moments
  tempos.sort((a, b) => a.t - b.t);
  const tmap = [];
  for (const x of tempos) { const last = tmap[tmap.length - 1]; if (last && last.t === x.t) last.mpqn = x.mpqn; else if (!last || last.mpqn !== x.mpqn) tmap.push({ t: x.t, mpqn: x.mpqn }); }
  if (!tmap.length || tmap[0].t > 0) tmap.unshift({ t: 0, mpqn: 500000 });
  const names = new Map();
  for (const m of markers) if (m.t < total) names.set(m.t, names.has(m.t) ? names.get(m.t) + ' / ' + m.text : m.text);
  const cuts = Array.from(new Set([0].concat(tmap.map(x => x.t), Array.from(names.keys())).filter(t => t >= 0 && t < total))).sort((a, b) => a - b);
  const tempoAt = t => { let m = tmap[0].mpqn; for (const x of tmap) { if (x.t <= t) m = x.mpqn; else break; } return m; };
  let endPin = null;
  for (const m of markers) { const e = /^End @ (\d+:\d{2}(?:\.\d+)?)$/.exec(m.text); if (e && m.t >= total) endPin = parseTime(e[1]); }
  let sections = cuts.map((t, i) => {
    const bpm = 60e6 / tempoAt(t);
    const mk = /^(.*?)(?: @ (\d+:\d{2}(?:\.\d+)?))?( \(sudden\))?$/.exec(names.get(t) || '') || [];
    return { id: 's' + (i + 1), name: cleanText(mk[1] || '', 60), story: '', len: (i + 1 < cuts.length ? cuts[i + 1] : total) - t, bpm: bpm, feel: bpm, pin: i > 0 && mk[2] ? parseTime(mk[2]) : null, sudden: i > 0 && !!mk[3] };
  });
  if (sections.length > 300) {
    // a file with a speed change every few notes: keep the named moments and the overall timing, smooth the rest
    const k = Math.ceil(sections.length / 300), merged = [];
    for (const s of sections) {
      const last = merged[merged.length - 1];
      if (last && !s.name && last.count < k) { const dur = last.len / last.bpm + s.len / s.bpm; last.len += s.len; last.bpm = last.len / dur; last.feel = last.bpm; last.count++; }
      else merged.push(Object.assign({ count: 1 }, s));
    }
    sections = merged.map((s, i) => { const o = Object.assign({}, s, { id: 's' + (i + 1) }); delete o.count; return o; });
    said.push({ k: 'warn', text: 'The file changes speed ' + (cuts.length - 1) + ' times. They were smoothed into ' + (sections.length - 1) + ' steps that keep the overall timing.' });
  }
  // the parts
  const perTrack = {};
  noted.forEach(g => { perTrack[g.track] = (perTrack[g.track] || 0) + 1; });
  const taken = new Set();
  const parts = [];
  let ctlTotal = 0; const ctlNames = [], guessed = [];
  noted.slice(0, 16).forEach(g => {
    const drums = g.ch === 9;
    const tn = cleanText(trackNames[g.track] || '', 40);
    const own = perTrack[g.track] === 1 && tn;
    let gm = g.prog;
    if (gm == null && !drums) { const hit = own ? NAME_GM.find(x => x[0].test(tn)) : null; gm = hit ? hit[1] : 0; if (hit && hit[1] !== 0) guessed.push(tn + ' as ' + GM[hit[1]]); }
    const name = own ? tn : (drums ? 'Drums' : GM[gm || 0]);
    const p = normPart({ id: name, name: name, gm: gm || 0, drums: drums, role: drums ? 'rhythm' : 'harmony', vol: g.vol == null ? 100 : g.vol, pan: g.pan == null ? 64 : g.pan }, taken);
    p.ch = g.ch;
    p.gmSet = false; p.mixSet = false;      // the file's own instrument and mix events are kept where they were, in `extra`
    const sc = drums ? { notes: g.notes, ctl: [] } : splitControl(g.notes, ppq);
    p.notes = sortNotes(sc.notes); p.ctl = sortNotes(sc.ctl); p.extra = g.extra.slice().sort((a, b) => a[0] - b[0]);
    if (p.ctl.length) { ctlTotal += p.ctl.length; ctlNames.push(p.name); }
    parts.push(p);
  });
  if (noted.length > 16) said.push({ k: 'warn', text: 'The file has ' + noted.length + ' parts. The first 16 were brought in.' });
  // guess each part's job from its notes
  const pit = parts.filter(p => !p.drums && p.notes.length);
  const mean = p => p.notes.reduce((a, n) => a + n[2], 0) / p.notes.length;
  if (pit.length > 1) {
    const byPitch = pit.slice().sort((a, b) => mean(a) - mean(b));
    if (mean(byPitch[0]) < 55) byPitch[0].role = 'bass';
    const top = byPitch[byPitch.length - 1];
    if (top.role !== 'bass') top.role = 'tune';
  } else if (pit.length === 1) pit[0].role = 'tune';
  // the title: a conductor track's name, or else the file's own name
  const t0 = cleanText(trackNames[0] || '', 80);
  const t0Notes = noted.some(g => g.track === 0);
  const fileTitle = cleanText(String(fileName || '').replace(/(\.(mid|midi|kar))+$/i, '').replace(/[_]+/g, ' '), 80);
  const placeholder = !t0 || /^\[.*\]$/.test(t0) || /^untitled/i.test(t0);
  const title = (!t0Notes && !placeholder ? t0 : cap1(fileTitle)) || t0 || 'Imported music';
  // a file this page wrote says what the music is for in its first text line: read it back instead of carrying it twice
  let purpose = '';
  const forAt = metas.findIndex(e => e[0] === 0 && e[1] === 0x01 && /^For: /.test(bytesText(unhex(e[2]))));
  if (forAt >= 0) { purpose = cleanText(bytesText(unhex(metas[forAt][2])).slice(5), 240); metas.splice(forAt, 1); }
  const snap = { title: title, purpose: purpose, key: keySig, ppq: ppq, meters: usedMeters, endPin: endPin, carry: { division: division, metas: metas.filter(e => e[0] <= total) }, sections: sections, parts: parts };
  // a fixed time read from a marker is kept only if it agrees with the file's own timing
  {
    const L0 = computeLayout(snap);
    snap.sections.forEach((s, i) => { if (s.pin != null && Math.abs(s.pin - L0.secs[i].us0 / 1e6) > 0.002) s.pin = null; });
    if (snap.endPin != null && Math.abs(snap.endPin - L0.totalSec) > 0.002) snap.endPin = null;
  }
  // say what was found
  const counts = { pedal: 0, ctrl: 0, bend: 0, prog: 0, touch: 0 };
  parts.forEach(p => { let firstProg = true; p.extra.forEach(e => { if (e[1] === 0xb0) { if (e[2] === 64) counts.pedal++; else counts.ctrl++; } else if (e[1] === 0xe0) counts.bend++; else if (e[1] === 0xc0) { if (firstProg) firstProg = false; else counts.prog++; } else counts.touch++; }); });
  const kept = [];
  if (counts.pedal) kept.push(counts.pedal + ' pedal moves');
  if (counts.ctrl) kept.push(counts.ctrl + ' other controller moves');
  if (counts.bend) kept.push(counts.bend + ' pitch bends');
  if (counts.prog) kept.push(counts.prog + ' later instrument changes');
  if (counts.touch) kept.push(counts.touch + ' pressure events');
  if (kept.length) said.push({ k: 'info', text: 'Also in the file and kept exactly, to be written back when you hand over: ' + kept.join(', ') + '. The sketch sound plays the pedal, the volume and the left-right position, and ignores the rest.' });
  if (snap.carry.metas.length) said.push({ k: 'info', text: snap.carry.metas.length + ' text lines in the file (such as composer, copyright or lyrics) are kept and written back.' });
  if (ctlTotal) said.push({ k: 'info', text: ctlTotal + ' very short notes far from the rest of ' + ctlNames.join(', ') + ' look like switches for the original sound, not music. They are kept exactly and set aside from the tune.' });
  if (usedMeters.length > 1) said.push({ k: 'info', text: 'The time signature changes ' + (usedMeters.length - 1) + (usedMeters.length === 2 ? ' time' : ' times') + '. The bar lines follow the file.' });
  if (guessed.length) said.push({ k: 'info', text: 'The file gave no instrument number, so the sound was guessed from the name: ' + guessed.join(', ') + '.' });
  if (sysex) said.push({ k: 'warn', text: sysex + ' device-specific messages in the file were left out.' });
  if (orphan) said.push({ k: 'warn', text: orphan + ' controller events on channels without notes were left out.' });
  return { snap: snap, notes: said };
}

/* ---------- zip (stored, no compression) ---------- */

let crcTable = null;
function crc32(u8) {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function utf8(s) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
  return Uint8Array.from(Buffer.from(s, 'utf8'));
}
function zipStore(files, date) {
  const d = date || new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const chunks = [], central = [];
  let offset = 0;
  const w16 = (a, v) => a.push(v & 255, (v >>> 8) & 255);
  const w32 = (a, v) => a.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  for (const f of files) {
    const name = Array.from(utf8(f.name));
    const data = typeof f.data === 'string' ? utf8(f.data) : f.data;
    const crc = crc32(data);
    const h = [];
    w32(h, 0x04034b50); w16(h, 20); w16(h, 0x0800); w16(h, 0); w16(h, dosTime); w16(h, dosDate); w32(h, crc); w32(h, data.length); w32(h, data.length); w16(h, name.length); w16(h, 0);
    const head = Uint8Array.from(h.concat(name));
    chunks.push(head, data);
    const c = [];
    w32(c, 0x02014b50); w16(c, 20); w16(c, 20); w16(c, 0x0800); w16(c, 0); w16(c, dosTime); w16(c, dosDate); w32(c, crc); w32(c, data.length); w32(c, data.length); w16(c, name.length); w16(c, 0); w16(c, 0); w16(c, 0); w16(c, 0); w32(c, 0); w32(c, offset);
    central.push(Uint8Array.from(c.concat(name)));
    offset += head.length + data.length;
  }
  let csize = 0; central.forEach(c => { csize += c.length; });
  const e = [];
  w32(e, 0x06054b50); w16(e, 0); w16(e, 0); w16(e, files.length); w16(e, files.length); w32(e, csize); w32(e, offset); w16(e, 0);
  const allc = chunks.concat(central, [Uint8Array.from(e)]);
  let total = 0; allc.forEach(c => { total += c.length; });
  const out = new Uint8Array(total);
  let p = 0; allc.forEach(c => { out.set(c, p); p += c.length; });
  return out;
}

/* ---------- the handover note ---------- */

function posText(L, t) {
  if (t >= L.totalTicks) return 'the end';
  const p = tickToPos(L, t);
  return 'bar ' + p.bar + (Math.abs(p.beat - 1) < 1e-6 ? '' : ' beat ' + fmtNum(p.beat));
}
function handoverText(snap, info) {
  info = info || {};
  const L = layout(snap);
  const chs = channelsFor(snap);
  const lines = [];
  const pad = (s, n) => (String(s) + ' '.repeat(n)).slice(0, Math.max(n, String(s).length));
  lines.push('HANDOVER NOTE');
  lines.push(snap.title || 'Untitled');
  lines.push('');
  lines.push('WHAT THIS MUSIC IS FOR');
  lines.push(snap.purpose || 'The maker has not said.');
  lines.push('');
  lines.push('LENGTH AND SHAPE');
  lines.push(fmtTime(L.totalSec, 3) + ' long, ' + L.totalBars + ' bars in ' + meterText(snap) + (snap.key ? ', key ' + snap.key : ', key not stated') + '.');
  lines.push('');
  lines.push('THE STORY AND THE TIMING');
  snap.sections.forEach((s, i) => {
    const o = L.secs[i];
    lines.push(pad(cap1(posText(L, o.t0)) + ' to ' + posText(L, o.t1), 34) + pad(fmtTime(o.us0 / 1e6, 3) + ' to ' + fmtTime(o.us1 / 1e6, 3), 24) + pad(fmtNum(Math.round(o.bpm * 100) / 100) + ' bpm', 12) + secLabel(snap, i) + (s.story ? ': ' + s.story : ''));
  });
  lines.push('');
  lines.push('MOMENTS THAT MATTER');
  const ms = momentsOf(snap).filter(m => m.kind === 'end' ? m.pinned : m.shown);
  if (!ms.length) lines.push('The maker marked none.');
  ms.forEach(m => {
    lines.push(fmtTime(m.sec, 3) + '  ' + (m.kind === 'end' ? 'The music ends (fixed time).' : posText(L, m.tick) + ': "' + m.name + '"' + (m.story ? ' (' + m.story + ')' : '') + (m.pinned ? ', fixed to the clock' : '') + (m.sudden ? ', must happen at an instant' : '')));
  });
  lines.push('');
  lines.push('THE PARTS');
  snap.parts.forEach((p, i) => {
    let lo = 127, hi = 0; const bars = new Set();
    p.notes.forEach(n => { lo = Math.min(lo, n[2]); hi = Math.max(hi, n[2]); bars.add(barIndex(L, n[0]) + 1); });
    const noNumber = !p.drums && p.gmSet === false && !(p.extra || []).some(e => e[1] === 0xc0);
    lines.push('Track ' + (i + 2) + '  ' + ROLE_LABEL[p.role] + ' - ' + p.name + (p.drums ? ' (drums, channel 10)' : noNumber ? ' (channel ' + (chs[p.id] + 1) + '; the original file gave no instrument number)' : ' (General MIDI program ' + (p.gm + 1) + ', ' + GM[p.gm] + ', channel ' + (chs[p.id] + 1) + ')') + ', ' + p.notes.length + ' notes' + (p.notes.length ? ', bars ' + barsList(bars) + (p.drums ? '' : ', ' + pitchName(lo) + ' to ' + pitchName(hi)) : '') + '.');
    if (p.ctl && p.ctl.length) lines.push('         Also ' + p.ctl.length + ' very short notes at ' + Array.from(new Set(p.ctl.map(n => pitchName(n[2])))).join(', ') + ' carried over from the original file. They look like switches for the original sound, not music. Delete them if they mean nothing to your instrument.');
    if (p.extra && p.extra.length) lines.push('         Also ' + p.extra.length + ' pedal, controller or bend events carried over from the original file, unchanged.');
  });
  lines.push('Track 1 holds the speed changes, the time signatures and a marker at each named moment.');
  lines.push('');
  if (snap.carry && snap.carry.metas && snap.carry.metas.length) {
    const texts = snap.carry.metas.filter(e => e[1] === 0x01 || e[1] === 0x02).map(e => bytesText(unhex(e[2]))).filter(Boolean).slice(0, 6);
    if (texts.length) { lines.push('TEXT CARRIED OVER FROM THE ORIGINAL FILE'); texts.forEach(t => lines.push(t)); lines.push(''); }
  }
  if (info.requests && info.requests.length) {
    lines.push('WHAT THE MAKER ASKED FOR, IN THEIR WORDS');
    info.requests.forEach((r, i) => lines.push((i + 1) + '. "' + r + '"'));
    lines.push('');
  }
  lines.push('WHAT MUST STAY AND WHAT MAY CHANGE');
  lines.push(info.note && info.note.trim() ? info.note.trim() : 'The maker left no note.' + (ms.some(m => m.pinned) ? ' The moments fixed to the clock above matter to them.' : '') + ' Sounds, voicings and performance detail are yours to choose.');
  lines.push('');
  if (info.shortfalls && info.shortfalls.length) {
    lines.push('WHERE THE ARRANGING MODEL SAID ITS OWN WORK FALLS SHORT');
    info.shortfalls.forEach(s => lines.push('- ' + s));
    lines.push('');
  }
  if (info.checks && info.checks.length) {
    lines.push('CHECKS OF THE WRITTEN NOTES (nothing here was checked by listening)');
    info.checks.forEach(c => lines.push((c.ok ? 'Fine      ' : 'Look at   ') + c.title + '. ' + c.text));
    lines.push('');
  }
  lines.push('ABOUT THE FILE');
  lines.push('A Standard MIDI File, type 1. It holds written notes only: no audio was recorded or generated. Instrument numbers are General MIDI hints, so choose the sounds you like.' + (info.tier ? ' The notes were arranged with ' + info.tier + '.' : ''));
  lines.push('Some programs read speed changes and markers from a MIDI file only when asked, so the timing is written above as well.');
  return lines.join('\n').replace(/\u2013/g, '-').replace(/\u2026/g, '...').replace(/[\u201c\u201d]/g, '"');
}
function cap1(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return typeof btoa === 'function' ? btoa(s) : Buffer.from(u8).toString('base64');
}

return {
  PPQ, GM, DRUMS, ROLES, ROLE_LABEL, ROLE_PLAIN, ChangeError,
  rangeFor, clamp, num, fmtNum, fmtTime, parseTime, pitchName, sortNotes, cleanText, safeId, hashStr, encodeNotes, decodeNotes,
  ppqOf, upgradeSnap, computeLayout, layout, barIndex, barStart, barEnd, tickToSec, secToTick, tickToPos, posToTick, sectionAtTick, isTimeFixed, fitTempo, cloneForWork, meterText, secLabel, posText,
  parsePitch, parseNoteLines, serializeNotes, barNotes, pieceFromPlan, clipSnap, countNotes, countControl, lastWrittenBar,
  applyChange, splitSection, mergeSection, removeControlNotes, runChecks, keyTonic, momentsOf, channelsFor,
  writeMidi, readMidi, zipStore, crc32, utf8, handoverText, b64
};
});
