// SPDX-License-Identifier: AGPL-3.0-or-later
/* Sonata: the page. */
(function () {
'use strict';
const Core = window.Core, AI = window.AI, Material = window.Material, Synth = window.Synth, Store = window.Store, Connection = window.Connection;
const $ = id => document.getElementById(id);

function append(el, kid) {
  if (kid == null || kid === false) return;
  if (Array.isArray(kid)) { kid.forEach(k => append(el, k)); return; }
  el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
}
function h(tag, attrs) {
  const el = document.createElement(tag);
  if (attrs) for (const k of Object.keys(attrs)) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = true;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
  return el;
}

const A = {
  view: 'plain', caps: { sample: null, downloads: null, db: null, user: null, dictation: null }, capsReady: false, sampleOff: false,
  P: null, aim: null, aimDraft: null, aimMode: false, compare: null, busy: null, draft: null, attach: [], solo: null, zoom: 1,
  playSec: 0, playing: false, previewing: false, touched: false, scrollFeed: false, toldSilent: false,
  library: { clips: [], phrases: [] }, builtin: [], index: { pieces: [], last: null, gone: [] }, save: { state: 'example' }
};
const GEO = { pad: 8, ruler: 20, lane: 56, above: 56 };
const coarse = () => { try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
const narrow = () => { try { return window.matchMedia('(max-width: 900px)').matches; } catch (e) { return false; } };

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const plain = () => A.view === 'plain';
const ver = id => A.P.versions.find(v => v.id === id);
const headV = () => ver(A.P.head);
const headSnap = () => headV().snap;
const fmtT = (s, d) => Core.fmtTime(s, d == null ? 1 : d);
function shownSnap() {
  if (A.draft) return A.draft;
  if (A.compare) { const v = ver(A.compare.on === 'a' ? A.compare.a : A.compare.b); if (v) return v.snap; }
  return headSnap();
}
let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4600);
}
function partColor(i) { return 'var(--p' + (i % 8 + 1) + ')'; }
function allClips() { return A.library.clips.concat(A.builtin); }
function clipMap() { const m = {}; allClips().forEach(c => { m[c.id] = c; }); return m; }
function isAncestor(id) { let v = headV(); while (v) { if (v.id === id) return true; v = v.parent ? ver(v.parent) : null; } return false; }
function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

/* ---------- words ---------- */

function partNames(snap, ids) {
  if (snap.parts.length > 1 && snap.parts.every(p => ids.indexOf(p.id) >= 0)) return plain() ? 'every instrument' : 'all parts';
  return ids.map(id => { const p = snap.parts.find(x => x.id === id); return p ? p.name : id; }).join(', ');
}
function rangeText(snap, t0, t1) {
  const L = Core.layout(snap);
  if (t0 <= 0 && t1 >= L.totalTicks) return 'the whole piece';
  if (plain()) return fmtT(Core.tickToSec(L, t0)) + ' to ' + fmtT(Core.tickToSec(L, t1));
  const a = Core.tickToPos(L, t0), b = Core.tickToPos(L, Math.min(t1, L.totalTicks));
  const onBar = p => Math.abs(p.beat - 1) < 1e-6;
  if (onBar(a) && (onBar(b) || t1 >= L.totalTicks)) { const last = t1 >= L.totalTicks ? L.totalBars : b.bar - 1; return a.bar === last ? 'bar ' + a.bar : 'bars ' + a.bar + '\u2013' + last; }
  return Core.posText(L, t0) + (onBar(a) ? ' beat 1' : '') + ' up to ' + Core.posText(L, t1) + (onBar(b) && t1 < L.totalTicks ? ' beat 1' : '');
}
function aimText(snap, aim) { return partNames(snap, aim.parts) + ', ' + rangeText(snap, aim.t0, aim.t1); }
function bpmText(x) { return (Math.round(x * 10) / 10).toFixed(1); }

function receiptLines(v) {
  const out = [], snap = v.snap, r = v.receipt;
  if (v.kind === 'compose' || v.kind === 'import') {
    const L = Core.layout(snap), ctl = Core.countControl(snap);
    out.push({ k: 'info', text: (v.kind === 'import' ? 'Read ' : 'Wrote ') + Core.countNotes(snap) + ' notes for ' + snap.parts.length + (snap.parts.length === 1 ? ' instrument, ' : ' instruments, ') + fmtT(L.totalSec) + ' long' + (ctl ? ', plus ' + ctl + ' notes that are not music.' : '.') });
    const cs = Core.runChecks(snap), bad = cs.filter(c => !c.ok).length;
    out.push({ k: bad ? 'warn' : 'ok', text: 'Checks of the written notes: ' + (cs.length - bad) + ' fine' + (bad ? ', ' + bad + ' to look at (listed under the music).' : '.') });
  }
  if (!r) return out;
  r.ops = r.ops || []; r.structure = r.structure || []; r.sounds = r.sounds || [];
  for (const o of r.ops) {
    const who = partNames(snap, o.parts), where = rangeText(snap, o.t0, o.t1);
    let text;
    if (o.op === 'transpose') { const st = o.detail.semitones; text = plain() ? 'Moved ' + who + (st < 0 ? ' lower' : ' higher') + ', ' + where + ' (' + o.changed + ' notes).' : 'Transposed ' + who + ' ' + (st > 0 ? '+' : '') + st + ' semitones, ' + where + ' (' + o.changed + ' notes).'; }
    else if (o.op === 'loudness') text = (plain() ? 'Changed how loud ' + who + (o.parts.length > 1 ? ' play' : ' plays') : 'Changed velocities in ' + who) + ', ' + where + ' (' + o.changed + ' notes).';
    else if (o.op === 'length') text = 'Changed how long the notes last in ' + who + ', ' + where + ' (' + o.changed + ' notes).';
    else if (o.op === 'clear') text = 'Took ' + o.removed + ' notes out of ' + who + ', ' + where + '.';
    else if (o.op === 'rewrite') text = 'Wrote ' + o.added + ' new notes for ' + who + (o.removed ? ' in place of ' + o.removed : '') + ', ' + where + '.';
    else text = 'Laid \u201c' + (o.detail && o.detail.clip) + '\u201d from the library into ' + who + ', ' + where + ' (' + o.added + ' notes).';
    out.push({ k: 'info', text: cap(text) });
  }
  for (const s of r.structure) {
    let text;
    if (s.kind === 'speed') text = 'Changed the speed of \u201c' + s.name + '\u201d' + (plain() ? (s.to > s.from ? ' (faster).' : ' (slower).') : ' from ' + bpmText(s.from) + ' to ' + bpmText(s.to) + ' bpm.');
    else if (s.kind === 'resize') text = s.to === 0 ? 'Removed \u201c' + s.name + '\u201d.' : plain() ? 'Made \u201c' + s.name + '\u201d ' + (s.to > s.from ? 'longer.' : 'shorter.') : '\u201c' + s.name + '\u201d is now ' + Core.fmtNum(s.to) + ' bars (was ' + Core.fmtNum(s.from) + ').';
    else if (s.kind === 'addSection') text = 'Added a new stretch, \u201c' + s.name + '\u201d.';
    else if (s.kind === 'describe') text = 'Named a stretch \u201c' + s.name + '\u201d.';
    else if (s.kind === 'mark') text = 'Marked a moment' + (s.name ? ', \u201c' + s.name + '\u201d,' : '') + ' at ' + fmtT(s.from) + (s.pin != null && Math.abs(s.pin - s.from) > 0.0005 ? ' and set it to land at ' + fmtT(s.pin) + '.' : '. No note and no timing changed.');
    else if (s.kind === 'unmark') text = 'Took away the moment \u201c' + s.name + '\u201d.';
    else if (s.kind === 'fit') text = 'Set the speed of \u201c' + s.name + '\u201d so the fixed moments land on time' + (plain() ? '.' : ' (' + bpmText(s.from) + ' to ' + bpmText(s.to) + ' bpm).');
    else if (s.kind === 'title') text = 'Renamed the piece to \u201c' + s.to + '\u201d.';
    else text = 'Named the key as ' + s.to + '.';
    out.push({ k: 'info', text: text });
  }
  for (const s of r.sounds) {
    let text;
    if (s.kind === 'instrument') text = s.from + ' is now ' + s.to + '. Its notes are unchanged.';
    else if (s.kind === 'mix') text = plain() ? 'Rebalanced ' + s.name + '. Its notes are unchanged.' : s.name + ': volume ' + s.vol + ', pan ' + s.pan + '.';
    else if (s.kind === 'addPart') text = 'Added a new instrument, ' + s.name + '.';
    else if (s.kind === 'split') text = 'Moved ' + s.moved + ' notes out of ' + s.from + ' into a new part, ' + s.to + '. Each note is unchanged.';
    else text = 'Removed ' + s.name + ' (' + s.notes + ' notes).';
    out.push({ k: 'info', text: text });
  }
  if (r.moved) out.push({ k: 'info', text: r.moved + ' notes moved in time to make room and are otherwise unchanged.' });
  if (r.removedByCut) out.push({ k: 'info', text: r.removedByCut + ' notes were removed or cut short where the music got shorter.' });
  if (r.ops.length || r.sounds.length || r.moved) {
    out.push({ k: 'ok', text: r.outsideIdentical === 0 ? 'Every part was changed along its whole length, so there are no other notes to compare.'
      : 'Checked the written notes: the other ' + r.outsideIdentical + ' notes are identical to before' + (r.aimed ? ', and nothing outside your aim was touched.' : '.') });
  }
  const drops = r.dropped || [];
  const aimDrops = drops.filter(d => d.why === 'aim' || d.why === 'aimtime');
  if (aimDrops.length) { const names = Array.from(new Set(aimDrops.map(d => d.what).filter(Boolean))); out.push({ k: 'warn', text: 'The reply also reached outside your aim' + (names.length ? ' (' + names.join(', ') + ')' : '') + '. That part was discarded.' }); }
  drops.filter(d => d.why === 'fixed').forEach(d => out.push({ k: 'warn', text: 'Did not change the speed of \u201c' + d.what + '\u201d, because its time is fixed by your moments.' }));
  const noPart = drops.filter(d => d.why === 'nopart').map(d => d.what);
  if (noPart.length) out.push({ k: 'warn', text: 'Ignored an instruction for a part that does not exist (' + noPart.join(', ') + ').' });
  drops.filter(d => d.why === 'range').forEach(d => out.push({ k: 'warn', text: 'Did not mark \u201c' + (d.what || 'a moment') + '\u201d, because the place given is outside the piece.' }));
  drops.filter(d => d.why === 'limit').forEach(d => out.push({ k: 'warn', text: 'Did not add ' + (d.what || 'another instrument') + ': a piece here holds at most 16 instruments.' }));
  drops.filter(d => d.why === 'last').forEach(d => out.push({ k: 'warn', text: 'Did not remove ' + d.what + ', because it is the only instrument.' }));
  drops.filter(d => d.why === 'drums' || (d.why === 'empty' && d.op === 'split')).forEach(d => out.push({ k: 'warn', text: 'Did not separate ' + d.what + ' into two parts: ' + (d.why === 'drums' ? 'a drum kit stays in one part.' : 'that would have moved all of its notes or none.') }));
  if (r.strayNotes) out.push({ k: 'warn', text: r.strayNotes + ' notes in the reply fell outside the change and were left out.' });
  if (r.unknownParts && r.unknownParts.length) out.push({ k: 'warn', text: 'The reply wrote notes for a part that does not exist (' + r.unknownParts.join(', ') + '). They were left out.' });
  if (r.unreadable) out.push({ k: 'warn', text: r.unreadable + ' marks in the reply could not be read and were left out.' });
  return out;
}

/* Where a change begins or stops, the loudness can fall off a cliff. Say so, since the edge is the page's doing. */
function edgeNotes(base, snap, receipt, info) {
  if (!receipt || !receipt.touched || receipt.structure.some(s => s.kind === 'resize' || s.kind === 'addSection')) return;
  const L = Core.layout(snap), two = 2 * L.ppq;
  const mean = (notes, a, b) => { let s = 0, c = 0; for (const n of notes) if (n[0] >= a && n[0] < b) { s += n[3]; c++; } return c ? s / c : null; };
  const said = new Set();
  let count = 0;
  for (const t of receipt.touched) {
    const after = snap.parts.find(p => p.id === t.part), before = base.parts.find(p => p.id === t.part);
    if (!after || !before) continue;
    for (const edge of [t.t0, t.t1]) {
      if (edge <= 0 || edge >= L.totalTicks || count >= 4) continue;
      const left = mean(after.notes, edge - two, edge), right = mean(after.notes, edge, edge + two);
      const wasL = mean(before.notes, edge - two, edge), wasR = mean(before.notes, edge, edge + two);
      if (left == null || right == null) continue;
      const jump = right - left, wasJump = wasL != null && wasR != null ? wasR - wasL : 0;
      if (Math.abs(jump) < 16 || Math.abs(jump) - Math.abs(wasJump) < 10) continue;
      count++;
      const when = fmtT(Core.tickToSec(L, edge));
      info.notes.push({ k: 'warn', text: 'Where the change ' + (edge === t.t0 ? 'begins' : 'ends') + ', at ' + when + ', ' + after.name + (jump < 0 ? ' drops' : ' jumps') + ' in loudness from ' + Math.round(left) + ' to ' + Math.round(right) + ' (out of 127).' });
      if (!said.has(when)) { said.add(when); info.followups = (info.followups || []).concat(['Smooth the join at ' + when + ' so the loudness does not ' + (jump < 0 ? 'drop' : 'jump') + ' so sharply.']).slice(0, 3); }
    }
  }
}

/* ---------- the example ---------- */

function makeExample() {
  const b = Core.pieceFromPlan(Material.example.plan, Material.example.notes);
  return {
    id: 'example', isExample: true, head: 'v1', updated: 0, handover: { note: '' },
    versions: [{ id: 'v1', parent: null, at: 0, kind: 'compose', request: Material.example.request, understood: Material.example.understood, did: Material.example.did, builder: true, snap: b.snap }],
    feed: [{ t: 'welcome' }, { t: 'v', id: 'v1' }]
  };
}

/* ---------- the stage ---------- */

function metrics() {
  const snap = shownSnap(), L = Core.layout(snap);
  GEO.above = ($('flags').offsetHeight + $('sects').offsetHeight) || 56;
  const avail = Math.max(200, $('ribbonScroll').clientWidth - GEO.pad * 2);
  const total = Math.max(1, L.totalSec);
  const fit = avail / total;
  const pps = Math.min(Math.max(narrow() ? 9 : 5, fit) * A.zoom, Math.max(fit, 7600 / total));
  return { snap: snap, L: L, pps: pps, W: Math.ceil(total * pps + GEO.pad * 2), H: GEO.ruler + snap.parts.length * GEO.lane };
}
const xOf = (m, sec) => GEO.pad + sec * m.pps;
function rgba(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

function renderRibbon() {
  const m = metrics(), snap = m.snap, L = m.L;
  const aimParts = A.aim && !A.draft ? A.aim.parts : [];
  $('laneLabels').replaceChildren(...snap.parts.map((p, i) => h('div', { class: 'lane-label' + (aimParts.indexOf(p.id) >= 0 ? ' aimed' : '') },
    h('button', { class: 'who', type: 'button', title: 'Aim at all of ' + p.name, onclick: () => aimWholePart(p.id) }, h('span', { class: 'dot', style: { background: partColor(i) } }), h('span', { class: 'nm', text: p.name })),
    h('span', { class: 'job', text: plain() ? Core.ROLE_PLAIN[p.role] : Core.ROLE_LABEL[p.role] + ' \u00b7 ' + (p.drums ? 'ch 10' : 'GM ' + (p.gm + 1)) }),
    h('button', { class: 'solo', type: 'button', 'aria-pressed': String(A.solo === p.id), title: 'Hear this instrument alone. This only affects what you hear now.', onclick: () => toggleSolo(p.id) }, plain() ? 'Alone' : 'Solo'))));
  $('ribbonContent').style.width = m.W + 'px';
  const moments = Core.momentsOf(snap).filter(mo => mo.shown);
  const flags = [];
  const endX = xOf(m, L.totalSec);
  const lastSec = moments.length > 1 ? moments[moments.length - 2].sec : -1e9;
  const tight = endX - xOf(m, lastSec) < 210;      // not much room before the end: the end flag shows the word only
  moments.forEach((mo, k) => {
    const x = xOf(m, mo.sec);
    const next = moments[k + 1];
    const end = mo.kind === 'end';
    const label = end ? (tight ? 'End' : fmtT(mo.sec) + ' End') : fmtT(mo.sec) + ' ' + mo.name;
    const room = next && next.kind === 'end' ? endX - x - (tight ? 50 : 96) - 4 : (next ? xOf(m, next.sec) - x : 160) - 6;
    const style = end ? { right: Math.max(0, m.W - x) + 'px', maxWidth: '120px' } : { left: x + 'px', maxWidth: Math.max(44, room) + 'px' };
    flags.push(h('button', { class: 'flag num' + (mo.pinned ? ' pinned' : '') + (end ? ' end' : '') + (mo.sudden ? ' sudden' : ''), type: 'button', style: style,
      title: (end ? 'The end' : mo.name) + ' at ' + fmtT(mo.sec, 3) + (mo.pinned ? ', fixed to the clock' : '') + (mo.sudden ? ', sudden' : '') + '. Select to change.',
      onclick: () => openMoment(end ? 'end' : mo.index) }, label));
  });
  $('flags').replaceChildren(...flags);
  $('sects').replaceChildren(...snap.sections.map((s, i) => {
    const o = L.secs[i], x0 = xOf(m, o.us0 / 1e6), x1 = xOf(m, o.us1 / 1e6);
    const label = Core.secLabel(snap, i);
    return h('button', { class: 'sect' + (s.name ? '' : ' unnamed'), type: 'button', style: { left: (x0 + 1) + 'px', width: Math.max(6, x1 - x0 - 3) + 'px' }, title: 'Aim at \u201c' + label + '\u201d' + (s.story ? ': ' + s.story : ''), onclick: () => aimSection(i) },
      label, plain() ? null : h('small', { text: Core.posText(L, o.t0) + ' \u00b7 ' + bpmText(o.bpm) + ' bpm' }));
  }));
  drawScore(m);
  placeOverlay(m);
  $('score').setAttribute('aria-label', 'Picture of the music: ' + snap.parts.length + ' instruments over ' + fmtT(L.totalSec) + '. Use the Aim button to point at part of it.');
  $('score').classList.toggle('aiming', A.aimMode);
  const banner = $('aimBanner');
  banner.hidden = !A.aimMode;
  if (A.aimMode) banner.replaceChildren('Drag across the music to aim', h('button', { class: 'btn small', type: 'button', onclick: () => { A.aimMode = false; renderRibbon(); } }, 'Cancel'));
  $('stageHint').textContent = A.draft ? '' : coarse() ? 'Tap an instrument\u2019s name or a stretch\u2019s name to aim at it, or use Aim. Tap the music to move the playhead.' : 'Drag across the music to aim at part of it. Click it to move the playhead.';
}

function drawScore(m) {
  const snap = m.snap, L = m.L, W = m.W, H = m.H, ppq = L.ppq;
  const cv = $('score');
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (W * H * dpr * dpr > 12e6) dpr = Math.sqrt(12e6 / (W * H));      // phones refuse to draw a canvas beyond about 16 million pixels
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
  const stage = v('--stage'), stage2 = v('--stage-2'), line = v('--stage-line'), dim = v('--stage-dim'), spot = v('--spot');
  const sec = t => Core.tickToSec(L, t);
  c.fillStyle = stage; c.fillRect(0, 0, W, H);
  snap.parts.forEach((p, i) => { if (i % 2 === 0) { c.fillStyle = stage2; c.fillRect(0, GEO.ruler + i * GEO.lane, W, GEO.lane); } });
  // beat and bar lines, following the file's own time signatures
  c.lineWidth = 1;
  let minBarPx = Infinity;
  for (let b = 0; b < L.bars.length; b++) {
    const t0 = L.bars[b], t1 = b + 1 < L.bars.length ? L.bars[b + 1] : L.totalTicks;
    const x0 = xOf(m, sec(t0));
    minBarPx = Math.min(minBarPx, Math.max(1, xOf(m, sec(t1)) - x0));
    if ((xOf(m, sec(Math.min(t1, t0 + ppq))) - x0) >= 11) {
      c.strokeStyle = rgba(line, 0.55);
      for (let t = t0 + ppq; t < t1; t += ppq) { const x = Math.round(xOf(m, sec(t))) + 0.5; c.beginPath(); c.moveTo(x, GEO.ruler); c.lineTo(x, H); c.stroke(); }
    }
  }
  c.strokeStyle = line;
  const everyLine = [1, 2, 4, 8, 16].find(k => k * minBarPx >= 3) || 32;
  for (let b = 0; b <= L.bars.length; b += everyLine) { const x = Math.round(xOf(m, b < L.bars.length ? sec(L.bars[b]) : L.totalSec)) + 0.5; c.beginPath(); c.moveTo(x, GEO.ruler - 5); c.lineTo(x, H); c.stroke(); }
  // ruler
  c.font = '600 11px Figtree, system-ui, sans-serif'; c.fillStyle = dim; c.textBaseline = 'middle';
  if (plain()) {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * m.pps >= 54) || 600;
    for (let s = 0; s <= L.totalSec + 1e-6; s += step) { const x = xOf(m, s); c.fillRect(Math.round(x), GEO.ruler - 5, 1, 5); if (x + 30 < W) c.fillText(Core.fmtTime(s, 0), x + 4, GEO.ruler / 2 - 1); }
  } else {
    const every = [1, 2, 4, 8, 16, 32].find(k => k * minBarPx >= 22) || 64;
    for (let b = 0; b < L.bars.length; b += every) c.fillText(String(b + 1), xOf(m, sec(L.bars[b])) + 4, GEO.ruler / 2 - 1);
  }
  // a line for every moment, and a spotlight on the sudden ones
  snap.sections.forEach((s, i) => {
    if (i === 0 || !(s.name || s.pin != null || s.sudden)) return;
    const x = xOf(m, L.secs[i].us0 / 1e6);
    if (s.sudden) {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, rgba(spot, 0.5)); g.addColorStop(1, rgba(spot, 0.05));
      c.fillStyle = g; c.beginPath(); c.moveTo(x - 2, 0); c.lineTo(x + 2, 0); c.lineTo(x + 34, H); c.lineTo(x - 34, H); c.closePath(); c.fill();
    }
    c.fillStyle = rgba(spot, s.sudden ? 0.95 : s.pin != null ? 0.65 : 0.4); c.fillRect(Math.round(x) - 1, 0, 2, H);
  });
  if (snap.endPin != null) { c.fillStyle = rgba(spot, 0.6); c.fillRect(Math.round(xOf(m, L.totalSec)) - 1, 0, 2, H); }
  // notes
  snap.parts.forEach((p, i) => {
    const top = GEO.ruler + i * GEO.lane + 7, room = GEO.lane - 14;
    if (p.ctl && p.ctl.length) { c.fillStyle = dim; c.globalAlpha = 0.6; for (const n of p.ctl) c.fillRect(xOf(m, sec(n[0])), GEO.ruler + (i + 1) * GEO.lane - 4, 2, 3); c.globalAlpha = 1; }
    if (!p.notes.length) return;
    c.fillStyle = v('--p' + (i % 8 + 1));
    if (p.drums) {
      const keys = Array.from(new Set(p.notes.map(n => n[2]))).sort((a, b) => a - b);
      const nh = Math.max(2, Math.min(5, room / keys.length - 1));
      const stepY = keys.length > 1 ? (room - nh) / (keys.length - 1) : 0;
      for (const n of p.notes) { c.globalAlpha = 0.3 + 0.7 * n[3] / 127; c.fillRect(xOf(m, sec(n[0])), top + (keys.length - 1 - keys.indexOf(n[2])) * stepY + (keys.length > 1 ? 0 : (room - nh) / 2), 3, nh); }
    } else {
      let lo = 127, hi = 0;
      for (const n of p.notes) { if (n[2] < lo) lo = n[2]; if (n[2] > hi) hi = n[2]; }
      const span = Math.max(12, hi - lo), base = lo - (span - (hi - lo)) / 2;
      const nh = Math.max(2.5, Math.min(6, room / (span + 1)));
      for (const n of p.notes) {
        const x = xOf(m, sec(n[0])), w = Math.max(2.5, (sec(n[0] + n[1]) - sec(n[0])) * m.pps - 1);
        c.globalAlpha = 0.3 + 0.7 * n[3] / 127;
        c.fillRect(x, top + (1 - (n[2] - base) / span) * (room - nh), w, nh);
      }
    }
    c.globalAlpha = 1;
  });
}

function laneRuns(snap, ids) {
  const runs = [];
  let start = -1;
  snap.parts.forEach((p, i) => {
    const on = ids.indexOf(p.id) >= 0;
    if (on && start < 0) start = i;
    if (!on && start >= 0) { runs.push([start, i - 1]); start = -1; }
  });
  if (start >= 0) runs.push([start, snap.parts.length - 1]);
  return runs;
}
function placeOverlay(m) {
  m = m || metrics();
  const ov = $('overlay'), L = m.L, snap = m.snap;
  Array.from(ov.querySelectorAll('.aimbox, .touchedbox, .draftnote')).forEach(n => n.remove());
  const box = (cls, parts, t0, t1) => {
    const x0 = xOf(m, Core.tickToSec(L, Math.min(t0, L.totalTicks))), x1 = xOf(m, Core.tickToSec(L, Math.min(t1, L.totalTicks)));
    laneRuns(snap, parts).forEach(r => ov.append(h('div', { class: cls, style: { left: x0 + 'px', width: Math.max(3, x1 - x0) + 'px', top: (GEO.above + GEO.ruler + r[0] * GEO.lane + 2) + 'px', height: ((r[1] - r[0] + 1) * GEO.lane - 4) + 'px' } })));
  };
  if (A.draft) ov.append(h('div', { class: 'draftnote', text: 'Being written now' }));
  else {
    if (A.compare && A.compare.on === 'b') {
      const vb = ver(A.compare.b);
      if (vb && vb.receipt && vb.receipt.touched) vb.receipt.touched.forEach(t => box('touchedbox' + (A.compare.fresh ? ' flash' : ''), [t.part], t.t0, t.t1));
      A.compare.fresh = false;
    }
    const aim = A.aimDraft || (shownSnap() === headSnap() ? A.aim : null);
    if (aim) box('aimbox', aim.parts, aim.t0, aim.t1);
  }
  movePlayhead(m);
}
function movePlayhead(m) {
  m = m || metrics();
  $('playhead').style.transform = 'translateX(' + xOf(m, Math.min(A.playSec, m.L.totalSec)) + 'px)';
}
function updateClock() {
  const snap = shownSnap(), L = Core.layout(snap);
  const pos = Core.tickToPos(L, Math.min(Core.secToTick(L, A.playSec), Math.max(0, L.totalTicks - 1)));
  $('clock').replaceChildren(fmtT(A.playSec), h('small', { text: ' of ' + fmtT(L.totalSec) + (plain() ? '' : ' \u00b7 bar ' + pos.bar + ' beat ' + Math.floor(pos.beat + 1e-6)) }));
}

/* pointing at the music */
function canAim() { return !A.draft && !A.busy; }
function setAim(aim) {
  if (aim) {
    const snap = headSnap(), L = Core.layout(snap);
    const parts = snap.parts.filter(p => aim.parts.indexOf(p.id) >= 0).map(p => p.id);
    const all = parts.length === snap.parts.length;
    if (!parts.length) aim = null;
    else if (all && aim.t0 <= 0 && aim.t1 >= L.totalTicks) { aim = null; toast('That is the whole piece, so nothing needs aiming.'); }
    else aim = { parts: parts, t0: aim.t0, t1: aim.t1, allParts: all };
  }
  A.aim = aim; A.aimDraft = null; A.aimMode = false; A.touched = true;
  renderRibbon(); renderComposer(); renderTransport();
}
function aimWholePart(id) {
  if (!canAim()) return;
  settleCompare();
  const L = Core.layout(headSnap());
  if (A.aim && A.aim.parts.length === 1 && A.aim.parts[0] === id && A.aim.t0 === 0 && A.aim.t1 === L.totalTicks) setAim(null);
  else setAim({ parts: [id], t0: 0, t1: L.totalTicks });
}
function aimSection(i) {
  if (!canAim()) return;
  settleCompare();
  const snap = headSnap(), o = Core.layout(snap).secs[i];
  if (!o) return;
  if (A.aim && A.aim.allParts && A.aim.t0 === o.t0 && A.aim.t1 === o.t1) setAim(null);
  else setAim({ parts: snap.parts.map(p => p.id), t0: o.t0, t1: o.t1 });
}
function validateAim() {
  if (!A.aim) return;
  const snap = headSnap(), L = Core.layout(snap);
  const parts = snap.parts.filter(p => A.aim.parts.indexOf(p.id) >= 0 || (A.aim.allParts)).map(p => p.id);
  const t0 = Core.clamp(A.aim.t0, 0, L.totalTicks), t1 = Core.clamp(A.aim.t1, 0, L.totalTicks);
  const all = parts.length === snap.parts.length;
  A.aim = parts.length && t1 > t0 && !(all && t0 <= 0 && t1 >= L.totalTicks) ? { parts: parts, t0: t0, t1: t1, allParts: all } : null;
}
function wireScore() {
  const cv = $('score');
  let drag = null;
  const at = e => {
    const r = cv.getBoundingClientRect(), m = metrics();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const secs = Core.clamp((x - GEO.pad) / m.pps, 0, m.L.totalSec);
    const lane = Core.clamp(Math.floor((y - GEO.ruler) / GEO.lane), 0, m.snap.parts.length - 1);
    return { x: x, y: y, sec: secs, tick: Core.secToTick(m.L, secs), lane: lane, ruler: y < GEO.ruler, m: m };
  };
  const snapTick = (t, fine, L) => { const g = fine ? L.ppq / 4 : L.ppq; return Core.clamp(Math.round(t / g) * g, 0, L.totalTicks); };
  cv.addEventListener('pointerdown', e => {
    const p = at(e);
    drag = { x: p.x, sec: p.sec, tick: p.tick, lane: p.lane, ruler: p.ruler, moved: false, scroll: e.pointerType === 'touch' && !A.aimMode };
    if (!drag.scroll) { try { cv.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ } }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || drag.scroll || !canAim()) return;
    let p = at(e);
    if (Math.abs(p.x - drag.x) < 4 && !drag.moved) return;
    if (!drag.moved && A.compare) { settleCompare(); p = at(e); }
    drag.moved = true;
    const L = p.m.L, snap = p.m.snap;
    let a = snapTick(Math.min(drag.tick, p.tick), e.altKey, L), b = snapTick(Math.max(drag.tick, p.tick), e.altKey, L);
    if (b <= a) b = Math.min(L.totalTicks, a + (e.altKey ? L.ppq / 4 : L.ppq));
    const i0 = drag.ruler ? 0 : Math.min(drag.lane, p.lane), i1 = drag.ruler ? snap.parts.length - 1 : Math.max(drag.lane, p.lane);
    A.aimDraft = { parts: snap.parts.slice(i0, i1 + 1).map(x => x.id), t0: a, t1: b };
    placeOverlay(p.m);
  });
  const finish = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.moved && A.aimDraft) { const was = A.aimMode; setAim(A.aimDraft); if (was && A.aim) { toast('Aimed. Now say what should happen there.'); $('say').focus(); } return; }
    A.aimDraft = null;
    if (e.type === 'pointercancel') return;
    if (d.scroll && Math.abs(at(e).x - d.x) > 8) return;
    seek(d.sec);
  };
  cv.addEventListener('pointerup', finish);
  cv.addEventListener('pointercancel', finish);
}

/* ---------- listening ---------- */

const ICON_PLAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3l12 7-12 7z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>';
let rafOn = false;
function startPlay(from, to) {
  const snap = shownSnap(), L = Core.layout(snap);
  if (from == null) from = A.playSec >= L.totalSec - 0.05 ? 0 : A.playSec;
  const back = to == null ? 0 : from;
  try {
    Synth.play(snap, { from: from, to: to, solo: A.solo, onEnd: () => { A.playing = false; A.playSec = back; renderTransport(); movePlayhead(); renderFeedSoon(); } });
  } catch (e) { toast('Sound could not start in this view.'); return; }
  if (coarse() && !A.toldSilent) { A.toldSilent = true; toast('No sound? Check that the phone is not on silent.'); }
  A.playing = true; A.previewing = false; A.playSec = from;
  renderTransport();
  if (!rafOn) { rafOn = true; requestAnimationFrame(tickPlay); }
}
function stopPlay() {
  if (A.playing) { const p = Synth.position(); if (p != null) A.playSec = p; }
  Synth.stop(); A.playing = false; A.previewing = false;
  renderTransport();
}
function tickPlay() {
  if (!A.playing) { rafOn = false; return; }
  const p = Synth.position();
  if (p != null) {
    A.playSec = p;
    const m = metrics();
    movePlayhead(m); updateClock();
    const sc = $('ribbonScroll'), x = xOf(m, p);
    if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = Math.max(0, x - 60);
  }
  requestAnimationFrame(tickPlay);
}
function seek(sec) {
  A.playSec = Core.clamp(sec, 0, Core.layout(shownSnap()).totalSec);
  if (A.playing) startPlay(A.playSec); else { movePlayhead(); updateClock(); }
}
function toggleSolo(id) {
  A.solo = A.solo === id ? null : id;
  renderRibbon();
  if (A.playing) startPlay(A.playSec);
}
/* Show another state of the music, keeping the same place in it. */
function switchShown(change) {
  const before = shownSnap(), was = A.playing;
  const Lb = Core.layout(before);
  const frac = Lb.totalTicks ? Core.secToTick(Lb, A.playSec) / Lb.ppq : 0;     // the place, in beats
  if (was) Synth.stop();
  change();
  const L = Core.layout(shownSnap());
  A.playSec = Core.tickToSec(L, Math.min(frac * L.ppq, L.totalTicks));
  if (was) startPlay(A.playSec);
}

function renderTransport() {
  [$('btnPlay'), $('btnPlay2')].forEach(b => { b.innerHTML = A.playing ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', A.playing ? 'Pause' : 'Play'); });
  $('btnPlayAim').hidden = !(A.aim && !A.draft);
  updateClock();
  const bar = $('compareBar');
  if (!A.compare || A.draft) { bar.hidden = true; bar.replaceChildren(); return; }
  const c = A.compare;
  const lab = c.peek ? { lead: 'An earlier change', a: 'Before it', b: 'After it' } : c.labels || { lead: 'Listen and compare', a: 'Before', b: 'After', keepA: 'Go back to before', keepB: 'Keep the change' };
  bar.hidden = false;
  bar.replaceChildren(
    h('span', { class: 'lead', text: lab.lead || 'Listen and compare' }),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Which one to show and hear' },
      h('button', { type: 'button', 'aria-pressed': String(c.on === 'a'), onclick: () => setSide('a') }, lab.a),
      h('button', { type: 'button', 'aria-pressed': String(c.on === 'b'), onclick: () => setSide('b') }, lab.b)),
    h('span', { class: 'grow' }),
    c.peek ? null : h('button', { class: 'btn small', type: 'button', onclick: () => choose('a') }, lab.keepA),
    h('button', { class: 'btn small primary', type: 'button', onclick: settleCompare }, c.peek ? 'Back to the music now' : lab.keepB),
    h('span', { class: 'hint', style: { flexBasis: '100%' }, text: c.peek ? 'You are looking at an earlier state. The music itself has not changed.' : c.labels ? 'The music stays as it is now unless you return to the earlier state.' : 'The change is kept unless you go back. Both stay in Every state.' }));
}
/* Close the comparison. The music stays as it is: it only ever moves when the person says so. */
function settleCompare() {
  if (!A.compare) return;
  switchShown(() => { A.compare = null; });
  renderAll();
}
function setSide(side) {
  if (!A.compare || A.compare.on === side) return;
  switchShown(() => { A.compare.on = side; });
  renderAll();
}
function startCompare(a, b, opts) {
  opts = opts || {};
  if (A.busy) { toast('Wait for the request to finish first.'); return false; }
  if (!ver(a) || !ver(b)) return false;
  switchShown(() => { A.compare = { a: a, b: b, on: opts.side || 'b', labels: opts.labels || null, peek: !!opts.peek }; });
  renderAll();
  return true;
}
/* Play one side of a change straight from its card, starting a little before where it begins. */
function audition(v, side) {
  const same = A.compare && A.compare.a === v.parent && A.compare.b === v.id;
  if (same && A.playing && A.compare.on === side) { stopPlay(); renderFeed(); return; }
  if (A.playing) stopPlay();
  if (same) { if (A.compare.on !== side) setSide(side); }
  else if (!startCompare(v.parent, v.id, { side: side, peek: v.id !== A.P.head })) return;
  const L = Core.layout(shownSnap());
  let from = 0;
  const touched = v.receipt && v.receipt.touched;
  if (touched && touched.length) {
    const beats = Math.min.apply(null, touched.map(t => t.t0)) / Core.ppqOf(v.snap);
    from = Math.max(0, Core.tickToSec(L, Math.min(beats * L.ppq, L.totalTicks)) - 2);
  }
  startPlay(from);
  renderFeed();
}
/* Return to the earlier of the two states being compared. */
function choose(side) {
  if (!A.compare || A.busy) return;
  const target = side === 'a' ? A.compare.a : A.compare.b;
  switchShown(() => { A.compare = null; if (A.P.head !== target) { A.P.head = target; A.touched = true; } });
  validateAim(); touchPiece(); renderAll();
}
function goTo(id) {
  if (A.busy || !ver(id)) return;
  switchShown(() => { A.compare = null; A.P.head = id; });
  A.touched = true;
  validateAim(); touchPiece(); renderAll();
  toast('This is now the music. Later states are still in Every state.');
}

/* ---------- checks ---------- */

function renderChecks() {
  const el = $('checks');
  if (A.draft) { el.hidden = true; return; }
  el.hidden = false;
  const cs = Core.runChecks(shownSnap()), bad = cs.filter(c => !c.ok).length;
  el.replaceChildren(
    h('summary', null, 'Checks of the written notes', h('span', { class: bad ? 'look' : 'fine', text: (cs.length - bad) + ' fine' + (bad ? ', ' + bad + ' to look at' : '') })),
    h('ul', null, cs.map(c => h('li', null, h('span', { class: 'pill ' + (c.ok ? 'ok' : 'look'), text: c.ok ? 'Fine' : 'Look at' }),
      h('span', null, h('b', { text: c.title + '. ' }), c.text, !plain() && c.bars ? ' Bars ' + c.bars + '.' : null,
        c.action === 'removeCtl' && shownSnap() === headSnap() ? h('span', null, ' ', h('button', { class: 'btn small', type: 'button', onclick: removeControl }, 'Remove them')) : null)))),
    h('p', { class: 'hint note', text: 'These read the notes on the page. Nothing here listens to the sound, and a musician may still hear things they would fix.' }));
}

/* ---------- top of the stage ---------- */

function renderHead() {
  const snap = shownSnap();
  $('pieceTitle').textContent = snap.title;
  $('exampleBadge').hidden = !A.P.isExample;
  $('purposeBtn').replaceChildren(h('span', { text: 'This music is for' }), h('b', { text: snap.purpose || 'not said yet. Select to say what it is for.' }));
  $('viewPlain').setAttribute('aria-pressed', String(plain()));
  $('viewMusician').setAttribute('aria-pressed', String(!plain()));
  renderSave();
}
function renderSave() {
  const el = $('saveStatus'), s = A.save;
  el.className = 'save' + (s.state === 'error' ? ' bad' : '');
  if (A.P.isExample) el.textContent = 'An example. Change it and it becomes yours.';
  else if (s.state === 'saving') el.textContent = 'Saving\u2026';
  else if (s.state === 'saved') el.textContent = 'Saved to your private space';
  else if (s.state === 'local') el.textContent = 'Saved in this browser only';
  else if (s.state === 'error') el.textContent = 'Not saved. Your work is still open here.';
  else el.textContent = '';
}

/* ---------- the conversation ---------- */

let feedSoon = 0;
function renderFeedSoon() { clearTimeout(feedSoon); feedSoon = setTimeout(renderFeed, 30); }
function renderFeed() {
  const nodes = [];
  for (const f of A.P.feed) { const n = feedNode(f); if (n) nodes.push(n); }
  if (A.busy) nodes.push(busyNode());
  $('feed').replaceChildren(...nodes);
  if (A.scrollFeed && nodes.length) { A.scrollFeed = false; const last = nodes[nodes.length - 1]; requestAnimationFrame(() => { try { last.scrollIntoView({ block: 'nearest' }); } catch (e) { /* older browsers */ } }); }
}
function chips(list, fn) { return h('div', { class: 'actions' }, list.map(t => h('button', { class: 'chipbtn', type: 'button', onclick: () => fn(t) }, t))); }
function fillComposer(text) { const ta = $('say'); ta.value = text; ta.focus(); }

function feedNode(f) {
  if (f.t === 'welcome') {
    return h('div', { class: 'card welcome' },
      h('h2', { text: 'Say what should happen. Get music that fits.' }),
      h('p', { text: (narrow() ? 'Above' : 'On the left') + ' is an example: a walk to a drumbeat, then the whole room turns at 0:22. Press play. Then tell it what to change in your own words, or start a piece of your own, from a story or from a MIDI file you have.' }),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary small', type: 'button', onclick: () => openNew() }, 'Start my own piece'),
        h('button', { class: 'chipbtn', type: 'button', onclick: () => fillComposer('Make the walk feel more mysterious.') }, 'Make the walk feel more mysterious.'),
        h('button', { class: 'chipbtn', type: 'button', onclick: () => fillComposer('The tune feels a bit too high. Bring it down.') }, 'The tune feels a bit too high.')));
  }
  if (f.t === 'v') { const v = ver(f.id); return v ? versionCard(v) : null; }
  if (f.t === 'say') {
    if (f.who === 'me') return h('div', { class: 'card' }, h('p', { class: 'said', text: '\u201c' + f.text + '\u201d' }), f.note ? h('div', { class: 'meta' }, h('span', { text: f.note })) : null);
    return h('div', { class: 'card' }, h('p', { class: 'bubble sonata', text: f.text }),
      f.plan ? h('div', { class: 'actions' }, h('button', { class: 'btn small primary', type: 'button', onclick: () => send('do', 'Carry out what we agreed: ' + f.plan) }, 'Carry this out'), h('span', { class: 'hint', text: 'Nothing has changed yet.' }))
        : f.outside ? h('div', { class: 'actions' }, h('button', { class: 'btn small primary', type: 'button', onclick: () => { setAim(null); send('do', f.outside); } }, 'Stop aiming and do it'), h('span', { class: 'hint', text: 'Nothing has changed yet.' }))
        : h('div', { class: 'meta' }, h('span', { text: 'Nothing in the music changed.' })));
  }
  if (f.t === 'ask') {
    return h('div', { class: 'card' }, f.understood ? h('p', { class: 'sys', text: f.understood }) : null, h('p', { class: 'bubble sonata', text: f.q }),
      chips((f.options || []).concat(['Just try something']), t => send('do', t === 'Just try something' ? 'Make a reasonable attempt without asking. I will steer by listening.' : t)),
      h('p', { class: 'hint', text: 'Or answer in your own words below.' }));
  }
  if (f.t === 'sys') return h('div', { class: 'card' }, h('p', { class: 'sys' + (f.tone === 'warn' ? ' warn' : ''), text: f.text }), f.again ? chips([f.again.label], () => send(f.again.mode, f.again.text)) : null);
  return null;
}

function versionCard(v) {
  const isHead = v.id === A.P.head;
  const personal = v.kind === 'compose' || v.kind === 'change';
  const meta = [];
  if (v.aimText) meta.push('Aimed at ' + v.aimText);
  if (v.builder) meta.push('This example was written by hand for this page, not by a live request.');
  if (v.usedClips && v.usedClips.length) meta.push('Sent along from the library: ' + v.usedClips.join(', '));
  if (v.tier && !plain()) meta.push('Answered by ' + v.tier);
  if (!isHead && !A.P.isExample) meta.push(isAncestor(v.id) ? 'An earlier state' : 'Not part of the music now');
  const rows = [];
  if (v.understood) rows.push(h('dt', { text: 'Understood' }), h('dd', { text: v.understood }));
  if (v.did) rows.push(h('dt', { text: 'Did' }), h('dd', { text: v.did }));
  const rec = receiptLines(v).concat(v.notes || [], (v.shortfalls || []).map(s => ({ k: 'warn', text: 'Sonata\u2019s own view of where this falls short: ' + s })));
  const acts = [];
  if (v.parent && ver(v.parent)) {
    const on = side => A.playing && A.compare && A.compare.a === v.parent && A.compare.b === v.id && A.compare.on === side;
    acts.push(h('span', { class: 'seg', role: 'group', 'aria-label': 'Hear this change' },
      h('button', { type: 'button', 'aria-pressed': String(!!on('a')), onclick: () => audition(v, 'a') }, on('a') ? 'Stop' : '\u25b6 Before'),
      h('button', { type: 'button', 'aria-pressed': String(!!on('b')), onclick: () => audition(v, 'b') }, on('b') ? 'Stop' : '\u25b6 After')));
  }
  if (isHead && v.parent && ver(v.parent)) acts.push(h('button', { class: 'btn small', type: 'button', onclick: () => goTo(v.parent) }, 'Go back to before'));
  if (!isHead) acts.push(h('button', { class: 'btn small', type: 'button', onclick: () => goTo(v.id) }, 'Return to this state'));
  if (personal && !v.builder) acts.push(h('button', { class: 'btn small quiet', type: 'button', onclick: () => keepPhrase(v) }, 'Keep this way of asking'));
  return h('div', { class: 'card' },
    h('p', { class: 'said' + (personal ? '' : ' act'), text: personal ? '\u201c' + v.request + '\u201d' : v.request }),
    meta.length ? h('div', { class: 'meta' }, meta.map(t => h('span', { text: t }))) : null,
    rows.length ? h('dl', { class: 'rows' }, rows) : null,
    rec.length ? h('ul', { class: 'receipt' }, rec.map(r => h('li', { class: r.k }, h('span', { class: 'mk', text: r.k === 'ok' ? '\u2713' : r.k === 'warn' ? '!' : '\u00b7' }), h('span', { text: r.text })))) : null,
    v.followups && v.followups.length ? h('div', null, h('p', { class: 'hint', text: 'You could ask next:' }), chips(v.followups, fillComposer)) : null,
    acts.length ? h('div', { class: 'actions' }, acts) : null);
}

function busyNode() {
  const b = A.busy;
  const clock = h('span', { class: 'num hint' });
  const slow = h('p', { class: 'hint', hidden: true, text: 'Sonata thinks before it writes. A change often takes a minute or two, a whole piece a little longer. You can stop it, and nothing is changed until it finishes.' });
  const tick = () => { const s = Math.floor((Date.now() - b.since) / 1000); clock.textContent = fmtT(s, 0); if (s >= 15) slow.hidden = false; };
  tick();
  clearInterval(b.timer); b.timer = setInterval(() => { if (A.busy !== b) { clearInterval(b.timer); return; } tick(); }, 1000);
  return h('div', { class: 'card' },
    h('div', { class: 'busy' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i')), h('span', { text: b.label }), clock, h('button', { class: 'btn small', type: 'button', onclick: () => { try { b.ctl.abort(); } catch (e) { /* already finished */ } } }, 'Stop')),
    b.text ? h('p', { class: 'sys', text: b.text }) : null, slow);
}
function endBusy() { if (A.busy) clearInterval(A.busy.timer); A.busy = null; }
function pushFeed(item) {
  A.P.feed.push(item); A.scrollFeed = true;
  if (item.t === 'sys') $('live').textContent = item.text;
  else if (item.t === 'ask') $('live').textContent = item.q;
  else if (item.t === 'say' && item.who === 'sonata') $('live').textContent = item.text;
}

function renderComposer() {
  const snap = headSnap();
  const chipsEl = [];
  if (A.aim) chipsEl.push(h('span', { class: 'aimchip' }, 'Aimed at ' + aimText(snap, A.aim), h('button', { type: 'button', 'aria-label': 'Stop aiming, speak about all of it', onclick: () => setAim(null) }, '\u00d7')),
    h('button', { class: 'btn small quiet', type: 'button', onclick: openKeepClip }, 'Keep this bit for later'));
  A.attach.forEach(id => { const c = clipMap()[id]; if (c) chipsEl.push(h('span', { class: 'aimchip clip' }, 'With \u201c' + c.name + '\u201d', h('button', { type: 'button', 'aria-label': 'Remove ' + c.name, onclick: () => { A.attach = A.attach.filter(x => x !== id); renderComposer(); } }, '\u00d7'))); });
  $('aimChips').replaceChildren(...chipsEl);
  const off = A.capsReady && (!A.caps.sample || A.sampleOff);
  const busy = !!A.busy;
  $('btnDo').disabled = busy || off; $('btnTalk').disabled = busy || off;
  $('sayLabel').textContent = A.aim ? 'Say what should happen there' : 'Say what should happen';
  $('say').placeholder = A.aim ? 'Only what you aimed at will change' : 'A scene, a feeling, something that bothers you, or an exact instruction';
  $('costNote').textContent = off ? 'Add an API key and a model under Model connection at the top to send requests. Listening, moving moments, your library and the handover pack work without one.'
    : narrow() ? 'Each request is billed to the API key you entered. Listening, moments and going back cost nothing.'
    : 'Each request goes to the model you named and is billed to the API key you entered. Marking and moving moments, listening and going back cost nothing.' + (coarse() ? '' : ' Enter sends; Shift+Enter makes a new line.');
  $('btnTalk').textContent = narrow() ? 'Talk first' : 'Talk it through first';
}

function renderAll() { renderHead(); renderRibbon(); renderTransport(); renderChecks(); renderFeed(); renderComposer(); }

/* ---------- keeping work ---------- */

let saveTimer = 0, saving = false, dirty = false;
function touchPiece() {
  A.P.updated = Date.now();
  if (A.P.isExample) return;
  dirty = true;
  A.save = { state: 'saving' }; renderSave();
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700);
}
function indexDoc() { return { v: 1, updated: Date.now(), last: A.index.last, view: A.view, pieces: A.index.pieces, gone: A.index.gone || [] }; }
async function saveIndex() {
  try { const res = await Store.writeIndex(indexDoc()); if (res && res.index && Array.isArray(res.index.pieces)) { A.index.pieces = res.index.pieces; A.index.gone = res.index.gone || A.index.gone; } } catch (e) { /* the list is rebuilt on the next save */ }
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (saving || !dirty || !A.P || A.P.isExample) return;
  saving = true; dirty = false;
  const P = A.P;
  try {
    const packed = Store.pack(P), name = 'p_' + P.id;
    const b = await Store.writeBlobs(name, packed.blobs);
    const d = await Store.writeDoc(name, packed.doc, !!b.error);
    const head = P.versions.find(v => v.id === P.head);
    A.index.pieces = A.index.pieces.filter(x => x.id !== P.id).concat([{ id: P.id, title: head.snap.title, purpose: head.snap.purpose || '', updated: P.updated }]);
    A.index.last = P.id;
    await saveIndex();
    if (P === A.P) A.save = d.ok ? { state: d.where === 'db' && !b.error ? 'saved' : 'local' } : { state: 'error' };
    if (packed.pruned && !P.prunedTold) { P.prunedTold = true; toast('This piece has a long history. The ' + packed.pruned + ' oldest states were let go to keep saving possible.'); }
  } catch (e) { if (P === A.P) A.save = { state: 'error' }; }
  saving = false;
  renderSave();
  if (dirty) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700); }
}
async function saveLibrary() { try { await Store.writeDoc('library', Store.packLibrary(A.library)); } catch (e) { toast('The library could not be saved.'); } }

async function openPiece(id, quiet) {
  await saveNow();
  const name = 'p_' + id;
  const doc = await Store.readDoc(name);
  if (!doc) { if (!quiet) toast('That piece could not be found.'); return false; }
  const blobs = await Store.readBlobs(name, Store.neededRefs(doc));
  const P = Store.unpack(doc, blobs);
  if (!P) { if (!quiet) toast('That piece could not be opened.'); return false; }
  if (A.busy) return false;
  stopPlay();
  A.P = P; A.aim = null; A.compare = null; A.attach = []; A.playSec = 0; A.draft = null; A.aimMode = false;
  A.save = { state: Store.state.mode === 'db' ? 'saved' : 'local' };
  if (P.missing) pushFeed({ t: 'sys', tone: 'warn', text: P.missing + ' earlier states of this piece could not be found and are left out.' });
  A.index.last = id;
  renderAll();
  return true;
}
function showExample() {
  stopPlay();
  A.P = makeExample(); A.aim = null; A.compare = null; A.attach = []; A.playSec = 0; A.draft = null; A.aimMode = false; A.save = { state: 'example' };
  renderAll();
}
function startPiece(v, feed) {
  stopPlay();
  A.P = { id: newId(), isExample: false, versions: [v], head: v.id, feed: feed || [{ t: 'v', id: v.id }], handover: { note: '' }, updated: Date.now() };
  A.aim = null; A.compare = null; A.attach = []; A.playSec = 0; A.draft = null; A.aimMode = false; A.touched = true; A.scrollFeed = true;
  touchPiece(); renderAll();
}

/* Add a new state of the music. */
function commit(kind, snap, info, opts) {
  opts = opts || {};
  A.touched = true;
  if (A.P.isExample) { A.P.isExample = false; A.P.id = newId(); A.P.feed = A.P.feed.filter(f => f.t !== 'welcome'); }
  const parent = A.P.head;
  const v = Object.assign({ id: newId(), parent: parent, at: Date.now(), kind: kind, snap: snap }, info);
  switchShown(() => {
    A.P.versions.push(v); A.P.head = v.id;
    A.compare = opts.compare === false ? null : { a: parent, b: v.id, on: 'b', fresh: true, labels: null };
  });
  if (!opts.quiet) pushFeed({ t: 'v', id: v.id });
  validateAim(); touchPiece(); renderAll();
  $('live').textContent = (info && (info.did || info.request)) || 'The music changed.';
  return v;
}

/* ---------- asking the model ---------- */

async function needSample() {
  try { await A.capsPromise; } catch (e) { /* treated as unavailable below */ }
  if (A.caps.sample && !A.sampleOff) return A.caps.sample;
  toast('Add an API key and a model under Model connection at the top first.');
  $('conn').open = true; $('cfgKey').focus();
  renderComposer();
  return null;
}
function sampleProblem(e) {
  const code = e && e.code;
  if (code === 'cancelled') return 'Stopped. Nothing was changed.';
  const said = e && e.message && e.message !== code ? ' (' + Core.cleanText(e.message, 200) + ')' : '';
  if (code === 'auth') return 'The endpoint refused the API key' + said + '. Check the key, endpoint and model under Model connection. Nothing was changed.';
  if (code === 'network') return e.message + ' Nothing was changed.';
  if (code === 'http') return 'The endpoint returned an error' + (e.status ? ' ' + e.status : '') + said + '. Nothing was changed.';
  if (code === 'rate_limited') return 'The endpoint is not taking more requests right now, because of a usage or rate limit' + said + '. Nothing was changed. Try again later.';
  if (code === 'refused') return 'The model declined this request. Nothing was changed. Try wording it differently.';
  if (code === 'prompt_too_large') return 'This piece is too long to send in one request. Nothing was changed.';
  return 'The request did not get through. Nothing was changed. You can try again.';
}
function tierName(res) { return (res && res.model) || ''; }
function earlierLines() {
  const lines = [];
  for (const f of A.P.feed.slice(-16)) {
    if (f.t === 'v') {
      const v = ver(f.id); if (!v) continue;
      if (v.kind === 'compose' || v.kind === 'change') lines.push('The person asked: "' + Core.cleanText(v.request, 500) + '"' + (v.aimText ? ' [aimed at ' + v.aimText + ']' : '') + '. You understood: ' + Core.cleanText(v.understood, 300) + ' You did: ' + Core.cleanText(v.did, 400) + (isAncestor(v.id) ? '' : ' (The person then went back to before this change, so it is NOT in the music now.)'));
      else lines.push('The person did this themselves: ' + Core.cleanText(v.request, 200) + (isAncestor(v.id) ? '' : ' (later undone)'));
    } else if (f.t === 'say') lines.push((f.who === 'me' ? 'The person said: "' : 'You said: "') + Core.cleanText(f.text, 600) + '"' + (f.plan ? ' Your plan: ' + Core.cleanText(f.plan, 400) : ''));
    else if (f.t === 'ask') lines.push('You asked: "' + Core.cleanText(f.q, 300) + '"');
  }
  let text = lines.join('\n');
  while (text.length > 5000 && lines.length > 1) { lines.shift(); text = lines.join('\n'); }
  return lines;
}
/* A request did not go through: put the words back so they can be changed and sent again. */
function failed(P, mine, text, message, again) {
  P.feed = P.feed.filter(f => f !== mine);
  const ta = $('say');
  if (!ta.value.trim()) ta.value = text;
  if (P === A.P) pushFeed({ t: 'sys', tone: 'warn', text: '\u201c' + Core.cleanText(text, 160) + '\u201d ' + message, again: again || null });
  renderAll();
}

async function send(mode, override) {
  if (A.busy) { toast('Wait for the current request to finish, or stop it first.'); return; }
  const ta = $('say');
  const text = Core.cleanText(override != null ? override : ta.value, 2000);
  if (!text) { ta.focus(); return; }
  const ctl = new AbortController();
  A.busy = { ctl: ctl, label: 'Getting ready\u2026', text: '', since: Date.now(), timer: 0 };
  renderComposer();
  const sample = await needSample();
  if (!sample) { endBusy(); renderAll(); return; }
  settleCompare();
  A.touched = true;
  const P = A.P;
  const base = headSnap();
  const aim = A.aim ? { parts: A.aim.parts.slice(), t0: A.aim.t0, t1: A.aim.t1, allParts: !!A.aim.allParts } : null;
  const aimTxt = aim ? aimText(base, aim) : '';
  const attach = A.attach.slice();
  const prompt = AI.requestPrompt({ snap: base, aim: aim, text: text, mode: mode, view: A.view, earlier: earlierLines(), clips: allClips(), attach: attach, vocab: A.library.phrases });
  if (override == null || ta.value.trim() === text) ta.value = '';
  const mine = { t: 'say', who: 'me', text: text, note: (mode === 'talk' ? 'Talking it through. The music stays as it is.' : '') + (aimTxt ? (mode === 'talk' ? ' ' : '') + 'Aimed at ' + aimTxt : '') };
  pushFeed(mine);
  A.busy.label = mode === 'talk' ? 'Thinking it over\u2026' : 'Working on it\u2026';
  A.busy.since = Date.now();
  renderAll();
  let res = null, err = null;
  try {
    res = await sample(prompt, { signal: ctl.signal, onText: u => {
      const r = AI.parseReply(u.text, 'REPLY');
      const t = r.head && (r.head.understood || r.head.say);
      if (t && A.busy && A.busy.text !== Core.cleanText(t, 500)) { A.busy.text = Core.cleanText(t, 500); if (r.head.kind === 'change') A.busy.label = 'Writing the change\u2026'; renderFeed(); }
    } });
  } catch (e) { err = e; }
  endBusy();
  if (P !== A.P) { renderAll(); return; }       // the piece was closed meanwhile; nothing is applied
  const tryAgain = { label: 'Try again', mode: mode, text: text };
  if (err) { failed(P, mine, text, err.code === 'cancelled' ? 'was stopped. Nothing was changed. Your words are back in the box.' : 'did not go through. ' + sampleProblem(err), err.code === 'cancelled' ? null : tryAgain); return; }
  const r = AI.parseReply(res.text, 'REPLY');
  const head = r.head;
  if (!head || typeof head !== 'object') { failed(P, mine, text, 'got a reply this page could not read, so nothing was changed.', tryAgain); return; }
  const kind = mode === 'talk' ? 'talk' : String(head.kind || (Array.isArray(head.ops) && head.ops.length ? 'change' : head.question ? 'question' : 'talk'));
  if (kind === 'talk') {
    pushFeed({ t: 'say', who: 'sonata', text: Core.cleanText(head.say || head.did || head.understood || 'I have nothing to add.', 2500), plan: head.plan ? Core.cleanText(head.plan, 1200) : '', outside: head.outsideAim && aim && mode !== 'talk' ? text : '' });
    renderAll(); return;
  }
  if (kind === 'question') {
    pushFeed({ t: 'ask', q: Core.cleanText(head.question || 'Could you say a little more?', 500), options: AI.strList(head.options, 3, 160), understood: Core.cleanText(head.understood, 700) });
    renderAll(); return;
  }
  if (res.truncated) { failed(P, mine, text, 'got a reply that was cut short before it finished, so nothing was changed. Asking for a smaller change at a time may help.', tryAgain); return; }
  const purpose = typeof head.purpose === 'string' && head.purpose.trim() ? Core.cleanText(head.purpose, 240) : null;
  const info = { request: text, aimText: aimTxt, understood: Core.cleanText(head.understood, 700), did: Core.cleanText(head.did, 1500), followups: AI.strList(head.followups, 2, 200), notes: [], shortfalls: AI.strList(head.shortfalls, 4, 300), tier: tierName(res), usedClips: attach.map(id => (clipMap()[id] || {}).name).filter(Boolean) };
  try {
    const out = Core.applyChange(base, { ops: head.ops, linesText: r.body }, { aim: aim, clips: clipMap() });
    let snap = out.snap;
    if (purpose && purpose !== snap.purpose) { snap = Object.assign({}, snap, { purpose: purpose }); info.notes.push({ k: 'info', text: 'From now on I will keep in mind that this music is for: ' + purpose }); }
    info.receipt = out.receipt;
    strainNotes(snap, info);
    edgeNotes(base, snap, out.receipt, info);
    P.feed = P.feed.filter(f => f !== mine); A.attach = [];
    const onlyNames = !out.receipt.ops.length && !out.receipt.sounds.length && !out.receipt.moved && !out.receipt.structure.some(s => s.kind === 'fit' || s.kind === 'speed' || s.kind === 'resize' || s.kind === 'addSection');
    commit('change', snap, info, { compare: !onlyNames });
  } catch (e) {
    if (e && e.code === 'nothing' && purpose && purpose !== base.purpose) {
      P.feed = P.feed.filter(f => f !== mine);
      commit('purpose', Object.assign({}, base, { purpose: purpose }), { request: text, understood: info.understood, did: info.did || 'I will keep that in mind for every request from now on.', notes: [{ k: 'info', text: 'No notes changed. The music is now for: ' + purpose }] }, { compare: false });
      return;
    }
    let msg = e && e.message ? e.message : 'Something went wrong while applying the change, so nothing was changed.';
    if (e && e.code === 'nothing') {
      const x = e.extra || {};
      msg = aim && (x.dropped || []).some(d => d.why === 'aim' || d.why === 'aimtime') ? 'Everything in Sonata\u2019s reply fell outside your aim, so nothing was changed.' : 'Sonata\u2019s reply contained no change this page could apply, so nothing was changed.';
    }
    failed(P, mine, text, 'could not be applied. ' + msg + (info.understood ? ' Sonata understood: ' + info.understood : ''), tryAgain);
  }
}

/* Say so when landing on time made a stretch much faster or slower than it was written. */
function strainNotes(snap, info) {
  snap.sections.forEach((s, i) => {
    const ratio = s.bpm / (s.feel || s.bpm);
    if (Math.abs(ratio - 1) > 0.12) {
      const name = Core.secLabel(snap, i);
      info.notes.push({ k: 'warn', text: 'To land on time, \u201c' + name + '\u201d now plays ' + Math.round(Math.abs(ratio - 1) * 100) + '% ' + (ratio > 1 ? 'faster' : 'slower') + ' than it was written.' });
      info.followups = (info.followups || []).concat(['\u201c' + name + '\u201d feels ' + (ratio > 1 ? 'rushed' : 'too slow') + ' now. Rewrite it so it fits its time at a natural speed.']).slice(0, 3);
    }
  });
}

async function compose(form) {
  if (A.busy) { toast('Wait for the current request to finish, or stop it first.'); return; }
  const ctl = new AbortController();
  A.busy = { ctl: ctl, label: 'Getting ready\u2026', text: '', since: Date.now(), timer: 0 };
  const sample = await needSample();
  if (!sample) { endBusy(); renderAll(); return; }
  closeDialog(); stopPlay();
  settleCompare();
  await saveNow();
  const P = A.P;
  const like = form.like ? likeText(headSnap()) : '';
  const attach = A.attach.slice();
  const prompt = AI.composePrompt({ story: form.story, purpose: form.purpose, moments: form.moments, endAt: form.endAt, view: A.view, clips: allClips(), attach: attach, vocab: A.library.phrases, like: like });
  A.aimDraft = null; A.aimMode = false;
  A.busy.label = 'Thinking about your story\u2026'; A.busy.since = Date.now();
  A.scrollFeed = true;
  renderAll();
  let res = null, err = null, lastDraw = 0;
  try {
    res = await sample(prompt, { signal: ctl.signal, onText: u => {
      const r = AI.parseReply(u.text, 'PLAN');
      if (!r.head || r.bad) return;
      const now = Date.now();
      if (now - lastDraw < 400) return;
      lastDraw = now;
      try {
        const b = Core.pieceFromPlan(r.head, r.body);
        A.draft = b.snap;
        if (A.busy) { A.busy.label = 'Writing the notes\u2026 ' + Core.countNotes(b.snap) + ' so far'; A.busy.text = Core.cleanText(r.head.understood, 500); }
        renderHead(); renderRibbon(); renderTransport(); renderChecks(); renderFeed();
      } catch (e) { /* the plan is not complete yet */ }
    } });
  } catch (e) { err = e; }
  endBusy(); A.draft = null;
  if (A.playing) stopPlay();
  const none = 'No new piece was made, and the piece you had is untouched.';
  if (err) { if (P === A.P) pushFeed({ t: 'sys', tone: 'warn', text: err.code === 'cancelled' ? 'Stopped. ' + none : sampleProblem(err).replace('Nothing was changed.', none) }); openNewAgain(form); renderAll(); return; }
  const r = AI.parseReply(res.text, 'PLAN');
  let b = null;
  try { if (r.head) b = Core.pieceFromPlan(r.head, r.body); } catch (e) { b = null; }
  if (!b || !Core.countNotes(b.snap)) { if (P === A.P) pushFeed({ t: 'sys', tone: 'warn', text: 'Sonata\u2019s reply could not be read as music. ' + none }); openNewAgain(form); renderAll(); return; }
  let snap = b.snap;
  if (form.purpose) snap = Object.assign({}, snap, { purpose: form.purpose });
  const done = r.done || {};
  const info = { request: form.story, understood: Core.cleanText(r.head.understood, 700), did: Core.cleanText(done.did, 1500), notes: [], followups: [], shortfalls: AI.strList(done.shortfalls, 4, 300), tier: tierName(res), usedClips: attach.map(id => (clipMap()[id] || {}).name).filter(Boolean) };
  const p = b.problems, L = Core.layout(snap);
  if (p.fit) info.notes.push({ k: 'warn', text: 'The times you gave could not be met with what was written, so no moment is fixed to the clock yet. Select a flag above the music to fix its time.' });
  strainNotes(snap, info);
  if (p.unknownParts.length) info.notes.push({ k: 'warn', text: 'The reply wrote notes for a part that is not in its plan (' + p.unknownParts.join(', ') + '). They were left out.' });
  if (p.badTokens + p.badLines) info.notes.push({ k: 'warn', text: (p.badTokens + p.badLines) + ' marks in the reply could not be read and were left out.' });
  if (p.clipped) info.notes.push({ k: 'warn', text: p.clipped + ' notes ran past the end and were left out.' });
  const feed = [];
  const v = Object.assign({ id: newId(), parent: null, at: Date.now(), kind: 'compose', snap: snap }, info);
  feed.push({ t: 'v', id: v.id });
  if (res.truncated || !r.complete) {
    const last = Core.lastWrittenBar(snap);
    feed.push({ t: 'sys', tone: 'warn', text: 'The writing stopped before it was finished. What was written is kept. Finishing it takes one more request.', again: { label: 'Finish writing it', mode: 'do', text: 'The writing was cut short around bar ' + last + ' of ' + L.totalBars + '. Write the missing music to the end, in every part that should play, so the piece is complete and the ending lands. Leave what is already written as it is.' } });
  }
  A.attach = [];
  startPiece(v, feed);
}
function likeText(snap) {
  const L = Core.layout(snap);
  const tunes = snap.parts.filter(p => p.role === 'tune').map(p => p.id);
  return 'Earlier piece: "' + snap.title + '". Key: ' + (snap.key || 'not named') + '. Instruments: ' + snap.parts.map(p => p.name + ' (' + p.role + (p.drums ? ', drum kit' : ', gm ' + p.gm) + ')').join(', ') + '.' +
    (tunes.length ? '\nIts tune begins:\n' + Core.serializeNotes(snap, { parts: tunes, bar0: 1, bar1: Math.min(L.totalBars, 12) }) : '');
}

/* ---------- things the person does themselves, at no cost ---------- */

function guardBusy() { if (A.busy) { toast('Wait for the request to finish, or stop it first.'); return true; } return false; }

function applyMoment(index, f) {
  const base = headSnap(), L0 = Core.layout(base);
  const w = Core.cloneForWork(base);
  let said, name;
  if (index === 'end') {
    if (f.pin === base.endPin || (f.pin != null && base.endPin != null && Math.abs(f.pin - base.endPin) < 0.0005)) return true;
    said = f.pin == null ? 'Let the end fall where the music takes it' : 'Set the end at ' + fmtT(f.pin, 1);
    w.endPin = f.pin;
  } else {
    const s = w.sections[index], was = L0.secs[index].us0 / 1e6;
    name = '\u201c' + (f.name || Core.secLabel(base, index)) + '\u201d';
    const bits = [];
    if (f.name !== (s.name || '')) bits.push('named a moment ' + name);
    if (f.pin != null && Math.abs(f.pin - was) > 0.0005) bits.push('moved ' + name + ' from ' + fmtT(was, 1) + ' to ' + fmtT(f.pin, 1));
    else if ((f.pin != null) !== (s.pin != null)) bits.push(f.pin != null ? 'fixed ' + name + ' at ' + fmtT(f.pin, 1) : 'let ' + name + ' fall where the music takes it');
    if (f.sudden !== !!s.sudden) bits.push(f.sudden ? 'marked ' + name + ' as sudden' : 'marked ' + name + ' as not sudden');
    if (f.story !== (s.story || '') && !bits.length) bits.push('said what happens at ' + name);
    if (!bits.length) return true;
    said = cap(bits.join(', and '));
    s.name = f.name; s.story = f.story; s.pin = f.pin; s.sudden = f.sudden;
  }
  let fit;
  try { fit = Core.fitTempo(w); } catch (e) { return e.message || 'That time does not fit.'; }
  const snap = fit.snap, info = { request: said, notes: [], followups: [] };
  if (fit.changes.length) {
    info.did = 'Every note stayed. ' + (plain() ? 'I changed the speed so the fixed moments land on time.' : 'Tempo refit: ' + fit.changes.map(c => Core.secLabel(snap, snap.sections.findIndex(s => s.id === c.id)) + ' ' + bpmText(c.from) + ' to ' + bpmText(c.to) + ' bpm').join('; ') + '.');
    strainNotes(snap, info);
  } else info.did = 'Nothing in the notes or their timing changed.';
  info.notes.unshift({ k: 'ok', text: 'No request to Sonata was needed. All ' + Core.countNotes(snap) + ' notes are the same ones.' });
  commit('retime', snap, info, { compare: fit.changes.length > 0 });
  return true;
}

function markMoment() {
  if (guardBusy()) return;
  settleCompare();
  const base = headSnap(), L = Core.layout(base);
  const tick = Core.clamp(Math.round(Core.secToTick(L, A.playSec) / L.ppq) * L.ppq, 0, L.totalTicks);
  if (tick <= 0 || tick >= L.totalTicks) { toast('Move the playhead to where the moment happens first. Tap or click the music, or play and pause.'); return; }
  const existing = L.secs.findIndex(s => s.t0 === tick);
  if (existing > 0) { openMoment(existing); return; }
  const sp = Core.splitSection(base, tick);
  if (!sp) { toast('A moment cannot be marked there.'); return; }
  openMoment(sp.index, sp.snap);
}

function removeMoment(index) {
  const base = headSnap();
  const name = Core.secLabel(base, index);
  const mg = Core.mergeSection(base, index);
  if (!mg) return;
  commit('retime', mg.snap, { request: 'Took away the moment \u201c' + name + '\u201d', did: mg.merged ? 'Nothing in the notes or their timing changed.' : 'The speed changes at that point, so the change of speed stays. Its name and fixed time are gone.', notes: [{ k: 'ok', text: 'No request to Sonata was needed.' }] }, { compare: false });
}
function removeControl() {
  if (guardBusy()) return;
  settleCompare();
  const out = Core.removeControlNotes(headSnap());
  if (!out.removed) return;
  commit('clean', out.snap, { request: 'Removed the ' + out.removed + ' notes that are not music', did: 'They are gone from the file you hand over. Every other note is untouched. Go back to before if the musician turns out to need them.', notes: [{ k: 'ok', text: 'No request to Sonata was needed.' }] }, { compare: false });
}

/* ---------- dialogs ---------- */

function openDialog(title, body, foot, narrowDlg) {
  const dlg = $('dlg');
  if (dlg.open) dlg.close();
  dlg.replaceChildren(h('div', { class: 'dlg' },
    h('div', { class: 'dlg-head' }, h('h2', { id: 'dlgTitle', text: title }), h('button', { class: 'btn quiet', type: 'button', onclick: closeDialog }, 'Close')),
    h('div', { class: 'dlg-body' }, body), foot ? h('div', { class: 'dlg-foot' }, foot) : null));
  dlg.classList.toggle('narrowdlg', !!narrowDlg);
  try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
}
function closeDialog() { const dlg = $('dlg'); if (dlg.open) dlg.close(); else dlg.removeAttribute('open'); }
function field(label, control, help) { return h('div', { class: 'field' }, h('label', { for: control.id, text: label }), control, help ? h('span', { class: 'help', text: help }) : null); }

/* index: a section index or 'end'. pending: a snap in which the moment has just been marked but not yet kept. */
function openMoment(index, pending) {
  if (guardBusy()) return;
  settleCompare();
  const snap = pending || headSnap(), L = Core.layout(snap);
  const end = index === 'end';
  const s = end ? null : snap.sections[index];
  if (!end && (!s || index === 0)) return;
  const now = end ? L.totalSec : L.secs[index].us0 / 1e6;
  const pinned = end ? snap.endPin != null : s.pin != null;
  const name = h('input', { type: 'text', id: 'mName', value: end ? '' : (s.name || ''), maxlength: 60, placeholder: 'For example: the balloon pops' });
  const story = h('input', { type: 'text', id: 'mStory', value: end ? '' : (s.story || ''), maxlength: 240 });
  const time = h('input', { type: 'text', id: 'mTime', class: 'num', value: fmtT(now, 1), inputmode: 'decimal' });
  const fix = h('input', { type: 'checkbox', id: 'mFix', checked: pinned });
  const sud = h('input', { type: 'checkbox', id: 'mSud', checked: !end && s.sudden });
  const err = h('p', { class: 'err', role: 'alert' });
  const typed = () => { const t = Core.parseTime(time.value); return t != null && Math.abs(t - now) > 0.05; };
  time.addEventListener('input', () => { if (typed()) fix.checked = true; });
  const apply = () => {
    const t = Core.parseTime(time.value);
    const moved = typed();
    if (fix.checked && (t == null || t <= 0)) { err.textContent = 'Write the time as seconds, like 22.5, or as minutes and seconds, like 0:22.5.'; return; }
    const pin = fix.checked ? (moved ? t : (pinned ? (end ? snap.endPin : s.pin) : now)) : null;
    if (pending) {
      // a new moment: keep the mark and what was said about it as one step
      const w = Core.cloneForWork(pending), ns = w.sections[index];
      ns.name = Core.cleanText(name.value, 60); ns.story = Core.cleanText(story.value, 240); ns.sudden = sud.checked; ns.pin = pin;
      let fit;
      try { fit = Core.fitTempo(w); } catch (e) { err.textContent = e.message || 'That time does not fit.'; return; }
      const info = { request: 'Marked a moment' + (ns.name ? ', \u201c' + ns.name + '\u201d,' : '') + ' at ' + fmtT(pin != null ? pin : now, 1), did: fit.changes.length ? 'Every note stayed. I changed the speed so it lands on time.' : 'Nothing in the notes or their timing changed. Sonata will now know where this is.', notes: [{ k: 'ok', text: 'No request to Sonata was needed.' }], followups: [] };
      strainNotes(fit.snap, info);
      closeDialog();
      commit('retime', fit.snap, info, { compare: fit.changes.length > 0 });
      return;
    }
    const res = applyMoment(index, end ? { pin: pin } : { name: Core.cleanText(name.value, 60), story: Core.cleanText(story.value, 240), pin: pin, sudden: sud.checked });
    if (res === true) closeDialog(); else err.textContent = res;
  };
  const foot = [];
  if (!end && !pending) foot.push(h('button', { class: 'btn quiet', type: 'button', onclick: () => { closeDialog(); removeMoment(index); } }, 'Remove this moment'));
  foot.push(h('button', { class: 'btn', type: 'button', onclick: closeDialog }, 'Cancel'), h('button', { class: 'btn primary', type: 'button', onclick: apply }, pending ? 'Mark it' : 'Apply'));
  openDialog(end ? 'When the music ends' : pending ? 'Mark a moment' : 'This moment', [
    end ? null : field('What happens here', name, 'A name for the moment. Sonata reads it with every request, so you can then say things like \u201cbuild up to the balloon popping\u201d.'),
    end ? null : field('More about it, if you like', story),
    field(end ? 'It ends at' : 'It happens at', time, 'Seconds from the start. Now ' + fmtT(now, 3) + (plain() ? '.' : ', ' + (end ? 'after bar ' + L.totalBars : Core.posText(L, L.secs[index].t0)) + '.') + ' Type a different time to make the music land there by changing speed.'),
    h('label', { class: 'check' }, fix, 'Keep this time fixed, even when the music before it changes.'),
    end ? null : h('label', { class: 'check' }, sud, 'It should happen suddenly, at an instant.'),
    h('p', { class: 'hint', text: 'Marking or moving a moment keeps every note and costs nothing.' }),
    err
  ], foot, true);
  if (!end) name.focus();
}

function openAim() {
  if (!canAim()) { toast('Wait for the request to finish first.'); return; }
  settleCompare();
  const snap = headSnap(), L = Core.layout(snap);
  const cur = A.aim || { parts: snap.parts.map(p => p.id), t0: 0, t1: L.totalTicks };
  const boxes = snap.parts.map(p => h('input', { type: 'checkbox', id: 'aimp_' + p.id, checked: cur.parts.indexOf(p.id) >= 0 }));
  const a = Core.tickToPos(L, cur.t0), b = Core.tickToPos(L, Math.max(cur.t0, cur.t1 - L.ppq));
  const inp = (id, val) => h('input', { type: 'text', id: id, class: 'inp num', value: val, inputmode: 'decimal', style: { width: '6.5em' } });
  const f1 = plain() ? inp('aimFrom', fmtT(Core.tickToSec(L, cur.t0), 1)) : inp('aimFromBar', a.bar);
  const f2 = plain() ? inp('aimTo', fmtT(Core.tickToSec(L, cur.t1), 1)) : inp('aimFromBeat', Core.fmtNum(a.beat));
  const f3 = plain() ? null : inp('aimToBar', b.bar);
  const f4 = plain() ? null : inp('aimToBeat', Core.fmtNum(b.beat));
  const err = h('p', { class: 'err', role: 'alert' });
  const stretches = snap.sections.length > 1 ? h('div', { class: 'actions' }, h('span', { class: 'hint', text: 'Or pick a stretch:' }), snap.sections.map((s, i) => h('button', { class: 'chipbtn', type: 'button', onclick: () => { closeDialog(); aimSection(i); $('say').focus(); } }, Core.secLabel(snap, i)))) : null;
  const apply = () => {
    const parts = snap.parts.filter((p, i) => boxes[i].checked).map(p => p.id);
    if (!parts.length) { err.textContent = 'Choose at least one instrument.'; return; }
    let t0, t1;
    if (plain()) {
      const s0 = Core.parseTime(f1.value), s1 = Core.parseTime(f2.value);
      if (s0 == null || s1 == null || s1 <= s0) { err.textContent = 'Write two times in seconds, the second later than the first.'; return; }
      t0 = Math.round(Core.secToTick(L, Math.min(s0, L.totalSec)) / L.ppq) * L.ppq; t1 = Math.round(Core.secToTick(L, Math.min(s1, L.totalSec)) / L.ppq) * L.ppq;
      if (t1 <= t0) t1 = t0 + L.ppq;
    } else {
      const vv = [f1, f2, f3, f4].map(x => parseFloat(x.value));
      if (vv.some(x => !(x >= 1))) { err.textContent = 'Bars and beats are counted from 1.'; return; }
      t0 = Core.posToTick(L, vv[0], vv[1]); t1 = Core.posToTick(L, vv[2], vv[3]) + L.ppq;
      if (t1 <= t0) { err.textContent = 'The end must come after the start.'; return; }
    }
    t0 = Core.clamp(t0, 0, L.totalTicks); t1 = Core.clamp(t1, 0, L.totalTicks);
    if (t1 <= t0) { err.textContent = 'That stretch is outside the piece.'; return; }
    closeDialog();
    setAim({ parts: parts, t0: t0, t1: t1 });
    $('say').focus();
  };
  openDialog('Aim', [
    h('p', { class: 'hint', text: 'Point at the part of the music you mean. A request then changes only that, and the page checks that every other note stayed as it was.' }),
    h('div', { class: 'actions' }, h('button', { class: 'btn small', type: 'button', onclick: () => { closeDialog(); A.aimMode = true; renderRibbon(); try { $('ribbon').scrollIntoView({ block: 'nearest' }); } catch (e) { /* older browsers */ } } }, 'Drag on the music instead')),
    stretches,
    h('div', { class: 'field' }, h('span', { class: 'lab', text: plain() ? 'Which instruments' : 'Which parts' }), snap.parts.map((p, i) => h('label', { class: 'check' }, boxes[i], p.name + (plain() ? '' : ' (' + p.id + ')')))),
    plain()
      ? h('div', { class: 'field' }, h('span', { class: 'lab', text: 'Which stretch' }), h('div', { class: 'composer-row' }, h('label', { for: 'aimFrom', text: 'From' }), f1, h('label', { for: 'aimTo', text: 'to' }), f2), h('span', { class: 'help', text: 'In seconds. It snaps to the nearest beat of the music, so it can be as short as one beat.' }))
      : h('div', { class: 'field' }, h('span', { class: 'lab', text: 'Which stretch' }), h('div', { class: 'composer-row' }, h('label', { for: 'aimFromBar', text: 'From bar' }), f1, h('label', { for: 'aimFromBeat', text: 'beat' }), f2), h('div', { class: 'composer-row' }, h('label', { for: 'aimToBar', text: 'through bar' }), f3, h('label', { for: 'aimToBeat', text: 'beat' }), f4), h('span', { class: 'help', text: 'Beats may be fractions, such as 2.5. The last beat named is included.' })),
    err
  ], [h('button', { class: 'btn', type: 'button', onclick: () => { closeDialog(); if (A.aim) setAim(null); } }, 'Aim at all of it'), h('button', { class: 'btn primary', type: 'button', onclick: apply }, 'Aim here')], true);
}

function openText(title, label, value, help, okLabel, onOk, multi) {
  const inp = multi ? h('textarea', { id: 'txtIn' }) : h('input', { type: 'text', id: 'txtIn', maxlength: 240 });
  inp.value = value || '';
  const go = () => { const v = Core.cleanText(inp.value, 240); closeDialog(); onOk(v); };
  if (!multi) inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  openDialog(title, [field(label, inp, help)], [h('button', { class: 'btn', type: 'button', onclick: closeDialog }, 'Cancel'), h('button', { class: 'btn primary', type: 'button', onclick: go }, okLabel)], true);
  inp.focus();
}
function openPurpose() {
  if (guardBusy()) return;
  settleCompare();
  const base = headSnap();
  openText('What this music is for', 'This music is for', base.purpose, 'The occasion and the feeling it should suit. It is sent with every request until you change it.', 'Remember this', v => {
    if (v === (base.purpose || '')) return;
    commit('purpose', Object.assign({}, base, { purpose: v }), { request: 'Said what the music is for', did: v ? 'I will keep this in mind for every request from now on: ' + v : 'Cleared. No purpose is set.', notes: [{ k: 'ok', text: 'No notes changed.' }] }, { compare: false });
  }, true);
}
function openRename() {
  if (guardBusy()) return;
  settleCompare();
  const base = headSnap();
  openText('Rename this piece', 'Title', base.title, '', 'Rename', v => { if (v && v !== base.title) commit('rename', Object.assign({}, base, { title: v }), { request: 'Renamed the piece to \u201c' + v + '\u201d' }, { compare: false, quiet: true }); });
}

function openHistory() {
  const P = A.P;
  const rows = P.versions.slice().reverse().map((v, i) => {
    const n = P.versions.length - i, here = v.id === P.head;
    return h('li', null,
      h('div', null, h('div', { class: 't', text: n + '. ' + (v.kind === 'compose' ? 'Written as a whole piece' : v.kind === 'import' ? 'Brought in from a file' : Core.cleanText(v.request, 110)) }),
        h('div', { class: 'd', text: (v.at ? new Date(v.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + '. ' : '') + (here ? 'This is the music now.' : isAncestor(v.id) ? 'An earlier state.' : 'A branch you stepped back from.') })),
      h('div', { class: 'acts' }, here ? null : [
        h('button', { class: 'btn small', type: 'button', onclick: () => { closeDialog(); if (startCompare(v.id, P.head, { side: 'a', labels: { lead: 'An earlier state', a: 'State ' + n, b: 'The music now', keepA: 'Return to state ' + n, keepB: 'Stay with now' } })) startPlay(0); } }, '\u25b6 Hear it'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { closeDialog(); goTo(v.id); } }, 'Return to it')]));
  });
  openDialog('Every state of this piece', [h('p', { class: 'hint', text: 'Nothing is thrown away when you change the music or go back. Hear any state beside the present one, or return to it.' }), h('ul', { class: 'list' }, rows)]);
}

/* A new piece: from a story, or from a MIDI file with (optionally) what should happen to it. */
function openNew(given) {
  if (guardBusy()) return;
  const dlg = $('dlg');
  const keep = given && given.form ? given.form : (given && given.file ? null : A.newDraft || null);
  const st = { rows: keep && keep.rows ? keep.rows : [{ at: '', what: '', sudden: false }], file: null, parsed: null };
  const story = h('textarea', { id: 'nStory' });
  const purpose = h('input', { type: 'text', id: 'nPurpose', maxlength: 240, placeholder: 'For example: a school play, light and never scary' });
  const endAt = h('input', { type: 'text', id: 'nEnd', class: 'inp num', inputmode: 'decimal', placeholder: '0:40', style: { width: '6.5em' } });
  const like = h('input', { type: 'checkbox', id: 'nLike' });
  if (keep) { story.value = keep.story || ''; purpose.value = keep.purpose || ''; endAt.value = keep.endText || ''; }
  const rowsEl = h('div', { style: { display: 'grid', gap: '8px' } });
  const err = h('p', { class: 'err', role: 'alert' });
  const storyLabel = h('label', { for: 'nStory' });
  const momentsBlock = h('div', { class: 'field' });
  const fileBox = h('div', { class: 'field' });
  const costEl = h('p', { class: 'cost' });
  const goBtn = h('button', { class: 'btn primary', type: 'button' });
  const likeRow = A.P.isExample && !A.touched ? null : h('label', { class: 'check' }, like, 'Make it belong with the piece I have open (same family of instruments, an echo of its tune).');
  const drawRows = () => rowsEl.replaceChildren(...st.rows.map((r, i) => {
    const t = h('input', { type: 'text', class: 'inp num', 'aria-label': 'Time of moment ' + (i + 1), placeholder: '0:22', inputmode: 'decimal', value: r.at, oninput: e => { r.at = e.target.value; } });
    const w = h('input', { type: 'text', class: 'inp', 'aria-label': 'What happens at moment ' + (i + 1), placeholder: 'What happens then', maxlength: 120, value: r.what, oninput: e => { r.what = e.target.value; } });
    const s = h('input', { type: 'checkbox', id: 'nSud' + i, checked: r.sudden, onchange: e => { r.sudden = e.target.checked; } });
    return h('div', { class: 'rowline' }, t, w, h('label', { class: 'check', for: 'nSud' + i }, s, 'Sudden'), h('button', { class: 'btn small quiet', type: 'button', 'aria-label': 'Remove moment ' + (i + 1), onclick: () => { st.rows.splice(i, 1); if (!st.rows.length) st.rows.push({ at: '', what: '', sudden: false }); drawRows(); } }, 'Remove'));
  }));
  const fileInput = h('input', { type: 'file', id: 'nFile', accept: '.mid,.midi,.kar,audio/midi,audio/x-midi' });
  const sync = () => {
    const has = !!st.parsed, text = story.value.trim();
    storyLabel.textContent = has ? 'What should happen to it? (You can leave this empty and decide after listening.)' : 'What happens?';
    story.placeholder = has ? 'For example: make it sound like a full orchestra' : 'What happens, in whatever words you have. A scene is enough.';
    momentsBlock.hidden = has;
    starters.hidden = has;
    if (likeRow) likeRow.hidden = has;
    goBtn.textContent = has ? (text ? 'Open it and do this' : 'Open it') : 'Write the music';
    costEl.textContent = has ? (text ? 'Opening the file costs nothing. What you asked for is then one request to Sonata and can take a minute or two.' : 'Opening the file costs nothing and sends nothing to Sonata.')
      : 'Writing a whole piece is one large request to Sonata. It costs more on your API key than a small change and can take a couple of minutes.';
    if (has) {
      const s = st.parsed.snap, L = Core.layout(s);
      fileBox.replaceChildren(h('span', { class: 'lab', text: 'Starting from your file' }),
        h('div', { class: 'filecard' }, h('div', null, h('b', { text: st.file.name }), h('div', { class: 'help', text: Core.countNotes(s) + ' notes, ' + s.parts.length + (s.parts.length === 1 ? ' instrument' : ' instruments') + ' (' + s.parts.map(p => p.name).slice(0, 6).join(', ') + (s.parts.length > 6 ? ', \u2026' : '') + '), ' + fmtT(L.totalSec) + ' long.' })),
          h('button', { class: 'btn small', type: 'button', onclick: () => { st.file = null; st.parsed = null; fileInput.value = ''; sync(); } }, 'Remove')));
    } else {
      fileBox.replaceChildren(h('label', { for: 'nFile', text: 'Or start from music you already have' }), fileInput, h('span', { class: 'help', text: 'A MIDI file, the kind music software saves. Choosing it sends nothing to Sonata. You can then say what should happen to it, or just open it.' }));
    }
  };
  const setFile = async f => {
    err.textContent = '';
    try { const r = Core.readMidi(new Uint8Array(await f.arrayBuffer()), f.name); st.file = f; st.parsed = r; }
    catch (e) { st.file = null; st.parsed = null; err.textContent = 'That file could not be read. ' + (e && e.message ? e.message : ''); }
    sync();
    if (st.parsed) story.focus();
  };
  fileInput.addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) setFile(f); });
  story.addEventListener('input', sync);
  drawRows();
  const fill = s => { story.value = s.story; purpose.value = s.purpose; endAt.value = s.endAt; st.rows = s.moments.length ? s.moments.map(m => Object.assign({}, m)) : [{ at: '', what: '', sudden: false }]; drawRows(); sync(); };
  const starters = h('div', { class: 'actions' }, h('span', { class: 'hint', text: 'Try a story:' }), Material.stories.map(s => h('button', { class: 'chipbtn', type: 'button', onclick: () => { fill(s); dlg.oninput(); } }, s.label)));
  goBtn.addEventListener('click', async () => {
    const text = Core.cleanText(story.value, 2000);
    if (st.parsed) {
      A.newDraft = null;
      closeDialog();
      await importParsed(st.file.name, st.parsed, Core.cleanText(purpose.value, 240));
      if (text) send('do', text);
      return;
    }
    if (!text) { err.textContent = 'Say what happens first. One sentence is enough.'; story.focus(); return; }
    const moments = [];
    for (const r of st.rows) {
      if (!r.at.trim() && !r.what.trim()) continue;
      const t = Core.parseTime(r.at);
      if (t == null || t <= 0) { err.textContent = 'Give each moment a time in seconds, like 22 or 0:22, or leave the row empty.'; return; }
      moments.push({ at: t, what: Core.cleanText(r.what, 120) || 'A moment', sudden: !!r.sudden });
    }
    moments.sort((x, y) => x.at - y.at);
    for (let i = 1; i < moments.length; i++) if (moments[i].at - moments[i - 1].at < 1) { err.textContent = 'Two moments are less than a second apart.'; return; }
    let end = null;
    if (endAt.value.trim()) { end = Core.parseTime(endAt.value); if (end == null || end <= 0) { err.textContent = 'Write the end time in seconds, like 40 or 0:40.'; return; } }
    if (end != null && moments.length && end - moments[moments.length - 1].at < 1) { err.textContent = 'The end must come at least a second after the last moment.'; return; }
    if ((end || (moments.length ? moments[moments.length - 1].at : 0)) > 240) { err.textContent = 'This page writes pieces up to four minutes long.'; return; }
    A.newDraft = null;
    compose({ story: text, purpose: Core.cleanText(purpose.value, 240), moments: moments, endAt: end, like: like.checked, rows: st.rows, endText: endAt.value });
  });
  momentsBlock.append(h('span', { class: 'lab', text: 'Moments that must land on a time' }), h('span', { class: 'help', text: 'Optional. Give the time from the start, as on a run sheet. The music is fitted so each one arrives exactly then.' }), rowsEl,
    h('div', { class: 'composer-row' }, h('button', { class: 'btn small', type: 'button', onclick: () => { st.rows.push({ at: '', what: '', sudden: false }); drawRows(); } }, 'Add a moment'), h('span', { class: 'grow' }), h('label', { for: 'nEnd', text: 'It all ends at' }), endAt));
  openDialog('A new piece', [
    starters,
    fileBox,
    h('div', { class: 'field' }, storyLabel, story),
    momentsBlock,
    field('What is it for?', purpose, 'Optional. Sonata keeps it in mind for every later request.'),
    likeRow,
    err
  ], [costEl, goBtn]);
  // what was typed is remembered if the dialog is closed, and is there again next time
  dlg.oninput = () => { if (!st.parsed) A.newDraft = { story: story.value, purpose: purpose.value, endText: endAt.value, rows: st.rows }; };
  dlg.ondragover = e => { e.preventDefault(); };
  dlg.ondrop = e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) setFile(f); };
  sync();
  if (given && given.file) setFile(given.file); else story.focus();
}
/* A request to write a piece failed: bring the form back with what was typed. */
function openNewAgain(form) { try { openNew({ form: form }); } catch (e) { /* the feed already says what happened */ } }

async function importParsed(fileName, r, purpose) {
  await saveNow();
  let snap = r.snap;
  if (purpose) snap = Object.assign({}, snap, { purpose: purpose });
  const notes = r.notes.slice();
  notes.push({ k: 'info', text: 'Each instrument\u2019s job was guessed from its notes. Say so if one is wrong.' });
  startPiece({ id: newId(), parent: null, at: Date.now(), kind: 'import', request: 'Brought in the file \u201c' + fileName + '\u201d', did: 'Every note in the file is here exactly: the same start, length, pitch and loudness. Nothing was sent to Sonata.', notes: notes,
    followups: ['Tell me what is in this file.', 'Make it sound like a full orchestra, and keep the tune as it is.'], snap: snap });
}

function openWork() {
  const say = h('p', { class: 'hint' });
  const mode = Store.state.mode, why = Store.state.why;
  say.textContent = !A.capsReady ? 'Looking for your saved work\u2026'
    : mode === 'db' ? 'Your pieces are kept in your own private area of this page\u2019s store. Other people who open this page cannot read them, and they follow you to another device where you are signed in.'
    : why === 'readonly' ? 'You can look at this page but not save to it, so your pieces are kept in this browser only. They will not follow you to another device and can be lost if the browser\u2019s storage is cleared.'
    : 'Your pieces are kept in this browser only. They will not follow you to another device and can be lost if the browser\u2019s storage is cleared.';
  const items = A.index.pieces.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const list = h('ul', { class: 'list' });
  const draw = () => list.replaceChildren(...(items.length ? items.map(p => {
    const open = !A.P.isExample && A.P.id === p.id;
    const del = h('button', { class: 'btn small quiet', type: 'button' }, 'Delete');
    del.addEventListener('click', async () => {
      if (open && guardBusy()) return;
      if (del.dataset.sure !== '1') { del.dataset.sure = '1'; del.textContent = 'Delete for good?'; return; }
      A.index.pieces = A.index.pieces.filter(x => x.id !== p.id); items.splice(items.indexOf(p), 1);
      A.index.gone = (A.index.gone || []).concat([p.id]);
      if (A.index.last === p.id) A.index.last = null;
      if (open) showExample();
      draw();
      await Store.removePiece('p_' + p.id);
      await saveIndex();
    });
    return h('li', null, h('div', null, h('div', { class: 't', text: p.title || 'Untitled' }), h('div', { class: 'd', text: (p.purpose ? p.purpose + ' ' : '') + (p.updated ? 'Changed ' + new Date(p.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + '.' : '') + (open ? ' Open now.' : '') })),
      h('div', { class: 'acts' }, open ? null : h('button', { class: 'btn small', type: 'button', onclick: async () => { if (guardBusy()) return; closeDialog(); const ok = await openPiece(p.id); if (ok) saveIndex(); } }, 'Open'), del));
  }) : [h('li', null, h('div', { class: 'd', text: 'Nothing kept yet. A piece is kept as soon as you make or change one.' }))]));
  draw();
  openDialog('My work', [say, list], [
    A.P.isExample ? null : h('button', { class: 'btn', type: 'button', onclick: async () => { if (guardBusy()) return; closeDialog(); await saveNow(); showExample(); } }, 'Show the example'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => openNew() }, 'New piece')]);
}

function openMenu() {
  const item = (label, fn) => h('button', { class: 'btn menuitem', type: 'button', onclick: () => { closeDialog(); fn(); } }, label);
  openDialog('Menu', [
    item('My work', openWork), item('Library', () => openLibrary('music')), item('Hand over to a musician', openHandover), item('About this page', openAbout),
    h('div', { class: 'field' }, h('span', { class: 'lab', text: 'How much musical detail to show' }),
      h('div', { class: 'seg', role: 'group' },
        h('button', { type: 'button', 'aria-pressed': String(plain()), onclick: () => { closeDialog(); setView('plain'); } }, 'Plain words'),
        h('button', { type: 'button', 'aria-pressed': String(!plain()), onclick: () => { closeDialog(); setView('musician'); } }, 'Musician')))
  ], null, true);
}
function setView(v) { A.view = v; renderAll(); if (A.capsReady) saveIndex(); }

/* ---------- library ---------- */

function keepPhrase(v) {
  if (A.library.phrases.some(p => p.text === v.request)) { toast('Already in your library.'); return; }
  A.library.phrases.unshift({ id: newId(), text: v.request, led: v.did || '', at: Date.now() });
  A.library.phrases = A.library.phrases.slice(0, 40);
  saveLibrary();
  toast('Kept in your library. Sonata will know what you mean by it.');
}
function openKeepClip() {
  if (!A.aim) return;
  const snap = headSnap(), L = Core.layout(snap), aim = A.aim;
  const b0 = Core.barIndex(L, aim.t0), b1 = Core.barIndex(L, Math.max(aim.t0, aim.t1 - 1));
  const start = L.bars[b0], bl = L.bars[b0 + 1] != null ? L.bars[b0 + 1] - L.bars[b0] : L.totalTicks - L.bars[b0];
  const m = L.meters[L.barM[b0]];
  openText('Keep this bit for later', 'Call it', '', 'It goes into your library, where you and Sonata can both use it again.', 'Keep it', name => {
    const end = start + (b1 - b0 + 1) * bl;
    const parts = snap.parts.filter(p => aim.parts.indexOf(p.id) >= 0).map(p => ({ id: p.id, name: p.name, role: p.role, gm: p.gm, drums: p.drums, notes: p.notes.filter(n => n[0] >= aim.t0 && n[0] < aim.t1).map(n => [n[0] - start, Math.min(n[1], end - n[0]), n[2], n[3]]) })).filter(p => p.notes.length);
    if (!parts.length) { toast('There are no notes in your aim to keep.'); return; }
    const si = Core.sectionAtTick(L, aim.t0);
    A.library.clips.unshift({ id: 'my' + newId(), name: name || 'A bit of ' + snap.title, about: 'From \u201c' + snap.title + '\u201d.', bars: b1 - b0 + 1, bpm: Math.round(L.secs[si].bpm), key: snap.key, meter: [m.n, m.d], ppq: L.ppq, mine: true, parts: parts });
    A.library.clips = A.library.clips.slice(0, 30);
    saveLibrary();
    toast('Kept in your library.');
  });
}
function previewClip(c) {
  try { if (A.playing) stopPlay(); Synth.play(Core.clipSnap(c), { from: 0, onEnd: () => { A.previewing = false; } }); A.playing = false; A.previewing = true; renderTransport(); } catch (e) { toast('Sound could not start in this view.'); }
}
function openLibrary(tab) {
  let which = tab || 'music';
  const body = h('div', { style: { display: 'grid', gap: '12px' } });
  const tabs = h('div', { class: 'seg', role: 'group', 'aria-label': 'Library section' });
  const use = c => { if (A.attach.indexOf(c.id) < 0) A.attach.push(c.id); closeDialog(); renderComposer(); $('say').focus(); toast('\u201c' + c.name + '\u201d will go with your next request.'); };
  const clipRow = c => h('li', null,
    h('div', null, h('div', { class: 't', text: c.name }), h('div', { class: 'd', text: (c.about ? c.about + ' ' : '') + c.bars + (c.bars === 1 ? ' bar: ' : ' bars: ') + c.parts.map(p => p.name).join(', ') + '.' })),
    h('div', { class: 'acts' }, h('button', { class: 'btn small', type: 'button', onclick: () => previewClip(c) }, '\u25b6 Listen'), h('button', { class: 'btn small', type: 'button', onclick: () => use(c) }, 'Use in my next request'),
      c.mine ? h('button', { class: 'btn small quiet', type: 'button', onclick: () => { A.library.clips = A.library.clips.filter(x => x !== c); A.attach = A.attach.filter(x => x !== c.id); saveLibrary(); draw(); renderComposer(); } }, 'Remove') : null));
  const phraseRow = (p, mine) => h('li', null,
    h('div', null, mine ? null : h('div', { class: 'd', text: p.kind }), h('div', { class: 'voice', text: '\u201c' + p.text + '\u201d' }), mine && p.led ? h('div', { class: 'd', text: 'It led to: ' + p.led }) : null, p.needsAim ? h('div', { class: 'd', text: 'Aim at a stretch of the music first.' }) : null),
    h('div', { class: 'acts' }, h('button', { class: 'btn small', type: 'button', onclick: () => { closeDialog(); fillComposer(p.text); } }, 'Use'),
      mine ? h('button', { class: 'btn small quiet', type: 'button', onclick: () => { A.library.phrases = A.library.phrases.filter(x => x !== p); saveLibrary(); draw(); } }, 'Remove') : null));
  function draw() {
    tabs.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(which === 'music'), onclick: () => { which = 'music'; draw(); } }, 'Music'), h('button', { type: 'button', 'aria-pressed': String(which === 'ways'), onclick: () => { which = 'ways'; draw(); } }, 'Ways of asking'));
    if (which === 'music') body.replaceChildren(
      h('p', { class: 'hint', text: 'Music that worked, kept to use again. Sonata is shown all of it with every request and can mix and match. To add your own, aim at a stretch of a piece and choose Keep this bit for later.' }),
      h('h3', { class: 'sub', text: 'Yours' }),
      h('ul', { class: 'list' }, A.library.clips.length ? A.library.clips.map(clipRow) : h('li', null, h('div', { class: 'd', text: 'Nothing kept yet.' }))),
      h('h3', { class: 'sub', text: 'Comes with the page' }),
      h('ul', { class: 'list' }, A.builtin.map(clipRow)));
    else body.replaceChildren(
      h('p', { class: 'hint', text: 'Ways of asking that worked. Yours are sent to Sonata with what they led to, so your words keep their meaning.' }),
      h('h3', { class: 'sub', text: 'Yours' }),
      h('ul', { class: 'list' }, A.library.phrases.length ? A.library.phrases.map(p => phraseRow(p, true)) : h('li', null, h('div', { class: 'd', text: 'Nothing kept yet. Choose Keep this way of asking under a change you liked.' }))),
      h('h3', { class: 'sub', text: 'Comes with the page' }),
      h('ul', { class: 'list' }, Material.phrases.map(p => phraseRow(p, false))));
  }
  draw();
  openDialog('Library', [tabs, body]);
}

/* ---------- handing over ---------- */

function slug(s) { return (String(s || 'music').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'music'); }
function keptLine() {
  const out = [];
  let v = headV();
  while (v) { out.unshift(v); v = v.parent ? ver(v.parent) : null; }
  return out;
}
function openHandover() {
  settleCompare();
  const snap = headSnap();
  const line = keptLine();
  const requests = line.filter(v => (v.kind === 'compose' || v.kind === 'change') && v.request && !v.builder).map(v => v.request).slice(-12);
  const shortfalls = Array.from(new Set([].concat.apply([], line.map(v => v.shortfalls || [])))).slice(-8);
  const tiers = Array.from(new Set(line.map(v => v.tier).filter(Boolean)));
  const note = h('textarea', { id: 'hoNote', placeholder: 'For example: the turn at 0:22 must stay exactly there. The trumpet could become a real horn section. The drums are only a sketch.' });
  note.value = (A.P.handover && A.P.handover.note) || '';
  const pre = h('div', { class: 'pre', tabindex: '0' });
  const status = h('p', { class: 'hint', role: 'status' });
  const text = () => Core.handoverText(snap, { requests: requests, note: note.value, checks: Core.runChecks(snap), shortfalls: shortfalls, tier: tiers.join(' and ') });
  const draw = () => { pre.textContent = text(); };
  let t = 0;
  note.addEventListener('input', () => { A.P.handover = { note: note.value.slice(0, 2000) }; draw(); clearTimeout(t); t = setTimeout(() => { if (!A.P.isExample) touchPiece(); }, 600); });
  draw();
  const midi = Core.writeMidi(snap);
  let readBack;
  try {
    const back = Core.readMidi(midi, 'check.mid');
    const key = p => Core.encodeNotes(Core.sortNotes(p.notes.concat(p.ctl || [])));
    const scale = Core.ppqOf(back.snap) / Core.ppqOf(snap);
    const live = x => x.parts.filter(p => p.notes.length + (p.ctl || []).length);
    const mine = live(snap), theirs = live(back.snap);
    const same = theirs.length === mine.length && mine.every((p, i) => key(theirs[i]) === Core.encodeNotes(Core.sortNotes(p.notes.concat(p.ctl || []).map(n => [n[0] * scale, n[1] * scale, n[2], n[3]]))));
    readBack = same ? 'This page read the file back and found the same ' + (Core.countNotes(snap) + Core.countControl(snap)) + ' notes in the same ' + mine.length + ' parts. That is a check of the file by this page, not a test in a musician\u2019s software.' : 'This page read the file back and found a difference from what is on screen. Please tell whoever shared this page.';
  } catch (e) { readBack = 'This page could not read its own file back. Please tell whoever shared this page.'; }
  const name = slug(snap.title);
  const save = async () => {
    const zip = Core.zipStore([{ name: name + '.mid', data: midi }, { name: name + ' - handover note.txt', data: text() }]);
    try { await A.caps.downloads.save({ filename: name + '-handover.zip', data: zip }); status.textContent = 'Saved. Unzip it to find the MIDI file and the note.'; }
    catch (e) { status.textContent = e && e.code === 'declined' ? 'Not saved. You can save it whenever you like.' : 'This view could not save the file' + (e && e.code ? ' (' + e.code + ')' : '') + '. You can still copy the note below.'; }
  };
  const copy = async (what, label) => {
    try { await navigator.clipboard.writeText(what); status.textContent = label + ' copied.'; } catch (e) { status.textContent = 'Copying was blocked here. Select the text and copy it by hand.'; }
  };
  const foot = [h('button', { class: 'btn', type: 'button', onclick: () => copy(text(), 'The note') }, 'Copy the note')];
  if (A.caps.downloads) foot.push(h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Save the handover pack'));
  else foot.push(h('button', { class: 'btn', type: 'button', onclick: () => copy(Core.b64(midi), 'The MIDI file, as base64 text,') }, 'Copy the MIDI file as text'));
  openDialog('Hand over to a musician', [
    h('p', { text: 'A musician can open this in their own music software and finish it. The pack holds two things: the music as a MIDI file, which is written notes that any music software opens, and a note in words saying what the music is for, when each moment happens and what each instrument is doing.' }),
    A.caps.downloads ? h('p', { class: 'hint', text: 'The pack is saved as a .zip file. The .mid file is inside it.' }) : h('p', { class: 'sys warn', text: 'This browser cannot save files here. The note can be copied, and the MIDI file can be copied as base64 text for someone who knows how to turn that back into a file.' }),
    field('A note to the musician: what must stay, and what they may change', note),
    h('p', { class: 'hint', text: readBack }),
    h('div', { class: 'field' }, h('span', { class: 'lab', text: 'The note that goes with the file' }), pre),
    status
  ], foot);
}

/* ---------- about ---------- */

function openAbout() {
  const rows = [
    ['You can say it your way', 'One box takes a scene, a feeling, a complaint or an exact instruction. Sonata works out which and acts on it.', 'No one has yet run the quoted customer requests and judged the results by ear.'],
    ['You can aim', 'Drag across the music, tap a name, or use Aim to point at any instruments over any stretch, down to a single beat.', ''],
    ['Everything else stays', 'The page, not the model, applies each change and discards whatever falls outside the aim. It then compares every note outside the change with what was there before, and refuses the whole change if one differs.', 'Covered by the page\u2019s own engine tests. Not yet tried by composers on their own music.'],
    ['You decide by ear', 'Every change has Before and After buttons, either can be kept, and every state stays in Every state.', 'The sound here is a sketch made in the browser.'],
    ['Vague is fine', 'Sonata is told to make a moderate attempt, say what it chose, and ask one question only when the answer changes the music or when it cannot know where in your story something happens.', 'Depends on the model following that. Steps to an accepted result are not measured.'],
    ['It fits real time', 'A moment can be marked on any beat, by you or by Sonata from your words. Fixing its time sets the speed before it so it lands there. Moving it refits at once, with no request.', 'In the example, an independent MIDI library places the turn at 22.000000 s.'],
    ['It sounds right', 'An arranger\u2019s standard goes with every request. Checks of the written notes run after each change and say where it falls short, and Sonata\u2019s own list of shortfalls is shown and handed over.', 'No arranger has reviewed results blind.'],
    ['You are told what happened', 'Each change shows what was understood and what was done, in your words, with the page\u2019s own count of what changed.', 'The page\u2019s own lines are in English only.'],
    ['You can think first', 'Talk it through first cannot change the music. Carry this out sends what was agreed.', ''],
    ['It remembers what this is for', 'The purpose sits under the title and goes with every request until you change it.', ''],
    ['What works can be reused', 'A library of music and of ways of asking, yours and built in. Sonata is shown both.', 'The time for a third piece against a first is not measured.'],
    ['Your work is still there', 'Kept in this browser\u2019s storage, on this device only.', 'The second-device and second-person tests have not been run.'],
    ['A professional can pick it up', 'A MIDI file with one named track per part, speed changes, time signatures and a marker at each moment, plus a note in words.', 'Compared with originals by an independent MIDI library. Plays on the Windows General MIDI synthesizer and on a Yamaha DGX keyboard over USB MIDI. Not yet opened in Ableton Live, Dorico or other professional software.'],
    ['Music comes in and goes out freely', 'A MIDI file of type 0 or 1 is read exactly: no rounding of time, with its key, time signatures, volume, pedal and text kept and written back. Notes that are not music are set aside, not lost.', 'This platform does not save .mid files, so the file leaves inside a .zip. Repeated identical speed marks are not written back.'],
    ['Both kinds of people are at home', 'Plain words makes every musical decision for you. Musician shows bars, speeds and instrument numbers and takes exact instructions.', 'Not yet watched with first-time users.'],
    ['It can be passed on', 'Share this page. Each person enters their own API key, and their pieces stay in their own browser.', 'Not yet tried with a second person.']
  ];
  openDialog('About this page', [
    h('p', { text: 'You describe what should happen, in whatever words you have, and get music that fits, in a form a professional musician can pick up and finish. The music is worked on as written notes. No sound is recorded.' }),
    h('h3', { class: 'sub', text: 'How each promise is kept, and what is not shown yet' }),
    h('div', { class: 'tablewrap' }, h('table', { class: 'plain' }, h('thead', null, h('tr', null, h('th', { text: 'Promise' }), h('th', { text: 'How this page keeps it' }), h('th', { text: 'Not shown yet' }))), h('tbody', null, rows.map(r => h('tr', null, h('td', { text: r[0] }), h('td', { text: r[1] }), h('td', { text: r[2] || '\u2014' })))))),
    h('h3', { class: 'sub', text: 'What it costs and where things are kept' }),
    h('ul', null,
      h('li', { text: 'Each request goes to the endpoint and model named under Model connection and is billed to the API key entered there. The key is kept in this tab\u2019s memory only and never saved. Every request uses that one model. Nothing is sent without a press of a button.' }),
      h('li', { text: 'Sonata remembers nothing between requests, so the page sends the whole piece and the recent conversation each time.' }),
      h('li', { text: 'A change is applied completely or not at all. If something fails, the music stays exactly as it was.' }),
      h('li', { text: 'Outside its scope: a finished recording, placing notes by hand, following a live event, and several people working on one piece at once.' })),
    h('h3', { class: 'sub', text: 'Credit' }),
    h('p', null, 'Built from \u201cTell Your Story With Music: Customer Stories and Product Spec\u201d by Christoforus Yoga Haryanto, licensed under ', h('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/' }, 'Creative Commons Attribution-ShareAlike 4.0 International'), '. This page is an implementation of that spec, and a few of its starter requests adapt the spec\u2019s customer quotes. The example piece, the library clips and the sketch sounds were written for this page.')
  ]);
}

/* ---------- start ---------- */

function wire() {
  $('btnNew').addEventListener('click', () => openNew());
  $('btnWork').addEventListener('click', openWork);
  $('btnLibrary').addEventListener('click', () => openLibrary('music'));
  $('btnPhrases').addEventListener('click', () => openLibrary('ways'));
  $('btnHandover').addEventListener('click', openHandover);
  $('btnAbout').addEventListener('click', openAbout);
  $('btnMenu').addEventListener('click', openMenu);
  $('btnAim').addEventListener('click', openAim);
  $('btnHistory').addEventListener('click', openHistory);
  $('btnMoment').addEventListener('click', markMoment);
  $('pieceTitle').addEventListener('click', openRename);
  $('purposeBtn').addEventListener('click', openPurpose);
  $('viewPlain').addEventListener('click', () => setView('plain'));
  $('viewMusician').addEventListener('click', () => setView('musician'));
  const toggle = () => { if (A.playing) stopPlay(); else startPlay(); renderFeedSoon(); };
  $('btnPlay').addEventListener('click', toggle);
  $('btnPlay2').addEventListener('click', toggle);
  $('btnPlayAim').addEventListener('click', () => { if (!A.aim) return; const L = Core.layout(shownSnap()), f = L.ppq / Core.ppqOf(headSnap()); startPlay(Core.tickToSec(L, Math.min(A.aim.t0 * f, L.totalTicks)), Core.tickToSec(L, Math.min(A.aim.t1 * f, L.totalTicks))); });
  $('zoomIn').addEventListener('click', () => { A.zoom = Math.min(8, A.zoom * 1.5); renderRibbon(); });
  $('zoomOut').addEventListener('click', () => { A.zoom = Math.max(1, A.zoom / 1.5); renderRibbon(); });
  $('composer').addEventListener('submit', e => { e.preventDefault(); send('do'); });
  $('btnTalk').addEventListener('click', () => send('talk'));
  // on a phone the return key makes a new line; only the button sends, so nothing is spent by accident
  $('say').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse()) { e.preventDefault(); send('do'); } });
  // the close event arrives late: when one dialog replaces another it fires after the new one is open, and must leave that one alone
  $('dlg').addEventListener('close', () => { if (A.previewing) { Synth.stop(); A.previewing = false; } if (!$('dlg').open) { $('dlg').ondrop = null; $('dlg').ondragover = null; $('dlg').oninput = null; } });
  $('dlg').addEventListener('click', e => { if (e.target === $('dlg') && !$('dlg').querySelector('textarea, input[type="text"], input[type="file"]')) closeDialog(); });
  document.addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName) || '';
    if ($('dlg').open || /INPUT|TEXTAREA|SELECT|BUTTON/.test(tag)) return;
    if (e.key === ' ') { e.preventDefault(); toggle(); }
    else if (e.key === 'Escape') { if (A.aimMode) { A.aimMode = false; renderRibbon(); } else if (A.aim) setAim(null); }
  });
  const stage = $('ribbon');
  stage.addEventListener('dragover', e => { e.preventDefault(); });
  stage.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && /\.(midi?|kar)$/i.test(f.name)) openNew({ file: f }); });
  wireScore();
  let rz = 0;
  const redraw = () => { clearTimeout(rz); rz = setTimeout(renderRibbon, 80); };
  if (window.ResizeObserver) new ResizeObserver(redraw).observe($('ribbonScroll')); else window.addEventListener('resize', redraw);
  // messages float just above the composer, wherever it ends up
  const lift = () => document.documentElement.style.setProperty('--composer-h', $('composer').offsetHeight + 'px');
  lift();
  if (window.ResizeObserver) new ResizeObserver(lift).observe($('composer'));
  try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw); } catch (e) { /* older browsers */ }
  if (window.MutationObserver) new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);
  window.addEventListener('pagehide', () => { if (dirty) saveNow(); });
}

async function loadSaved(want) {
  try {
    const idx = await Store.readDoc('index');
    if (idx && Array.isArray(idx.pieces)) { A.index = { pieces: idx.pieces, last: idx.last || null, gone: idx.gone || [] }; if (!A.touched && (idx.view === 'plain' || idx.view === 'musician')) A.view = idx.view; }
    A.library = Store.unpackLibrary(await Store.readDoc('library'));
    const id = want || A.index.last;
    if (!A.touched && !A.busy && !$('dlg').open && id && A.index.pieces.some(p => p.id === id)) await openPiece(id, true);
  } catch (e) { /* the example stays on screen */ }
}

function start(data) {
  data = data || {};
  A.builtin = Material.clips.map(c => {
    const b = Core.pieceFromPlan({ title: c.name, parts: c.parts, sections: [{ id: 'c', name: c.name, bars: c.bars, bpm: c.bpm }] }, c.notes);
    return { id: c.id, name: c.name, about: c.about, bars: c.bars, bpm: c.bpm, key: c.key, meter: [4, 4], ppq: Core.PPQ, mine: false, parts: b.snap.parts };
  });
  if (data.view === 'musician') A.view = 'musician';
  A.P = makeExample();
  wire();
  if (data.text) $('say').value = data.text;
  renderAll();
  Connection.wire(sample => { A.caps.sample = sample; A.sampleOff = false; if (A.capsReady) renderComposer(); });
  A.capsPromise = (async () => {
    try {
      A.caps.downloads = window.BrowserDownloads;
      await Store.init(null, null);
    } catch (e) { /* the page works without them */ }
    A.capsReady = true;
    renderComposer();
    await loadSaved(data.pieceId);
    renderAll();
  })();
}

start({});
})();
